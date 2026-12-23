/* Gas flow through tubes, orifices and datasheet parts.
 * Units: pressure mbar, conductance l/s, throughput (pV flow) mbar·l/s, length cm, area cm².
 * Formulas follow "Fundamentals of Vacuum Technology" (Leybold), ch. 1.5, 2, 3.
 */
import { clamp } from './format.ts';
import type { Ctx, Gas } from './types.ts';

// Gas data. mol/lam = conductance factors relative to air (Table 1.1),
// ion = ionization-gauge correction factor, true = indicated·ion (Table 3.2).
export const GASES: Record<string, Gas> = {
  air: { name: 'Air', M: 29, mol: 1.0, lam: 1.0, ion: 1.0, g: 1.4 },
  N2: { name: 'Nitrogen N₂', M: 28, mol: 1.018, lam: 1.03, ion: 1.0, g: 1.4 },
  O2: { name: 'Oxygen O₂', M: 32, mol: 0.947, lam: 0.91, ion: 1.0, g: 1.4 },
  Ar: { name: 'Argon Ar', M: 40, mol: 0.85, lam: 0.82, ion: 0.83, g: 1.67 },
  He: { name: 'Helium He', M: 4, mol: 2.64, lam: 0.92, ion: 6.9, g: 1.67 },
  H2: { name: 'Hydrogen H₂', M: 2, mol: 3.77, lam: 2.07, ion: 2.4, g: 1.41 },
  H2O: { name: 'Water vapor H₂O', M: 18, mol: 1.263, lam: 1.73, ion: 1.0, g: 1.33 },
  CO2: { name: 'Carbon dioxide CO₂', M: 44, mol: 0.808, lam: 1.26, ion: 0.69, g: 1.3 },
};

// ---- Conductance formulas -------------------------------------------
// Knudsen equation (1.26) for a long round tube, air at 20 °C, d/l in cm.
export function knudsenC(d: number, l: number, pm: number, gas: Gas) {
  const dp = d * pm;
  const lam = 135 * d ** 4 / l * pm * gas.lam;
  const mol = 12.1 * d ** 3 / l * (1 + 192 * dp) / (1 + 237 * dp) * gas.mol;
  return lam + mol;
}
// Orifice of area A (cm²): molecular (1.30) blended with viscous (1.29, Prandtl).
// Reduced flow of a thin orifice into vacuum, G = Q/Q_molecular, from the measurements of Fujimoto & Usami
// (air, L/R 0.05–25; Sharipov & Seleznev, J. Phys. Chem. Ref. Data 27 (1998) eq. 4.14), valid for δ < 11.
export const gFU = (dl: number) => 1 + (0.4733 + 0.6005 / Math.sqrt(dl)) / (1 + 4.559 / dl + 3.094 / (dl * dl));
// rarefaction parameter δ = a·p/(μ·v0) of an aperture of diameter d [cm] at p [mbar]
export function rarefaction(d: number, p: number, gas: Gas) {
  const mu = gas.mu || 1.82e-5 / (gas.lam || 1), v0 = Math.sqrt(2 * 8.314 * (gas.T || 293.15) / (gas.M / 1000));
  return (d / 200) * (p * 100) / (mu * v0);
}
// opt.cd: discharge coefficient of the viscous (choked / Prandtl) flow; opt.fu: molecular→viscous weighting
// from the measured orifice flow (instead of the generic d·p weighting used for tube entrances)
export function orificeC(A: number, d: number, p1: number, p2: number, gas: Gas, opt?: { cd?: number; fu?: boolean }) {
  const hi = Math.max(p1, p2), lo = Math.min(p1, p2);
  const pm = (p1 + p2) / 2;
  const cMol = 11.6 * A * gas.mol;
  const del = hi > 0 ? Math.min(lo / hi, 0.999) : 0.999;
  let cVis;
  if (del <= 0.528) cVis = 20 * A / (1 - del);
  else {
    cVis = 76.6 * del ** 0.712 * Math.sqrt(1 - del ** 0.288) * A / (1 - del);
  }
  cVis = Math.min(cVis, 200 * A) * (gas.lamO || gas.lam) * (opt && opt.cd! > 0 ? opt!.cd! : 1); // regularise Q∝√Δp at Δp→0
  let w;
  if (opt && opt.fu) { const dl = Math.max(rarefaction(d, hi, gas), 1e-6); w = dl > 11 ? 1 : clamp((gFU(dl) - 1) / 0.4733, 0, 1); }
  else w = (d * pm) / (d * pm + 0.08); // 0 = molecular, 1 = viscous (λ vs d)
  return (1 - w) * cMol + w * cVis;
}
// Tube incl. entrance aperture in series (good for short tubes too).
export function tubeC(d: number, l: number, p1: number, p2: number, gas: Gas, bend?: number) {
  const leff = Math.max(l + 1.33 * (bend || 0) / 180 * d, 1e-3); // (1.32)
  const pm = (p1 + p2) / 2;
  const ck = knudsenC(d, leff, pm, gas);
  const co = orificeC(Math.PI * d * d / 4, d, p1, p2, gas);
  return 1 / (1 / ck + 1 / co);
}
export function flowRegime(d: number, pm: number) {
  const dp = d * pm;
  if (dp < 1e-2) return 'molecular';
  if (dp > 0.6) return 'viscous (laminar)';
  return 'Knudsen (transition)';
}

// ---- Friction factor (shared by gas and liquid) ------------------------------
// Exact Colebrook–White solution (Clamond 2009). Laminar 64/Re up to Re 2000,
// Colebrook from Re 2300, linear bridge in between (keeps the solver smooth;
// in the transition band Colebrook is the conservative design value).
export function colebrook(Re: number, eD: number) {
  const X1 = eD * Re * 0.12396818633541755, X2 = Math.log(Re) - 0.7793974884556819;
  let F = X2 - 0.2, X1F = X1 + F, X1F1 = 1 + X1F;
  let E = (Math.log(X1F) - 0.2) / X1F1;
  F -= (X1F1 + 0.5 * E) * E * X1F / (X1F1 + E * (1 + E / 3));
  X1F = X1 + F; X1F1 = 1 + X1F;
  E = (Math.log(X1F) + F - X2) / X1F1;
  F -= (X1F1 + 0.5 * E) * E * X1F / (X1F1 + E * (1 + E / 3));
  return 1.3254745276195995 / (F * F);
}
const RE_LAM = 2000, RE_TURB = 2300;
export function fricF(Re: number, eD: number) {
  if (!(Re > 0)) return 0;
  if (Re <= RE_LAM) return 64 / Re;
  if (Re >= RE_TURB) return colebrook(Re, eD || 0);
  const w = (Re - RE_LAM) / (RE_TURB - RE_LAM);
  return (1 - w) * 64 / RE_LAM + w * colebrook(RE_TURB, eD || 0);
}
export const regimeOf = (Re: number) => (Re < RE_TURB ? 'laminar' : Re < 4000 ? 'transitional' : 'turbulent');

// ---- Gas flow from 10⁻⁶ mbar to several bar -------------------------------
// Viscous part: compressible isothermal pipe flow (Crane TP-410 eq. 1-6 form)
//   p₁² − p₂² = G²·R·T·(f·L/D + K + 2·ln(p₁/p₂)),  f from Colebrook / 64/Re,
// limited by the isothermal choking condition at the exit (Ma = 1/√γ, i.e.
// G ≤ p₂/√(RT)) and by an isentropic inlet nozzle. Molecular/transition part:
// Clausing transmission probability (Santeler approximation, < 1 %) times the
// Knudsen transition factor of eq. 1.26. Laminar + slip reproduce eq. 1.26.
export const T0 = 293.15, MU_AIR = 18.2e-6;
const gasProps = (gas: Gas) => ({ mu: gas.mu || MU_AIR / gas.lam, RT: 8314.46 / gas.M * (gas.T || T0), g: gas.g || 1.4 });

// Solve R·T·G²·(f(Re)·L/D + Kt) = X for the mass flux G [kg/(m²·s)], X = p₁² − p₂² [Pa²]
export function massFlux(X: number, D: number, L: number, K: number, mu: number, RT: number, eps?: number) {
  if (!(X > 0)) return 0;
  const LD = L / D, eD = (eps || 0) / D;
  const h = (G: number) => RT * G * G * (fricF(G * D / mu, eD) * LD + K) - X;
  let hi = Infinity; // f ≥ 64/Re and K bound
  if (LD > 0) hi = X * D / (64 * mu * RT * LD);
  if (K > 0) hi = Math.min(hi, Math.sqrt(X / (RT * K)));
  if (!isFinite(hi)) return 0;
  let lo = 0, G = hi;
  for (let i = 0; i < 60; i++) { // safeguarded Newton (h is increasing in G)
    const hG = h(G);
    if (hG > 0) hi = G; else lo = G;
    const dG = G * 1e-7, d = (h(G + dG) - hG) / dG;
    let Gn = G - hG / d;
    if (!(Gn > lo && Gn < hi)) Gn = (lo + hi) / 2;
    if (Math.abs(Gn - G) <= 1e-10 * G) return Gn;
    G = Gn;
  }
  return G;
}

// Exit pressure p* [Pa] of isothermally choked flow, G = p*/√(RT), or P2 if the flow does not choke.
// With this G the pipe equation has p* as its only unknown: h(p) = p²·(1 + f(Re)·L/D + K + 2·ln(P1/p)) − P1² = 0,
// h increases with p, and h(P2) ≥ 0 means that the flow stays below the choking limit.
function chokedExit(P1: number, P2: number, D: number, L: number, K: number, mu: number, sq: number, eps: number) {
  const LD = L / D, eD = eps / D, X = P1 * P1;
  const h = (p: number) => p * p * (1 + fricF(p * sq * D / mu, eD) * LD + K + 2 * Math.log(P1 / p)) - X;
  if (P2 >= P1 || (P2 > 0 && h(P2) >= 0)) return P2;
  let lo = Math.max(P2, 0), hi = P1, p = P1 / Math.sqrt(1 + K + 0.02 * LD);
  if (!(p > lo)) p = (lo + hi) / 2;
  for (let i = 0; i < 60; i++) { // safeguarded Newton
    const hp = h(p);
    if (hp > 0) hi = p; else lo = p;
    const dp = p * 1e-7, d = (h(p + dp) - hp) / dp;
    let n = p - hp / d;
    if (!(n > lo && n < hi)) n = (lo + hi) / 2;
    if (Math.abs(n - p) <= 1e-11 * p) return n;
    p = n;
  }
  return p;
}

export interface TubeFlow {
  /** mbar·l/s, > 0 from the first to the second end */ Q: number;
  /** mass flux kg/(m²·s) */ G: number; Re: number; choked: boolean; regime: string;
  /** mean and exit velocity m/s */ v: number; vExit: number;
}
// p1 ≥ p2 expected
export function gasTubeFwd(dcm: number, lcm: number, K: number, p1: number, p2: number, gas: Gas, bend?: number, epsMm?: number): TubeFlow {
  const { mu, RT, g } = gasProps(gas);
  const D = dcm / 100, L = lcm / 100, A = Math.PI * D * D / 4, eps = (epsMm || 0) / 1000;
  const P1 = p1 * 100, P2 = p2 * 100;
  const sq = 1 / Math.sqrt(RT), Pc = chokedExit(P1, P2, D, L, K, mu, sq, eps);
  let choked = Pc > P2, G = choked ? Pc * sq : massFlux(P1 * P1 - P2 * P2, D, L, K + 2 * Math.log(P1 / P2), mu, RT, eps);
  const Gin = P1 * Math.sqrt(g / RT) * (2 / (g + 1)) ** ((g + 1) / (2 * (g - 1)));
  if (G > Gin) { G = Gin; choked = true; }
  const Qv = G * A * RT * 10; // Pa·m³/s → mbar·l/s
  const leff = Math.max(lcm + 1.33 * (bend || 0) / 180 * dcm, 1e-4);
  const dp = dcm * (p1 + p2) / 2, r = dcm / 2;
  const tp = 1 / (1 + 3 * leff / (8 * r) * (1 + 1 / (3 * (1 + leff / (7 * r))))); // Clausing (Santeler)
  const cM = 11.6 * Math.PI * dcm * dcm / 4 * tp * gas.mol * (1 + 192 * dp) / (1 + 237 * dp);
  // slip term fades out in fully viscous flow, where friction/choking govern
  const Qm = (p1 - p2) * cM / (1 + (dp / 2) ** 2);
  const Re = G * D / mu;
  const regime = dp < 1e-2 ? 'molecular' : dp < 0.6 ? 'Knudsen (transition)' : choked ? 'choked' : regimeOf(Re);
  return { Q: Qv + Qm, G, Re, choked, regime, v: G / (((p1 + p2) / 2 * 100) / RT), vExit: G * RT / (choked ? G / sq : P2) };
}
export function gasTube(dcm: number, lcm: number, K: number, pa: number, pb: number, gas: Gas, bend?: number, eps?: number): TubeFlow {
  if (pa >= pb) return gasTubeFwd(dcm, lcm, K, pa, pb, gas, bend, eps);
  const r = gasTubeFwd(dcm, lcm, K, pb, pa, gas, bend, eps); r.Q = -r.Q; return r;
}

// Datasheet flow elements (forward, p1 ≥ p2, mbar abs) → viscous throughput mbar·l/s
export function isoQ(C: number, b: number, p1: number, p2: number, gas: Gas) { // ISO 6358: q = C·p₁·√(1 − ((r−b)/(1−b))²)
  const r = p2 / p1, r0 = 0.999;
  let phi;
  if (r <= b) phi = 1;
  else { const x = (Math.min(r, r0) - b) / (1 - b); phi = Math.sqrt(Math.max(0, 1 - x * x)); if (r > r0) phi *= (1 - r) / (1 - r0); }
  return C * p1 * phi * gas.mol;
}
export function kvQ(Kv: number, p1: number, p2: number, gas: Gas) { // VDI/VDE 2173 for gases, Kv in m³/h
  const b1 = p1 / 1000, b2 = p2 / 1000, rhoN = 1.293 * gas.M / 29, T = gas.T || T0;
  let QN;
  if (b2 <= b1 / 2) QN = 257 * Kv * b1 / Math.sqrt(rhoN * T);
  else {
    const dp = b1 - b2, d0 = 1e-4 * b1;
    QN = 514 * Kv * Math.sqrt(Math.max(dp, d0) * b2 / (rhoN * T));
    if (dp < d0) QN *= dp / d0;
  }
  return QN * 1013 * (T / 273.15) / 3.6; // m³(n)/h → mbar·l/s at 20 °C
}

// Standard flow [l/min at 20 °C, 1013 mbar] of a throughput Q [mbar·l/s] at the gas temperature
export const slm = (Q: number, ctx?: Ctx) => Math.abs(slmOf(Q, ctx));
export const slmOf = (Q: number, ctx?: Ctx) => Q * 60 / 1013 * T0 / ((ctx && ctx.gas && ctx.gas.T) || T0); // with its direction

// Conductance of the flow meter in gases, l/s: 0.02 % pressure drop at 2000 l/s
export const METER_C = 1e7;
