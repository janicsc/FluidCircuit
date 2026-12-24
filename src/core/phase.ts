/* Circuits with change of state: evaporation, condensation, refrigerators.
 * Every node stores mass and energy, its state is (p, h); vapour and liquid in it are in equilibrium (homogeneous mixture).
 * Mass and energy balances of all nodes are solved together, implicit in time (backward Euler, Newton).
 * p bar absolute inside this file (nodes: bar gauge like every liquid circuit), h kJ/kg, mass flow kg/s, power kW.
 */
import { NOT_SOLVED, setWarn, type WarningLike } from './warnings.ts';
import { P, TYPES, cvalve, needle, opening, orifice, pipe, valve } from './elements.ts';
import { clamp, fix, fmtBar, fmtNum, fmtT, fmtW } from './format.ts';
import { fricF } from './gas-flow.ts';
import { solveLinear } from './linear.ts';
import { SOLIDS, channelHA, curveWarn, liqKv, tubeQ } from './liquid.ts';
import { entropyPh, hPT, hPs, phCount, satPh, statePh } from './properties.ts';
import { SUBSTANCES, gasAt, liquidAt, psat, satProp } from './substances.ts';
import type { Ctx, El, Group, Hyd, NodeState, OnePort, PartType, PhState, Rows, Separation, SimState, TwoCtx, TwoPort, TwoResult } from './types.ts';

const SOFT = 1e-4; // bar
const SHELL = 60; // free volume of the compressor shell / displacement
const PA = 1.01325;
export const massFlow = (sim: SimState) => sim.two && !sim.boiled; // flow shown as mass flow, except where a liquid circuit has just started to boil
export const share = (s: NodeState) => (s.x <= 0 ? 'liquid' : s.x >= 1 ? 'vapour' : `boiling, ${fix(s.x * 100, s.x < 0.1 ? 1 : 0)} % vapour`);

// ---- Flow resistances ----------------------------------------------------------------------------
const visc = (key: string, s: PhState) => {
  const l = s.x < 1 ? satProp(key, 'ml', s.T) : 0, v = s.x > 0 ? gasAt(key, s.T)!.mu! : 0;
  return s.x <= 0 ? l : s.x >= 1 ? v : 1 / (s.x / v + (1 - s.x) / l); // McAdams
};
// same result as tubeQ, faster: laminar in closed form, turbulent by fixed-point iteration, bisection only in the transition
function tubeFast(dp: number, D: number, L: number, K: number, eps: number, fl: Hyd) {
  const A = Math.PI * D * D / 4, a = K * fl.rho / 2, b = 32 * fl.mu * L / (D * D), Re = (v: number) => fl.rho * v * D / fl.mu;
  let v = 2 * dp / (b + Math.sqrt(b * b + 4 * a * dp));
  if (Re(v) < 2000) return v * A;
  for (let i = 0; i < 40; i++) {
    const n = Math.sqrt(2 * dp / (fl.rho * (fricF(Re(v), eps / D) * L / D + K)));
    if (Re(n) < 2400) break;
    if (Math.abs(n - v) < 1e-14 * n) return n * A;
    v = n;
  }
  return tubeQ(dp, D, L, K, eps, fl);
}
// Tube [kg/s]: Darcy–Weisbach with the density at the mean pressure (homogeneous model); a: inlet state, h: mean enthalpy
export function tubeM(key: string, a: NodeState, pb: number, D: number, L: number, K: number, eps: number, h?: number) {
  const dp = a.p - pb;
  if (!(dp > 0)) return 0;
  const pe = Math.max(pb, a.p * 0.45 * a.vol); // vapour chokes near half the inlet pressure
  const s = statePh(key, (a.p + pe) / 2, h == null ? a.h : h), fl = { rho: s.rho, mu: visc(key, s) };
  const d = a.p - pe, e = d + SOFT; // linear near zero: nearly lossless lines stay solvable
  return tubeFast(e * 1e5, D, L, K, eps, fl) * s.rho * d / e;
}
// Valve [kg/s] with Kv [m³/h]: liquid ∝ √(ρ·Δp); for the vapour part expansion factor and choking as in IEC 60534 (xT 0.7)
export function kvM(Kv: number, a: NodeState, pb: number) {
  const dp = a.p - pb;
  if (!(dp > 0) || !(Kv > 0)) return 0;
  const r = Math.min(dp / a.p, 1 - 0.3 * a.vol), Y = 1 - a.vol * Math.min(r, 0.7) / 2.1, d = r * a.p;
  return Kv / 3600 * Y * d * Math.sqrt(1000 * a.rho / (d + SOFT));
}
const kvK = (d: number, K: number) => 3600 * Math.PI * d * d / 4 * Math.sqrt(200 / K); // Kv of a loss coefficient K at bore d [m]

// ---- Heat transfer to a medium at constant temperature -----------------------------------------------
// Enthalpy behind a surface: m kg/s enter with h, the medium has Tm °C, UA kW/K. Zones (vapour, boiling, liquid) one after the other,
// ε-NTU in the single-phase zones.
export function march(key: string, p: number, h: number, m: number, Tm: number, UA: number) {
  if (!(m > 0) || !(UA > 0)) return h;
  const s = satPh(key, Math.max(p, 0)); let a = 1;
  for (let g = 0; g < 6 && a > 1e-12; g++) {
    const st = statePh(key, p, h), heat = Tm > st.T;
    if (Math.abs(Tm - st.T) < 1e-9) break;
    const e = 1e-7; // tolerance at the zone limits
    if (h >= s.hl - e && h <= s.hv + e && !(heat && h >= s.hv - e) && !(!heat && h <= s.hl + e)) {
      const end = heat ? s.hv : s.hl, need = m * (end - h) / (UA * (Tm - s.T));
      if (need >= a) return h + UA * a * (Tm - s.T) / m;
      a -= need; h = end; continue;
    }
    const gas = h >= s.hv - e, cross = gas ? Tm < s.T : Tm > s.T;
    const hE = cross ? (gas ? s.hv : s.hl) : hPT(key, p, Tm), TE = cross ? s.T : Tm;
    if (Math.abs(TE - st.T) < 1e-7) { h = hE; if (cross) continue; break; }
    const c = Math.max((hE - h) / (TE - st.T), 1e-6);
    if (cross) { const need = m * c / UA * Math.log((st.T - Tm) / (s.T - Tm)); if (need <= a) { h = hE; a -= need; continue; } }
    return h + c * (Tm - st.T) * (1 - Math.exp(-UA * a / (m * c)));
  }
  return h;
}
// Cooled or heated part: local h from the liquid value (VDI G1) and, while boiling or condensing, Shah's two-phase multiplier
function marchPart(key: string, p: number, h: number, m: number, e: El, Tm: number) {
  const D = e.dch / 1000, N = 12, Rc = Math.max(e.Rc, 0), pr = p / SUBSTANCES[key].d!.pc; let UA = 0;
  for (let i = 0; i < N; i++) {
    const st = statePh(key, p, h), hc = alpha(key, st, m, D, e.Lch, pr), u = 1 / (1 / (hc * Math.PI * D * e.Lch) + Rc) / 1000;
    UA += u / N; h = march(key, p, h, m, Tm, u / N);
  }
  e._UAk = UA;
  return h;
}
function alpha(key: string, st: PhState, m: number, D: number, L: number, pr: number) { // W/(m²·K)
  const liq = () => { const f = liquidAt(key, st.T); return channelHA(D, L, m / f.rho * 1000, f).h; };
  const gas = () => { const g = gasAt(key, st.T)!, mu = g.mu!, cp = g.g / (g.g - 1) * 8314.46 / g.M; return channelHA(D, L, m / st.rho * 1000, { rho: st.rho, mu, cp, k: mu * cp / 0.75 }).h; };
  if (st.x <= 0) return liq();
  if (st.x >= 1) return gas();
  const x = st.x, tp = liq() * ((1 - x) ** 0.8 + 3.8 * x ** 0.76 * (1 - x) ** 0.04 / pr ** 0.38);
  return x > 0.9 ? tp + (gas() - tp) * (x - 0.9) / 0.1 : tp; // dry-out
}
// implicit temperature of a mass C [kJ/K] with constant input: C·(T − T0)/dt = P + g·(Ta − T) − q(T), q increasing
function implicitT(T0: number, C: number, dt: number, Pin: number, g: number, Ta: number, q: (T: number) => number) {
  const c = dt > 0 ? C / dt : 1e9, f = (T: number) => c * (T - T0) - Pin - g * (Ta - T) + q(T);
  let a = T0, fa = f(a), b = a - fa / (c + g + 1e-3) || a + 0.01, fb = f(b);
  for (let k = 0; k < 25 && Math.abs(b - a) > 1e-11 && fb !== fa; k++) { const n = b - fb * (b - a) / (fb - fa); a = b; fa = fb; b = isFinite(n) ? n : b; fb = f(b); }
  return b;
}

// ---- Parts -----------------------------------------------------------------------------------------
const tube = [P('dmm', 'Tube inner diameter', 'mm', 6), P('lm', 'Tube length', 'm', 8)];
const hxVol = (e: El) => Math.PI * (e.dmm / 1000) ** 2 / 4 * e.lm;

TYPES.compressor = {
  only: 'phase',
  name: 'Compressor', n: 2, toggle: 'on', pump: true,
  params: [P('disp', 'Displacement', 'cm³', 5), P('rpm', 'Speed', '1/min', 2900), P('c', 'Dead volume', '% of displacement', 3, { hint: 'Lowers the flow at a high pressure ratio. Small hermetic compressors: about 5 %, which also covers leakage and warm suction gas. Adjust it until the cooling power agrees with the datasheet.' }),
    P('eta', 'Isentropic efficiency', '%', 60, { hint: 'Ideal power divided by real power, incl. motor when its heat goes into the refrigerant. Small hermetic compressors: 40–55 %, below 4 cm³ often only 25–35 %. Adjust it until the power agrees with the datasheet.' }),
    P('on', 'Running', '', true, { type: 'bool' })],
  desc: 'Piston compressor: volume flow = displacement × speed × volumetric efficiency (gas expanding from the dead volume). The power is the isentropic power divided by the efficiency; all of it heats the vapour. It sucks vapour from its shell, where liquid collects. Drawn from suction to discharge; a stopped compressor is closed.',
  two(e, a, b, c) {
    if (!e.on) return { m: 0, h: a.h };
    const rho = Math.min(a.rho, a.s.rv); // liquid in the shell: only what evaporates into the cylinder
    if (b.p <= a.p) return { m: e.disp * 1e-6 * e.rpm / 60 * rho, h: a.h };
    const pm = 0.95 * SUBSTANCES[c.key].d!.ph!.p1, off = clamp((pm - b.p) / (0.05 * pm), 0, 1); // high-pressure limiter, below the critical pressure
    const h2 = hPs(c.key, Math.min(b.p, pm), entropyPh(c.key, a.p, a.h)), r = statePh(c.key, b.p, h2), r2 = Math.min(r.rho, r.s.rv);
    const lam = off * clamp(1 - e.c / 100 * (r2 / rho - 1), 0, 1);
    return { m: e.disp * 1e-6 * e.rpm / 60 * lam * rho, h: a.h + (h2 - a.h) / clamp(e.eta / 100, 0.05, 1), lam };
  },
  check(e, a, sim, b) {
    if (e.on && b.p > 0.9 * SUBSTANCES[sim.sub].d!.ph!.p1) return 'high-pressure limit reached – outlet closed, too little cooling at the condenser or too much filling';
    return e.on && a.x < 0.9 && e._m! > 0 ? { text: 'liquid reaches the compressor – more superheat needed (larger evaporator, less filling or a smaller valve)', fix: 'Use less filling, a larger evaporator or an expansion valve with more superheat.' } : ''; },
  label(e) { return `${fmtNum(e.disp)} cm³ · ${fmtNum(e.rpm)}/min`; },
  info(e, pa, pb, Q, c) {
    const r: Partial<TwoResult> = e._r || {};
    return ([['State', e.on ? 'running' : 'off'], ['Pressure ratio', fmtNum((pb + PA) / Math.max(pa + PA, 1e-6))], ['Power', fmtW((r.w || 0) * 1000)],
      ['Discharge temperature', r.m! > 0 ? fmtT(r.Tout) : '—'], ['Volumetric efficiency', r.lam ? Math.round(r.lam * 100) + ' %' : '—']] as Rows).concat(copRows(c.sim, e));
  },
};
// cooling power and COP of the circuit a compressor belongs to
function copRows(sim: SimState, e: El): Rows {
  if (!sim || !sim.two || !e._n) return [];
  const g = sim._comp, w = sum(sim, x => (x.t === 'compressor' && g[x._n[0]] === g[e._n[0]] ? x._r!.w! : 0));
  const q = sum(sim, x => (['evaporator', 'lpart'].includes(x.t) && g[x._n[0]] === g[e._n[0]] ? Math.max(x._r!.q!, 0) : 0));
  return w > 0 && q > 0 ? [['Cooling power of the circuit', fmtW(q * 1000)], ['COP (cooling power / compressor power)', fix(q / w, 2)]] : [];
}
const sum = (sim: SimState, f: (x: El) => number) => sim.parts.reduce((s, x) => s + (x._off || !x._r ? 0 : f(x) || 0), 0);

function hxFlow(e: El, a: NodeState, b: NodeState, c: TwoCtx, Tm: number): TwoResult { // pressure drop with the mean enthalpy of the last step, then heat
  const m = tubeM(c.key, a, b.p, e.dmm / 1000, e.lm, 0, 1.5e-6, e._hm != null ? (a.h + e._hm) / 2 : a.h);
  return { m, h: march(c.key, (a.p + b.p) / 2, a.h, m, Tm, e.UA / 1000) };
}
const hxStill = (e: El, a: NodeState, b: NodeState, Tm: number): [number, number] => { // almost no flow (in the last step): the ends exchange heat with the medium directly
  const w = e.UA / 2000 / (1 + ((e._m || 0) * 1e6 / Math.max(e.UA, 1e-9)) ** 2);
  return [w * (Tm - a.T), w * (Tm - b.T)];
};
const hxInfo = (e: El, Tm: number): Rows => {
  const r: Partial<TwoResult> = e._r || {};
  return [['Heat to the refrigerant', fmtW((r.q || 0) * 1000)], ['Medium temperature', fmtT(Tm)], ['Refrigerant in → out', fmtT(r.Tin) + ' → ' + fmtT(r.Tout)], ['State at the outlet', r.out || '—']];
};
const mediumT = (e: El, c: { Tamb: number }) => (e.Tm == null ? c.Tamb : e.Tm);
TYPES.condenser = {
  only: 'phase',
  name: 'Condenser', n: 2,
  params: [P('UA', 'Heat transfer U·A', 'W/K', 25, { hint: 'Heat per kelvin between the refrigerant and the air or water. Household refrigerator: 10–20 W/K.' }),
    P('Tm', 'Air / water temperature', '°C', null, { type: 'optnum', hint: 'Empty: the temperature of the surroundings.' })].concat(tube),
  desc: 'Heat exchanger that gives heat to air or water of constant temperature: vapour cools down, condenses and is subcooled. One value of U·A for all zones.',
  vol: hxVol, UAends: true,
  two(e, a, b, c) { const Tm = mediumT(e, c), r = hxFlow(e, a, b, c, Tm); r.still = hxStill(e, a, b, Tm); return r; },
  label(e) { return `${fmtNum(e.UA)} W/K`; },
  info(e, pa, pb, Q, c) { return hxInfo(e, mediumT(e, c)); },
};
const MEDIA = { space: { name: 'Cooled compartment (its temperature is calculated)' }, fixed: { name: 'Air / water of constant temperature' } };
export const evaporator: TwoPort & {
  /** temperature of the compartment or medium */ T(e: El, c: { Tamb: number }): number;
} = {
  only: 'phase',
  name: 'Evaporator', n: 2,
  params: [P('UA', 'Heat transfer U·A', 'W/K', 20, { hint: 'Heat per kelvin between the refrigerant and what is cooled. Household refrigerator: 5–15 W/K.' }),
    P('med', 'It cools', '', 'space', { type: 'enum', opts: MEDIA }),
    P('Tm', 'Air / water temperature', '°C', null, { type: 'optnum', hint: 'Empty: the temperature of the surroundings.' }),
    P('T0', 'Compartment: temperature at the start', '°C', null, { type: 'optnum', hint: 'Empty: the temperature of the surroundings.' }),
    P('C', 'Compartment: heat capacity', 'kJ/K', 20, { hint: 'Air, walls and contents: 1 kg of water or food ≈ 4 kJ/K.' }),
    P('UAi', 'Compartment: heat gain through the insulation', 'W/K', 1.5), P('load', 'Compartment: heat load', 'W', 0)].concat(tube),
  state: { T: null },
  desc: 'Heat exchanger that takes heat from a cooled compartment or from air / water: the refrigerant evaporates and is superheated. The compartment has a heat capacity, a heat load and gains heat from the surroundings through its insulation.',
  vol: hxVol, UAends: true,
  reset(e) { e.T = null; },
  T: (e, c) => (e.med === 'fixed' ? mediumT(e, c) : e.T == null ? (e.T0 == null ? c.Tamb : e.T0) : e.T),
  two(e, a, b, c) {
    let r!: TwoResult, Tm = this.T(e, c);
    const run = (T: number) => { r = hxFlow(e, a, b, c, T); r.still = hxStill(e, a, b, T); return r.m * (r.h - a.h) + r.still![0] + r.still![1]; };
    if (e.med === 'fixed') run(Tm); else { Tm = implicitT(Tm, e.C, c.dt, e.load / 1000, e.UAi / 1000, c.Tamb, run); run(Tm); }
    r.T = Tm;
    return r;
  },
  accept(e, r) { if (e.med !== 'fixed') e.T = r.T!; },
  label(e) { return `${fmtNum(e.UA)} W/K`; },
  info(e, pa, pb, Q, c) { const i = hxInfo(e, this.T(e, c)); if (e.med !== 'fixed') i[1][0] = 'Compartment temperature'; return i; },
};
TYPES.evaporator = evaporator;

const txv: TwoPort & {
  /** at the inlet of the compressor in the same circuit, K */ superheat(e: El, sim: SimState, st: NodeState[]): number | null;
  /** opening after dt with the superheat at the end of the step */ next(e: El, f0: number, sh: number | null, dt: number): number;
} = {
  only: 'phase',
  name: 'Expansion valve (thermostatic)', n: 2,
  params: [P('dia', 'Bore when fully open', 'mm', 0.5), P('sh', 'Opens above a superheat of', 'K', 4), P('band', 'Fully open after further', 'K', 6), P('tau', 'Response time of the bulb', 's', 20)],
  state: { f: 0.3 },
  desc: 'Expansion valve that keeps the superheat at the compressor inlet: it opens when the suction vapour is warmer above its boiling point and closes when liquid comes near. The bulb sits at the inlet of the compressor in the same circuit. For a fixed throttle or capillary use a datasheet valve, an orifice or a thin pipe.',
  two(e, a, b, c) { return { m: kvM(kvK(e.dia / 1000 * Math.sqrt(clamp(e.f, 0.001, 1)), 2.04), a, b.p), h: a.h }; },
  superheat(e, sim, st) {
    const g = sim._comp, k = sim.parts.find(x => x.t === 'compressor' && !x._off && g[x._n[0]] === g[e._n[0]]);
    return k ? st[k._n[0]].T - st[k._n[0]].s.T : null;
  },
  next(e, f0, sh, dt) { return sh == null ? f0 : f0 + (clamp((sh - e.sh) / Math.max(e.band, 0.1), 0.02, 1) - f0) * (1 - Math.exp(-dt / Math.max(e.tau, 0.1))); },
  check(e) { return e._sh == null ? 'no compressor in this circuit: the opening stays as it is' : ''; },
  label(e) { return `${fmtNum(e.dia)} mm · ${fmtNum(e.sh)} K`; },
  info(e) { return ([['Opening', Math.round(e.f * 100) + ' %'], ['Superheat at the compressor', e._sh == null ? '—' : fix(e._sh, 1) + ' K']] as Rows).concat(hInfo(e)); },
};
TYPES.txv = txv;
const SEP = { liquid: { name: 'Liquid leaves first (receiver)' }, gas: { name: 'Vapour leaves first (suction accumulator)' }, mix: { name: 'Mixture (no separation)' } };
const receiver: OnePort & {
  vol(e: El): number;
} = {
  only: 'phase',
  name: 'Receiver / filling', n: 1,
  params: [P('V', 'Volume', 'l', 0.3), P('fill', 'Filling of the circuit', 'g', 150, { hint: 'Mass of the substance in the closed circuit, used at Reset. Set it to 0 if another receiver holds the filling.' }),
    P('sep', 'What leaves', '', 'liquid', { type: 'enum', opts: SEP })],
  desc: 'Vessel with the filling of a closed circuit. At Reset the circuit is at the temperature of the surroundings: the lines hold vapour, the rest is liquid in the vessel. As a receiver behind the condenser it lets only liquid pass while there is some.',
  vol: e => e.V / 1000,
  label(e) { return `${fmtNum(e.V)} l · ${fmtNum(e.fill)} g`; },
  info1(e, s) { return [['Liquid level', Math.round((1 - s.vol) * 100) + ' %'], ['State', share(s)], ['Mass in the vessel', fmtNum(s.rho * e.V) + ' g']]; },
};
TYPES.receiver = receiver;

// shared parts
const hInfo = (e: El): Rows => { const r = e._r; return r ? [['In', r.inn || '—'], ['Out', r.out || '—']] : []; };
type TwoModel = NonNullable<PartType['two']>;
type Of = (e: El) => number;
const pipeTwo = (D: Of, L: Of, K: Of, eps: Of): TwoModel => (e, a, b, c) => ({ m: tubeM(c.key, a, b.p, D(e), L(e), K(e), eps(e)), h: a.h });
const kvTwo = (kv: Of): TwoModel => (e, a, b) => ({ m: kvM(kv(e), a, b.p), h: a.h });
pipe.vol = e => Math.PI * (e.dmm / 1000) ** 2 / 4 * e.lm;
pipe.two = pipeTwo(e => e.dmm / 1000, e => e.lm, e => pipe.Kt(e), e => (e.rough == null ? 0.0015 : e.rough) / 1000);
valve.two = (e, a, b, c) => (e.open ? pipeTwo(x => x.dmm / 1000, x => x.lmm / 1000, x => x.K + (x.angle ? 1.5 : 0), () => 1.5e-6)(e, a, b, c) : { m: 0, h: a.h });
orifice.two = kvTwo(e => kvK(e.dia / 1000, 2.7));
needle.two = kvTwo(e => kvK(Math.sqrt(4 * Math.max(e.amax, 0) * clamp(e.open as number, 0, 100) / 100 / Math.PI) / 1000, 2.7));
cvalve.two = kvTwo(e => (e.open ? opening(e) * liqKv(e) : 0));
TYPES.lflow.two = (e, a, b) => ({ m: (a.p - b.p) * a.rho, h: a.h });
const lpumpFlow = (TYPES.lpump as TwoPort).flow!;
TYPES.lpump.two = (e, a, b, c) => { // vapour in the inlet reduces the delivery; works both ways like the liquid model
  const fl = { rho: c.fwd ? a.rho : b.rho }, q = lpumpFlow(e, c.fwd ? a.p : b.p, c.fwd ? b.p : a.p, { fluid: fl } as Ctx) * (1 - (c.fwd ? a : b).vol) ** 2;
  const m = q * 1e-3 * a.rho * (c.fwd ? 1 : -1);
  return { m: Math.max(m, 0), h: a.h + Math.max(b.p - a.p, 0) * 100 / a.rho };
};
TYPES.lpump.check = (e, a, _, b) => (e.on && a.vol > 0.01 ? { text: 'vapour in the pump inlet – cavitation, delivery reduced', fix: 'Raise the suction pressure or keep the liquid colder.' } : curveWarn(e, b.p - a.p, a.rho));
TYPES.lpart.vol = e => Math.PI * (e.dch / 1000) ** 2 / 4 * e.Lch;
TYPES.lpart.two = (e, a, b, c) => {
  const m = tubeM(c.key, a, b.p, e.dch / 1000, e.Lch, e.K, e.eps / 1000, e._hm != null ? (a.h + e._hm) / 2 : a.h), p = (a.p + b.p) / 2;
  let h = a.h; const q = (T: number) => { h = marchPart(c.key, p, a.h, m, e, T); return m * (h - a.h); };
  const T = implicitT(e.T == null ? e.T0! : e.T, e.m * (SOLIDS[e.mat] || SOLIDS.al).c / 1000, c.dt, e.P / 1000, e.hamb / 1000, c.Tamb, q);
  q(T);
  return { m, h, T };
};
TYPES.lpart.accept = (e, r) => { e.T = r.T!; e._UA = e._UAk! * 1000; e._Tin = r.Tin; e._Tout = r.Tout; e._Qh = r.q! * 1000; };
// only one direction of flow
for (const t of ['compressor', 'lpump']) TYPES[t].oneWay = true;

// rows of the info panel for shared parts (their liquid formulas do not hold here)
export function infoTwo(e: El, pa: number, pb: number, sim: SimState): Rows {
  const r: Partial<TwoResult> = e._r || {}, T = TYPES[e.t] as TwoPort, own = T.only === 'phase' ? T.info!(e, pa, pb, e._Q!, sim.ctx) : [];
  const D = e.t === 'pipe' ? e.dmm : e.t === 'lpart' ? e.dch : 0;
  const rows: Rows = e.t === 'lpart' ? [['Part temperature', fmtT(e.T)], ['Heat to the fluid', fmtW((r.q || 0) * 1000)], ['UA', fmtNum(e._UA || 0) + ' W/K']]
    : e.t === 'lpump' ? [['State', e.on ? 'running' : 'off']] : T.toggle === 'open' && e.sw !== false ? [['State', e.open ? 'open' : 'closed']] : [];
  if (!own.length || e.t === 'txv') rows.push(['Δp', fmtBar(Math.abs(pa - pb))]);
  if (!own.length) rows.push(...hInfo(e));
  if (D && r.rho) rows.push(['Velocity', fix(r.m! / r.rho / (Math.PI * (D / 1000) ** 2 / 4), 2) + ' m/s (inlet)']);
  return rows.concat(own);
}

// Results of the refrigeration parts: [label, value, unit] for the steady state and the report
export function results(e: El, sim: SimState): [label: string, value: number | string, unit: string][] {
  const r = e._r;
  if (!r) return [];
  if (e.t === 'compressor') return [['power', r.w! * 1000, 'W'], ...copRows(sim, e).filter(x => /COP/.test(x[0])).map((x): [string, string, string] => ['COP of the circuit', x[1], ''])];
  if (e.t === 'condenser') return [['heat given off', -r.q! * 1000, 'W']];
  if (e.t === 'evaporator') return [['cooling power', r.q! * 1000, 'W']];
  return [];
}

// ---- State of a node -------------------------------------------------------------------------------------
function mk(key: string, p: number, h: number): NodeState {
  const s = statePh(key, p, h) as NodeState;
  s.p = p; s.h = h; s.vol = s.phase === 'mix' ? s.x * s.rho / s.s.rv : s.x; // vapour share by volume
  return s;
}
// what leaves a node: a receiver gives liquid, an accumulator vapour, as long as there is some
function outState(key: string, s: NodeState, sep: Separation | null): NodeState {
  if (!sep || sep === 'mix' || s.phase !== 'mix') return s;
  const w = clamp((sep === 'liquid' ? 1 - s.vol : s.vol) / 0.02, 0, 1);
  return mk(key, s.p, s.h + w * ((sep === 'liquid' ? s.s.hl : s.s.hv) - s.h));
}
function evalEl(e: El, sa: NodeState, sb: NodeState, oa: NodeState, ob: NodeState, c: TwoCtx) { // flow from a to b, positive or negative; returns m, enthalpy at both ends, heat of still ends
  const T = TYPES[e.t], fwd = T.oneWay || sa.p >= sb.p;
  c.fwd = fwd;
  const r = fwd ? T.two!(e, oa, sb, c) : T.two!(e, ob, sa, c), up = fwd ? oa : ob;
  return { m: fwd ? r.m : -r.m, ha: fwd ? up.h : r.h, hb: fwd ? r.h : up.h, qa: r.still ? r.still[fwd ? 0 : 1] : 0, qb: r.still ? r.still[fwd ? 1 : 0] : 0, r, up };
}

// ---- Network ----------------------------------------------------------------------------------------------
const calc = (e: El) => !e._off && TYPES[e.t].two && e._n && e._n.length === 2 && e._n[0] !== e._n[1];
// mode: 'fresh' (Reset), 'edit' (the circuit was changed: closed circuits with other volumes or filling are filled again), 'keep'
export function init(sim: SimState, mode: 'fresh' | 'edit' | 'keep') {
  const { nodes } = sim.net, n = nodes.length, key = sim.sub, d = SUBSTANCES[key].d!, ph = d.ph!;
  sim._comp = nodes.map((_, i) => i);
  const find = (i: number) => { while (sim._comp[i] !== i) i = sim._comp[i]; return i; };
  for (const e of sim.parts) if (calc(e)) sim._comp[find(e._n[0])] = find(e._n[1]);
  sim._comp = nodes.map((_, i) => find(i));
  for (const x of nodes) { x.Vm = 2e-6; x.sep = null; }
  for (const e of sim.parts) if (!e._off && TYPES[e.t].vol && e._n) for (const i of e._n) nodes[i].Vm += TYPES[e.t].vol!(e) / e._n.length;
  for (const e of sim.parts) if (e.t === 'receiver' && !e._off) nodes[e._n[0]].sep = e.sep;
  // shell of the compressor: it sucks vapour, liquid stays behind and evaporates
  for (const e of sim.parts) if (e.t === 'compressor' && !e._off) { const x = nodes[e._n[0]]; x.Vm += SHELL * e.disp * 1e-6; if (!x.sep) x.sep = 'gas'; }
  for (const x of nodes) if (x.fixed != null) x.h = hPT(key, Math.max(x.fixed + PA, ph.p0), Math.max(x.fixedT!, d.Tt)); // no ice
  const sigs = new Set<string>();
  for (let g = 0; g < n; g++) {
    const ids = nodes.map((_, i) => i).filter(i => sim._comp[i] === g), src = ids.filter(i => nodes[i].fixed != null), open = ids.filter(i => nodes[i].fixed == null);
    const rec = sim.parts.filter(e => e.t === 'receiver' && !e._off && sim._comp[e._n[0]] === g), Vt = open.reduce((a, i) => a + nodes[i].Vm, 0);
    const sig = src.length || !open.length ? '' : [ids.length, Vt.toExponential(6), rec.map(e => e.fill).join()].join('|');
    sigs.add(sig);
    if (mode === 'keep' || (mode === 'edit' && (!sig || (sim._sigs && sim._sigs.has(sig))))) {
      for (const i of open) if (nodes[i].h == null) nodes[i].h = hPT(key, nodes[i].p + PA, nodes[i].T);
      continue;
    }
    if (src.length) {
      const p = src.reduce((a, i) => a + nodes[i].fixed!, 0) / src.length, s = nodes[src.reduce((a, i) => (nodes[i].fixed! > nodes[a].fixed! ? i : a))];
      for (const i of open) { nodes[i].p = p; nodes[i].h = s.h; }
      continue;
    }
    // closed circuit: saturated at the temperature of the surroundings, the filling not needed as vapour in the lines is in the receiver
    const T = clamp(sim.Tamb, d.Tt + 0.01, ph.T[ph.T.length - 1]), p = psat(key, T), s = satPh(key, p), hOf = (r: number) => s.hl + (s.hv - s.hl) * clamp((1 / clamp(r, s.rv, s.rl) - 1 / s.rl) / (1 / s.rv - 1 / s.rl), 0, 1);
    const M = rec.length ? rec.reduce((a, e) => a + Math.max(e.fill, 0), 0) / 1000 : 0.25 * Vt * s.rl;
    const rn = [...new Set(rec.map(e => e._n[0]))], Vr = rn.reduce((a, i) => a + nodes[i].Vm, 0), rr = Vr ? (M - s.rv * (Vt - Vr)) / Vr : 0;
    if (M < s.rv * Vt || sim.Tamb > T) { // everything is vapour: little filling, or above the critical temperature
      let lo = ph.p0, hi = Math.min(p, ph.p1);
      for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (statePh(key, m, hPT(key, m, sim.Tamb)).rho * Vt < M) lo = m; else hi = m; }
      for (const i of open) { nodes[i].p = lo - PA; nodes[i].h = hPT(key, lo, sim.Tamb); }
      continue;
    }
    for (const i of open) { nodes[i].p = p - PA; nodes[i].h = hOf(rr > 0 && rr < 0.95 * s.rl ? (rn.includes(i) ? rr : s.rv) : M / Vt); }
  }
  store(sim, nodes.map(x => mk(key, x.p + PA, x.h!)));
  sim._sigs = sigs; sim._groups = null;
  evaluate(sim, 0);
}
function store(sim: SimState, st: NodeState[]) {
  sim._st = st;
  sim.net.nodes.forEach((x, i) => { x.p = st[i].p - PA; x.h = st[i].h; x.T = st[i].T; x.x = st[i].x; });
}
const ctxOf = (sim: SimState, dt: number): TwoCtx => ({ key: sim.sub, Tamb: sim.Tamb, dt, fwd: true });
export function evaluate(sim: SimState, dt: number, only?: El[]) {
  const key = sim.sub, st = sim._st, nodes = sim.net.nodes, out = st.map((s, i) => outState(key, s, nodes[i].sep)), c = ctxOf(sim, dt);
  for (const e of only || sim.parts) {
    if (!calc(e)) { e._Q = 0; e._m = 0; e._r = null; continue; }
    const [a, b] = e._n, r = evalEl(e, st[a], st[b], out[a], out[b], c), x = r.r, m = x.m;
    const o = mk(key, r.m >= 0 ? st[b].p : st[a].p, x.h);
    e._m = r.m; e._Q = r.m / r.up.rho * 1000; // l/s in the state of the inlet
    e._r = Object.assign(x, { q: m * (x.h - r.up.h) + r.qa + r.qb, w: m * (x.h - r.up.h), Tin: r.up.T, hin: r.up.h, Tout: o.T, rho: r.up.rho, inn: `${fmtT(r.up.T)}, ${share(r.up)}`, out: `${fmtT(o.T)}, ${share(o)}` });
  }
}
// one implicit step; returns the new states or null
function solve(sim: SimState, G: Group, s0: NodeState[], dt: number, guess?: NodeState[]): NodeState[] | null {
  const nodes = sim.net.nodes, key = sim.sub, c = ctxOf(sim, dt), { els, ix } = G;
  const pos = new Map(ix.map((i, k): [number, number] => [i, 2 * k])), N = 2 * ix.length;
  if (!N) return s0;
  const vary = (s: NodeState, i: number, dp: number, dh: number) => { const x = mk(key, s.p + dp, s.h + dh); return [x, outState(key, x, nodes[i].sep)]; };
  const hr = s0.map(s => s.h); // energies relative to the old enthalpy: well scaled
  const sto = (i: number, s: NodeState) => { const V = nodes[i].Vm / dt; return [V * (s.rho - s0[i].rho), V * (s.rho * (s.h - hr[i]) - s.p * 100 + s0[i].p * 100)]; };
  const residual = (st: NodeState[], out: NodeState[], J: Float64Array[] | null) => {
    const R = new Float64Array(N);
    for (const i of ix) {
      const k = pos.get(i)!, r = sto(i, st[i]); R[k] = r[0]; R[k + 1] = r[1];
      if (J) {
        const dp = st[i].p * 1e-8, dh = 1e-4, a = sto(i, vary(st[i], i, dp, 0)[0]), b = sto(i, vary(st[i], i, 0, dh)[0]);
        for (const j of [0, 1]) { J[k + j][k] += (a[j] - r[j]) / dp; J[k + j][k + 1] += (b[j] - r[j]) / dh; }
      }
    }
    for (const e of els) {
      const [a, b] = e._n, ka = pos.get(a), kb = pos.get(b);
      const f = (sa: NodeState, oa: NodeState, sb: NodeState, ob: NodeState) => { const r = evalEl(e, sa, sb, oa, ob, c); return [r.m, r.m * (r.ha - hr[a]) - r.qa, -r.m, -r.m * (r.hb - hr[b]) - r.qb]; };
      const add = (g: number[]) => {
        if (ka != null) { R[ka] += g[0]; R[ka + 1] += g[1]; }
        if (kb != null) { R[kb] += g[2]; R[kb + 1] += g[3]; }
      };
      const addJ = (J: Float64Array[], g: number[], w: number, col: number) => {
        if (ka != null) { J[ka][col] += g[0] / w; J[ka + 1][col] += g[1] / w; }
        if (kb != null) { J[kb][col] += g[2] / w; J[kb + 1][col] += g[3] / w; }
      };
      const r0 = f(st[a], out[a], st[b], out[b]);
      add(r0);
      if (!J) continue;
      const down = r0[0] > 0 ? b : r0[0] < 0 ? a : -1; // the enthalpy downstream has no influence on the part, except on the ends of a heat exchanger
      for (const [i, k, first] of [[a, ka, true], [b, kb, false]] as const) if (k != null) for (const j of [0, 1]) {
        if (j && i === down && !TYPES[e.t].UAends) continue;
        const w = j ? 1e-4 : st[i].p * 1e-8, [s, o] = vary(st[i], i, j ? 0 : w, j ? w : 0);
        const r = first ? f(s, o, st[b], out[b]) : f(st[a], out[a], s, o);
        addJ(J, r.map((x, q) => x - r0[q]), w, k + j);
      }
    }
    return R;
  };
  const norm = (R: Float64Array) => { let s = 0; for (let k = 0; k < N; k += 2) s += R[k] * R[k] * 4e4 + R[k + 1] * R[k + 1]; return Math.sqrt(s); };
  const q = SUBSTANCES[key].d!.ph!;
  let st = guess || s0, out = st.map((s, i) => outState(key, s, nodes[i].sep));
  for (let it = 0; it < 16; it++) {
    if (phCount.n > sim._limit) return null;
    const J = Array.from({ length: N }, () => new Float64Array(N)), R = residual(st, out, J), r0 = norm(R);
    if (!isFinite(r0)) return null;
    for (let k = 0; k < N; k++) { for (let l = 0; l < N; l += 2) J[k][l] *= st[ix[l / 2]].p; } // unknown: relative change of p
    const d = solveLinear(J, Float64Array.from(R, x => -x));
    let big = 1;
    for (let k = 0; k < N; k += 2) big = Math.max(big, Math.abs(d[k]) / 0.5, Math.abs(d[k + 1]) / 100);
    if (!isFinite(big)) return null;
    const small = d.reduce((m, x, k) => Math.max(m, k % 2 ? Math.abs(x) / 100 : Math.abs(x)), 0) < 1e-6;
    let lam = 1 / big, best: [NodeState[], NodeState[]] | null = null, bn = Infinity;
    for (let t = 0; t < 7; t++, lam /= 2) {
      const s1 = st.slice();
      for (const i of ix) { const k = pos.get(i)!; s1[i] = mk(key, clamp(st[i].p * (1 + lam * d[k]), q.p0 * 0.01, q.p1 * 5), st[i].h + lam * d[k + 1]); }
      const o1 = s1.map((s, i) => outState(key, s, nodes[i].sep)), r1 = norm(residual(s1, o1, null));
      if (r1 < bn) { bn = r1; best = [s1, o1]; }
      if (small || r1 < r0 * (1 - 0.1 * lam)) break;
    }
    if (!best) return null;
    [st, out] = best;
    if (small || bn < 1e-9) return st;
  }
  return null;
}
// step with the openings of the expansion valves solved together with the circuit (secant per valve)
function solveValves(sim: SimState, G: Group, dt: number) {
  const X = G.els.filter(e => e.t === 'txv'), f0 = X.map(e => e.f), T = txv;
  let s = solve(sim, G, sim._st, dt);
  if (!s) return null;
  const B = X.map((e): { lo: number; hi: number; sl: number; f?: number; g?: number } => ({ lo: 0.02, hi: 1, sl: e._sl || -2 })); // the wanted minus the assumed opening falls with the opening: bracket + secant
  for (let k = 0; k < 14 && X.length; k++) {
    let done = true;
    X.forEach((e, i) => {
      const b = B[i], g = T.next(e, f0[i], T.superheat(e, sim, s!), dt) - e.f;
      if (Math.abs(g) < 3e-4) return;
      if (b.g != null && Math.abs(e.f - b.f!) > 1e-9) { const sl = (g - b.g) / (e.f - b.f!); if (sl < -0.5) e._sl = b.sl = sl; }
      b.f = e.f; b.g = g;
      if (g > 0) b.lo = Math.max(b.lo, e.f); else b.hi = Math.min(b.hi, e.f);
      if (b.hi - b.lo < 1e-4) return;
      let f = e.f - g / b.sl;
      if (!(f > b.lo && f < b.hi)) f = k < 2 && (f <= 0.02 || f >= 1) ? clamp(f, 0.02, 1) : (b.lo + b.hi) / 2;
      e.f = f; done = false;
    });
    if (done) break;
    s = solve(sim, G, sim._st, dt, s);
    if (!s) { X.forEach((e, i) => { e.f = f0[i]; }); return null; }
  }
  X.forEach(e => { e._sh = T.superheat(e, sim, s); });
  return s;
}
function advance(sim: SimState, G: Group, dt: number) {
  const s = solveValves(sim, G, dt);
  if (!s) return false;
  store(sim, s);
  evaluate(sim, dt, G.els);
  for (const e of G.els) {
    const T = TYPES[e.t];
    e._hm = e._r!.h;
    if (T.accept) T.accept(e, e._r!, dt, sim);
  }
  return true;
}
// One step of each connected circuit, divided where the equations cannot be solved at once. The work per step is
// limited, so that a circuit without a solution (reported as a warning) does not block the page; the limit shrinks
// while that goes on.
const WORK = 4e5; // looked-up states, 0.1–0.3 s
export function step(sim: SimState, dt: number) {
  if (!sim._groups) sim._groups = groups(sim);
  for (const G of sim._groups) {
    sim._limit = phCount.n + WORK / G.hard; G.stuck = false;
    let left = dt, h = Math.min(dt, G.h || dt);
    while (left > dt * 1e-9) {
      h = Math.min(h, left);
      if (advance(sim, G, h)) { left -= h; G.h = h *= 2; continue; }
      G.h = h = Math.max(h / 4, 1e-7);
      if (phCount.n > sim._limit || h <= 1e-7) { G.stuck = true; break; } // keep the state reached
    }
    G.hard = G.stuck ? Math.min(G.hard * 2, 8) : 1;
  }
}
// connected circuits that change: their parts and free nodes
function groups(sim: SimState) {
  const m = new Map<number, Group>(), g = sim._comp, nodes = sim.net.nodes;
  for (const e of sim.parts) if (calc(e)) { const k = g[e._n[0]]; if (!m.has(k)) m.set(k, { els: [], ix: nodes.map((_, i) => i).filter(i => g[i] === k && nodes[i].fixed == null), h: 0, hard: 1 }); m.get(k)!.els.push(e); }
  return [...m.values()];
}
export function check(sim: SimState) {
  const d = SUBSTANCES[sim.sub].d!, ph = d.ph!, stuck = new Set((sim._groups || []).flatMap(g => (g.stuck ? g.els : [])));
  for (const e of sim.parts) {
    if (e._off || !e._n || e.t === 'wire') continue;
    const T = TYPES[e.t], w: WarningLike[] = [], st = e._n.map(i => sim._st[i]);
    if (T.check) w.push(T.check(e, st[0], sim, st[1]));
    if (st.some(s => s.p > ph.p1)) w.push({ text: `close to the critical pressure (${fmtNum(d.pc)} bar) – not calculated above`, state: 'limit', fix: 'Reduce the filling, improve the condenser (U·A, cooler air) or use a smaller compressor.' });
    if (st.some(s => s.p < ph.p0)) w.push({ text: `at the triple point (${fmtNum(d.Tt)} °C) – ice is not calculated`, state: 'limit', fix: 'Raise the pressure or the temperature at this point.' });
    if (e.t === 'lpart' && e.cool === 'sheet') w.push('the datasheet values hold for a liquid only; evaporation is calculated with the size of the channel');
    if (e.t === 'pipe' && e.dz) w.push('the height difference is not counted while evaporation is calculated');
    if (e.t === 'receiver' && 1 - st[0].vol > 0.95) w.push('vessel full – less filling or a larger volume');
    if (stuck.has(e)) w.push(NOT_SOLVED);
    setWarn(e, ...w);
  }
}
export const charge = (sim: SimState) => sim.net.nodes.reduce((a, x, i) => a + (x.fixed == null ? x.Vm * sim._st[i].rho : 0), 0); // kg
