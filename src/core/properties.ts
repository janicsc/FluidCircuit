/* Pressure–enthalpy properties for the calculated change of state (tables 'ph' in substance-data.js, CoolProp).
 * Below 0.95 of the critical pressure. Two-phase states are exact mixtures of the two saturation values, vapour is
 * interpolated on a grid over ln p and h, liquid follows from the saturation line with a correction for the pressure.
 * p bar absolute, h kJ/kg, T °C, rho kg/m³, s kJ/(kg·K).
 */
import { SUBSTANCES } from './substances.ts';
import type { GridName, PhName, PhState, PhTable, Sat } from './types.ts';

const K0 = 273.15;
export const hasPh = (key: string) => !!(SUBSTANCES[key] && SUBSTANCES[key].d && SUBSTANCES[key].d!.ph);
const tab = (key: string) => {
  const q = SUBSTANCES[key].d!.ph!;
  if (!q.dl) { for (const [k, v] of Object.entries(q)) if (Array.isArray(v)) q[k as PhName] = Float64Array.from(v); q.l0 = Math.log(q.p0); q.n = q.T.length; q.ny = q.gT.length / q.n; q.dl = (Math.log(q.p1) - q.l0) / (q.n - 1); }
  return q;
};
// Catmull–Rom weights: smooth values and slopes (needed by the Newton solver)
const cub = (a: number, b: number, c: number, d: number, f: number) => b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
function at(A: ArrayLike<number>, u: number, off: number, step: number, n: number) { // value at fractional index u of n values A[off + i·step]
  const i = Math.min(Math.max(Math.floor(u), 0), n - 2), f = u - i, g = (k: number) => A[off + k * step];
  const b = g(i), c = g(i + 1);
  return cub(i > 0 ? g(i - 1) : 3 * b - 3 * c + g(i + 2), b, c, i < n - 2 ? g(i + 2) : 3 * c - 3 * b + g(i - 1), f);
}
const idx = (q: PhTable, p: number) => Math.min(Math.max((Math.log(p) - q.l0) / q.dl, 0), q.n - 1);
const sat = (q: PhTable, name: PhName, u: number) => at(q[name], u, 0, 1, q.n);
// Saturation state at p
export function satPh(key: string, p: number): Sat {
  const q = tab(key), c = q.c || (q.c = new Map());
  let r = c.get(p);
  if (!r) {
    const u = idx(q, p);
    r = { u, T: sat(q, 'T', u), hl: sat(q, 'hl', u), hv: sat(q, 'hv', u), rl: sat(q, 'rl', u), rv: sat(q, 'rv', u), sl: sat(q, 'sl', u), sv: sat(q, 'sv', u), hm: sat(q, 'hm', u) };
    if (c.size > 400) c.clear();
    c.set(p, r);
  }
  return r;
}
const clampP = (q: PhTable, p: number) => Math.min(Math.max(p, q.p0), q.p1);
function grid(q: PhTable, name: GridName, u: number, y: number) {
  const n = q.n, i = Math.min(Math.max(Math.floor(u), 0), n - 2), f = u - i, r = (k: number) => at(q[name], y, k * q.ny, 1, q.ny);
  const b = r(i), c = r(i + 1);
  return cub(i > 0 ? r(i - 1) : 3 * b - 3 * c + r(i + 2), b, c, i < n - 2 ? r(i + 2) : 3 * c - 3 * b + r(i - 1), f);
}
// liquid colder than saturation: index of the saturation state with the same temperature
function liqIndex(q: PhTable, p: number, h: number) {
  const f = (u: number) => sat(q, 'hl', u) + sat(q, 'dh', u) * (p - Math.exp(q.l0 + u * q.dl)) - h;
  let lo = 0, hi = idx(q, p), fl = f(0), fh = f(hi);
  if (fl >= 0) return 0;
  if (fh <= 0) return hi;
  return root(f, lo, hi, fl, fh, 1e-11);
}
function root(f: (x: number) => number, lo: number, hi: number, fl: number, fh: number, tol: number) { // f(lo) < 0 < f(hi), regula falsi (Illinois)
  let side = 0, m = lo;
  for (let k = 0; k < 40 && hi - lo > 1e-13; k++) {
    m = hi - fh * (hi - lo) / (fh - fl);
    const v = f(m);
    if (Math.abs(v) < tol) return m;
    if (v < 0) { lo = m; fl = v; if (side < 0) fh /= 2; side = -1; } else { hi = m; fh = v; if (side > 0) fl /= 2; side = 1; }
  }
  return m;
}
// enthalpy of liquid at p and T, directly from the saturation state of the same temperature
function liquidH(q: PhTable, p: number, T: number) {
  let a = 0, b = q.n - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (q.T[m] <= T) a = m; else b = m; }
  const u = root(x => sat(q, 'T', x) - T, a, b, q.T[a] - T, q.T[b] - T, 1e-12);
  return sat(q, 'hl', u) + sat(q, 'dh', u) * (p - Math.exp(q.l0 + u * q.dl));
}
// State at (p, h)
// outside the table (triple point … 0.95 pc) the density goes on in proportion to p, so that the solver can come back
export const phCount = { n: 0 }; // number of states looked up: measure of the work done
export function statePh(key: string, p: number, h: number) {
  phCount.n++;
  const q = tab(key), p0 = p; p = clampP(q, p);
  const r = stateIn(key, q, p, h);
  if (p0 !== p) r.rho *= p0 / p;
  return r;
}
function stateIn(key: string, q: PhTable, p: number, h: number): PhState {
  const s = satPh(key, p);
  if (h < s.hl) {
    const u = liqIndex(q, p, h);
    return { T: sat(q, 'T', u), rho: sat(q, 'rl', u) + sat(q, 'dr', u) * (p - Math.exp(q.l0 + u * q.dl)), x: 0, phase: 'liquid', s, u };
  }
  if (h <= s.hv) { const x = (h - s.hl) / (s.hv - s.hl); return { T: s.T, rho: 1 / ((1 - x) / s.rl + x / s.rv), x, phase: 'mix', s }; }
  const y = Math.min((h - s.hv) / (s.hm - s.hv) * (q.ny - 1), q.ny - 1);
  let T = grid(q, 'gT', s.u, y);
  if (h > s.hm) T += (h - s.hm) * (T - grid(q, 'gT', s.u, y - 1)) * (q.ny - 1) / (s.hm - s.hv); // hotter than the table
  return { T, rho: p * 100 / (grid(q, 'gZ', s.u, y) * q.R * (T + K0)), x: 1, phase: 'gas', s, y };
}
export function entropyPh(key: string, p: number, h: number) {
  const q = tab(key); p = clampP(q, p);
  const a = statePh(key, p, h);
  if (a.phase === 'liquid') return sat(q, 'sl', a.u!);
  if (a.phase === 'mix') return a.s.sl + a.x * (a.s.sv - a.s.sl);
  const sv = grid(q, 'gs', a.s.u, a.y!) - q.R * Math.log(p);
  return sv + (h > a.s.hm ? (h - a.s.hm) / (a.T + K0) : 0);
}
// enthalpy where the increasing function f reaches v; slope(h) = dh/df. Newton steps, bracketed by bisection.
function solveH(lo: number, hi: number, h: number, v: number, f: (h: number) => number, slope: (h: number) => number) {
  for (let k = 0; k < 60; k++) {
    const r = f(h) - v;
    if (r > 0) hi = h; else lo = h;
    let n = h - r * slope(h);
    if (!(n > lo && n < hi)) n = (lo + hi) / 2;
    if (Math.abs(n - h) < 1e-10) return n;
    h = n;
  }
  return h;
}
// enthalpy at p and entropy: dh = T ds at constant pressure
export function hPs(key: string, p: number, v: number) {
  const s = satPh(key, clampP(tab(key), p));
  return solveH(s.hl - 3 * (s.hv - s.hl), s.hv + 3 * (s.hm - s.hv), v > s.sv ? s.hv + 1 : s.hl, v, h => entropyPh(key, p, h), h => statePh(key, p, h).T + K0);
}
// enthalpy at p and temperature; liquid at the boiling point
export function hPT(key: string, p: number, T: number) {
  const s = satPh(key, clampP(tab(key), p)), t = (h: number) => statePh(key, p, h).T;
  if (Math.abs(T - s.T) < 1e-9) return s.hl;
  if (T < s.T && T > tab(key).T[0]) return liquidH(tab(key), clampP(tab(key), p), T);
  const gas = T > s.T, sl = (h: number) => { const d = gas ? 0.01 : -0.01; return d / (t(h + d) - t(h)); };
  return gas ? solveH(s.hv, s.hv + 3 * (s.hm - s.hv), s.hv + (T - s.T) * (s.hm - s.hv) / (tab(key).gT[tab(key).ny - 1] - tab(key).T[0]), T, t, sl)
    : solveH(s.hl - 3 * (s.hv - s.hl), s.hl, s.hl + (T - s.T) * 1.5, T, t, sl);
}
