/* Number formatting for the interface, and small helpers. */
import type { Ctx, El } from './types.ts';

export const PATM = 1013;

export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export function fmtNum(x: number) {
  if (!isFinite(x)) return '∞';
  const a = Math.abs(x);
  if (a === 0) return '0';
  if (a >= 1e5 || a < 1e-2) {
    const s = x.toExponential(1).replace('e+', 'e');
    const [m, ex] = s.split('e');
    return m + '·10' + supNum(ex);
  }
  return a >= 100 ? x.toFixed(0) : a >= 10 ? x.toFixed(1).replace(/\.0$/, '') : x.toPrecision(2).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}
const SUP: Record<string, string> = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const supNum = (s: string) => String(+s).split('').map(c => SUP[c] || c).join('');
// Units in which pressures of gases are shown: f mbar per unit, counted from ref (gauge pressures: from the atmosphere)
export const PRESS_UNITS: Record<string, { f: number; ref: number }> = { mbar: { f: 1, ref: 0 }, 'bar(g)': { f: 1000, ref: PATM }, 'Pa(g)': { f: 0.01, ref: PATM }, Pa: { f: 0.01, ref: 0 }, Torr: { f: 1.333224, ref: 0 }, 'psi(g)': { f: 68.94757, ref: PATM } };
let unit = 'mbar';
export const pressUnit = () => unit;
export function setPressUnit(u: string) { if (PRESS_UNITS[u]) unit = u; }
export const toPress = (p: number) => (unit === 'mbar' ? p : (p - PRESS_UNITS[unit].ref) / PRESS_UNITS[unit].f);
export const fromPress = (x: number) => (unit === 'mbar' ? x : x * PRESS_UNITS[unit].f + PRESS_UNITS[unit].ref);
/** Pressure of a gas, given in mbar absolute */
export function fmtP(p: number) {
  if (unit === 'bar(g)') return fmtBarG((p - PATM) / 1000);
  const x = toPress(p);
  if (unit === 'Pa(g)') return fix(x, Math.abs(x) >= 10 || Math.abs(x) < 0.05 ? 0 : 1) + ' Pa(g)';
  if (unit === 'psi(g)') return fix(x, Math.abs(x) >= 100 ? 0 : 1) + ' psi(g)';
  if (!(x > 0)) return '0 ' + unit;
  if (x >= 0.1 && x < (unit === 'Pa' ? 1e6 : 1e4)) return (x >= 10 ? x.toFixed(0) : x.toPrecision(2)) + ' ' + unit;
  const [m, ex] = x.toExponential(1).split('e');
  return m + '·10' + supNum(ex) + ' ' + unit;
}
/** Difference of two gas pressures (mbar) in the unit of the readings */
export const fmtGasDp = (d: number) => (unit === 'bar(g)' || unit === 'mbar' ? fmtBar(d / 1000) : fmtNum(d / PRESS_UNITS[unit].f) + ' ' + unit.replace('(g)', ''));
export const fmtC = (c: number) => fmtNum(c) + ' l/s';
export const fmtQ = (q: number) => fmtNum(q) + ' mbar·l/s';
// gas flow given in sl/min (20 °C, 1013 mbar); below 0.01 sl/min as throughput in mbar·l/s at the gas temperature T [K]
export const fmtSlm = (v: number, T = 293.15) => {
  const a = Math.abs(v);
  if (a > 0 && a < 0.01) return fmtQ(v * 1013 / 60 * T / 293.15);
  return (a === 0 || a >= 1000 ? fmtNum(v) : v.toFixed(a >= 10 ? 1 : a >= 0.1 ? 2 : 3)) + ' sl/min';
};
export function fmtTime(t: number) {
  if (t < 60) return t.toFixed(t < 10 ? 1 : 0) + ' s';
  if (t < 3600) return Math.floor(t / 60) + ' min ' + Math.floor(t % 60) + ' s';
  if (t < 86400 * 2) return Math.floor(t / 3600) + ' h ' + Math.floor((t % 3600) / 60) + ' min';
  return (t / 86400).toFixed(1) + ' d';
}

export const fmtBar = (p: number) => (Math.abs(p) < 5e-5 ? '0 bar' : Math.abs(p) >= 0.1 ? p.toFixed(Math.abs(p) >= 10 ? 1 : 2) + ' bar' : (p * 1000).toFixed(Math.abs(p) >= 0.01 ? 0 : 1) + ' mbar');
export const fmtBarG = (p: number) => fmtBar(p).replace(/bar$/, 'bar(g)'); // gauge pressure readings; Δp stays bar
export const fmtLmin = (q: number) => { const v = q * 60; const a = Math.abs(v); return (a >= 10 ? v.toFixed(1) : a >= 0.1 ? v.toFixed(2) : a >= 1e-3 ? v.toFixed(3) : '0') + ' l/min'; };
export const fix = (x: number, d: number) => { const r = x.toFixed(d); return /^-0(\.0*)?$/.test(r) ? r.slice(1) : r; }; // no “-0.0”
export const fmtT = (t: number | null | undefined) => (t == null ? '—' : fix(t, 1) + ' °C');
export const fmtW = (w: number) => fmtNum(w) + ' W';

export const fmtG = (m: number) => { const g = m * 1000, a = Math.abs(g); return (a >= 100 ? g.toFixed(0) : a >= 10 ? g.toFixed(1) : a >= 5e-4 ? g.toFixed(a >= 1 ? 2 : 3) : '0') + ' g/s'; };

export function timerText(e: El, ctx: Ctx, fmt: (x: number) => string) {
  if (!(e.target > 0) || e.pStart == null) return '';
  return '→ ' + fmt(e.target) + ': ' + (e.tHit != null ? fmtTime(e.tHit) : '… ' + fmtTime(ctx.t - ctx.tEvent));
}
