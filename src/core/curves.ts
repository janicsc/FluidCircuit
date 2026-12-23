/* Pump curves from a datasheet: "psi:l/min; 5:4.6; 10:3.8; …". The first pair names the units and may be left out
 * (then mbar:l/s for vacuum pumps, bar:l/min for liquid pumps). The points keep the units they were entered in.
 */
import type { CurveKind, CurvePoint, El } from './types.ts';

type Units = Record<string, { name: string; f: number }>;
interface KindInfo { x: Units; y: Units; xName: string; yName: string; pair: string; def: [string, string] }
const u = (f: number, name = '') => ({ f, name });
/** units of the points with the factor to the first one, which the calculation uses */
export const CURVES: Record<CurveKind, KindInfo> = {
  speed: { xName: 'Inlet pressure', yName: 'Pumping speed', pair: 'p:S', def: ['mbar', 'l/s'],
    x: { mbar: u(1), hPa: u(1), Pa: u(0.01), Torr: u(1.333224) }, y: { 'l/s': u(1), 'm³/h': u(1 / 3.6), 'l/min': u(1 / 60), cfm: u(0.4719474) } },
  // m: head of water with 1000 kg/m³, see lpump
  flow: { xName: 'Pressure', yName: 'Flow', pair: 'p:Q', def: ['bar', 'l/min'],
    x: { bar: u(1), kPa: u(0.01), MPa: u(10), psi: u(0.06894757), m: u(0.0981, 'm (head)') }, y: { 'l/min': u(1), 'l/s': u(60), 'm³/h': u(1000 / 60), gpm: u(3.785412, 'gpm (US)') } },
};

/** Points in the units they were entered in, sorted by pressure, or null (empty). Throws a readable error for bad input. */
export function readCurve(str: string | undefined, kind: CurveKind): { xu: string; yu: string; pts: CurvePoint[] } | null {
  const K = CURVES[kind], s = String(str || '').trim();
  if (!s) return null;
  // pairs separated by ';' or new lines (then a comma is a decimal comma), else by commas
  const items = s.split(/[;\n]/.test(s) ? /[;\n]/ : /,/).map(x => x.trim()).filter(Boolean);
  let [xu, yu] = K.def;
  const head = /^([^\d.:\s][^:]*):(.+)$/.exec(items[0]);
  if (head && Object.hasOwn(K.x, head[1].trim()) && Object.hasOwn(K.y, head[2].trim())) { xu = head[1].trim(); yu = head[2].trim(); items.shift(); }
  const liq = kind === 'flow';
  const pts = items.map(x => {
    const m = /^([\d.]+(?:e[-+]?\d+)?)\s*:\s*([\d.]+(?:e[-+]?\d+)?)$/i.exec(x.replace(/,/g, '.'));
    if (!m) throw new Error(`“${x}” is not a pair ${K.pair}`);
    const p = +m[1], q = +m[2];
    if (!(liq ? p >= 0 : p > 0) || !(q >= 0)) throw new Error(liq ? `“${x}”: pressure and flow must not be negative` : `“${x}”: p must be > 0 and S ≥ 0`);
    return [p, q] as CurvePoint;
  }).sort((a, b) => a[0] - b[0]);
  if (pts.length < 2) throw new Error(`Enter at least two points ${K.pair}`);
  if (liq) {
    const i = pts.findIndex((p, k) => k > 0 && p[0] === pts[k - 1][0]);
    if (i > 0) throw new Error(`Two points at the pressure ${pts[i][0]}`);
    if (!pts.some(p => p[1] > 0)) throw new Error('The flow must be above 0 at one point');
  }
  return { xu, yu, pts };
}
/** Points in mbar and l/s (speed) or bar and l/min (flow) */
export function parseCurve(str: string | undefined, kind: CurveKind = 'speed'): CurvePoint[] | null {
  const c = readCurve(str, kind);
  if (!c) return null;
  const fx = CURVES[kind].x[c.xu].f, fy = CURVES[kind].y[c.yu].f;
  return c.pts.map(([p, q]) => [p * fx, q * fy]);
}
export function curveText(xu: string, yu: string, pts: (readonly [string | number, string | number])[]) {
  return [`${xu}:${yu}`, ...pts.map(([p, q]) => `${p}:${q}`)].join('; ');
}

const cached = (e: El, kind: CurveKind) => {
  if (e._cvKey !== e.curve) { e._cvKey = e.curve; e._fc = null; try { e._cv = parseCurve(e.curve, kind); } catch (_) { e._cv = null; } }
  return e._cv;
};
/** Pumping speed at the inlet pressure p: linear over log p between the points, held outside */
export function curveS(e: El, p: number) {
  const c = cached(e, 'speed');
  if (!c) return e.S;
  if (p <= c[0][0]) return c[0][1];
  if (p >= c[c.length - 1][0]) return c[c.length - 1][1];
  let i = 1; while (c[i][0] < p) i++;
  const [p0, s0] = c[i - 1], [p1, s1] = c[i], f = Math.log(p / p0) / Math.log(p1 / p0);
  return s0 + f * (s1 - s0);
}

/** Flow curve of a liquid pump, ready for the calculation */
export interface FlowCurve {
  /** flow l/min at the pressure rise x in bar */ q(x: number): number;
  /** pressure rise at which the flow ends */ end: number;
  /** highest flow */ max: number; /** last point entered */ last: CurvePoint;
}
/** Smooth line through the points without overshoot (monotone cubic, Fritsch–Butland slopes). Below the first point the flow is
 *  held. Above the last one the line goes on straight until the flow is 0, at the latest at twice the last pressure. */
export function flowCurve(e: El): FlowCurve | null {
  const c = cached(e, 'flow');
  if (!c) return null;
  if (e._fc) return e._fc;
  const n = c.length, h: number[] = [], d: number[] = [], m = new Array<number>(n).fill(0);
  for (let i = 0; i < n - 1; i++) { h.push(c[i + 1][0] - c[i][0]); d.push((c[i + 1][1] - c[i][1]) / h[i]); }
  for (let i = 1; i < n - 1; i++) if (d[i - 1] * d[i] > 0) { const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i]); }
  // slope at an end from the parabola through three points, limited so that the line stays monotone
  const edge = (h0: number, h1: number, d0: number, d1: number) => { const s = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1); return s * d0 <= 0 ? 0 : d0 * d1 <= 0 && Math.abs(s) > 3 * Math.abs(d0) ? 3 * d0 : s; };
  m[0] = n > 2 ? edge(h[0], h[1], d[0], d[1]) : d[0];
  m[n - 1] = n > 2 ? edge(h[n - 2], h[n - 3], d[n - 2], d[n - 3]) : d[0];
  const [x0, q0] = c[0], last = c[n - 1], [xn, qn] = last;
  const end = qn > 0 ? xn + Math.min(m[n - 1] < 0 ? -qn / m[n - 1] : Infinity, xn) : xn;
  const q = (x: number) => {
    if (x <= x0) return q0;
    if (x >= end) return 0;
    if (x >= xn) return qn * (end - x) / (end - xn);
    let i = 0; while (c[i + 1][0] < x) i++;
    const t = (x - c[i][0]) / h[i], s = 1 - t;
    return s * s * ((1 + 2 * t) * c[i][1] + t * h[i] * m[i]) + t * t * ((1 + 2 * s) * c[i + 1][1] - s * h[i] * m[i + 1]);
  };
  return e._fc = { q, end, max: Math.max(...c.map(p => p[1])), last };
}
