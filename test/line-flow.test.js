// Flow through connections and the leads of vessels and supplies (src/core/line-flow.ts), drawn as moving dots.
// Run: node test/line-flow.test.js
for (const f of ['substance-data', 'core', 'examples']) require('../js/' + f + '.js');
const { TYPES, Sim, lineFlows } = globalThis.VAC;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b, rel) => Math.abs(a - b) <= rel * Math.abs(b);
const el = (t, x1, y1, x2, y2, p) => Object.assign({ t, x1: x1 * 16, y1: y1 * 16, x2: x2 * 16, y2: y2 * 16 }, p);
function run(sub, els, steps, dt) {
  const s = new Sim(sub); s.elements = els; els.forEach((e, i) => { e.id = i + 1; }); s.rebuild(false);
  for (let i = 0; i < steps; i++) s.step(dt);
  return { s, f: lineFlows(s) };
}

// 1. Two valves between two supplies, all joined by connections ------------------------------------------
for (const [sub, p1, name] of [['air', 2000, 'gas'], ['water', 3000, 'liquid']]) {
  const a = el('source', 0, 0, 0, 4, { p: p1 }), w1 = el('wire', 0, 0, 5, 0), v = el('cvalve', 5, 0, 10, 0, { open: true, spec: 'kv', Kv: 1 }),
    w2 = el('wire', 15, 0, 10, 0), dead = el('wire', 10, 0, 10, 5), g = el('gauge', 10, 5, 13, 5), v2 = el('cvalve', 15, 0, 20, 0, { open: true, spec: 'kv', Kv: 1 }), b = el('source', 20, 0, 20, 4);
  const { s, f } = run(sub, [a, w1, v, w2, dead, g, v2, b], 200, 0.05), Q = v._Q;
  ok(s.domain === name && Q > 0, `${name}: the circuit flows`);
  ok(near(f.get(w1), Q, 1e-5), `${name}: connection from the supply carries the flow of the valve`);
  ok(near(f.get(w2), -Q, 1e-5), `${name}: a connection drawn backwards has the opposite sign`);
  ok(f.get(dead) === 0, `${name}: no flow towards a gauge`);
  ok(near(f.get(a), -Q, 1e-5) && near(f.get(b), Q, 1e-5), `${name}: flow out of the supply and into the atmosphere`);
  v.open = false; s.rebuild(true); for (let i = 0; i < 400; i++) s.step(0.05);
  const f2 = lineFlows(s);
  ok(f2.get(w1) === 0 && f2.get(a) === 0, `${name}: closed valve, no flow in front of it`);
}

// 2. Chamber: the lead carries what the volume gives off; a loop divides the flow ---------------------------
{
  const c = el('chamber', 0, 0, 0, -5, { V: 100, mat: 'none' }), top = el('wire', 0, 0, 4, 0), t2 = el('wire', 4, 0, 4, 4), long = el('wire', 0, 0, 0, 4), l2 = el('wire', 0, 4, 4, 4), v = el('valve', 4, 4, 9, 4, { open: true, dmm: 16 }), b = el('source', 9, 4, 9, 8, { p: 1 });
  const { f } = run('air', [c, top, t2, long, l2, v, b], 5, 0.1), Q = v._Q;
  ok(Q > 0 && near(f.get(c), -Q, 1e-3), 'chamber that is emptied: flow out through its lead');
  ok([top, t2, long, l2].every(w => near(f.get(w), Q / 2, 1e-3)), 'two ways of equal length share the flow');
}

// 3. Every example, valves open: balance at every connection point --------------------------------------
for (const ex of VAC_EXAMPLES) {
  const { s, f } = run(ex.sub || 'air', JSON.parse(JSON.stringify(ex.els)).map(e => Object.assign(e, e.open === false ? { open: true } : {})), ex.id === 'accu' ? 1200 : 20, 0.05); // until the accumulator is full: while the pressure rises, the lines take up some oil
  const at = new Map(), add = (x, y, q) => { const k = x + ',' + y, m = at.get(k) || [0, 0]; m[0] += q; m[1] = Math.max(m[1], Math.abs(q)); at.set(k, m); };
  let bad = 0;
  for (const e of s.elements) {
    const lead = f.has(e), q = lead ? f.get(e) : e._Q || 0;
    if (!isFinite(q)) bad++;
    if (TYPES[e.t].n === 1 && lead && Math.abs(q) > 0) add(e.x1, e.y1, -q);
    else if (e._parts) VAC.portFlows(e, x => x._Q || 0).forEach((q, i) => { const p = VAC.postsOf(e)[i]; add(p.x, p.y, -q); });
    else if (!e._off) { add(e.x1, e.y1, -q); if (TYPES[e.t].n === 2) add(e.x2, e.y2, e.t === 'cyl' ? e._Q2 : q); }
  }
  // with a change of state the volume flow is not conserved; volumes of pipes store gas
  const top = Math.max(...[...at.values()].map(x => x[1])); // less is the compliance of the lines
  const wrong = s.two || s.domain === 'gas' ? 0 : [...at.values()].filter(([d, m]) => Math.abs(d) > 1e-3 * m && Math.abs(d) > 2e-3 * top).length;
  const still = s.elements.filter(e => (e.t === 'wire') && f.get(e) === 0).filter(w => { // a connection at rest between a source of flow and nothing else
    const touch = k => s.elements.filter(e => e !== w && ((e.x1 === w['x' + k] && e.y1 === w['y' + k]) || (TYPES[e.t].n === 2 && e.x2 === w['x' + k] && e.y2 === w['y' + k])));
    return [1, 2].some(k => { const l = touch(k); return l.length === 1 && TYPES[l[0].t].n === 2 && l[0].t !== 'wire' && Math.abs(l[0]._Q) > 1e-6; });
  });
  ok(!bad && !wrong && !still.length, `${ex.id}: flow in every connection (${s.two ? 'two-phase' : s.domain})${bad || wrong || still.length ? ` bad ${bad}, unbalanced ${wrong}, still ${still.length}` : ''}`);
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
