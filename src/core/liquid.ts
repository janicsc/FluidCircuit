/* Liquid cooling circuits: hydraulics (incompressible) + coolant temperature
 * transport + thermal mass of cooled parts.
 * Units in the network: pressure bar (gauge), flow l/s (shown as l/min),
 * temperature °C, power W.
 */
import { setWarn, type Warning, type WarningLike } from './warnings.ts';
import { SPECS, P, TYPES, cvalve, needle, opening, orifice, pipe, share, valve } from './elements.ts';
import { openEnds } from './ends.ts';
import { flowCurve } from './curves.ts';
import { clamp, fix, fmtBar, fmtBarG, fmtNum, fmtSlm, fmtT, fmtW, timerText } from './format.ts';
import { factor } from './linear.ts';
import { GASES, METER_C, fricF, kvQ, regimeOf, slmOf } from './gas-flow.ts';
import { SUBSTANCES, psat, tsat } from './substances.ts';
import type { Ctx, El, Hyd, Option, Rows, SimState, Thermal } from './types.ts';

export const SOLIDS: Record<string, Option & { c: number }> = {
  al: { name: 'Aluminium', c: 900 }, ss: { name: 'Stainless steel', c: 500 }, steel: { name: 'Steel', c: 470 },
  cu: { name: 'Copper', c: 385 }, invar: { name: 'Invar', c: 515 }, cer: { name: 'Al₂O₃ ceramic', c: 880 },
  granite: { name: 'Granite', c: 790 },
};

// ---- Hydraulics (SI) ---------------------------------------------------------
// Darcy friction factor: laminar / exact Colebrook (shared with the gas model, gas-flow.ts)
// Pressure drop [Pa] for volume flow Q [m³/s]: Darcy–Weisbach + minor losses
export function tubeDp(Q: number, D: number, L: number, K: number, eps: number, fl: Hyd) {
  const A = Math.PI * D * D / 4, v = Math.abs(Q) / A, Re = fl.rho * v * D / fl.mu;
  if (!(Re > 0)) return 0;
  return (fricF(Re, eps / D) * L / D + K) * fl.rho * v * v / 2;
}
// Inverse: flow [m³/s] for pressure drop [Pa] ≥ 0 (bisection, Poiseuille upper bound)
export function tubeQ(dp: number, D: number, L: number, K: number, eps: number, fl: Hyd) {
  if (!(dp > 0)) return 0;
  const A = Math.PI * D * D / 4;
  let hi = Infinity;
  if (L > 0) hi = dp * Math.PI * D ** 4 / (128 * fl.mu * L);
  if (K > 0) hi = Math.min(hi, A * Math.sqrt(2 * dp / (fl.rho * K)));
  if (!isFinite(hi)) return 0;
  let lo = 0;
  for (let i = 0; i < 80; i++) {
    const m = (lo + hi) / 2;
    if (tubeDp(m, D, L, K, eps, fl) > dp) hi = m; else lo = m;
    if (hi - lo <= 1e-13 * hi) break;
  }
  return (lo + hi) / 2;
}
// Signed flow [l/s] from pressures [bar]
export function tubeFlow(pa: number, pb: number, D: number, L: number, K: number, eps: number, fl: Hyd) {
  const q = tubeQ(Math.abs(pa - pb) * 1e5, D, L, K, eps, fl) * 1000;
  return pa >= pb ? q : -q;
}
function tubeState(Q: number, D: number, fl: Hyd) {
  const v = Math.abs(Q) * 1e-3 / (Math.PI * D * D / 4), Re = fl.rho * v * D / fl.mu;
  return { v, Re, regime: regimeOf(Re) };
}
// Kv element: Δp[bar] = (ρ/1000)·(Q/Kv)² with Q in m³/h; small linear part near Q = 0
export function kvFlow(pa: number, pb: number, Kv: number, fl: Hyd) {
  if (!(Kv > 0)) return 0;
  const b = fl.rho / 1000 / (Kv * Kv), a = 2 * Math.sqrt(b * 1e-6), dp = Math.abs(pa - pb);
  const q = (-a + Math.sqrt(a * a + 4 * b * dp)) / (2 * b) / 3.6; // m³/h → l/s
  return pa >= pb ? q : -q;
}

// ---- Heat transfer in a cooling channel ---------------------------------------
// Mean Nusselt number for a tube at constant wall temperature, VDI Heat Atlas
// chapter G1 (Gnielinski): laminar incl. thermal + hydrodynamic entrance,
// turbulent Gnielinski (Re − 1000 form, the lower/conservative variant) with
// entrance factor 1 + (d/L)^⅔ for Re ≥ 10⁴, linear in γ between Re 2300 and 10⁴. The property correction (Pr/Pr_w)^0.11 is omitted (≥ 1 when
// the coolant is heated, so omitting it is conservative). Compared with a fit to 1180 measured points
// (Meyer et al. 2019) the turbulent values are 7–20 % high and those at Re 3000–5000 20–50 % low, see docs/VALIDATION.md.
function nuLam(Re: number, Pr: number, dL: number) {
  const x = Re * Pr * dL, n2 = 1.615 * Math.cbrt(x), n3 = (2 / (1 + 22 * Pr)) ** (1 / 6) * Math.sqrt(x);
  return Math.cbrt(3.66 ** 3 + 0.7 ** 3 + (n2 - 0.7) ** 3 + n3 ** 3);
}
function nuTurb(Re: number, Pr: number, dL: number) {
  const xi = (1.8 * Math.log10(Re) - 1.5) ** -2;
  return (xi / 8) * (Re - 1000) * Pr / (1 + 12.7 * Math.sqrt(xi / 8) * (Pr ** (2 / 3) - 1)) * (1 + dL ** (2 / 3));
}
export function nuTube(Re: number, Pr: number, dL: number) {
  if (Re <= 2300) return nuLam(Re, Pr, dL);
  if (Re >= 1e4) return nuTurb(Re, Pr, dL);
  const gm = (Re - 2300) / (1e4 - 2300);
  return (1 - gm) * nuLam(2300, Pr, dL) + gm * nuTurb(1e4, Pr, dL);
}
export function channelHA(D: number, L: number, Q: number, fl: Thermal) {
  const { Re } = tubeState(Q, D, fl);
  const Pr = fl.mu * fl.cp / fl.k;
  const Nu = Re > 0 ? nuTube(Re, Pr, D / L) : 3.66;
  const h = Nu * fl.k / D;
  return { h, hA: h * Math.PI * D * L, Nu, Re };
}

// ---- Element types ----------------------------------------------------------------
const fluidOf = (ctx: Ctx) => ctx.fluid;

// shared parts (elements.ts): liquid model. Tube roughness: PE/PA/PTFE hose ≈ 0.0015 mm, drawn steel ≈ 0.015 mm, machined channel ≈ 0.01–0.05 mm
// weight of the liquid column in a pipe that rises by dz, bar
const column = (e: El, fl: Hyd) => (e.dz ? fl.rho * 9.81 * e.dz / 1e5 : 0);
pipe.liq = {
  flow(e, pa, pb, ctx) { return tubeFlow(pa - column(e, fluidOf(ctx)), pb, e.dmm / 1000, e.lm, pipe.Kt(e), (e.rough == null ? 0.0015 : e.rough) / 1000, fluidOf(ctx)); },
  info(e, pa, pb, Q, ctx) {
    const h = column(e, fluidOf(ctx)), rows = tubeInfo(Q, pa, pb, e.dmm / 1000, fluidOf(ctx));
    if (h) rows.splice(1, 0, ['Δp from height', fmtBar(Math.abs(h))], ['Δp from friction', fmtBar(Math.abs(pa - pb - h))]);
    return rows;
  },
};
valve.liq = {
  flow(e, pa, pb, ctx) { return e.open ? tubeFlow(pa, pb, e.dmm / 1000, e.lmm / 1000, e.K + (e.angle ? 1.5 : 0), 1.5e-6, fluidOf(ctx)) : 0; },
  info(e, pa, pb, Q, ctx) { return ([['State', e.open ? 'open' : 'closed']] as Rows).concat(e.open ? tubeInfo(Q, pa, pb, e.dmm / 1000, fluidOf(ctx)) : []); },
};
// thin sharp-edged aperture: contraction 0.61 → K ≈ 2.7
const K_ORIFICE = 2.7;
orifice.liq = {
  flow(e, pa, pb, ctx) { return tubeFlow(pa, pb, e.dia / 1000, e.dia / 1e4, K_ORIFICE, 0, fluidOf(ctx)); },
  info(e, pa, pb, Q, ctx) { return tubeInfo(Q, pa, pb, e.dia / 1000, fluidOf(ctx)).concat([['Loss coefficient K', K_ORIFICE + ' (thin plate, estimate)']]); },
};
const needleD = (e: El, pa: number, pb: number) => Math.sqrt(4 * Math.max(e.amax, 0) * share(e, pa, pb) / Math.PI) / 1000; // m
needle.liq = {
  flow(e, pa, pb, ctx) { const d = needleD(e, pa, pb); return d > 0 ? tubeFlow(pa, pb, d, d / 10, K_ORIFICE, 0, fluidOf(ctx)) : 0; },
  info(e, pa, pb, Q, ctx) { const d = needleD(e, pa, pb); return d > 0 ? tubeInfo(Q, pa, pb, d, fluidOf(ctx)) : [['State', 'closed']]; },
};
export function tubeInfo(Q: number, pa: number, pb: number, Dm: number, fl: Hyd): Rows {
  const s = tubeState(Q, Dm, fl);
  return [['Δp', fmtBar(Math.abs(pa - pb))], ['Velocity', s.v.toFixed(2) + ' m/s'], ['Reynolds', fmtNum(s.Re) + ' (' + s.regime + (s.regime === 'transitional' ? ', Δp ±30 %' : '') + ')']];
}

const FSPEC: Record<string, Option> = {
  iso: { name: 'ISO 6358: C, b (gas data)', desc: 'Only the gas values are known: the Kv for liquid is estimated from the sonic conductance C with the gas formula of VDI/VDE 2173. Rough estimate – a datasheet Kv is always better.' },
  kv: { name: 'Kv (m³/h)', desc: 'Flow coefficient Kv from the datasheet (most accurate).' },
  cv: SPECS.cv,
  dp: { name: 'Pressure drop at a flow', desc: 'One point from the datasheet, as usual for filters, cold plates, heat exchangers and couplings: this pressure drop at this flow of water. Other flows follow with the square root of the pressure drop. Oils: a filter or cooler with laminar flow loses more than calculated here.' },
  K: { name: 'Loss coefficient K at bore d', desc: 'Loss coefficient K from a table or datasheet, with the bore it refers to: Δp = K·ρv²/2. Also the right choice for a fitting that is no narrower than the hose (90° elbow K ≈ 0.9).' },
  dia: { name: 'Smallest diameter (no datasheet)', desc: 'No flow data available: enter the narrowest diameter of the flow path (from a drawing, the CAD model or measured). The pressure drop is estimated with textbook loss coefficients for the choices below. Rough estimate, not checked against measured fittings; prefer Kv from a datasheet when one exists.' },
};
// Estimate from the smallest diameter (spec 'dia'): K at that bore = inlet loss + exit loss 1 (the jet's velocity head
// is lost in the wider passage behind) + bend. Crane TP-410: inlet sharp 0.5, well rounded 0.04; exit 1.
// Sharp: K = 1.5, i.e. Cd = 1/√K = 0.82, the textbook value of a short sharp-edged tube.
const FINLETS: Record<string, Option & { K: number }> = {
  round: { name: 'Rounded / smooth (K 1.05)', K: 1.05, desc: 'The flow is led into the narrowest point without a sharp edge, e.g. a chamfered, tapered or rounded bore. Almost only the exit loss remains: K = 0.05 inlet + 1.0 exit.' },
  sharp: { name: 'Sharp-edged bore (K 1.5)', K: 1.5, desc: 'The narrowest point is a drilled hole with a sharp inlet edge, e.g. a restrictor or a manifold port: K = 0.5 inlet + 1.0 exit. Valid for bores about 2 diameters long or more; a thin orifice plate loses more (K ≈ 2.7).' },
};
const FSHAPES: Record<string, Option & { K: number }> = {
  straight: { name: 'Straight through', K: 0, desc: 'Inlet and outlet in line (straight fitting, coupling). No additional loss.' },
  elbow: { name: '90° elbow (K + 0.9)', K: 0.9, desc: 'The flow turns 90° inside the part (elbow fitting, angled port): adds K = 0.9, a typical value for a 90° elbow. Two elbows in series: model them as two parts.' },
};
const diaK = (e: El) => (FINLETS[e.inlet] || FINLETS.round).K + (FSHAPES[e.shape] || FSHAPES.straight).K;
// Kv for liquids of a datasheet part; from C: the Kv that passes the same choked air flow
const KV_PER_C = 1000 / kvQ(1, 1000, 0, GASES.air);
const kvOf = (e: El) => (e.spec === 'dp' ? 0.06 * (e.qdp || 0) / Math.sqrt((e.dpn || 200) / 1000) : e.spec === 'cv' ? 0.865 * e.Cv : e.spec === 'kv' ? e.Kv : e.C * KV_PER_C);
const kvD = (d: number, K: number) => 3600 * Math.PI * d * d / 4e6 * Math.sqrt(200 / K); // Kv [m³/h] of a loss coefficient at bore d [mm]
export const liqKv = (e: El) => (e.spec === 'K' ? kvD(e.d, e.K) : e.spec === 'dia' ? kvD(e.deq, diaK(e)) : kvOf(e));
cvalve.liq = {
  flow(e, pa, pb, ctx) {
    if (!e.open) return 0;
    const fl = fluidOf(ctx);
    return opening(e) * (e.spec === 'K' ? tubeFlow(pa, pb, e.d / 1000, e.d / 1000, e.K, 0, fl)
      : e.spec === 'dia' ? tubeFlow(pa, pb, e.deq / 1000, e.deq / 1000, diaK(e), 0, fl) : kvFlow(pa, pb, kvOf(e), fl));
  },
  info(e, pa, pb) {
    const K = diaK(e), kv = (x: number) => +x.toPrecision(3) + ' m³/h'; // Kv = 3600·A·√(200/K), A in m²
    return ([['State', e.open ? 'open' : 'closed'], ['Δp', fmtBar(Math.abs(pa - pb))]] as Rows).concat(
      e.spec === 'dia' ? [['Loss coefficient K', K.toFixed(2)], ['Estimated Kv', kv(kvD(e.deq, K))]]
        : e.spec === 'dp' ? [['Kv', kv(kvOf(e))]] : e.spec === 'iso' ? [['Estimated Kv', kv(kvOf(e)) + ' (from C)']] : []);
  },
};
// choices and hints that read differently for liquids
for (const p of cvalve.params) {
  if (p.k === 'spec') p.optsL = FSPEC;
  if (p.k === 'inlet') p.optsL = FINLETS;
  if (p.k === 'shape') p.optsL = FSHAPES;
  if (p.k === 'deq') p.hintL = 'Narrowest diameter anywhere in the flow path, in mm. If it is no narrower than the hose, use “Loss coefficient K” instead: this estimate would count an inlet and exit loss that do not occur.';
}

const PUMPS = { centrifugal: { name: 'Centrifugal (head curve)' }, positive: { name: 'Positive displacement (gear)' } };
// Curves are measured with water. A centrifugal pump reaches the same head with every liquid, so its pressure grows with the density
const curveRho = (e: El, fl: { rho: number }) => (e.kind === 'positive' ? 1 : fl.rho / 1000);
/** Warning when the pump works above the last point entered (rise in bar, density in kg/m³) */
export function curveWarn(e: El, rise: number, rho: number): Warning | null {
  const c = e.on ? flowCurve(e) : null;
  return c && c.last[1] > 0 && rise / curveRho(e, { rho }) > c.last[0] * 1.001 ? { text: 'pressure above the last point of the pump curve – flow estimated', fix: 'Add points at higher pressure from the datasheet, or reduce the resistance of the circuit.' } : null;
}
TYPES.lpump = {
  only: 'liquid',
  name: 'Pump (liquid)', n: 2, key: 'u', toggle: 'on', pump: true,
  params: [P('kind', 'Type', '', 'centrifugal', { type: 'enum', opts: PUMPS }),
    P('curve', 'Pump curve from datasheet (optional)', '', '', { type: 'curve', curve: 'flow' }),
    P('H0', 'Shut-off head', 'm', 30), P('Qmax', 'Max. flow (zero head)', 'l/min', 40),
    P('Qset', 'Flow (positive displacement)', 'l/min', 10), P('prelief', 'Own relief valve opens at Δp (positive displacement)', 'bar', 6),
    P('on', 'Running', '', true, { type: 'bool' })],
  desc: 'Centrifugal pump: Δp = ρ·g·H₀·(1 − (Q/Q_max)²). Positive displacement: constant flow up to the relief pressure. With a pump curve (points of flow over pressure from the datasheet) the flow follows the curve instead. Drawn from inlet to outlet; click to switch.',
  flow(e, pin, pout, ctx) {
    const fl = fluidOf(ctx), rise = pout - pin, c = flowCurve(e);
    if (c && (e.kind === 'positive' || (e.on && rise < c.end * curveRho(e, fl)))) return (e.on ? c.q(rise / curveRho(e, fl)) / 60 : 0) + 1e-7 * (pin - pout);
    if (e.kind === 'positive') {
      if (!e.on) return 1e-7 * (pin - pout);
      return e.Qset / 60 * clamp((1.1 * e.prelief - rise) / (0.1 * e.prelief), 0, 1) + 1e-7 * (pin - pout);
    }
    const dp0 = c ? c.end * curveRho(e, fl) : fl.rho * 9.81 * e.H0 / 1e5, eps = 0.002;
    const r = e.on ? 1 - rise / dp0 : -rise / dp0;
    const q = r >= 0 ? (-eps + Math.sqrt(eps * eps + 4 * r)) / 2 : -(-eps + Math.sqrt(eps * eps - 4 * r)) / 2;
    return q * (c ? c.max : e.Qmax) / 60 + (c ? 1e-7 * (pin - pout) : 0);
  },
  label(e) { const c = flowCurve(e); return c ? `Q(p) ≤ ${fmtNum(c.max)} l/min` : e.kind === 'positive' ? `${fmtNum(e.Qset)} l/min` : `${fmtNum(e.H0)} m · ${fmtNum(e.Qmax)} l/min`; },
  info(e, pin, pout, Q, ctx) {
    const fl = fluidOf(ctx), rise = pout - pin;
    return [['State', !e.on ? 'off' : e.kind === 'positive' && !e.curve && rise > e.prelief ? 'running, its own relief valve is open' : 'running'], ['Pressure rise', fmtBar(rise)], ...(e.kind === 'positive' ? [] : [['Head', fix(rise * 1e5 / (fl.rho * 9.81), 1) + ' m']]) as Rows,
      ['Suction head available (NPSH)', ((pin + 1.01325 - (fl.pv || 0)) * 1e5 / (fl.rho * 9.81)).toFixed(1) + ' m (compare with the pump’s NPSHr)'],
      ['Hydraulic power', fmtW(Q > 1e-9 ? Math.max(0, rise * 1e5 * Q * 1e-3) : 0)]];
  },
};

TYPES.lflow = {
  name: 'Flow meter', n: 2, key: 'q',
  params: [],
  desc: 'Measures the flow in both directions with a negligible pressure drop. Gases: standard flow in sl/min (20 °C, 1013 mbar), very small flows in mbar·l/s. Liquids: volume flow in l/min.',
  // gas: conductance far above that of any part; differences within the rounding of the pressures are no flow
  flow(e, pa, pb) { const d = pa - pb; return Math.abs(d) <= 1e-15 * Math.max(pa, pb) ? 0 : d * METER_C; },
  label() { return ''; },
  info(e, pa, pb, Q, ctx) { return [['Flow', fmtSlm(slmOf(Q, ctx), ctx.gas.T)]]; },
  liq: { flow(e, pa, pb) { return (pa - pb) * 1e3; }, info() { return []; } },
};

TYPES.ltemp = {
  only: 'liquid',
  name: 'Temperature sensor', n: 1, key: 'h',
  params: [P('target', 'Timer target (0 = off)', '°C', 0),
    P('tdir', 'Timer counts', '', 'any', { type: 'enum', opts: { down: { name: 'cooling (falling)' }, up: { name: 'heating (rising)' }, any: { name: 'either direction' } } })],
  desc: 'Coolant temperature at its connection point (mixed temperature at junctions).',
  timerVal(e, sim) { return sim.nodeT(e); },
  timer(e, ctx) { return timerText(e, ctx, fmtT); },
  label() { return ''; },
};

// Cooled part described by its datasheet: thermal resistance Rth from the part to the coolant inlet and pressure drop dpn, both at
// the flow qdp of water. Rth contains the warming of the coolant; U·A follows from it (ε = 1/(Rth·ṁ·cp) = 1 − e^(−UA/(ṁ·cp))).
const sheet = (e: El) => e.cool === 'sheet';
const sheetKv = (e: El) => 0.06 * (e.qdp || 0) / Math.sqrt((e.dpn || 200) / 1000);
function sheetUA(e: El) { const mcp = (e.qdp || 0) / 6e4 * 998 * 4182, x = 1 / (e.Rth! * mcp); return x < 0.98 ? -Math.log(1 - x) * mcp : 1 / e.Rth!; }
TYPES.lpart = {
  only: 'liquid',
  name: 'Cooled part', n: 2, key: 'k',
  params: [P('P', 'Heat load', 'W', 300), P('m', 'Mass', 'kg', 5), P('mat', 'Material', '', 'al', { type: 'enum', opts: SOLIDS }),
    P('cool', 'Cooling data', '', 'channel', { type: 'enum', opts: {
      channel: { name: 'Channel (diameter and length)', desc: 'Pressure drop and heat transfer are calculated from the size of the cooling channel.' },
      sheet: { name: 'Datasheet (thermal resistance)', desc: 'For cold plates and liquid-cooled devices: one point from the datasheet, measured with water. At other flows the pressure drop follows the square of the flow; the heat transfer is kept, so stay near the given flow.' } } }),
    P('Rth', 'Thermal resistance to the coolant inlet', 'K/W', undefined, { type: 'optnum', need: true, hint: 'Temperature of the part above the coolant that enters, divided by the heat load. Example: 10 K at 500 W → 0.02 K/W.' }),
    P('qdp', 'at this flow', 'l/min', undefined, { type: 'optnum', need: true }), P('dpn', 'Pressure drop at this flow', 'mbar', undefined, { type: 'optnum', need: true, hint: 'Other units can be typed, e.g. “0.2 bar”.' }),
    P('dch', 'Cooling channel diameter', 'mm', 6), P('Lch', 'Cooling channel length', 'm', 1),
    P('K', 'Channel loss coefficient K (bends)', '', 3), P('eps', 'Channel roughness', 'mm', 0.02),
    P('Rc', 'Extra wall/contact resistance', 'K/W', 0), P('hamb', 'Heat loss to ambient h·A', 'W/K', 0),
    P('T0', 'Initial temperature', '°C', 20),
    P('target', 'Timer target (0 = off)', '°C', 0),
    P('tdir', 'Timer counts', '', 'any', { type: 'enum', opts: { down: { name: 'cooling (falling)' }, up: { name: 'heating (rising)' }, any: { name: 'either direction' } } })],
  state: { T: null },
  desc: 'Structural part (lumped thermal mass m·c) with a heat load and a drilled/milled cooling channel. Channel hydraulics as a tube; heat transfer h from Nu (VDI Heat Atlas G1: laminar with entrance effects, Gnielinski turbulent, interpolated 2300–10⁴), coolant heating by ε-NTU. Fluid flows from the first to the second terminal (or reverse).',
  reset(e) { e.T = e.T0; },
  flow(e, pa, pb, ctx) { return sheet(e) ? kvFlow(pa, pb, sheetKv(e), fluidOf(ctx)) : tubeFlow(pa, pb, e.dch / 1000, e.Lch, e.K, e.eps / 1000, fluidOf(ctx)); },
  timerVal(e) { return e.T!; },
  timer(e, ctx) { return timerText(e, ctx, fmtT); },
  label(e) { return `${fmtW(e.P)} · ${fmtNum(e.m)} kg`; },
  info(e, pa, pb, Q, ctx) {
    const fl = fluidOf(ctx), ht = channelHA(e.dch / 1000, e.Lch, Q, fl);
    return ([['Part temperature', fmtT(e.T)], ['Heat to coolant', fmtW(e._Qh || 0)],
      ['Coolant in → out', fmtT(e._Tin) + ' → ' + fmtT(e._Tout)], ...(sheet(e) ? [] : [['Heat transfer coefficient h', fmtNum(ht.h) + ' W/(m²·K)']]) as Rows,
      ['Heat transfer U·A', fmtNum(e._UA || 0) + ' W/K'], sheet(e) ? ['Thermal resistance to the coolant inlet', e._md * e._eps > 0 ? (+(1 / (e._md * fl.cp * e._eps)).toPrecision(2)) + ' K/W' : '—'] : ['Thermal resistance to coolant', e._UA ? (+(1 / e._UA).toPrecision(2)) + ' K/W' : '—'], ['Time constant', e._UA ? fmtNum(e.m * (SOLIDS[e.mat] || SOLIDS.al).c / e._UA) + ' s' : '—']] as Rows)
      .concat(sheet(e) ? [['Δp', fmtBar(Math.abs(pa - pb))]] : tubeInfo(Q, pa, pb, e.dch / 1000, fl));
  },
};

// ---- Coolant temperature transport + part heat balance --------------------------------
/** liquid in a part that the flow passes, l */
const lineVol = (e: El) => (e.t === 'pipe' || e.t === 'radiator' ? Math.PI / 4 * (e.dmm / 1000) ** 2 * e.lm : e.t === 'lpart' && !sheet(e) ? Math.PI / 4 * (e.dch / 1000) ** 2 * e.Lch : 0) * 1000;
/* Unknowns are the temperatures of the nodes and of the cooled parts. A node mixes what flows in and holds the heat of the liquid
 * before it: that of the lines that end there, and the content of a tank. The liquid in a channel
 * has a mean temperature between its inlet and the part around it. The heat balances V·dT/dt = Σ q·(T_in − T) and
 * C·dT/dt = P + ṁ·c_p·ε·(T_in − T) + h·(T_amb − T) are linear. They are solved together, implicitly and with second order (SDIRK2), so
 * that closed circuits keep the energy balance with any step. Everything is divided by the heat capacity of 1 l of liquid. */
/** share of the part in the mean temperature of the liquid in its channel: 1 − ε/NTU, the rest follows the inlet */
const follows = (e: El, cp: number) => (e._md > 0 && e._UA! > 0 ? 1 - e._eps * e._md * cp / e._UA! : 1);
const GAMMA = 1 - Math.SQRT1_2;
function temperatures(sim: SimState, dt: number) {
  const nodes = sim.net.nodes, n = nodes.length, cp = sim.fluid.cp, parts = sim.parts.filter(e => e.t === 'lpart' && !e._off && e._n), N = n + parts.length;
  const lines = sim.parts.filter(e => TYPES[e.t].n === 2 && TYPES[e.t].flow && !e._off && Math.abs(e._Q || 0) >= 1e-12);
  const K = Array.from({ length: N }, () => new Float64Array(N)), rhs = new Float64Array(N), M = new Float64Array(N), x = new Float64Array(N);
  const inflow = new Float64Array(n), supply = new Float64Array(n), w = cp * sim.fluid.rho / 1000;
  const media = (e: El) => (e.Tm == null ? sim.Tamb : e.Tm), inlet = (e: El) => e._n[(e._Q || 0) >= 0 ? 0 : 1];
  const holds = !sim.fresh && !sim.noHeat; // a new circuit starts with temperatures that fit its parts and supplies
  for (const e of lines) { // the outlet has (1 − ε)·T_in + ε·T of the part or medium
    const Q = e._Q!, q = Math.abs(Q), [from, to] = Q > 0 ? e._n : [e._n[1], e._n[0]], eps = e.t === 'lpart' || e.t === 'radiator' ? e._eps : 0;
    supply[from] += q; supply[to] -= q; inflow[to] += q;
    K[to][from] -= q * (1 - eps);
    if (e.t === 'radiator') rhs[to] += q * eps * media(e); else if (eps) K[to][n + parts.indexOf(e)] -= q * eps;
    if (holds) { if (e.t === 'lpart') M[from] += lineVol(e) * (1 - follows(e, cp)); else M[to] += lineVol(e); }
  }
  if (holds) for (const e of sim.parts) if (e.t === 'source' && !e._off && e._n && e.Vt! > 0 && inflow[e._n[0]] > 1e-12) M[e._n[0]] += e.Vt!;
  for (let i = 0; i < n; i++) {
    x[i] = nodes[i].T;
    if (nodes[i].fixedT != null && supply[i] > 0) { inflow[i] += supply[i]; rhs[i] += supply[i] * nodes[i].fixedT!; }
    const old = inflow[i] > 1e-12 ? inflow[i] * 1e-9 : 1; // a node without flow keeps its temperature, as does a circuit without any heat exchange
    if (old === 1) { K[i].fill(0); rhs[i] = inflow[i] = M[i] = 0; }
    K[i][i] += inflow[i] + old; rhs[i] += old * nodes[i].T;
  }
  let fastest = 0;
  parts.forEach((e, k) => {
    const i = n + k, C = e.m * (SOLIDS[e.mat] || SOLIDS.al).c + (holds ? lineVol(e) * follows(e, cp) * w : 0), G = e._md * cp * e._eps;
    x[i] = e.T!; M[i] = C / w;
    K[i][i] = (G + e.hamb) / w; K[i][inlet(e)] -= G / w; rhs[i] = (e.P + e.hamb * sim.Tamb) / w;
    fastest = Math.max(fastest, (G + e.hamb) / C);
  });
  const steps = dt > 0 ? clamp(Math.ceil(dt * fastest * 5), 1, 40) : 1, h = GAMMA * (dt > 0 ? dt / steps : 1e-6); // without a step only the nodes without content follow
  const solve = factor(K.map((r, i) => { const a = r.map(v => v * h); a[i] += M[i]; return a; }));
  let X = x;
  for (let s = 0; s < steps; s++) {
    const x0 = X, x1 = solve(x0.map((v, i) => M[i] * v + h * rhs[i])), g = (1 - GAMMA) / GAMMA;
    X = dt > 0 ? solve(x0.map((v, i) => M[i] * (v + g * (x1[i] - v)) + h * rhs[i])) : x1;
  }
  if (dt > 0) parts.forEach((e, k) => { e.T = X[n + k]; });
  nodes.forEach((o, i) => { o.T = X[i]; });
  for (const e of sim.parts) if ((e.t === 'lpart' || e.t === 'radiator') && e._n) {
    e._Tin = nodes[inlet(e)].T;
    const d = e._eps * ((e.t === 'lpart' ? e.T! : media(e)) - e._Tin);
    e._Tout = e._Tin + d; e._Qh = (e.t === 'lpart' ? 1 : -1) * e._md * cp * d;
  }
}
export function liquidThermal(sim: SimState, dt: number) {
  const fl = sim.fluid;
  const nodes = sim.net.nodes, n = nodes.length, els = sim.parts;
  for (const e of els) {
    if (e.t !== 'lpart' && e.t !== 'radiator') continue;
    const md = Math.abs(e._Q || 0) * 1e-3 * fl.rho;
    e._md = md;
    if (e.t === 'radiator') { e._eps = md > 0 ? 1 - Math.exp(-e.UA / (md * fl.cp)) : 0; continue; }
    if (e.T == null) e.T = e.T0;
    const UA = sheet(e) ? sheetUA(e) : 1 / (1 / channelHA(e.dch / 1000, e.Lch, e._Q || 0, fl).hA + Math.max(e.Rc, 0));
    e._UA = UA;
    e._eps = md > 0 ? 1 - Math.exp(-UA / (md * fl.cp)) : 0;
  }
  temperatures(sim, dt);
  // design checks: boiling / cavitation, freezing, flow velocity
  const u = SUBSTANCES[sim.sub], bara = (i: number) => nodes[i].p + 1.01325;
  const pvAt = (i: number) => (!u.sat ? fl.pv || 0 : nodes[i].T >= u.d.Tc ? Infinity : psat(sim.sub, Math.max(nodes[i].T, u.d.Tt)));
  // without a tank or supply the pressure level means nothing; the tank of a closed loop would supply cold liquid in the
  // calculation of the change of state, so a loop stays liquid and only warns
  const ends = openEnds(sim), { free } = ends;
  sim.boils = !!u.sat && nodes.some((x, i) => x.conn && x.T < u.d.Tc && bara(i) < pvAt(i) * (1 - 1e-9) && els.some(e => e._n && !e._off && e.t !== 'wire' && !free(e) && !ends.loop(e) && e._n.includes(i)));
  for (const e of els) {
    if (e.t === 'wire' || e._off || !e._n) continue;
    const w: WarningLike[] = [], bi = free(e) ? null : e._n.find(i => bara(i) < pvAt(i));
    if (bi != null) {
      const pv = pvAt(bi), T = nodes[bi].T, tb = u.sat ? tsat(sim.sub, bara(bi)) : NaN;
      w.push(!isFinite(pv) ? { text: `above the critical temperature (${fmtNum(u.d!.Tc)} °C) there is no liquid – not calculated`, state: 'limit' }
        : { state: 'boils', fix: 'Raise the pressure (supply/return), reduce losses upstream of this point, or keep the liquid colder.', text: `would boil here: pressure ${fmtBar(Math.max(bara(bi), 0))} abs is below the vapour pressure ${fmtBar(pv)} abs at ${fmtT(T)}${isFinite(tb) ? ` (boils at ${fmtT(tb)})` : ''}; ${ends.loop(e) ? 'evaporation is not calculated in a closed loop' : 'no evaporation is calculated for this substance or state setting'}` });
    } else if (e.t === 'lpump' && e.on && !free(e) && (bara(e._n[0]) - pvAt(e._n[0])) * 1e5 / (fl.rho * 9.81) < 2) w.push({ text: 'NPSH available < 2 m – cavitation risk', fix: 'Place the pump lower or closer to the tank, use a wider / shorter suction line, or raise the suction pressure.' });
    if (e.t === 'lpump' && e.on && e.kind !== 'positive' && !free(e) && (e._Q || 0) < -1e-5) w.push({ text: 'liquid flows back through the running pump: the pressure behind it is higher than the pump can reach', fix: 'Choose a pump with a larger shut-off head (height in metres plus friction), and put a check valve behind it.' });
    if (e.t === 'pipe' && Math.abs(e.dz || 0) > e.lm * 1.0001) w.push({ text: `the pipe is shorter (${fmtNum(e.lm)} m) than its difference in height (${fmtNum(Math.abs(e.dz!))} m)`, fix: 'Enter the length along the pipe; it is at least the difference in height.' });
    if (e.t === 'lpart' && sheet(e)) {
      const q = Math.abs(e._Q || 0) * 60, x = q / e.qdp!;
      if (x > 2) w.push(`${fmtNum(q)} l/min is far above the ${fmtNum(e.qdp!)} l/min of the datasheet, so the values are only a guess`);
      else if (q > 1e-5 && x < 0.5) w.push(`${fmtNum(q)} l/min is far below the ${fmtNum(e.qdp!)} l/min of the datasheet; the part gets hotter in reality`);
    }
    if (e.t === 'lpart' && e.P > 0 && !(Math.abs(e._Q || 0) > 1e-7)) w.push({ text: 'no flow through this part, so it keeps heating up', fix: 'Open the valves and switch the pump on. Both ends must lead on: from a supply or pump, and back to a return, tank or the pump.' });
    if (e.t === 'cyl' && sim.floor != null && e._n.some((i, k) => (!k || e.act !== 'single') && nodes[i].p < sim.floor!)) w.push('the load moves the piston faster than liquid flows in, so a cavity forms: throttle the outflow with a speed controller or use a larger pump');
    if (e.t === 'accu' && (nodes[e._n[0]].p + 1.01325) * 1000 > 4 * e.ppre) w.push(`the gas is compressed to less than a quarter: choose a higher precharge (now ${fmtBarG(e.ppre / 1000 - 1.01325)}), a bladder may be damaged`);
    w.push(e.t === 'lpump' && curveWarn(e, nodes[e._n[1]].p - nodes[e._n[0]].p, fl.rho));
    if (e.t === 'lpump' && e.on && e.kind !== 'positive' && nodes[e._n[0]].p - nodes[e._n[1]].p > 0.02) w.push({ text: 'the pressure before the pump alone drives more than its max. flow: the pump slows the flow instead of raising the pressure', fix: 'Leave the pump out, feed it from an open tank instead of a supply under pressure, or choose one with a larger max. flow.' });
    if (u.sat && e._n.some(i => nodes[i].T < u.d.Tt)) w.push({ text: `below the freezing point (${fmtNum(u.d.Tt)} °C) – solid state is not calculated`, state: 'limit' });
    const D = e.t === 'pipe' || e.t === 'radiator' ? e.dmm / 1000 : e.t === 'lpart' && !sheet(e) ? e.dch / 1000 : 0;
    if (D && e._Q) { const v = tubeState(e._Q, D, fl).v; if (v > 3) w.push({ fix: 'Use a larger inner diameter or less flow; aim for 1–3 m/s in hoses.', text: `velocity ${v.toFixed(1)} m/s > 3 m/s (erosion, noise, pressure surges); ⌀${Math.ceil(D * 1000 * Math.sqrt(v / 3))} mm would bring it below 3 m/s` }); }
    setWarn(e, ...w);
  }
  // liquid properties follow the mean temperature of the circuit (in steps, so that a steady state settles)
  const Tm = nodes.reduce((a, x) => a + x.T, 0) / n;
  if (dt > 0 && u.sat && Math.abs(Tm - sim.propT) > 0.5) sim.propT = Tm;
}
