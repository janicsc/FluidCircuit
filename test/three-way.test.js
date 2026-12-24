// 3/2 valve: paths, rest position, crossover, liquids, evaporating substances, cycles, files, links and moving.
// Run: node test/three-way.test.js
for (const f of ['substance-data', 'core', 'circuit-file', 'drawing', 'share-link']) require('../js/' + f + '.js');
const { TYPES, GASES, Sim, postsOf, runCycle, steadyState, cleanCircuit, packCircuit, unpackCircuit, PartMove, isoQ, kvFlow } = globalThis.VAC;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b, r) => Math.abs(a - b) <= r * Math.abs(b);
const E = (id, t, x1, y1, x2, y2, p) => Object.assign({ id, t, x1, y1, x2, y2 }, p);
const V = p => E(2, 'valve3', 0, 0, 64, 0, p);
// supply at 1, load at 2, exhaust at 3
const gas = (p, V0 = 1) => [E(1, 'source', 0, 0, 0, -32, { p: 7000 }), V(p), E(3, 'chamber', 64, 0, 128, 0, { V: V0, p0: 1013 }), E(4, 'source', 32, 32, 32, 64, { p: 1013 })];
const sim = (sub, els) => { const s = new Sim(sub); s.elements = els; s.reset(); return s; };
const sw = (s, on) => { s.elements.find(e => e.t === 'valve3').on = on; s.rebuild(true); };

ok(JSON.stringify(postsOf(V()).map(p => [p.x, p.y])) === '[[0,0],[64,0],[32,32]]' && postsOf(V({ mirror: true }))[2].y === -32, 'port 3 lies beside the middle, on either side');
ok([[0, 0, 48, 0], [0, 0, 0, 80], [16, 16, -64, 16], [0, 0, 48, 80]].every(([a, b, c, d]) => postsOf(E(1, 'valve3', a, b, c, d)).every(p => p.x % 16 === 0 && p.y % 16 === 0)), 'and always on the grid');

for (const no of ['nc', 'no']) {
  const s = sim('air', gas({ no, tsw: 0 })), rest = no === 'no' ? 7000 : 1013;
  for (let i = 0; i < 40; i++) s.step(0.5);
  const p0 = s.nodeP(s.elements[1], 1); sw(s, true);
  for (let i = 0; i < 40; i++) s.step(0.5);
  ok(near(p0, rest, 1e-3) && near(s.nodeP(s.elements[1], 1), 8013 - rest, 1e-3), `${no}: port 2 at ${p0.toFixed(0)} mbar at rest and ${s.nodeP(s.elements[1], 1).toFixed(0)} mbar switched on`);
}
{ // each path with its own value: choked flow q = C·p1
  const s = sim('air', gas({ C: 0.4, C2: 0.1, tsw: 0, on: true }, 1000)), v = s.elements[1];
  ok(near(v._Q, isoQ(0.4, 0.3, 7000, 1013, GASES.air), 1e-3) && v._Q2 === 0, `path 1–2 uses its C (${v._Q.toFixed(0)} mbar·l/s)`);
  s.net.nodes[v._n[1]].p = 7000; sw(s, false);
  ok(near(v._Q2, isoQ(0.1, 0.3, 7000, 1013, GASES.air), 1e-3) && v._Q === 0, `path 2–3 uses the other one (${v._Q2.toFixed(0)} mbar·l/s)`);
}
{ // crossover: air lost through port 3 while the valve switches, independent of the time step
  const lost = (cross, dt) => { const s = sim('air', gas({ cross, tsw: 0.1 }, 1000)), v = s.elements[1]; let q = 0; const next = s.next.bind(s); s.next = h => { const dt = next(h); q += v._Q2 * dt; return dt; }; sw(s, true); for (let t = 0; t < 0.3; t += dt) s.step(dt); return [q, v._f]; };
  const [a, f] = lost('open', 0.02), [b] = lost('open', 0.3), [c] = lost('closed', 0.02);
  ok(a > 0 && near(a, b, 0.1) && f === 1, `open crossover: ${a.toFixed(1)} mbar·l lost, ${b.toFixed(1)} with one long step`);
  ok(c <= 0.05 * a, `closed crossover: ${c.toFixed(2)} mbar·l`);
}
{ // liquid: like a single valve with the same Kv; both ways
  const s = sim('water', [E(1, 'source', 0, 0, 0, -32, { p: 3013 }), V({ spec: 'kv', Kv: 0.5, Kv2: 0.2, tsw: 0, on: true }), E(3, 'source', 64, 0, 128, 0, { p: 2013 }), E(4, 'source', 32, 32, 32, 64, { p: 1013 })]), v = s.elements[1];
  ok(s.domain === 'liquid' && near(v._Q, kvFlow(2, 1, 0.5, s.fluid), 1e-6) && v._Q2 === 0, `water: ${(v._Q * 60).toFixed(2)} l/min from 1 to 2`);
  sw(s, false);
  ok(near(v._Q2, kvFlow(1, 0, 0.2, s.fluid), 1e-6) && v._Q === 0, `water: ${(v._Q2 * 60).toFixed(2)} l/min from 2 to 3`);
}
{ // with change of state: hot water flashes behind the valve
  const s = sim('water', [E(1, 'source', 0, 0, 0, -32, { p: 5000, T: 140 }), V({ spec: 'kv', Kv: 0.05, Kv2: 0.05, tsw: 0.02 }), E(5, 'pipe', 64, 0, 160, 0, { dmm: 10, lm: 1 }), E(3, 'source', 160, 0, 160, 32, { p: 1100, T: 20 }), E(4, 'source', 32, 32, 32, 64, { p: 1100, T: 20 }), E(6, 'evaporator', 300, 0, 400, 0)]), v = s.elements[1];
  sw(s, true); for (let i = 0; i < 60; i++) s.step(0.5);
  ok(s.two && v._parts[0]._m > 0 && Math.abs(v._parts[1]._m) < 1e-12 && s._st[v._n[1]].x > 0, `with evaporation: ${(v._parts[0]._m * 1000).toFixed(1)} g/s, vapour share ${(s._st[v._n[1]].x * 100).toFixed(0)} %`);
}
{ // cycle: fill, vent
  const cycle = { steps: [{ name: 'Fill', set: [{ id: 2, on: true }], until: { kind: 'value', id: 3, op: '>', v: 5000 }, max: 60 }, { name: 'Vent', set: [{ id: 2, on: false }], until: { kind: 'value', id: 3, op: '<', v: 1500 }, max: 60 }] };
  const r = runCycle({ sub: 'air', elements: gas({}), cycle });
  // V·Δp = 20·C… : choked while p2/p1 < 0.3, so only the order of magnitude is compared with V·Δp/q
  ok(!r.failed && r.res.length === 2 && near(r.res[0].dur, (5000 - 1013) / isoQ(0.4, 0.3, 7000, 1013, GASES.air), 0.25), `cycle: filled in ${r.res[0].dur.toFixed(2)} s, vented in ${r.res[1].dur.toFixed(2)} s`);
  const st = steadyState({ sub: 'air', elements: gas({ on: true }) });
  ok(st.settled && near(st.vals.find(x => x.e.id === 3).v, 7000, 1e-3), 'steady state with the valve switched on');
}
{ // same result as two valves switched in opposite directions
  const two = on => sim('air', [E(1, 'source', 0, 0, 0, -32, { p: 7000 }), E(2, 'cvalve', 0, 0, 64, 0, { C: 0.4, b: 0.3, open: on }), E(5, 'cvalve', 64, 0, 32, 32, { C: 0.4, b: 0.3, open: !on }), E(3, 'chamber', 64, 0, 128, 0, { V: 1, p0: 1013 }), E(4, 'source', 32, 32, 32, 64, { p: 1013 })]);
  const a = sim('air', gas({ on: true })), b = two(true);
  for (let i = 0; i < 20; i++) { a.step(0.05); b.step(0.05); }
  ok(a.pressures().every((p, i) => near(p, b.pressures()[i], 1e-9)), 'same pressures as two valves switched in opposite directions');
}
{ // files, links, moving
  const e = V({ no: 'no', C: 0.3, C2: 0.2, tsw: 0.05, cross: 'closed', mirror: true, on: true, name: 'Y1' }); for (const p of TYPES.valve3.params) if (e[p.k] === undefined) e[p.k] = p.def;
  const s = sim('air', [e]), copy = JSON.parse(JSON.stringify(e, (k, v) => (k[0] === '_' || k === 'warn' ? undefined : v)));
  const c = cleanCircuit({ elements: [copy] });
  ok(!c.fixed.length && TYPES.valve3.params.every(p => c.doc.elements[0][p.k] === e[p.k]), 'a file keeps all values');
  const link = packCircuit({ sub: 'air', sel: 'auto', custom: null, Tamb: 20, notes: '', traces: [], cycle: { steps: [] }, elements: s.elements }), back = cleanCircuit(unpackCircuit(link));
  ok(!back.fixed.length && back.doc.elements[0].t === 'valve3' && back.doc.elements[0].name === 'Y1' && TYPES.valve3.params.every(p => back.doc.elements[0][p.k] === e[p.k]), `a share link too (${link.length} characters)`);
  const els = [V(), E(8, 'wire', 32, 32, 32, 96), E(9, 'wire', 64, 0, 160, 0)], m = new PartMove(els, [els[0]], (() => { let i = 50; return () => i++; })(), false);
  const n0 = (() => { const q = new Sim('air'); q.elements = els; q.rebuild(false); return q.net.nodes.length; })();
  ok(m.to(-32, 16), 'the valve can be moved');
  const q = new Sim('air'); q.elements = m.done(); q.rebuild(false);
  ok(q.net.nodes.length === n0, 'its three connections stay when it is moved');
}
process.exit(fails ? 1 : 0);
