/* Cylinder, 4/2 valve and speed controller: compared with hand calculations. */
'use strict';
globalThis.window = globalThis;
require('../js/substance-data.js'); require('../js/core.js');
const { VAC } = globalThis, { Sim, PATM } = VAC, G = 16;
let bad = 0, id = 0;
const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) bad++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.abs(b);
const E = (t, x1, y1, x2, y2, p = {}) => ({ id: ++id, t, x1: x1 * G, y1: y1 * G, x2: x2 * G, y2: y2 * G, ...p });
const src = (x, y, p) => E('source', x, y, x, y - 3, { p });
function sim(sub, els) { const s = new Sim(sub); s.elements = els; s.reset(); return s; }
const run = (s, t, dt) => { for (const end = s.t + t; s.t < end - 1e-9;) s.step(dt); };
const A = d => Math.PI * d * d / 4e6;

// 4/2 valve with a cylinder: P (0,0), A (8,0), B (8,3), R (0,3)
const drive = (sub, first, cyl, valve = {}) => sim(sub, [...first, E('valve4', 0, 0, 8, 0, { tsw: 0, Kv: 3, ...valve }), src(0, 3, PATM), E('cyl', 8, 0, 20, 0, cyl), E('wire', 8, 3, 20, 3), E('wire', 20, 3, 20, 0)]);
const part = (s, t) => s.elements.find(e => e.t === t);

// ---- Hydraulic: speed = flow / area, pressure = (load + friction) / area
{
  const s = drive('oil46', [src(0, 8, PATM), E('lpump', 0, 8, 0, 0, { kind: 'positive', Qset: 10, prelief: 200 })], { dbore: 40, drod: 25, stroke: 300, load: 10000, fric: 200, mass: 100 }, { on: true });
  const c = part(s, 'cyl');
  run(s, 1, 0.05);
  ok(near(c._v, 10 / 60000 / A(40), 2e-3), `hydraulic cylinder: ${(c._v * 1000).toFixed(1)} mm/s from 10 l/min`);
  ok(near(s.nodeP(c, 0), 10200 / A(40) / 1e5, 0.01), `… at ${s.nodeP(c, 0).toFixed(1)} bar for 10 kN + 200 N friction`);
  ok(near(c._Q2 / c._Q, 1 - (25 / 40) ** 2, 1e-6), '… returns less oil from the rod end, by the area of the rod');
  run(s, 2, 0.05);
  ok(c._x === 0.3 && near(c._out, 0.3 * A(40) * 60000 / 10, 0.03), `… full stroke in ${c._out.toFixed(2)} s`);
}
// ---- A load that runs ahead of the pump: the pressure stays above zero absolute, the cavity is filled again
{
  const s = drive('oil46', [src(0, 8, PATM), E('lpump', 0, 8, 0, 0, { kind: 'positive', Qset: 3, prelief: 200 })], { dbore: 40, drod: 25, stroke: 300, load: 7000, fric: 200, mass: 100, start: 100 }), c = part(s, 'cyl');
  let low = 0, warned = false, tIn = null;
  for (let i = 0; i < 600; i++) { s.step(0.01); low = Math.min(low, s.nodeP(c, 1)); warned = warned || /cavity/.test(c.warn); if (tIn == null && c._x === 0) tIn = s.t; }
  ok(low < -0.9 && low > -PATM / 1000 && warned && tIn < 2, `cylinder pulled by its load: at least ${low.toFixed(3)} bar(g), retracted after ${tIn && tIn.toFixed(2)} s, with a warning`);
  ok(s.nodeP(c, 1) > 100 && !/cavity/.test(c.warn), '… afterwards the pump fills the cavity and the pressure rises');
}
// ---- Accumulator: p·Vⁿ of the gas is kept, the liquid that went in comes out again
for (const [gasn, n] of [['slow', 1], ['fast', 1.4]]) {
  const s = sim('oil46', [src(0, 8, PATM), E('lpump', 0, 8, 0, 0, { kind: 'positive', Qset: 6, prelief: 300 }), E('accu', 0, 0, 0, -3, { V: 1, ppre: 60000 + PATM, gasn }), E('needle', 0, 0, 8, 0, { amax: 1, open: 0 }), src(8, 0, PATM)]);
  const a = part(s, 'accu'), pump = part(s, 'lpump'), valve = part(s, 'needle');
  run(s, 3, 0.1);
  const p = (60000 + PATM) / 1000 / (1 - a._vl) ** n; // a little oil stays in the lines
  ok(near(a._vl, 0.3, 0.05) && near(s.nodeP(a, 0) + PATM / 1000, p, 5e-3), `accumulator (${gasn}): 0.3 l from the pump → ${(s.nodeP(a, 0) + PATM / 1000).toFixed(1)} bar abs (${p.toFixed(1)})`);
  pump.on = false; s.rebuild(); run(s, 20, 0.5);
  ok(near(s.nodeP(a, 0) + PATM / 1000, p, 0.01), `… holds the pressure while the pump is off (${s.nodeP(a, 0).toFixed(1)} bar)`);
  valve.open = 100; s.rebuild(); let out = 0;
  for (let i = 0; i < 400; i++) { s.step(0.1); out += valve._Q * 0.1; }
  ok(a._vl < 1e-3 && near(out, 0.3, 0.05), `… and gives ${out.toFixed(3)} l back`);
}
// ---- Hydraulic motor: speed = flow / displacement, pressure = torque / displacement, each with the root of the efficiency
{
  const k = Math.sqrt(0.85), s = sim('oil46', [src(0, 8, PATM), E('lpump', 0, 8, 0, 0, { kind: 'positive', Qset: 20, prelief: 200 }), E('hmotor', 0, 0, 8, 0, { disp: 16, torq: 10, eta: 85 }), src(8, 0, PATM)]), m = part(s, 'hmotor');
  run(s, 2, 0.05);
  const n = 20 * k / 0.016, dp = 2 * Math.PI * 10 / 16e-6 / k / 1e5 + 2 * n / 1500;
  ok(near(VAC.speed(m), n, 2e-3) && near(s.nodeP(m, 0), dp, 5e-3), `hydraulic motor: ${VAC.speed(m).toFixed(0)} rpm at ${s.nodeP(m, 0).toFixed(1)} bar (${n.toFixed(0)}, ${dp.toFixed(1)})`);
  m.torq = 100; s.rebuild(); run(s, 5, 0.05);
  ok(Math.abs(VAC.speed(m)) < 1 && near(s.nodeP(m, 0), 200, 0.11), `… stops when the load needs more than the pump can give (${VAC.speed(m).toFixed(2)} rpm, ${s.nodeP(m, 0).toFixed(1)} bar)`);
}
// ---- Pneumatic: amount of gas is kept, final forces, spring return
{
  const s = sim('air', [E('chamber', 0, 0, 0, 4, { V: 1, A: 0, p0: 5000 }), E('cyl', 0, 0, 10, 0, { act: 'single', dbore: 50, drod: 20, stroke: 100, spring: 100, load: 0, fric: 0, mass: 1 })]);
  const c = part(s, 'cyl'), V = x => 1 + 0.001 + A(50) * 1000 * (x + 0.005), n0 = 5000 * V(0) - (5000 - s.nodeP(c, 0)) * 0;
  run(s, 1, 0.05);
  ok(c._x === 0.1 && near(s.nodeP(c, 0) * V(0.1), n0, 2e-3), `closed vessel and cylinder: p·V is kept, ${s.nodeP(c, 0).toFixed(0)} mbar after the stroke`);
}
{
  const s = drive('air', [src(0, 0, 7013)], { dbore: 32, drod: 12, stroke: 100, load: 400, fric: 20 }), c = part(s, 'cyl'), v = part(s, 'valve4');
  run(s, 1, 0.1);
  ok(c._x === 0 && near(s.nodeP(c, 1), 7013, 1e-3), '5/2 valve at rest: pressure at the rod end, cylinder stays retracted');
  v.on = true; s.rebuild(); run(s, 2, 0.1);
  ok(c._x === 0.1 && near(VAC.pistonForce(c, s.nodeP(c, 0), s.nodeP(c, 1), false), 6e5 * A(32), 2e-3), 'switched on: extended, force = 6 bar × area');
  const out = c._out;
  v.on = false; s.rebuild(); run(s, 2, 0.1);
  ok(c._x === 0 && c._in > 0 && c._in < 1, `back again in ${c._in.toFixed(3)} s`);
  const big = drive('air', [src(0, 0, 7013)], { dbore: 32, drod: 12, stroke: 100, load: 400, fric: 20 }, { on: true });
  run(big, 2, 2);
  ok(big.t === 2 && near(part(big, 'cyl')._out, out, 0.15), `stroke time hardly depends on the time step (${out.toFixed(3)} and ${part(big, 'cyl')._out.toFixed(3)} s)`);
  const weak = drive('air', [src(0, 0, 7013)], { dbore: 32, drod: 12, stroke: 100, load: 500 }, { on: true });
  run(weak, 2, 0.1);
  ok(part(weak, 'cyl')._x === 0, 'a load above the force of the cylinder is not lifted');
}
// ---- Mass: a constant pressure on a free piston gives a constant acceleration
{
  const s = sim('air', [src(0, 0, 2013), E('cyl', 0, 0, 10, 0, { act: 'single', dbore: 32, drod: 12, stroke: 1000, spring: 0, fric: 0, mass: 100 })]), c = part(s, 'cyl');
  run(s, 1, 0.01);
  ok(near(c._x, A(32) * 1e5 / 100 / 2, 0.15), `100 kg pushed with 80 N: ${(c._x * 1000).toFixed(0)} mm after 1 s (½·a·t² = ${(A(32) * 5e5).toFixed(0)} mm without seals)`);
}
// ---- Open ends and vapour
{
  const s = sim('air', [src(0, 0, 7013), E('cyl', 0, 0, 10, 0, {})]);
  run(s, 0.1, 0.1);
  ok(/rod end is not connected/.test(part(s, 'cyl').warn), 'double-acting cylinder with an open rod end warns');
}
// ---- Speed controller: throttles in one direction only
{
  const q = (a, b, sub) => { const s = sim(sub, [src(0, 0, a), E('needle', 0, 0, 8, 0, { amax: 2, open: 10, back: true }), src(8, 0, b)]); return Math.abs(part(s, 'needle')._Q); };
  ok(near(q(5013, 7013, 'air') / q(7013, 5013, 'air'), 10, 0.01) && q(5013, 7013, 'water') / q(7013, 5013, 'water') > 9, 'speed controller: ten times the flow in the free direction at 10 % opening');
}
// ---- Short strokes in a calculated cycle: the time step adapts to them
{
  const els = [src(0, 0, 7013), E('cvalve', 0, 0, 8, 0, { spec: 'kv', Kv: 0.5, open: false }), E('cyl', 8, 0, 18, 0, { act: 'single', dbore: 32, drod: 12, stroke: 50, spring: 0 })];
  const doc = { sub: 'air', elements: els, cycle: { steps: [{ name: 'Out', set: [{ id: els[1].id, on: true }], until: { kind: 'value', id: els[2].id, op: '>', v: 49.5 }, max: 20 }] } };
  const a = VAC.runCycle(doc).total, b = VAC.runCycle(doc, { dt: 2e-4 }).total, c = VAC.runCycle(doc, { dt: 0.02 }).total;
  ok(near(a, b, 0.02) && Math.abs(c - b) > Math.abs(a - b), `stroke in a cycle ${a.toFixed(3)} s, with 0.2 ms steps ${b.toFixed(3)} s, with 20 ms steps ${c.toFixed(3)} s`);
}
// ---- A cycle takes the same time whatever position its valve was left in, live and calculated on a copy
{
  const times = [false, true].map(on => {
    const s = drive('air', [src(0, 8, 7013), E('wire', 0, 8, 0, 0)], { dbore: 40, drod: 16, stroke: 100, load: 589 }, { on, Kv: 0.2 }), v = part(s, 'valve4').id, c = part(s, 'cyl').id;
    const step = (name, on, op, x) => ({ name, set: [{ id: v, on }], until: { kind: 'value', id: c, op, v: x }, max: 20 });
    const cycle = { steps: [step('Extend', true, '>', 99.9), step('Retract', false, '<', 0.1)] }, r = VAC.runCycle({ sub: 'air', elements: s.elements, cycle });
    const live = new VAC.CycleRun(s, cycle); run(s, 1, 0.01); live.reset(); live.start(); while (!live.done) { s.step(r.dt); live.tick(); }
    return [r, live].map(x => x.res[0].dur);
  }).flat();
  ok(times[0] > 0 && times.every(t => near(t, times[0], 1e-6)), `extending takes ${times[0].toFixed(3)} s, whether the valve was off or on before the cycle`);
  // position before the first step, from what the cycle switches: [settings of the steps, expected]
  const cases = [[[true], false], [[false], true], [[true, false], false], [[false, true], true], [[true, false, true], false], [[false, true, false], false]];
  ok(cases.every(([sets, first]) => [false, true].every(on => {
    const s = drive('air', [src(0, 0, 7013)], {}, { on }), v = part(s, 'valve4');
    new VAC.CycleRun(s, { steps: sets.map(x => ({ name: '', set: [{ id: v.id, on: x }], until: { kind: 'time', s: 1 } })) }).reset();
    return v.on === first;
  })), 'the position of a valve before the first step follows from what the cycle switches');
}
// ---- Fan: its curve, and the duct behind it by Darcy–Weisbach
{
  const s = sim('air', [src(0, 0, PATM), E('fan', 0, 0, 8, 0, { Vmax: 200, pmax: 300 }), E('pipe', 8, 0, 20, 0, { dmm: 80, lm: 10, ends: false, rough: 0.0015 }), src(20, 0, PATM)]);
  run(s, 5, 0.1);
  const f = part(s, 'fan'), dp = (s.nodeP(f, 1) - PATM) * 100, V = f._Q / PATM * 3.6, rho = PATM * 100 * 28.96e-3 / 8.314 / 293.15;
  const duct = VAC.tubeDp(V / 3600, 0.08, 10, 0, 1.5e-6, { rho, mu: 18.2e-6 });
  ok(near(dp, 300 * (1 - (V / 200) ** 2), 5e-3) && near(dp, duct, 0.02), `fan with duct: ${V.toFixed(0)} m³/h at ${dp.toFixed(0)} Pa (duct by Darcy–Weisbach ${duct.toFixed(0)} Pa)`);
}
// ---- Air that a cycle uses: what fills the vessel comes from the supply
{
  const els = [E('source', 0, 0, 0, 3, { p: 7013 }), E('valve', 0, 0, 4, 0, { dmm: 6, lmm: 20, open: false }), E('chamber', 4, 0, 4, 4, { V: 2, A: 0, mat: 'none' }), E('gauge', 4, 0, 8, 0, { kind: 'mano' })];
  const r = VAC.runCycle({ sub: 'air', elements: els, cycle: { steps: [{ name: 'Fill', set: [{ id: els[1].id, on: true }], until: { kind: 'value', id: els[3].id, op: '>', v: 6013 }, max: 60 }] } });
  ok(near(r.used, 2 * 5000 / PATM, 0.03), `a cycle that fills 2 l to 5 bar(g) uses ${r.used.toFixed(2)} sl (${(2 * 5000 / PATM).toFixed(2)})`);
}
// ---- The flow into a full vessel ends, also through a wide tube, where a tiny pressure difference already drives a large flow
for (const [dmm, lm] of [[12, 1], [20, 0.05]]) {
  const s = sim('air', [src(0, 0, 7000), E('pipe', 0, 0, 10, 0, { dmm, lm }), E('chamber', 10, 0, 10, 4, { V: 0.1, A: 0, mat: 'none' })]);
  run(s, 3, 0.01);
  ok(Math.abs(VAC.slmOf(part(s, 'pipe')._Q, s.ctx)) < 0.2, `full vessel behind a tube ⌀${dmm} mm × ${lm} m: ${VAC.slmOf(part(s, 'pipe')._Q, s.ctx).toFixed(3)} sl/min`);
}
console.log(bad ? `${bad} FAILED` : 'All tests passed'); process.exit(bad ? 1 : 0);
