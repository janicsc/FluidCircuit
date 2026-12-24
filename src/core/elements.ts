/* Part types for gases, and the parts that work with gases and liquids (their liquid models: liquid.ts). */
import { setWarn } from './warnings.ts';
import { PATM, clamp, fmtBar, fmtBarG, fmtC, fmtGasDp, fmtNum, fmtP, fmtQ, fmtTime, pressUnit, timerText } from './format.ts';
import { GASES, T0, colebrook, flowRegime, gasTube, gasTubeFwd, isoQ, kvQ, orificeC, slm, tubeC, type TubeFlow } from './gas-flow.ts';
import { curveS } from './curves.ts';
import type { Bend, BendSum, Ctx, El, Gas, OnePort, Option, Param, PartType, Rows, TwoPort } from './types.ts';

// Outgassing rates after 1 h (Table X), mbar·l/(s·cm²), and decay exponent.
export const MATERIALS: Record<string, Option & { q1h: number; a: number }> = {
  ss: { name: 'Stainless steel', q1h: 9e-8, a: 0.9 },
  al: { name: 'Aluminium', q1h: 6e-9, a: 1.0 },
  cu: { name: 'Copper', q1h: 2e-8, a: 0.9 },
  ag: { name: 'Silver', q1h: 1.1e-8, a: 1.0 },
  fkm: { name: 'FKM (Viton)', q1h: 4e-7, a: 0.5 },
  nbr: { name: 'NBR (Perbunan)', q1h: 3e-6, a: 0.5 },
  acryl: { name: 'Acrylic glass', q1h: 1.2e-6, a: 0.5 },
  baked: { name: 'Stainless, baked', q1h: 1e-12, a: 0 },
  none: { name: 'None (ideal)', q1h: 0, a: 0 },
};

// ---- Element types ----------------------------------------------------
// only: 'gas' | 'liquid' (or a function of the element) for parts that work with one state only;
// liq: {flow, info} = liquid model of a part that works with both (see liquid.ts).
// Parameters marked press are stored in mbar absolute and shown in the unit of the present state.
// n: number of terminals (1 or 2). Two-terminal: flow(e,pa,pb,ctx) = Q a→b.
// One-terminal: flow(e,p,ctx) = Q out of the node into the element.
export const P = (k: keyof El, label: string, unit: string, def: Param['def'], extra?: Partial<Param>): Param => Object.assign({ k, label, unit, def }, extra || {});
const gasF = (ctx: Ctx, map: Record<string, number>) => (map[ctx.gasKey] != null ? map[ctx.gasKey] : 1);

export const TYPES: Record<string, PartType> = {};

TYPES.wire = {
  name: 'Ideal connection', n: 2, key: 'w', params: [],
  desc: 'Zero-resistance connection; both ends are the same node.',
};

// Bends of a pipe: "2x90R60;1x45R30" = two of 90° and one of 45° with 60 and 30 mm radius of the centre line.
// Returns null if the text is not a list of bends.
export function parseBends(str: string | undefined): Bend[] | null {
  const s = String(str || '').trim();
  if (!s) return [];
  const out: Bend[] = [];
  for (const x of s.split(';')) {
    const m = /^(\d{1,3})x(\d+(?:\.\d+)?)R(\d+(?:\.\d+)?(?:e[-+]?\d+)?)$/.exec(x.trim());
    const b = m && { n: +m[1], a: +m[2], r: +m[3] };
    if (!b || b.n < 1 || !(b.a > 0 && b.a <= 180) || !(b.r > 0 && b.r <= 1e6)) return null;
    out.push(b);
  }
  return out;
}
/* Loss coefficient of a smooth round bend, Rennels & Hudson, Pipe Flow (2012): r/d ≥ 0.5, angle a ≤ 180°. Their first
 * term, the wall friction f·α·r/d, is left out: the length of the pipe includes the bends. f: Darcy friction factor. */
export function bendK(a: number, rd: number, f: number) {
  const al = a * Math.PI / 180, s = Math.sin(al / 2);
  return (0.1 + 2.4 * f) * s + 6.6 * f * (Math.sqrt(s) + s) / Math.max(rd, 0.5) ** (4 * al / Math.PI);
}
// all bends of a pipe; f at Re = 10⁵, because K is handed to the flow models as a constant
export function bendsOf(e: El): BendSum {
  const key = [e.bends, e.dmm, e.rough].join('|');
  if (e._b && e._bKey === key) return e._b;
  const sum: BendSum = { a: 0, K: 0, l: 0 }, list = parseBends(e.bends) || [];
  const f = list.length ? colebrook(1e5, (e.rough == null ? 0.0015 : e.rough) / e.dmm) : 0;
  for (const b of list) { sum.a += b.n * b.a; sum.K += b.n * bendK(b.a, b.r / e.dmm, f); sum.l += b.n * b.a * Math.PI / 180 * b.r / 1000; }
  e._bKey = key;
  return e._b = sum;
}

export const pipe: TwoPort & {
  /** loss coefficient incl. ends */ Kt(e: El): number;
  calc(e: El, pa: number, pb: number, ctx: Ctx): TubeFlow;
} = {
  name: 'Pipe / hose', n: 2, key: 'p',
  params: [P('dmm', 'Inner diameter', 'mm', 40), P('lm', 'Length (centre line, with bends)', 'm', 1), P('dz', 'Height of the end above the start', 'm', undefined, { type: 'optnum', hint: 'The start (p₁) is where the line was drawn from. Negative if the pipe leads down. Empty: level.' }), P('bends', 'Bends', '', undefined, { type: 'bends' }),
    P('K', 'Extra loss coefficient K', '', 0), P('ends', 'Include entry + exit loss (0.5 + 1)', '', true, { type: 'bool' }),
    P('bend', 'Additional bend angle, high vacuum only', '°', 0, { hint: 'From before pipes had a list of bends. Set it to 0 once the bends are in the list; a K entered for them as well.' }), P('rough', 'Wall roughness', 'mm', 0.0015)],
  desc: 'Round tube from 10⁻⁶ mbar to several bar. Molecular/transition: Clausing transmission probability with the Knudsen factor of eq. 1.26. Viscous: compressible isothermal flow p₁² − p₂² = G²RT(f·L/D + K + 2 ln p₁/p₂) with Colebrook friction (roughness) and choking. Roughness: PE/PA/PTFE/PU hose ≈ 0.0015 mm, drawn stainless tube ≈ 0.0015–0.015 mm, corrugated bellows hose: add K ≈ 0.5–1 per metre (or more). Bends: loss coefficient from radius, bore and angle (Rennels & Hudson 2012) in viscous flow and for liquids, 1.33·d per 180° of additional length in molecular flow (1.32).',
  Kt(e) { return (e.K || 0) + (e.ends ? 1.5 : 0) + bendsOf(e).K; },
  migrate(e) { if (e.d != null && e.dmm == null) { e.dmm = e.d * 10; if (e.l != null) e.lm = e.l / 100; delete e.d; delete e.l; } },
  calc(e, pa, pb, ctx) { return gasTube(e.dmm / 10, e.lm * 100, this.Kt(e), pa, pb, ctx.gas, (e.bend || 0) + bendsOf(e).a, e.rough == null ? 0.0015 : e.rough); },
  flow(e, pa, pb, ctx) { return this.calc(e, pa, pb, ctx).Q; },
  volume(e) { const v = Math.PI * e.dmm * e.dmm / 4 * e.lm / 1000; return [v / 2, v / 2]; },
  label(e, liq) { return `⌀${fmtNum(e.dmm)} mm × ${fmtNum(e.lm)} m` + (liq && e.dz ? `, ${e.dz > 0 ? '↑' : '↓'} ${fmtNum(Math.abs(e.dz))} m` : ''); },
  info(e, pa, pb, Q, ctx) { return tubeInfo(this.calc(e, pa, pb, ctx), pa, pb, ctx); },
};
TYPES.pipe = pipe;
function tubeInfo(r: TubeFlow, pa: number, pb: number, ctx: Ctx): Rows {
  const dp = Math.abs(pa - pb);
  return [['Regime', r.regime], ['Conductance Q/Δp', fmtC(dp > 0 ? Math.abs(r.Q) / dp : 0)],
    ['Gas velocity', fmtNum(Math.abs(r.v) < 1e-6 ? 0 : r.v) + ' m/s'], ['Reynolds', fmtNum(r.Re)], ['Flow', fmtNum(slm(r.Q, ctx)) + ' sl/min']];
}

export const valve: TwoPort & {
  calc(e: El, pa: number, pb: number, ctx: Ctx): TubeFlow;
} = {
  name: 'Valve', n: 2, key: 'v', toggle: 'open',
  params: [P('dmm', 'Nominal bore', 'mm', 40), P('lmm', 'Body length', 'mm', 80),
    P('K', 'Loss coefficient K (open)', '', 0.5), P('angle', 'Angle valve (+90° elbow, K + 1.5)', '', false, { type: 'bool' }),
    P('open', 'Open', '', true, { type: 'bool' })],
  desc: 'Gate/angle valve. Open: a short tube of its bore with loss coefficient K, valid in all flow regimes. Click to open/close. For a valve with a datasheet value choose C and b, Kv or Cv under “Flow data”.',
  migrate(e) { if (e.d != null && e.dmm == null) { e.dmm = e.d * 10; if (e.l != null) e.lmm = e.l * 10; delete e.d; delete e.l; } },
  calc(e, pa, pb, ctx) { return gasTube(e.dmm / 10, e.lmm / 10, e.K + (e.angle ? 1.5 : 0), pa, pb, ctx.gas, e.angle ? 90 : 0); },
  flow(e, pa, pb, ctx) { return e.open ? this.calc(e, pa, pb, ctx).Q : 0; },
  volume(e) { const v = Math.PI * e.dmm * e.dmm / 4 * e.lmm / 1e6; return [v / 2, v / 2]; },
  label(e) { return (e.open ? 'open' : 'closed') + ` DN${Math.round(e.dmm)}`; },
  info(e, pa, pb, Q, ctx) { return ([['State', e.open ? 'open' : 'closed']] as Rows).concat(e.open ? tubeInfo(this.calc(e, pa, pb, ctx), pa, pb, ctx) : []); },
};
TYPES.valve = valve;

export const SPECS: Record<string, Option> = {
  iso: { name: 'ISO 6358: C, b', desc: 'Sonic conductance C and critical pressure ratio b from the datasheet (most accurate for gases).' },
  kv: { name: 'Kv (m³/h)', desc: 'Flow coefficient Kv from the datasheet (VDI/VDE 2173 gas formulas).' },
  cv: { name: 'Cv (US gal/min)', desc: 'Flow coefficient Cv from the datasheet (converted to Kv = 0.865·Cv).' },
  dp: { name: 'Pressure drop at a flow', desc: 'One point from the datasheet, as usual for filters, coolers, dryers and silencers: this pressure drop at this flow (air, standard litres). Other flows follow with the square root of the pressure drop.' },
  K: { name: 'Loss coefficient K', desc: 'Pressure loss K·ρv²/2 at the bore d, from a handbook. Typical K: 90° elbow 0.9, tee branch 1.8, sharp entry 0.5, exit 1.' },
  dia: { name: 'Smallest diameter (no datasheet)', desc: 'No flow data available: enter the narrowest diameter of the flow path (from a drawing, the CAD model or measured). The flow is estimated from that area, the inlet edge and the shape below. Expect about ±10–15 % (worse below 1 mm, where bore tolerances matter); prefer C, b from a datasheet when one exists.' },
};
// Estimate from the smallest diameter (spec 'dia'): discharge coefficient of the narrowest bore × shape factor.
// Inlet: Cd of choked flow through short sharp-edged tubes 0.84–0.86 (Kayser & Shambaugh 1991, Deckker & Chang 1965,
// reproduced by CFD, see validation/step-cb). Rounded: the push-in fitting case, where the tube bore is the narrowest
// point (SMC KQ2H06 with 4 mm tube: catalogue effective area 13.1 mm² vs. 12.6 mm² bore area).
const INLETS: Record<string, Option & { cd: number }> = {
  round: { name: 'Rounded / smooth (Cd 1.0)', cd: 1.0, desc: 'The flow reaches the narrowest point without a sharp edge, e.g. push-in fittings and couplings where the tube bore is the narrowest point, nozzles, chamfered bores. Flow = ideal nozzle of that diameter.' },
  sharp: { name: 'Sharp-edged bore (Cd 0.85)', cd: 0.85, desc: 'The narrowest point is a drilled hole or orifice with a sharp inlet edge, e.g. a restrictor, the seat bore of a valve, a jet. The jet contracts behind the edge, so about 15 % less flow than an ideal nozzle (measured 0.84–0.86).' },
};
const SHAPES: Record<string, Option & { f: number }> = {
  straight: { name: 'Straight through', f: 1.0, desc: 'Inlet and outlet in line (straight fitting, coupling, in-line valve).' },
  elbow: { name: '90° elbow (× 0.85)', f: 0.85, desc: 'The flow turns 90° inside the part (elbow fitting, angled port). Costs about 15 %: SMC KQ2 catalogue, elbow vs. straight of the same size: −13 % (6 mm), −17 % (8 mm), −15 % (10 mm). Two elbows in series: model them as two parts.' },
};
const diaCd = (e: El) => (INLETS[e.inlet] || INLETS.round).cd * (SHAPES[e.shape] || SHAPES.straight).f;
export const opening = (e: El) => (e.sw === false || e.pos == null ? 1 : clamp(e.pos, 0, 100) / 100);
/** Kv for gases of a part known by its pressure drop dpn (mbar) at a flow qdp (l/min of air at 20 °C, 1013 mbar) */
const dpKv = (e: El) => { const p1 = e.pdp || 7013; return (e.qdp || 0) * 1013 / 60 / kvQ(1, p1, Math.max(p1 - (e.dpn || 0), 0), GASES.air); };
export const cvalve: TwoPort & {
  /** viscous throughput, p1 ≥ p2 */ viscous(e: El, p1: number, p2: number, gas: Gas): number;
  /** equivalent area cm² */ Aeq(e: El): number;
  fwd(e: El, p1: number, p2: number, gas: Gas): number;
} = {
  name: 'Valve / fitting', n: 2, key: 'x', toggle: 'open',
  params: [P('spec', 'Flow data', '', 'iso', { type: 'enum', opts: SPECS }),
    P('C', 'Sonic conductance C', 'dm³/(s·bar)', 0.5), P('b', 'Critical pressure ratio b', '', 0.3),
    P('Kv', 'Flow coefficient Kv', 'm³/h', 0.1), P('Cv', 'Flow coefficient Cv', 'US gpm', 0.12), P('K', 'Loss coefficient K', '', 0.9), P('d', 'Bore d (for K)', 'mm', 8), P('deq', 'Smallest diameter', 'mm', 2, { hint: 'Narrowest diameter anywhere in the flow path, in mm.' }),
    P('dpn', 'Pressure drop from the datasheet', 'mbar', undefined, { type: 'optnum', need: true, hint: 'Other units can be typed, e.g. “0.2 bar” or “50 Pa”.' }), P('qdp', 'at this flow', 'l/min', undefined, { type: 'optnum', need: true }), P('pdp', 'and this inlet pressure', 'mbar', undefined, { type: 'optnum', need: true, press: true }),
    P('inlet', 'Edge at the smallest diameter', '', 'round', { type: 'enum', opts: INLETS }),
    P('shape', 'Flow path', '', 'straight', { type: 'enum', opts: SHAPES }),
    P('pos', 'Opening (linear characteristic)', '%', 100), P('open', 'Open', '', true, { type: 'bool' }), P('sw', 'Can be switched (valve)', '', true, { type: 'bool' })],
  desc: 'Valve, push-in fitting, quick coupling, filter… entered with its datasheet flow value, for gases and liquids. Liquid: Δp = ρ/1000·(Q/Kv)² (Q in m³/h, Δp in bar); if only C, b is known, the Kv for liquid is estimated from it. Gas: ISO 6358: q = C·p₁·√(1−((p₂/p₁−b)/(1−b))²), choked below b. Kv/Cv: VDI/VDE 2173 gas formulas. Without a datasheet: the smallest diameter of the flow path, estimated as a nozzle of that area × Cd (rounded 1.0, sharp-edged 0.85) × shape (straight 1.0, 90° elbow 0.85), choked below p₂/p₁ ≈ 0.53 (C ≈ 0.2·Cd·shape·A[mm²] dm³/(s·bar), b ≈ 0.5). At low pressure it acts as an aperture of the equivalent area (11.6·A l/s).',
  viscous(e, p1, p2, gas) {
    switch (e.spec) {
      case 'dp': return kvQ(dpKv(e), p1, p2, gas);
      case 'kv': return kvQ(e.Kv, p1, p2, gas);
      case 'cv': return kvQ(0.865 * e.Cv, p1, p2, gas);
      case 'K': return gasTubeFwd(e.d / 10, e.d / 10, e.K, p1, p2, gas, 0, 0).Q;
      case 'dia': { const d = e.deq / 10; return orificeC(Math.PI * d * d / 4, d, p1, p2, gas, { fu: true, cd: diaCd(e) }) * (p1 - p2); }
      default: return isoQ(e.C, clamp(e.b, 0, 0.95), p1, p2, gas);
    }
  },
  Aeq(e) { return this.viscous(e, 1000, 0, GASES.air) / (20 * 1000); }, // cm², from choked flow
  fwd(e, p1, p2, gas) {
    if (e.spec === 'K') return this.viscous(e, p1, p2, gas); // tube model, valid in all regimes
    const A = this.Aeq(e), d = Math.sqrt(4 * A / Math.PI), pm = (p1 + p2) / 2;
    const w = d * pm / (d * pm + 0.08);
    return (1 - w) * 11.6 * A * gas.mol * (p1 - p2) + w * this.viscous(e, p1, p2, gas);
  },
  flow(e, pa, pb, ctx) {
    if (!e.open) return 0;
    const f = opening(e);
    return pa >= pb ? f * this.fwd(e, pa, pb, ctx.gas) : -f * this.fwd(e, pb, pa, ctx.gas);
  },
  label(e, liq) {
    const v = e.spec === 'dp' ? `${liq ? fmtBar((e.dpn || 0) / 1000) : fmtGasDp(e.dpn || 0)} at ${!liq && pressUnit() === 'Pa(g)' ? fmtNum((e.qdp || 0) * 0.06) + ' m³/h' : fmtNum(e.qdp || 0) + ' l/min'}` : e.spec === 'kv' ? `Kv ${fmtNum(e.Kv)}` : e.spec === 'K' ? `K ${fmtNum(e.K)} ⌀${fmtNum(e.d)}` : e.spec === 'cv' ? `Cv ${fmtNum(e.Cv)}` : e.spec === 'dia' ? `⌀${fmtNum(e.deq)} mm${e.inlet === 'sharp' ? ' sharp' : ''}${e.shape === 'elbow' ? ' 90°' : ''}` : `C ${fmtNum(e.C)} b ${fmtNum(e.b)}`;
    return (!e.open ? 'closed · ' : opening(e) < 1 ? fmtNum(e.pos) + ' % · ' : '') + v;
  },
  info(e, pa, pb, Q, ctx) {
    const hi = Math.max(pa, pb), lo = Math.min(pa, pb), A = this.Aeq(e);
    const est: Rows = e.spec === 'dia' ? [['Estimated C', `${fmtNum(0.1992 * Math.PI * e.deq * e.deq / 4 * diaCd(e))} dm³/(s·bar)`], ['Cd × shape', `${fmtNum((INLETS[e.inlet] || INLETS.round).cd)} × ${fmtNum((SHAPES[e.shape] || SHAPES.straight).f)}`]] : [];
    return ([['State', e.open ? 'open' : 'closed'], ['Equivalent ⌀', fmtNum(Math.sqrt(4 * A / Math.PI) * 10) + ' mm']] as Rows).concat(est, [
      ['p₂/p₁', fmtNum(hi > 0 ? lo / hi : 1) + (e.spec === 'iso' && hi > 0 && lo / hi <= e.b ? ' (choked)' : '')],
      ['Flow', fmtNum(slm(Q, ctx)) + ' sl/min']]);
  },
};
TYPES.cvalve = cvalve;

/** open share of the needle valve */
export const share = (e: El, pa: number, pb: number) => (e.back && pb > pa ? 1 : clamp(e.open as number, 0, 100) / 100);
export const needle: TwoPort & {
  /** conductance l/s */ C(e: El, pa: number, pb: number, ctx: Ctx): number;
} = {
  name: 'Needle valve', n: 2, key: 'n',
  params: [P('amax', 'Max. orifice area', 'mm²', 1), P('open', 'Opening', '%', 10),
    P('back', 'Free flow backwards (speed controller)', '', false, { type: 'bool', hint: 'With a check valve beside the needle: throttles in drawing direction only, fully open the other way.' })],
  desc: 'Dosing or variable leak valve: an orifice of adjustable area. Viscous flow chokes at p₂/p₁ < 0.528 (1.29).',
  C(e, pa, pb, ctx) {
    const A = Math.max(e.amax, 0) * share(e, pa, pb) / 100;
    return A > 0 ? orificeC(A, Math.sqrt(4 * A / Math.PI), pa, pb, ctx.gas, { fu: true }) : 0;
  },
  flow(e, pa, pb, ctx) { return this.C(e, pa, pb, ctx) * (pa - pb); },
  label(e) { return `${fmtNum(e.open as number)} %`; },
  info(e, pa, pb, Q, ctx) { return [['Conductance', fmtC(this.C(e, pa, pb, ctx))]]; },
};
TYPES.needle = needle;

export const orifice: TwoPort & {
  /** conductance l/s */ C(e: El, pa: number, pb: number, ctx: Ctx): number;
} = {
  name: 'Orifice / aperture', n: 2, key: 'o',
  params: [P('dia', 'Aperture diameter', 'mm', 2), P('cd', 'Discharge coefficient (viscous flow)', '', 0.86)],
  desc: 'Thin aperture. Molecular: C = 11.6·A l/s (1.30). Viscous: Prandtl formulas (1.29), choked below p₂/p₁ = 0.528, times the discharge coefficient (sharp-edged thin plate ≈ 0.86, rounded inlet / nozzle ≈ 0.97). The transition between them follows the measured orifice flow of Fujimoto & Usami.',
  C(e, pa, pb, ctx) { const d = e.dia / 10; return orificeC(Math.PI * d * d / 4, d, pa, pb, ctx.gas, { cd: e.cd > 0 ? e.cd : 0.86, fu: true }); },
  flow(e, pa, pb, ctx) { return this.C(e, pa, pb, ctx) * (pa - pb); },
  label(e) { return `⌀${fmtNum(e.dia)} mm`; },
  info(e, pa, pb, Q, ctx) {
    const hi = Math.max(pa, pb), lo = Math.min(pa, pb);
    return [['Conductance', fmtC(this.C(e, pa, pb, ctx))], ['p₂/p₁', fmtNum(hi > 0 ? lo / hi : 1)],
      ['Regime', flowRegime(e.dia / 10, (pa + pb) / 2).replace(' (laminar)', '') + (hi > 0 && lo / hi < 0.528 && e.dia / 10 * hi > 0.6 ? ', choked' : '')]];
  },
};
TYPES.orifice = orifice;

// Generic positive-displacement / momentum pump: Q = S·(p_in − p_out/K) + C_off·(p_in − p_out)
function pumpQ(S: number, K: number, Coff: number, pin: number, pout: number) { return S * (pin - pout / K) + Coff * (pin - pout); }
TYPES.rotary = {
  only: 'gas', name: 'Backing pump', n: 2, key: 'r', toggle: 'on', pump: true,
  params: [P('S', 'Pumping speed', 'l/s', 10), P('curve', 'Speed curve from datasheet (optional)', '', '', { type: 'curve', curve: 'speed' }),
    P('pult', 'Ultimate pressure', 'mbar', 2e-3), P('on', 'Running', '', true, { type: 'bool' })],
  desc: 'Backing pump (rotary vane, scroll, screw, diaphragm). Q = S·(p_in − p_out/K₀) with K₀ = 1013 mbar/p_ult, so the speed falls off near the ultimate pressure. With a speed curve (points from the datasheet) S follows the curve instead of the constant value – dry pumps reach their nominal speed only between about 1 and 10 mbar. Inlet → outlet in drawing direction.',
  flow(e, pin, pout) {
    const push = clamp((2.5 * PATM - pout) / PATM, 0, 1); // it is no compressor: above 1.5 bar abs at the outlet it gives way
    return e.on ? push * pumpQ(e.curve ? curveS(e, pin) : e.S, PATM / e.pult, 1e-10, pin, pout) + (push < 1 ? 1e-9 * (pin - pout) : 0) : 1e-9 * (pin - pout); // tiny back-conductance keeps the Jacobian regular
  },
  label(e) { curveS(e, 1); return e._cv ? `S(p) ≤ ${fmtNum(Math.max(...e._cv.map(x => x[1])))} l/s` : `${fmtNum(e.S)} l/s`; },
  info(e, pin, pout, Q) {
    return [['State', e.on ? 'running' : 'off'], [e.curve ? 'S from curve at p inlet' : 'S nominal', e.curve ? `${fmtNum(curveS(e, pin))} l/s (${fmtNum(curveS(e, pin) * 3.6)} m³/h)` : `${fmtNum(e.S)} l/s (${fmtNum(e.S * 3.6)} m³/h)`],
      ['S effective', fmtC(e.on && pin > 0 ? Q / pin : 0)], ['Compression', fmtNum(pin > 0 ? pout / pin : 0)]];
  },
};

const roots: TwoPort & {
  /** compression */ K(e: El, pout: number): number;
} = {
  only: 'gas', name: 'Roots pump', n: 2, key: 'b', toggle: 'on', pump: true, state: { f: 0 },
  params: [P('S', 'Pumping speed', 'l/s', 70), P('K0', 'Max. compression K₀', '', 40),
    P('pon', 'Switch-on pressure', 'mbar', 15), P('on', 'Enabled', '', true, { type: 'bool' })],
  desc: 'Roots blower. Runs only below its switch-on pressure (pressure switch). Compression K₀ ≈ 40 at low fore-pressure, falling towards 1 at high fore-pressure. Stopped, it leaks through its gaps.',
  K(e, pout) { return 1 + (e.K0 - 1) / (1 + (pout / 10) ** 2); },
  flow(e, pin, pout) {
    const S = e.S * e.f;
    return pumpQ(S, this.K(e, pout), 0.03 * e.S * (1 - e.f) + 1e-6, pin, pout);
  },
  step(e, dt, pin) {
    const run = e.on && pin < e.pon;
    e.f = clamp(e.f + (run ? dt / 5 : -dt / 10), 0, 1);
  },
  label(e) { return `${fmtNum(e.S)} l/s`; },
  info(e, pin, pout, Q) {
    return [['State', !e.on ? 'disabled' : pin < e.pon ? 'running' : `waiting (p_in > ${fmtNum(e.pon)} mbar)`],
      ['Rotor speed', Math.round(e.f * 100) + ' %'], ['K at p_out', fmtNum(this.K(e, pout))],
      ['Compression', fmtNum(pin > 0 ? pout / pin : 0)]];
  },
};
TYPES.roots = roots;

const turbo: TwoPort & {
  /** compression */ K(e: El, pout: number, ctx: Ctx): number;
  Seff(e: El, pin: number, ctx: Ctx): number;
  /** back-conductance of the stopped rotor */ Coff(e: El, pin: number, pout: number, ctx: Ctx): number;
} = {
  ownWarn: true, only: 'gas', name: 'Turbomolecular pump', n: 2, key: 't', toggle: 'on', pump: true, state: { f: 0 },
  params: [P('S', 'Pumping speed (N₂)', 'l/s', 250), P('K0', 'Compression K₀ (N₂)', '', 1e9),
    P('pcrit', 'Max. fore-vacuum pressure', 'mbar', 5), P('tup', 'Run-up time', 's', 120),
    P('dmm', 'Inlet flange bore', 'mm', 100), P('on', 'Running', '', true, { type: 'bool' })],
  migrate(e) { if (e.d != null && e.dmm == null) { e.dmm = e.d * 10; delete e.d; } },
  desc: 'Molecular pump. Speed falls above ~10⁻² mbar inlet pressure. log K₀ ∝ √M (light gases are compressed far less). Needs a backing pump: above its max. fore-vacuum pressure the rotor decelerates and compression collapses.',
  K(e, pout, ctx) {
    const k0 = 10 ** (Math.log10(e.K0) * Math.sqrt(ctx.gas.M / 28) * e.f);
    return 1 + (k0 - 1) / (1 + (pout / e.pcrit) ** 4);
  },
  Seff(e, pin, ctx) { return e.S * e.f * gasF(ctx, { H2: 0.8, He: 0.9 }) / (1 + (pin / 2e-2) ** 1.5); },
  Coff(e, pin, pout, ctx) { return tubeC(e.dmm / 10, 2 * e.dmm / 10, pin, pout, ctx.gas) * 0.3; },
  flow(e, pin, pout, ctx) {
    return pumpQ(this.Seff(e, pin, ctx), this.K(e, pout, ctx), this.Coff(e, pin, pout, ctx) * (1 - e.f) ** 2, pin, pout);
  },
  step(e, dt, pin, pout) {
    // above the limit the gas brakes the rotor: at twice the permitted fore-vacuum pressure it stands still
    const max = !e.on || pin > 1 ? 0 : clamp(2 - pout / e.pcrit, 0, 1);
    e.f = e.f <= max ? Math.min(max, e.f + dt / e.tup) : Math.max(max, e.f - dt / (e.on ? 30 : 300));
    e.wait = e.on && max < 1 ? (pout > e.pcrit ? 'fore-vacuum too high' : 'inlet pressure too high') : '';
    setWarn(e, e.wait && e.f > 0.05 && { text: e.wait + ' – rotor braking', fix: pout > e.pcrit ? FORELINE : 'Rough the chamber further before opening the high-vacuum pump (crossover pressure).' });
  },
  label(e) { return `${fmtNum(e.S)} l/s`; },
  info(e, pin, pout, Q, ctx) {
    return [['State', e.on ? (e.warn ? '⚠ ' + e.warn : e.wait ? 'waiting: ' + e.wait : e.f < 1 ? 'accelerating' : 'normal operation') : 'off'],
      ['Rotor speed', Math.round(e.f * 100) + ' %'], ['S effective', fmtC(this.Seff(e, pin, ctx))],
      ['K₀ for gas', fmtNum(this.K(e, 0, ctx))], ['Compression', fmtNum(pin > 0 ? pout / pin : 0)]];
  },
};
TYPES.turbo = turbo;

const FORELINE = 'Use a larger backing pump or a wider / shorter foreline, or wait until the backing pump has pumped down.';
const diffusion: TwoPort & {
  /** 0 cold … 1 working */ act(e: El): number;
  K(e: El, pout: number): number;
  Seff(e: El, pin: number): number;
} = {
  ownWarn: true, only: 'gas', name: 'Diffusion pump', n: 2, key: 'f', toggle: 'on', pump: true, state: { f: 0 },
  params: [P('S', 'Pumping speed', 'l/s', 500), P('K0', 'Compression K₀', '', 1e8),
    P('pcrit', 'Critical backing pressure', 'mbar', 0.4), P('tup', 'Heat-up time', 's', 900),
    P('dmm', 'Inlet flange bore', 'mm', 100), P('on', 'Heater on', '', true, { type: 'bool' })],
  migrate(e) { if (e.d != null && e.dmm == null) { e.dmm = e.d * 10; delete e.d; } },
  desc: 'Vapor-jet pump. Works below ~10⁻³ mbar; the jet breaks down when the backing pressure exceeds the critical fore-pressure. Needs heat-up time.',
  act(e) { return clamp((e.f - 0.7) / 0.3, 0, 1); },
  K(e, pout) { const k = 1 + (e.K0 - 1) * this.act(e); return 1 + (k - 1) / (1 + (pout / e.pcrit) ** 8); },
  Seff(e, pin) { return e.S * this.act(e) / (1 + (pin / 2e-3) ** 2); },
  flow(e, pin, pout, ctx) {
    return pumpQ(this.Seff(e, pin), this.K(e, pout), tubeC(e.dmm / 10, 3 * e.dmm / 10, pin, pout, ctx.gas) * 0.2 * (1 - this.act(e)), pin, pout);
  },
  step(e, dt, pin, pout) {
    e.f = clamp(e.f + (e.on ? dt / e.tup : -dt / 900), 0, 1);
    setWarn(e, this.act(e) > 0 && pout > e.pcrit && { text: 'backing pressure above critical', fix: FORELINE });
  },
  label(e) { return `${fmtNum(e.S)} l/s`; },
  info(e, pin, pout) {
    return [['State', e.on ? (e.f < 1 ? 'heating ' + Math.round(e.f * 100) + ' %' : e.warn ? '⚠ ' + e.warn : 'operating') : 'cold/off'],
      ['S effective', fmtC(this.Seff(e, pin))], ['Compression', fmtNum(pin > 0 ? pout / pin : 0)]];
  },
};
TYPES.diffusion = diffusion;

const cryo: OnePort & {
  Seff(e: El, p: number, ctx: Ctx): number;
} = {
  ownWarn: true, only: 'gas', name: 'Cryopump', n: 1, key: 'c', toggle: 'on', pump: true, state: { f: 0, load: 0 },
  params: [P('S', 'Pumping speed (N₂)', 'l/s', 1500), P('cap', 'Capacity', 'mbar·l', 2e5),
    P('pult', 'Ultimate pressure', 'mbar', 1e-10), P('tup', 'Cool-down time', 's', 3600),
    P('on', 'Cold head on', '', true, { type: 'bool' })],
  desc: 'Capture pump: condenses gas, nothing to exhaust. Start below ~10⁻³ mbar (crossover); saturates at its capacity. Helium is hardly pumped.',
  Seff(e, p, ctx) {
    const cold = clamp((e.f - 0.8) / 0.2, 0, 1);
    return e.S * cold * gasF(ctx, { He: 0.02, H2: 1.5 }) * Math.max(0, 1 - e.load / e.cap) / (1 + (p / 1e-2) ** 2);
  },
  flow(e, p, ctx) { return this.Seff(e, p, ctx) * (p - e.pult); },
  step(e, dt, p, _, ctx, Q) {
    e.f = clamp(e.f + (e.on ? dt / e.tup : -dt / 600), 0, 1);
    e.load = Math.max(0, e.load + Q * dt);
    setWarn(e, e.load >= e.cap * 0.99 && { text: 'saturated – regenerate', fix: 'Regenerate the cryo pump (warm up and pump out the condensed gas).' });
  },
  reset(e) { e.load = 0; },
  label(e) { return `${fmtNum(e.S)} l/s`; },
  info(e, p, _, Q, ctx) {
    return [['State', e.on ? (e.f < 1 ? 'cooling ' + Math.round(e.f * 100) + ' %' : 'cold') : 'warm'],
      ['S effective', fmtC(this.Seff(e, p, ctx))], ['Load', `${fmtNum(e.load)} / ${fmtNum(e.cap)} mbar·l`]];
  },
};
TYPES.cryo = cryo;

const ion: OnePort & {
  Seff(e: El, p: number, ctx: Ctx): number;
} = {
  only: 'gas', name: 'Sputter-ion pump', n: 1, key: 'i', toggle: 'on', pump: true,
  params: [P('S', 'Pumping speed', 'l/s', 100), P('pult', 'Ultimate pressure', 'mbar', 1e-11),
    P('on', 'High voltage on', '', true, { type: 'bool' })],
  desc: 'Getter/ion pump for UHV. Effective only below ~10⁻⁵ mbar; noble gases are pumped poorly, hydrogen well.',
  Seff(e, p, ctx) { return e.on ? e.S * gasF(ctx, { He: 0.1, Ar: 0.03, H2: 2 }) / (1 + (p / 1e-5) ** 2) : 0; },
  flow(e, p, ctx) { return this.Seff(e, p, ctx) * (p - e.pult); },
  label(e) { return `${fmtNum(e.S)} l/s`; },
  info(e, p, _, Q, ctx) { return [['State', e.on ? (p > 1e-4 ? 'start pressure too high' : 'pumping') : 'off'], ['S effective', fmtC(this.Seff(e, p, ctx))]]; },
};
TYPES.ion = ion;

const chamber: OnePort & {
  /** outgassing mbar·l/(s·cm²) */ q(e: El): number;
} = {
  only: 'gas', name: 'Chamber', n: 1, key: 'k',
  params: [P('V', 'Volume', 'l', 50), P('A', 'Inner surface', 'cm²', 8000),
    P('mat', 'Wall outgassing', '', 'none', { type: 'enum', opts: MATERIALS }),
    P('p0', 'Initial pressure', 'mbar', PATM, { press: true })],
  state: { tc: 0 },
  desc: 'Recipient volume with wall outgassing q(t) = q₁ₕ·(1 h/t)^α (Table X). The outgassing clock restarts whenever the chamber is above 100 mbar (vented).',
  q(e) { const m = MATERIALS[e.mat] || MATERIALS.ss; return m.q1h * (3600 / Math.max(e._tcFix || e.tc, 60)) ** m.a; }, // _tcFix: steady state at a chosen pumping time
  flow(e) { return -this.q(e) * e.A; },
  volume(e) { return [e.V]; },
  step(e, dt, p) { e.tc = p > 100 ? 0 : e.tc + dt; },
  reset(e) { e.tc = 0; },
  label(e) { return `${fmtNum(e.V)} l`; },
  info(e, p) {
    const r: Rows = [['Volume', fmtNum(e.V) + ' l']]; // the rest only means something in a vacuum
    if (this.q(e) > 0) r.push(['Outgassing', fmtQ(this.q(e) * e.A)]);
    if (p < 100) r.push(['Pumped for', fmtTime(e.tc)], ['Mean free path', fmtNum(6.65e-3 / p) + ' cm']);
    return r;
  },
};
TYPES.chamber = chamber;

TYPES.source = {
  name: 'Supply / atmosphere (fixed pressure)', n: 1, key: 'a',
  params: [P('p', 'Pressure', 'mbar', PATM, { press: true }),
    P('T', 'Supply temperature', '°C', null, { type: 'optnum', hint: 'Empty: the temperature of the circuit. Pressure and temperature decide whether the substance is liquid or gaseous here. A gas is calculated at the temperature of the circuit.' }),
    P('Vt', 'Liquid in the tank', 'l', null, { type: 'optnum', hint: 'Only matters in a closed circuit: the more liquid the tank holds, the slower everything warms up. Empty: only the liquid in the lines counts.' })],
  desc: 'Fixed pressure (like a voltage source): ambient air, a regulated gas bottle, a chiller or cooling water supply, an open tank or a return. Fluid flowing out of it has the supply temperature.',
  fixed(e, liq) { return liq ? (e.p - PATM) / 1000 : e.p; }, // liquid network: bar gauge
  fixedT(e, Tamb) { return e.T == null ? Tamb : e.T; },
  label(e, liq) { return liq ? fmtBarG((e.p - PATM) / 1000) : Math.abs(e.p - PATM) < 1 ? 'atm' : fmtP(e.p); },
};

TYPES.leak = {
  only: 'gas', name: 'Leak', n: 1, key: 'l',
  params: [P('QL', 'Leak rate (to atmosphere)', 'mbar·l/s', 1e-6, { hint: 'At 1 bar pressure difference. From a pressure test: volume × pressure change ÷ time, e.g. 2 l × 10 mbar ÷ 60 s = 0.33 mbar·l/s = 20 ml/min. Both units can be typed. For a hole of known size use an orifice.' })],
  desc: 'Leak to or from the atmosphere, proportional to the pressure difference: Q = Q_L·(1 − p/1013 mbar).',
  flow(e, p) { return -e.QL * (1 - p / PATM); },
  label(e) { return fmtQ(e.QL); },
};

TYPES.mfc = {
  only: 'gas', name: 'Gas inlet (MFC)', n: 1, key: 'm', toggle: 'on',
  params: [P('sccm', 'Flow', 'sccm', 1), P('on', 'Flowing', '', true, { type: 'bool' })],
  desc: 'Mass-flow controller: constant gas inflow (1 sccm = 1.69·10⁻² mbar·l/s), regardless of pressure.',
  flow(e, p, ctx) { return e.on ? -e.sccm * 1.69e-2 * ((ctx && ctx.gas && ctx.gas.T) || T0) / T0 * clamp((1500 - p) / 100, 0, 1) : 0; },
  label(e) { return `${fmtNum(e.sccm)} sccm`; },
};

export const GAUGES: Record<string, Option & { lo: number; hi: number; sym: string; ionCorr?: boolean }> = {
  mano: { name: 'Pressure gauge', lo: 0, hi: Infinity, sym: 'P' },
  pirani: { name: 'Pirani', lo: 5e-4, hi: 1100, sym: 'P' },
  cdg: { name: 'Capacitance diaphragm', lo: 0, hi: 0, sym: 'C' },
  ion: { name: 'Hot-cathode ionization (Bayard-Alpert)', lo: 1e-10, hi: 1e-2, sym: 'I', ionCorr: true },
  combi: { name: 'Combination (Pirani + cold cathode)', lo: 1e-9, hi: 1100, sym: 'PI', ionCorr: true },
};
const gauge: OnePort & {
  /** displayed value */ read(e: El, p: number, ctx: Ctx): { txt: string; v: number; under?: boolean; over?: boolean };
} = {
  only: e => (['pirani', 'ion', 'combi'].includes(e.kind) ? 'gas' : null),
  name: 'Pressure gauge', n: 1, key: 'g',
  params: [P('kind', 'Gauge type', '', 'pirani', { type: 'enum', opts: GAUGES }),
    P('fs', 'Full scale (diaphragm)', 'mbar abs.', 1000),
    P('target', 'Cycle timer target (0 = off)', 'mbar abs.', 0),
    P('tdir', 'Cycle timer counts', '', 'any', { type: 'enum', opts: { down: { name: 'pump-down (falling)' }, up: { name: 'venting (rising)' }, any: { name: 'either direction' } } })],
  state: { tHit: null, pStart: null },
  desc: 'Pressure gauge. “Pressure gauge” shows the exact pressure of gases and liquids. The vacuum gauge types have their range and, except the diaphragm gauge, work only with gases; ionization gauges show N₂-equivalent pressure (true = indicated × correction factor, Table 3.2).',
  flow() { return 0; },
  volume() { return [0.05]; },
  timerVal(e, sim) { return sim.nodeP(e); }, timerLog: true,
  timer(e, ctx) { return timerText(e, ctx, fmtP); },
  read(e, p, ctx) {
    if (ctx.fluid) return e.kind === 'cdg' && p * 1000 + PATM > e.fs * 1.1 ? { txt: 'OR', v: NaN, over: true } : { txt: fmtBarG(p), v: p };
    const g = GAUGES[e.kind] || GAUGES.pirani;
    let lo = g.lo, hi = g.hi;
    if (e.kind === 'cdg') { lo = e.fs * 1e-4; hi = e.fs * 1.1; }
    let r = p;
    if (g.ionCorr && p < 1e-3) r = p / ctx.gas.ion;
    if (r < lo) return { txt: 'UR', v: lo, under: true };
    if (r > hi) return { txt: e.kind === 'ion' ? 'OFF' : 'OR', v: hi, over: true };
    return { txt: fmtP(r), v: r };
  },
  label(e) { return (GAUGES[e.kind] || GAUGES.pirani).name; },
};
TYPES.gauge = gauge;
