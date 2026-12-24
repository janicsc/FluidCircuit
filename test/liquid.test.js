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
// Cooled part described by its datasheet: 0.02 K/W and 0.2 bar at 8 l/min, 500 W → 10 K above the inlet
{
  const s = sim([
    { t: 'lsrc', x1: 0, y1: 0, x2: -1, y2: 0, p: 0.2, T: 20 },
    { t: 'lpart', x1: 0, y1: 0, x2: 1, y2: 0, P: 500, m: 2, mat: 'cu', cool: 'sheet', Rth: 0.02, qdp: 8, dpn: 200, T0: 20 },
    { t: 'lsrc', x1: 1, y1: 0, x2: 2, y2: 0, p: 0 },
  ], 'custom');
  run(s, 3600, 1);
  const part = s.elements[1];
  ok(Math.abs(part._Q * 60 - 8) < 0.1 && Math.abs(part.T - 30) < 0.1, `cooled part from the datasheet: ${(part._Q * 60).toFixed(2)} l/min, ${part.T.toFixed(2)} °C (8 l/min, 30 °C)`);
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
  // the water in the channel warms along its way, on average by the share 1 − ε/NTU of the difference to the part
  const Gc = part._md * 4182 * part._eps, water = Math.PI / 4 * 0.008 ** 2 * 2 * 998 * 4182 * (1 - Gc / part._UA), tau = (10 * 900 + water) / Gc, t0 = s.t, T0 = part.T;
  run(s, 6000, 0.5);
  const tRef = tau * Math.log((T0 - 20) / 10);
  ok(part.tHit != null && Math.abs(part.tHit / tRef - 1) < 0.005, `cool-down to 30 °C in ${part.tHit && part.tHit.toFixed(0)} s (analytic ${tRef.toFixed(0)} s, τ = ${tau.toFixed(0)} s)`);
}
// Heat transfer: Dittus–Boelter cross-check of Gnielinski at Re ≈ 20 000
{
  const D = 0.01, Q = 20000 * w.mu / w.rho * Math.PI * D / 4 * 1000; // l/s for Re = 20 000
  const r = channelHA(D, 2, Q, w), Pr = w.mu * w.cp / w.k, db = 0.023 * 20000 ** 0.8 * Pr ** 0.4;
  ok(Math.abs(r.Nu / db - 1) < 0.15, `Nu Gnielinski ${r.Nu.toFixed(0)} vs Dittus–Boelter ${db.toFixed(0)}`);
}
// Pump curve from a datasheet: points of flow over pressure
{
  const { parseCurve, readCurve, flowCurve, TYPES } = globalThis.VAC, LP = TYPES.lpump, close = (a, b, r = 1e-3) => Math.abs(a / b - 1) < r;
  const err = s => { try { parseCurve(s, 'flow'); return ''; } catch (e) { return e.message; } };
  const psi = parseCurve('psi:gpm; 10:1; 0:2', 'flow');
  ok(psi[0][0] === 0 && close(psi[1][0], 0.689476) && close(psi[0][1], 7.570824), 'pump curve: units of the datasheet (psi, gpm), sorted');
  ok(readCurve('psi:gpm; 10:1; 0:2', 'flow').xu === 'psi' && close(parseCurve('m:m³/h; 0:6; 10:0', 'flow')[1][0], 0.981), 'pump curve: units are kept, head in m of water');
  ok(err('1:2') && err('1:2; 1:3') && err('0:0; 1:0') && err('foo:bar; 0:1; 1:0') && !err('0:4; 1:0'), `pump curve: readable errors ("${err('1:2; 1:3')}")`);
  const cent = 'bar:l/min; 0.2:5; 0.6:4; 1:2.4; 1.4:0', c = flowCurve({ t: 'lpump', curve: cent });
  let mono = true; for (let x = 0; x < 1.6; x += 0.001) if (c.q(x + 0.001) > c.q(x) + 1e-12) mono = false;
  ok(mono && [[0.2, 5], [0.6, 4], [1, 2.4]].every(([x, q]) => close(c.q(x), q, 1e-9)) && c.q(0) === 5 && c.q(1.4) === 0, 'pump curve: passes through the points, falls without overshoot, held below the first point');
  const g = flowCurve({ curve: '0:3; 4:2' }); // ends with flow: goes on straight, at most to twice the pressure
  ok(close(g.q(6), 1) && g.end === 8 && flowCurve({ curve: '0:3; 4:3' }).end === 8, 'pump curve: goes on above the last point until the flow is 0');
  // operating point against a Kv valve: curve and valve meet
  const at = (e, fluid) => {
    const s = sim([{ t: 'source', x1: 0, y1: 0, x2: 0, y2: 1, p: 1013.25 }, Object.assign({ t: 'lpump', x1: 0, y1: 0, x2: 1, y2: 0, on: true }, e),
      { t: 'cvalve', x1: 1, y1: 0, x2: 2, y2: 0, spec: 'kv', Kv: 0.15, sw: false }, { t: 'source', x1: 2, y1: 0, x2: 2, y2: 1, p: 1013.25 }], fluid);
    run(s, 5, 0.1); const p = s.elements[1]; return { Q: p._Q * 60, dp: s.nodeP(p, 1) - s.nodeP(p, 0), rho: s.fluid.rho, warn: p.warn, q2: s.elements[2]._Q * 60 };
  };
  for (const [name, e] of [['centrifugal', { kind: 'centrifugal', curve: cent }], ['gear', { kind: 'positive', curve: 'psi:l/min; 5:3.4; 30:3.1; 60:2.1' }], ['flow rising with pressure at first', { kind: 'positive', curve: '0.3:2.5; 0.6:2.54; 1.5:2.4; 3:0.2' }]]) {
    const r = at(e), k = e.kind === 'positive' ? 1 : r.rho / 1000;
    ok(close(r.Q, flowCurve({ curve: e.curve }).q(r.dp / k)) && close(r.Q, 0.15 * 1000 / 60 * Math.sqrt(r.dp * 1000 / r.rho), 2e-3) && close(r.q2, r.Q), `${name}: ${r.Q.toFixed(2)} l/min at ${r.dp.toFixed(2)} bar lies on the pump curve and the valve curve`);
  }
  const hi = at({ kind: 'positive', curve: '0:9; 0.1:8.9' });
  ok(/last point of the pump curve/.test(hi.warn) && !/last point/.test(at({ kind: 'centrifugal', curve: cent }).warn || ''), 'a pump working above its last point is reported');
  const w20 = { fluid: { rho: 998.2 } }, off = { t: 'lpump', kind: 'centrifugal', curve: cent, on: false };
  ok(LP.flow({ kind: 'centrifugal', curve: cent, on: true }, 0, 2, w20) < 0 && LP.flow(off, 1, 0, w20) > 0 && Math.abs(LP.flow(off, 0, 0, w20)) < 1e-12, 'centrifugal pump with a curve: flow back above the shut-off pressure, passage when off');
  ok(close(LP.flow({ kind: 'centrifugal', curve: cent, on: true }, 0, 0.6 * 1.2, { fluid: { rho: 1200 } }) * 60, 4), 'centrifugal pump: pressure of the curve grows with the density of the liquid');
}
{ // height difference: weight of the column at rest, and a pump that lifts water into an open tank
  const PATM = globalThis.VAC.PATM, mk = (t, x1, x2, p) => Object.assign({ t, x1, y1: 0, x2, y2: x1 === x2 ? 1 : 0 }, p), at = els => { const s = sim(els); run(s, 20, 0.2); return s; };
  const PT = { dmm: 20, lm: 10, ends: false }, tank = x => mk('source', x, x, { p: PATM }), fl = at([tank(0)]).fluid, rho = fl.rho, g = 9.81;
  const a = at([tank(0), mk('pipe', 0, 1, { ...PT, dz: -8 }), mk('gauge', 1, 1, {})]), pb = a.nodeP(a.elements[2]);
  ok(Math.abs(pb / (rho * g * 8 / 1e5) - 1) < 1e-3, `8 m below an open tank: ${pb.toFixed(3)} bar(g) = ρ·g·h`);
  const lift = dz => { const s = at([tank(0), mk('lpump', 0, 1, { H0: 12, Qmax: 40 }), mk('pipe', 1, 2, { ...PT, dz }), tank(2)]), e = s.elements[2]; return [e._Q * 60, s.nodeP(e, 0)]; };
  const [q, p] = lift(8), loss = tubeDp(q / 6e4, 0.02, 10, 0, 1.5e-6, fl) / 1e5;
  ok(Math.abs(p - rho * g * 8 / 1e5 - loss) < 2e-3 && Math.abs(p - rho * g * 12 * (1 - (q / 40) ** 2) / 1e5) < 0.01, `pump lifts ${q.toFixed(1)} l/min by 8 m: ${p.toFixed(3)} bar = height + friction ${loss.toFixed(3)} bar`);
  ok(lift(0)[0] > q && lift(13)[0] < 0, 'level it delivers more, and it cannot lift water by 13 m with a shut-off head of 12 m');
}
process.exit(fails ? 1 : 0);
