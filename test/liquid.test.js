// Run: node test/liquid.test.js
for (const f of ['substance-data', 'core']) require('../js/' + f + '.js');
const { Sim, FLUIDS, SOLIDS, tubeDp, tubeQ, channelHA } = globalThis.VAC;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const w = FLUIDS.water20;
function sim(els, fluid) { const s = new Sim('water'); if (fluid) s.sub = fluid; s.elements = els; s.reset(); return s; }
const run = (s, T, dt) => { while (s.t < T - 1e-9) s.step(dt); };

// Poiseuille: 4 mm × 1 m, Δp = 10 mbar
{
  const q = tubeQ(1000, 0.004, 1, 0, 0, w), ref = Math.PI * 0.004 ** 4 * 1000 / (128 * w.mu * 1);
  ok(Math.abs(q / ref - 1) < 1e-6, `laminar ${(q * 6e4).toFixed(4)} l/min = Poiseuille ${(ref * 6e4).toFixed(4)}`);
}
// Turbulent smooth tube: 8 mm × 2 m at 10 l/min vs Blasius
{
  const Q = 10 / 6e4, D = 0.008, v = Q / (Math.PI * D * D / 4), Re = w.rho * v * D / w.mu;
  const ref = 0.3164 * Re ** -0.25 * 2 / D * w.rho * v * v / 2, dp = tubeDp(Q, D, 2, 0, 0.0015e-3, w);
  ok(Math.abs(dp / ref - 1) < 0.05, `turbulent Δp ${(dp / 1e5).toFixed(3)} bar vs Blasius ${(ref / 1e5).toFixed(3)} bar (Re ${Re.toFixed(0)})`);
  ok(Math.abs(tubeQ(dp, D, 2, 0, 0.0015e-3, w) / Q - 1) < 1e-8, 'tubeQ inverts tubeDp');
}
// Kv definition: Kv = 1 m³/h at Δp = 1 bar water
{
  const s = sim([
    { t: 'lsrc', x1: 0, y1: 0, x2: -1, y2: 0, p: 1, T: 20 },
    { t: 'lfit', x1: 0, y1: 0, x2: 1, y2: 0, spec: 'kv', Kv: 1 },
    { t: 'lsrc', x1: 1, y1: 0, x2: 2, y2: 0, p: 0, T: 20 },
  ]);
  s.step(1);
  ok(Math.abs(s.elements[1]._Q * 3.6 * Math.sqrt(0.998) - 1) < 2e-3, `Kv 1 at 1 bar: ${(s.elements[1]._Q * 3.6).toFixed(4)} m³/h`);
}
// Smallest-diameter estimate: K = 1.05 rounded / 1.5 sharp, + 0.9 for a 90° elbow, at the narrowest bore
{
  const T = globalThis.VAC.TYPES.cvalve.liq, ctx = { fluid: w };
  const q = (o, dp = 1) => T.flow(Object.assign({ spec: 'dia', deq: 6, open: true }, o), dp, 0, ctx);
  for (const [inlet, shape, K] of [['round', 'straight', 1.05], ['sharp', 'straight', 1.5], ['round', 'elbow', 1.95], ['sharp', 'elbow', 2.4]]) {
    const ideal = Math.PI * 0.006 ** 2 / 4 * Math.sqrt(2e5 / (w.rho * K)) * 1000; // without wall friction
    const r = q({ inlet, shape }) / ideal, same = q({ inlet, shape }) / T.flow({ spec: 'K', K, d: 6, open: true }, 1, 0, ctx);
    ok(r > 0.98 && r <= 1 && Math.abs(same - 1) < 1e-9, `liquid smallest ⌀6 mm ${inlet}/${shape}: K ${K} (${(r * 100).toFixed(1)} % of frictionless flow)`);
    const kv = parseFloat(T.info({ spec: 'dia', deq: 6, inlet, shape }, 1, 0).find(x => x[0] === 'Estimated Kv')[1]);
    ok(Math.abs(kv / (ideal * 3.6 * Math.sqrt(w.rho / 1000)) - 1) < 0.01, `  shown Kv ${kv} m³/h matches`);
  }
  ok(Math.abs(q({ inlet: 'sharp' }) + T.flow({ spec: 'dia', deq: 6, open: true, inlet: 'sharp' }, 0, 1, ctx)) < 1e-12, 'liquid smallest ⌀: same flow in both directions');
}
// Pump operating point: centrifugal pump against a Kv = 1 valve between two reservoirs
{
  const s = sim([
    { t: 'lsrc', x1: 0, y1: 0, x2: -1, y2: 0, p: 0 },
    { t: 'lpump', x1: 0, y1: 0, x2: 1, y2: 0, H0: 30, Qmax: 40 },
    { t: 'lvalve', x1: 1, y1: 0, x2: 2, y2: 0, Kv: 1 },
    { t: 'lsrc', x1: 2, y1: 0, x2: 3, y2: 0, p: 0 },
  ]);
  run(s, 1, 0.1);
  const Q = s.elements[1]._Q, rise = s.nodeP(s.elements[1], 1);
  const curve = 998 * 9.81 * 30 / 1e5 * (1 - (Q * 60 / 40) ** 2), valve = 0.998 * (Q * 3.6) ** 2;
  ok(Math.abs(rise - curve) < 0.02 * curve && Math.abs(rise - valve) < 0.02 * valve, `operating point ${(Q * 60).toFixed(2)} l/min at ${rise.toFixed(3)} bar (curve ${curve.toFixed(3)}, valve ${valve.toFixed(3)})`);
}
// Energy balance: 1 kW part cooled with water from 2 bar supply
{
  const s = sim([
    { t: 'lsrc', x1: 0, y1: 0, x2: -1, y2: 0, p: 2, T: 18 },
    { t: 'lpipe', x1: 0, y1: 0, x2: 1, y2: 0, d: 8, L: 3 },
    { t: 'lpart', x1: 1, y1: 0, x2: 2, y2: 0, P: 1000, m: 5, mat: 'al', dch: 6, Lch: 1, K: 3, T0: 18 },
    { t: 'lpipe', x1: 2, y1: 0, x2: 3, y2: 0, d: 8, L: 3 },
    { t: 'ltemp', x1: 2, y1: 0, x2: 2, y2: 1 },
    { t: 'lsrc', x1: 3, y1: 0, x2: 4, y2: 0, p: 0 },
  ]);
  run(s, 3600, 1);
  const part = s.elements[2], Q = part._Q, md = Q * 1e-3 * s.fluid.rho;
  const dT = 1000 / (md * s.fluid.cp), Tout = s.nodeT(s.elements[4]);
  ok(Math.abs(part._Qh - 1000) < 1, `steady state: heat to coolant ${part._Qh.toFixed(1)} W = load`);
  ok(Math.abs(Tout - 18 - dT) < 0.01, `coolant ΔT ${(Tout - 18).toFixed(3)} K = P/(ṁ·cp) ${dT.toFixed(3)} K at ${(Q * 60).toFixed(2)} l/min`);
  ok(part.T > Tout, `part ${part.T.toFixed(2)} °C above coolant outlet`);
}
// Cool-down: 10 kg Al at 80 °C, no load → exponential towards supply temperature
{
  const s = sim([
    { t: 'lsrc', x1: 0, y1: 0, x2: -1, y2: 0, p: 1, T: 20 },
    { t: 'lpart', x1: 0, y1: 0, x2: 1, y2: 0, P: 0, m: 10, mat: 'al', dch: 8, Lch: 2, K: 3, T0: 80, target: 30, tdir: 'down' },
    { t: 'lsrc', x1: 1, y1: 0, x2: 2, y2: 0, p: 0 },
  ], 'custom'); // constant properties (own liquid with the values of water at 20 °C), as in the analytic solution
  s.step(0.01); s.startTimer();
  const part = s.elements[1];
  const Gc = part._md * 4182 * part._eps, tau = 10 * 900 / Gc, t0 = s.t, T0 = part.T;
  run(s, 6000, 0.5);
  const tRef = tau * Math.log((T0 - 20) / 10);
  ok(part.tHit != null && Math.abs(part.tHit / tRef - 1) < 0.01, `cool-down to 30 °C in ${part.tHit && part.tHit.toFixed(0)} s (analytic ${tRef.toFixed(0)} s, τ = ${tau.toFixed(0)} s)`);
}
// Heat transfer: Dittus–Boelter cross-check of Gnielinski at Re ≈ 20 000
{
  const D = 0.01, Q = 20000 * w.mu / w.rho * Math.PI * D / 4 * 1000; // l/s for Re = 20 000
  const r = channelHA(D, 2, Q, w), Pr = w.mu * w.cp / w.k, db = 0.023 * 20000 ** 0.8 * Pr ** 0.4;
  ok(Math.abs(r.Nu / db - 1) < 0.15, `Nu Gnielinski ${r.Nu.toFixed(0)} vs Dittus–Boelter ${db.toFixed(0)}`);
}
process.exit(fails ? 1 : 0);
