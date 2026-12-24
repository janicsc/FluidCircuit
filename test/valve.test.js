// One building block for valves and fittings (js/valve.js): changing the flow data, the switch and the library part.
// Run: node test/valve.test.js
for (const f of ['substance-data', 'core', 'circuit-file', 'valve', 'catalog']) require('../js/' + f + '.js');
const { TYPES, GASES, Sim, cleanCircuit, setFlowData, setSwitchable, applyPart, liqKv, switchable } = globalThis.VAC;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b, r) => Math.abs(a - b) <= r * Math.abs(b);
const air = { gas: GASES.air };
const el = (t, p) => { const e = { id: 7, t, x1: 0, y1: 0, x2: 64, y2: 0, name: 'V1' }; for (const q of TYPES[t].params) e[q.k] = q.def; return Object.assign(e, p); };
const flow = e => TYPES[e.t].flow(e, 1000, 0, air);
const kv = e => (e.t === 'valve' ? liqKv({ spec: 'K', d: e.dmm, K: e.K + (e.angle ? 1.5 : 0) }) : liqKv(e));

for (const [d, angle] of [[4, false], [25, true], [100, false]]) {
  const q = flow(el('valve', { dmm: d, lmm: 2 * d, angle }));
  for (const spec of ['iso', 'kv', 'cv']) {
    const e = setFlowData(el('valve', { dmm: d, lmm: 2 * d, angle }), spec, false);
    ok(e.t === 'cvalve' && e.spec === spec && near(flow(e), q, 0.02), `gas, DN${d}${angle ? ' angle' : ''}: bore → ${spec} keeps the choked flow (${(flow(e) / q).toFixed(3)})`);
    ok(near(flow(setFlowData(e, 'bore', false)), q, 0.05), '  and back');
  }
  const l = setFlowData(el('valve', { dmm: d, angle }), 'kv', true), Kv = l.Kv, k0 = kv(el('valve', { dmm: d, angle }));
  ok(near(Kv, k0, 0.01) && near(kv(setFlowData(l, 'bore', true)), k0, 0.02), `liquid, DN${d}: bore → Kv ${Kv} and back`);
}
{
  const e = setFlowData(el('valve', { open: false }), 'iso', false);
  ok(e.id === 7 && e.name === 'V1' && e.open === false && e.dmm === undefined && switchable(e), 'id, label and position of the switch stay, values of the old type go');
  setSwitchable(e, false, false);
  ok(!switchable(e) && e.open === true, 'a closed valve turned into a fitting is open and not offered in cycle steps');
  const f = setSwitchable(el('valve', { dmm: 16, open: false }), false, false);
  ok(f.t === 'cvalve' && f.spec === 'K' && f.d === 16 && f.K === 0.5 && f.sw === false && f.open, 'a valve with a bore becomes a fitting with the same bore and K');
  const half = setFlowData(el('cvalve', { spec: 'kv', Kv: 1, pos: 50 }), 'bore', true);
  ok(near(kv(half), 0.5, 0.02), 'a half-open valve keeps its flow');
}
{
  const part = n => globalThis.VAC_CATALOG.find(p => p.name.startsWith(n)), e = el('valve', { open: false });
  applyPart(e, part('Quick coupling DN5'));
  ok(e.t === 'cvalve' && e.Kv === 0.5 && e.sw === false && e.open && e.part === part('Quick coupling DN5').name, 'a coupling of the library replaces a valve with a bore');
  applyPart(e, part('Angle valve KF25'));
  ok(e.t === 'valve' && e.dmm === 25 && e.angle && e.Kv === undefined && e.id === 7, 'and the other way round');
  const { doc, fixed } = cleanCircuit({ elements: [e, el('cvalve', { id: 8, sw: false }), el('rotary', { id: 9 })] }), s = new Sim('air');
  s.elements = doc.elements; s.rebuild(false);
  ok(!fixed.length && doc.elements.map(x => x.t).join() === 'valve,cvalve,rotary', 'files keep the part types they always had');
}
{
  const same = new Map(), cat = globalThis.VAC_CATALOG;
  for (const p of cat) { const k = JSON.stringify([p.t, p.ph, p.p]); same.set(k, [...(same.get(k) || []), p.name]); }
  ok([...same.values()].every(x => x.length === 1), 'no two parts of the library have the same values ' + [...same.values()].filter(x => x.length > 1).join(' | '));
}
{ // pressure drop at a flow: the point from the datasheet comes out again, for a liquid and for compressed air
  const LIQ = { fluid: new Sim('water', 'liquid').fluid }, e = el('cvalve', { spec: 'dp', dpn: 300, qdp: 12, pdp: 7013 });
  const q = TYPES.cvalve.liq.flow(e, 0.3, 0, LIQ) * 60, a = TYPES.cvalve.flow(e, 7013, 6713, air) * 60 / 1013;
  ok(near(q, 12, 2e-3) && near(a, 12, 2e-3), `0.3 bar at 12 l/min: water ${q.toFixed(2)} l/min, air at 6 bar(g) ${a.toFixed(2)} sl/min`);
  ok(near(TYPES.cvalve.liq.flow(e, 1.2, 0, LIQ) * 60, 24, 2e-3), 'four times the pressure drop: twice the flow');
  for (const liq of [true, false]) for (const from of [el('valve', { dmm: 8, lmm: 16 }), el('cvalve', { spec: 'kv', Kv: 1.2 })]) {
    const k0 = liq ? kv(from) : flow(from), x = setFlowData(from, 'dp', liq);
    ok(x.t === 'cvalve' && x.dpn > 0 && near(liq ? kv(x) : flow(x), k0, 0.08), `first values pass about the same flow (${x.dpn} mbar at ${x.qdp} l/min)`);
  }
  const c = cleanCircuit({ sub: 'water', elements: [{ ...e }] });
  ok(JSON.stringify(c).includes('"dpn":300') && JSON.stringify(c).includes('"spec":"dp"'), 'kept in files');
}
process.exit(fails ? 1 : 0);
