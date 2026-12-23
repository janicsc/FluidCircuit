/* Substances: one list for gases, liquids and everything that can be both.
 * The state (gas or liquid) follows from the vapour pressure curve in substance-data.js (CoolProp),
 * i.e. from pressure and temperature, not from a mode the user has to choose.
 * Pressures here are bar absolute unless stated otherwise, temperatures °C.
 */
import { TYPES } from './elements.ts';
import { PATM } from './format.ts';
import { GASES } from './gas-flow.ts';
import type { CircuitPhase, CustomLiquid, Doc, Domain, El, Gas, Liquid, SatName, SatTable, Substance, SubstanceData } from './types.ts';

const DATA = (globalThis as unknown as { VAC_SUBSTANCE_DATA: Record<string, SubstanceData> }).VAC_SUBSTANCE_DATA;
const K0 = 273.15, T20 = 293.15;

// Liquids without phase-change data: constant properties (glycols: CoolProp INCOMP MEG/MPG; Galden: datasheet).
// water20/water40 are only used by tests and as the start values of the custom liquid.
export const FLUIDS: Record<string, Liquid> = {
  water20: { name: 'Water 20 °C', rho: 998, mu: 1.0e-3, cp: 4182, k: 0.598, pv: 0.0234 },
  water40: { name: 'Water 40 °C', rho: 992, mu: 0.653e-3, cp: 4179, k: 0.631, pv: 0.0738 },
  eg30: { name: 'Water / ethylene glycol 30 % (20 °C)', rho: 1038, mu: 2.17e-3, cp: 3718, k: 0.465, pv: 0.021 },
  pg30: { name: 'Water / propylene glycol 30 % (20 °C)', rho: 1024, mu: 2.97e-3, cp: 3857, k: 0.444, pv: 0.021 },
  // ISO 3448: kinematic viscosity 32 and 46 mm²/s at 40 °C; density, heat capacity and conductivity typical of mineral oil
  oil32: { name: 'Hydraulic oil ISO VG 32 (40 °C)', rho: 855, mu: 27.4e-3, cp: 1970, k: 0.13, pv: 0 },
  oil46: { name: 'Hydraulic oil ISO VG 46 (40 °C)', rho: 860, mu: 39.6e-3, cp: 1970, k: 0.13, pv: 0 },
  galden: { name: 'Galden HT135 (25 °C)', rho: 1720, mu: 1.72e-3, cp: 963, k: 0.065, pv: 0.01 },
};
export const CUSTOM: Omit<Liquid, 'name'> = { rho: 998, mu: 1.0e-3, cp: 4182, k: 0.6, pv: 0 };

// conductance factors relative to air where Leybold Table 1.1 has none: molecular ∝ 1/√M, laminar ∝ 1/viscosity
const muAt = (d: SubstanceData, T: number) => lin(d.gas.T, d.gas.mu, T);
function gasFrom(name: string, d: SubstanceData): Gas { return { name, M: d.M, mol: Math.sqrt(28.96 / d.M), lam: 18.2e-6 / muAt(d, 20), ion: 1, g: lin(d.gas.T, d.gas.g, 20) }; }
function lin(X: number[], Y: number[], x: number) { // linear interpolation, held at the ends
  const n = X.length;
  if (x <= X[0]) return Y[0];
  if (x >= X[n - 1]) return Y[n - 1];
  let i = 1; while (X[i] < x) i++;
  return Y[i - 1] + (Y[i] - Y[i - 1]) * (x - X[i - 1]) / (X[i] - X[i - 1]);
}

const S = (name: string, key: string, gas?: Gas): Substance => ({ name, d: DATA[key], sat: DATA[key].sat || null, gas: gas || gasFrom(name, DATA[key]) });
const L = (k: string): Substance => ({ name: FLUIDS[k].name, fluid: FLUIDS[k] });
export const SUBSTANCES: Record<string, Substance> = {
  air: S('Air', 'air', GASES.air), Ar: S('Argon', 'Ar', GASES.Ar), CO2: S('Carbon dioxide CO₂ (R744)', 'CO2', GASES.CO2),
  galden: L('galden'), oil32: L('oil32'), oil46: L('oil46'), He: S('Helium', 'He', GASES.He), H2: S('Hydrogen H₂', 'H2', GASES.H2),
  N2: S('Nitrogen N₂', 'N2', GASES.N2), O2: S('Oxygen O₂', 'O2', GASES.O2), propane: S('Propane (R290)', 'propane'), R134a: S('R134a', 'R134a'),
  water: S('Water', 'water', GASES.H2O), eg30: L('eg30'), pg30: L('pg30'),
  custom: { name: 'Other liquid (own values)…', custom: true },
};

// ---- Vapour pressure curve -------------------------------------------------------------------
// position on the table: points are equally spaced in 1/T
function satPos(s: SatTable, T: number): [number, number] {
  const X = s.T, n = X.length, a = 1 / (X[0] + K0), b = 1 / (X[n - 1] + K0);
  const f = (1 / (T + K0) - a) / (b - a) * (n - 1), i = Math.min(Math.max(Math.floor(f), 0), n - 2);
  return [i, f - i];
}
// Vapour pressure [bar abs]; NaN below the triple point and above the critical point
export function psat(key: string, T: number) {
  const u = SUBSTANCES[key], s = u && u.sat;
  if (!s || T < u.d.Tt - 1e-6 || T > u.d.Tc) return NaN;
  const [i, f] = satPos(s, T), l = Math.log, n = s.p.length;
  if (i === n - 2 && f > 1) { const w = (1 / (T + K0) - 1 / (s.T[n - 1] + K0)) / (1 / (u.d.Tc + K0) - 1 / (s.T[n - 1] + K0)); return Math.exp(l(s.p[n - 1]) + w * l(u.d.pc / s.p[n - 1])); }
  return Math.exp(l(s.p[i]) + f * l(s.p[i + 1] / s.p[i]));
}
// Boiling point [°C] at p [bar abs]; NaN outside triple … critical pressure
export function tsat(key: string, p: number) {
  const u = SUBSTANCES[key];
  if (!u || !u.sat || !(p >= u.d.pt) || p > u.d.pc) return NaN;
  let lo = u.d.Tt, hi = u.d.Tc;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (psat(key, m) < p) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
export const satProp = (key: string, name: SatName, T: number) => { const s = SUBSTANCES[key].sat!, [i, f] = satPos(s, T), g = Math.min(Math.max(f, 0), 1); return s[name][i] + g * (s[name][i + 1] - s[name][i]); };
// Heat of evaporation [kJ/kg]
export const hvap = (key: string, T: number) => satProp(key, 'hv', T) - satProp(key, 'hl', T);

// State at p [bar abs], T [°C]: 'gas' | 'liquid' | 'solid'
export function stateAt(key: string, p: number, T: number) {
  const u = SUBSTANCES[key];
  if (!u.gas) return 'liquid';
  if (!u.sat || T >= u.d.Tc) return 'gas';
  if (T < u.d.Tt) return p > u.d.pt ? 'solid' : 'gas'; // sublimation curve not covered
  return p >= psat(key, T) ? 'liquid' : 'gas';
}

// ---- Properties used by the flow models ----------------------------------------------------------
export function liquidAt(key: string, T: number, custom?: CustomLiquid): Liquid {
  const u = SUBSTANCES[key];
  if (u.custom) return Object.assign({ name: u.name }, CUSTOM, custom);
  if (u.fluid) return u.fluid;
  if (!u.sat) return Object.assign({ name: u.name }, CUSTOM);
  const t = Math.min(Math.max(T, u.sat.T[0]), u.sat.T[u.sat.T.length - 1]);
  return { name: u.name, rho: satProp(key, 'rl', t), mu: satProp(key, 'ml', t), cp: satProp(key, 'cl', t), k: satProp(key, 'kl', t), pv: psat(key, t) };
}
// Gas at temperature T: the factors in GASES hold for 20 °C; molecular and choked flow scale with √T, laminar flow with 1/viscosity
export function gasAt(key: string, T?: number | null): Gas | undefined {
  const u = SUBSTANCES[key], g = u.gas;
  if (!g || T == null || T === 20) return g;
  const r = muAt(u.d, T) / muAt(u.d, 20), sq = Math.sqrt((T + K0) / T20);
  return Object.assign({}, g, { T: T + K0, mu: 18.2e-6 / g.lam * r, mol: g.mol * sq, lam: g.lam / r, lamO: g.lam * sq });
}

// ---- State of a circuit ------------------------------------------------------------------------
// parts of refrigeration circuits, and whether evaporation and condensation can be calculated
const cools = (e: El) => !!TYPES[e.t] && TYPES[e.t].only === 'phase';
export const canPhase = (key: string, sel?: string) => !!(SUBSTANCES[key].d && SUBSTANCES[key].d!.ph) && (sel || 'auto') === 'auto';
// two: with change of state, for refrigeration parts and where supplies start in different states.
// The circuit is calculated as a liquid if any supply or chamber starts liquid, otherwise as a gas.
// sel: 'auto' or the state chosen by the user. Returns {phase, el (the part that decides), p, T, mixed}.
export function circuitPhase(key: string, sel: string, elements: El[], Tamb: number): CircuitPhase {
  const u = SUBSTANCES[key];
  if (!u.gas) return { phase: 'liquid' };
  if (!u.sat) return { phase: 'gas' };
  const st: (CircuitPhase & { p: number; T: number })[] = [];
  for (const e of elements) {
    const p = e.t === 'source' ? e.p : e.t === 'chamber' ? e.p0 : null;
    if (p == null) continue;
    const T = e.t === 'source' && e.T != null ? e.T : Tamb;
    st.push({ phase: stateAt(key, p / 1000, T) === 'gas' ? 'gas' : 'liquid', el: e, p: p / 1000, T });
  }
  if (!st.length) st.push({ phase: stateAt(key, PATM / 1000, Tamb) === 'gas' ? 'gas' : 'liquid', el: null, p: PATM / 1000, T: Tamb });
  const r: CircuitPhase = Object.assign({}, st.find(x => x.phase === 'liquid') || st[0]);
  r.mixed = st.some(x => x.phase !== r.phase);
  if (canPhase(key, sel) && (r.mixed || elements.some(cools))) { r.two = true; r.phase = 'liquid'; }
  if (sel === 'gas' || sel === 'liquid') { r.forced = r.phase !== sel; r.phase = sel; }
  return r;
}
// reason why a part does not take part in the calculation, or ''
export function offReason(e: El, phase: Domain, two?: boolean): string {
  const T = TYPES[e.t], only = typeof T.only === 'function' ? T.only(e) : T.only;
  if (only === 'phase') return two ? '' : 'not calculated: needs a substance that can evaporate, e.g. R134a, propane or CO₂, with State set to Automatic';
  return only && only !== phase ? `not calculated: works only with a ${only}, and the substance is ${phase === 'gas' ? 'gaseous' : 'liquid'} here` : '';
}

// ---- Files of earlier versions (two modes: domain gas / liquid with own part types) -----------------
const def = <T>(v: T | null | undefined, d: T): T => (v == null ? d : v);
const LEGACY: Record<string, (e: Partial<El>) => Partial<El>> = {
  lpipe(e) { const n = { dmm: def(e.d, 8), lm: def(e.L, 2), K: def(e.K, 0), rough: def(e.eps, 0.0015), ends: false }; delete e.d; delete e.L; delete e.eps; return Object.assign(n, { t: 'pipe' }); },
  lfit(e) { return { t: 'cvalve', spec: def(e.spec, 'kv'), Kv: def(e.Kv, 1), K: def(e.K, 0.9), d: def(e.d, 8), deq: def(e.deq, 6), sw: false, open: true }; },
  lvalve(e) { return { t: 'cvalve', spec: 'kv', Kv: def(e.Kv, 1.5), pos: def(e.pos, 100), sw: true, open: def(e.open, true) }; },
  lsrc(e) { return { t: 'source', p: +(def(e.p, 3) * 1000 + PATM).toFixed(6), T: def(e.T, 20) }; }, // bar(g) → mbar abs
  lgauge() { return { t: 'gauge', kind: 'mano' }; },
};
export const migrateEl = (e: El) => (LEGACY[e.t] ? Object.assign(e, LEGACY[e.t](e)) : e);
// substance of a saved circuit, whatever version wrote it: {sub, sel, custom}
export function docSubstance(o: Doc | null | undefined, elements?: El[]): { sub: string; sel: string; custom: CustomLiquid } {
  if (o && o.sub && SUBSTANCES[o.sub]) return { sub: o.sub, sel: ['gas', 'liquid'].includes(o.sel!) ? o.sel! : 'auto', custom: o.custom || null };
  const els = elements || (o && o.elements) || [];
  if ((o && o.domain === 'liquid') || (!(o && o.domain) && els.some(e => LEGACY[e.t] || e.t === 'lflow' || (TYPES[e.t] && TYPES[e.t].only === 'liquid')))) {
    const f = o && (o.fluid || o.fluidKey), sub = f && SUBSTANCES[f] ? f : 'water';
    const c = JSON.parse(JSON.stringify(els)).map(migrateEl);
    return { sub, sel: circuitPhase(sub, 'auto', c, def(o && o.Tamb, 20)).phase === 'liquid' ? 'auto' : 'liquid', custom: null };
  }
  const g = o && (o.gas || o.gasKey);
  if (g === 'H2O') return { sub: 'water', sel: 'gas', custom: null }; // water vapour at any pressure, as before
  return { sub: g && SUBSTANCES[g] ? g : 'air', sel: 'auto', custom: null };
}
