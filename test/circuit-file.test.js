// Circuit files and parts lists from outside: only checked content reaches the app.
// Run: node test/circuit-file.test.js
for (const f of ['substance-data', 'core', 'circuit-file', 'catalog', 'examples']) require('../js/' + f + '.js');
const { TYPES, Sim, cleanCircuit, cleanParts, cycleFromNames } = globalThis.VAC;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const copy = o => JSON.parse(JSON.stringify(o));
const X = '"><img src=x onerror="window.pwn=1">';
const throws = f => { try { f(); return ''; } catch (e) { return e.message; } };

// 1. Valid content is not changed ---------------------------------------------------------------------
for (const ex of VAC_EXAMPLES) {
  const s = new Sim(ex.sub || 'air'); s.elements = copy(ex.els); s.elements.forEach((e, i) => { e.id = i + 1; }); s.reset();
  const file = copy({ sub: ex.sub || 'air', sel: 'auto', Tamb: 20, notes: ex.notes, traces: [1], cycle: ex.cycle ? cycleFromNames(ex.cycle, s.elements) : { steps: [] }, elements: s.elements });
  const { doc, fixed } = cleanCircuit(file);
  const same = s.elements.every((e, i) => ['id', 'name', 't', 'x1', 'y1', 'x2', 'y2', ...TYPES[e.t].params.map(p => p.k)].every(k => e[k] === doc.elements[i][k]));
  ok(!fixed.length && same && doc.elements.length === s.elements.length && JSON.stringify(doc.cycle) === JSON.stringify(file.cycle) && doc.notes === ex.notes && doc.traces.length === 1, `example ${ex.id} is taken over unchanged`);
}
const lib = cleanParts(VAC_CATALOG.map(p => Object.assign({}, p)));
ok(!lib.fixed.length && lib.parts.length === VAC_CATALOG.length && lib.parts.every((p, i) => Object.keys(VAC_CATALOG[i].p).every(k => p.p[k] === VAC_CATALOG[i].p[k])), 'every library part is taken over unchanged');

// 2. Every parameter of every part type, including the refrigeration parts -------------------------------
const part = (t, p) => Object.assign({ t, id: 1, x1: 0, y1: 0, x2: 16, y2: 0 }, p);
for (const t in TYPES) {
  const wrong = [];
  for (const p of TYPES[t].params) for (const v of [X, {}, [], NaN, Infinity, -1e300, 1e300, 'constructor', '__proto__']) {
    const { doc, fixed } = cleanCircuit([part(t, { [p.k]: v })]);
    if (doc.elements[0][p.k] !== p.def || fixed.length !== 1) wrong.push(`${p.k}=${String(v)}`);
  }
  ok(!wrong.length, `${t}: invalid values of ${TYPES[t].params.length} parameters are replaced and reported ${wrong.join(' ')}`);
}

// 3. Everything else in a file ---------------------------------------------------------------------------
{
  const evil = { v: 3, sub: X, sel: X, Tamb: X, custom: { rho: X, extra: X }, domain: 'constructor', gas: '__proto__', notes: {}, project: 5, extra: X, traces: [X, 1, 1, 99], elements: [
    part('chamber', { id: X, name: 7, warn: X, _off: X, tc: X, extra: X }), part('gauge', { id: 1 }), part('gauge', { id: 1 }), part('constructor'), part(X), null, 5, part('pipe', { x1: X }), part('pipe', { x1: 1e300 })],
  cycle: { extra: X, steps: [null, { name: { a: 1 }, max: X, set: [{ id: X, on: X }, { id: 1, on: 1 }], until: { kind: 'value', id: X, op: X, v: X, unit: X } }, { until: { kind: X, s: X } }] } };
  const { doc, fixed } = cleanCircuit(evil);
  ok(!JSON.stringify(doc).includes('onerror'), 'no foreign text is left in ids, cycle, substance or unknown fields');
  ok(doc.elements.length === 3 && new Set(doc.elements.map(e => e.id)).size === 3 && doc.elements.every(e => Number.isInteger(e.id)), 'ids are unique whole numbers; unknown parts and parts without a position are left out');
  ok(doc.traces.join() === '1' && doc.cycle.steps.length === 2 && doc.cycle.steps[0].set.length === 1 && doc.cycle.steps[0].set[0].on === true, 'cycle and scope refer only to existing parts');
  ok(fixed.length >= 10, `${fixed.length} replaced values are reported`);
  ok(!throws(() => { const s = new Sim('air'); s.elements = doc.elements; s.reset(); s.step(0.05); }), 'the cleaned circuit can be calculated');
}
for (const o of [null, 5, 'x', {}, { elements: {} }]) ok(throws(() => cleanCircuit(o)) === 'no circuit found', `${JSON.stringify(o)} is refused`);
ok(/at most 2000/.test(throws(() => cleanCircuit(Array.from({ length: 2001 }, () => part('wire'))))), 'a circuit with too many parts is refused');
ok(throws(() => cleanParts({})) === 'no parts list found' && cleanParts([null, { t: 'constructor', name: 'a', p: {} }, { t: 'pipe', name: 'b', p: 5 }]).parts.length === 0, 'unusable parts lists and entries are left out');
{
  const { parts, fixed } = cleanParts([{ id: 5, t: 'pipe', name: X, note: {}, p: { dmm: X, lm: 2, name: 'Hose', extra: X } }]);
  ok(parts.length === 1 && parts[0].id === undefined && parts[0].p.dmm === 40 && parts[0].p.lm === 2 && parts[0].p.name === 'Hose' && !('extra' in parts[0].p) && fixed.length === 1, 'values of an imported part are checked too');
}

// 4. Values the editor accepts stay ------------------------------------------------------------------------
for (const [t, p] of [['source', { p: 0, T: -196 }], ['source', { T: null }], ['condenser', { Tm: null }], ['evaporator', { T0: -30, load: 0 }], ['receiver', { fill: 0 }], ['pipe', { lm: 0, K: 0 }], ['ltemp', { target: -5 }],
  ['ion', { pult: 1e-11 }], ['turbo', { K0: 1e12 }], ['rotary', { curve: '1000:15, 1:10' }], ['needle', { open: 0 }]]) {
  const { doc, fixed } = cleanCircuit([part(t, p)]);
  ok(!fixed.length && Object.keys(p).every(k => doc.elements[0][k] === p[k]), `${t} ${JSON.stringify(p)} is kept`);
}

// 5. Files of the two-mode version ---------------------------------------------------------------------------
{
  const { doc, fixed } = cleanCircuit({ v: 2, domain: 'liquid', fluid: 'water20', elements: [part('lsrc', { p: 3, T: 15 }), part('lpipe', { id: 2, d: 10, L: 3, K: 1 })] });
  ok(!fixed.length && doc.domain === 'liquid' && doc.elements[0].t === 'source' && Math.abs(doc.elements[0].p - 4013) < 1e-6 && doc.elements[1].dmm === 10 && doc.elements[1].lm === 3, 'old part types are converted');
  ok(cleanCircuit([part('lpipe', { d: X })]).doc.elements[0].dmm === 40, 'and checked');
}

console.log(fails ? `${fails} failed` : 'all circuit file checks passed');
process.exit(fails ? 1 : 0);
