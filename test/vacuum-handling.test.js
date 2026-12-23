/* Ejector and suction cup against values calculated by hand. */
'use strict';
require('../js/substance-data.js'); require('../js/core.js');
const { Sim, runCycle, steadyState, slmOf, holdingForce, portFlows, PATM } = globalThis.VAC;
let fails = 0, id = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const E = (t, x1, y1, x2, y2, p) => ({ id: ++id, t, x1: x1 * 16, y1: y1 * 16, x2: x2 * 16, y2: y2 * 16, ...p });
// ejector from (4,4) to (12,4): V lies at (8,6)
const rig = (p, more = [], ej = {}, vent = true) => [E('source', 4, 4, 4, 0, { p }), E('ejector', 4, 4, 12, 4, { pnom: 6013, cons: 60, qs: 35, vac: 85, ...ej }), ...(vent ? [E('source', 12, 4, 14, 4, { p: PATM })] : []), ...more];
const run = (els, steps) => { const s = new Sim('air'); s.elements = els; s.reset(); for (const [n, dt] of steps) for (let i = 0; i < n; i++) s.step(dt); return s; };
const by = (s, t) => s.elements.find(e => e.t === t);
const slm = (s, q) => slmOf(q, s.ctx);

{ // data of the ejector at its nominal pressure, V open to the atmosphere
  const s = run(rig(6013, [E('source', 8, 6, 8, 9, { p: PATM })]), [[50, 0.02]]), f = portFlows(by(s, 'ejector'), x => x._Q);
  ok(Math.abs(slm(s, f[0]) - 60) < 0.1 && Math.abs(slm(s, f[2]) - 35) < 0.1, `free suction: ${slm(s, f[0]).toFixed(1)} sl/min consumed, ${slm(s, f[2]).toFixed(1)} sl/min drawn in`);
  ok(Math.abs(slm(s, f[1]) + 95) < 0.2, 'the exhaust carries both flows');
}
{ // tight cup: highest vacuum and force ΔP·A
  const s = run(rig(6013, [E('cup', 8, 6, 8, 9, { qleak: 0, dcup: 40, cups: 2, mwork: 2 })]), [[400, 0.02]]), e = by(s, 'cup'), p = s.nodeP(e), F = 0.85 * 101300 * Math.PI / 4 * 0.04 ** 2 * 2;
  ok(Math.abs(p - 0.15 * PATM) < 1, `tight cup: ${p.toFixed(0)} mbar, 85 % vacuum`);
  ok(Math.abs(holdingForce(e, p) - F) < 1 && !e.warn, `holding force ${holdingForce(e, p).toFixed(0)} N, by hand ${F.toFixed(0)} N`);
}
{ // leak: q_leak·(1−x) … balance of two straight lines: 35·(1 − v/0.85) = 10·v
  const s = run(rig(6013, [E('cup', 8, 6, 8, 9, { qleak: 10 })]), [[400, 0.02]]), v = 1 - s.nodeP(by(s, 'cup')) / PATM, h = 35 / (10 + 35 / 0.85);
  ok(Math.abs(v - h) < 0.002, `leaking cup: vacuum ${(v * 100).toFixed(1)} %, by hand ${(h * 100).toFixed(1)} %`);
}
{ // half the supply pressure (gauge) gives half the vacuum; none without compressed air
  const at = p => { const s = run(rig(p, [E('cup', 8, 6, 8, 9, { qleak: 0 })]), [[600, 0.02]]); return 1 - s.nodeP(by(s, 'cup')) / PATM; };
  ok(Math.abs(at(3513) - 0.425) < 0.002 && Math.abs(at(PATM)) < 1e-3, 'vacuum follows the supply pressure');
}
{ // no workpiece: hardly any vacuum; heavy workpiece: warning
  const s = run(rig(6013, [E('cup', 8, 6, 8, 9, { on: false })]), [[200, 0.02]]), open = 1 - s.nodeP(by(s, 'cup')) / PATM;
  ok(open < 0.03 && !by(s, 'cup').warn, `without workpiece only ${(open * 100).toFixed(2)} % vacuum`);
  const h = run(rig(6013, [E('cup', 8, 6, 8, 9, { mwork: 30 })]), [[400, 0.02]]);
  ok(/below the weight/.test(by(h, 'cup').warn), `too heavy: ${by(h, 'cup').warn}`);
}
{ // evacuation time of a volume: linear flow law, t = V·p_atm/k·ln(…)
  const els = rig(6013, [E('chamber', 8, 6, 8, 9, { V: 1 }), E('gauge', 8, 6, 6, 6, { name: 'g' })]), g = els.at(-1).id;
  const r = runCycle({ sub: 'air', elements: els, cycle: { steps: [{ name: 'a', until: { kind: 'value', id: g, op: '<', v: 0.4 * PATM } }] } }, { dt: 0.01 });
  // slope k = 35 sl/min over 0.85·p_atm; from p_atm to 0.4·p_atm with the end 0.15·p_atm; the gauge adds 0.05 l
  const k = 35 / 60 * 1013 / (0.85 * PATM), t = 1.051 / k * Math.log(0.85 / 0.25);
  ok(Math.abs(r.total / t - 1) < 0.01, `1 l to 60 % vacuum in ${r.total.toFixed(2)} s, by hand ${t.toFixed(2)} s`);
}
{ // open ports are reported; steady state settles
  const s = run(rig(6013, [], {}, false), [[5, 0.02]]);
  ok(/exhaust/.test(by(s, 'ejector').warn), 'exhaust not connected: ' + by(s, 'ejector').warn);
  const st = steadyState({ sub: 'air', elements: rig(6013, [E('cup', 8, 6, 8, 9, {})]) });
  ok(st.settled, 'steady state settles');
}
{ // liquids: both parts are left out, the circuit still runs
  const s = new Sim('water'); s.elements = rig(6013, [E('cup', 8, 6, 8, 9, {})]); s.reset(); s.step(0.1);
  ok(s.elements.filter(e => e._off).length === 2 && s.net.nodes.every(n => isFinite(n.p)), 'not calculated for liquids');
}
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
