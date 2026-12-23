// Bends of a pipe: list, loss coefficient and high-vacuum effect, old pipes, files and share links.
// Run: node test/bends.test.js
for (const f of ['substance-data', 'core', 'circuit-file', 'drawing', 'share-link']) require('../js/' + f + '.js');
const { TYPES, GASES, FLUIDS, parseBends, bendK, bendsOf, gasTube, tubeQ, cleanCircuit, packCircuit, unpackCircuit, insertPart } = globalThis.VAC;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b, r) => Math.abs(a - b) <= r * Math.abs(b);
const air = { gas: GASES.air };
const pipe = p => { const e = { id: 1, t: 'pipe', x1: 0, y1: 0, x2: 320, y2: 0 }; for (const q of TYPES.pipe.params) e[q.k] = q.def; return Object.assign(e, p); };
const gas = (e, a, b) => TYPES.pipe.flow(e, a, b, air);

// loss coefficient: values of the Python library fluids 1.x, bend_rounded(method='Rennels') minus f·α·r/d, f = 0.018
for (const [a, rd, K] of [[90, 1, 0.28516], [90, 1.5, 0.18299], [90, 3, 0.12169], [45, 1.5, 0.1341], [180, 2, 0.15805], [90, 0.5, 0.83687]])
  ok(near(bendK(a, rd, 0.018), K, 1e-4), `${a}°, r/d ${rd}: K ${bendK(a, rd, 0.018).toFixed(3)} as in the library fluids`);
ok(bendK(90, 0.1, 0.018) === bendK(90, 0.5, 0.018), 'a radius below half the bore counts as a sharp inner corner');

ok(JSON.stringify(parseBends('2x90R60;1x45R30.5')) === '[{"n":2,"a":90,"r":60},{"n":1,"a":45,"r":30.5}]' && parseBends('').length === 0, 'list is read');
ok(['2x90', '0x90R60', '2x190R60', '2x0R60', '2x90R0', 'x', '2x90R60;'].every(s => parseBends(s) === null), 'invalid lists are refused');
{
  const s = bendsOf(pipe({ dmm: 40, bends: '2x90R60;1x45R60' }));
  ok(s.a === 225 && near(s.l, 225 * Math.PI / 180 * 0.06, 1e-9), `angle and length add up (${s.a}°, ${(s.l * 1000).toFixed(0)} mm)`);
}
// molecular: only the angle counts, viscous and liquid: only K, both exactly as entered by hand before
{
  const p = '1x90R60;1x45R60', e = pipe({ bends: p }), s = bendsOf(e), hand = pipe({ bend: 135, K: s.K });
  for (const [a, b] of [[1e-6, 0], [1, 0.1], [1000, 900]]) ok(near(gas(e, a, b), gas(hand, a, b), 1e-12), `${a} mbar: same flow as with ${s.a}° and K ${s.K.toFixed(3)} entered by hand`);
  ok(gas(e, 1e-6, 0) < gas(pipe({}), 1e-6, 0) && gas(e, 1000, 900) < gas(pipe({}), 1000, 900), 'bends reduce the flow in both ranges');
  const c = { fluid: FLUIDS.water20 }, l = pipe({ dmm: 10, lm: 2, bends: '4x90R15' }), h = pipe({ dmm: 10, lm: 2, K: bendsOf(l).K });
  ok(near(TYPES.pipe.liq.flow(l, 2, 1, c), TYPES.pipe.liq.flow(h, 2, 1, c), 1e-12) && TYPES.pipe.liq.flow(l, 2, 1, c) < TYPES.pipe.liq.flow(pipe({ dmm: 10, lm: 2 }), 2, 1, c), 'liquid: bends count as K');
}
// pipes of older circuits
{
  const old = pipe({ bend: 180, K: 1.2 }); delete old.bends;
  const g = gasTube(4, 100, 2.7, 1e-3, 0, GASES.air, 180, 0.0015).Q;
  ok(gas(old, 1e-3, 0) === g, 'an old pipe with angle sum and K keeps its result');
  const doc = e => ({ sub: 'air', sel: 'auto', custom: null, Tamb: 20, notes: '', traces: [], cycle: { steps: [] }, elements: [e] });
  ok(packCircuit(doc(old)) === packCircuit(doc(pipe({ bend: 180, K: 1.2 }))), 'links of pipes without bends are the same as before');
  const e = pipe({ bends: '2x90R60' }), back = cleanCircuit(unpackCircuit(packCircuit(doc(e))));
  ok(back.doc.elements[0].bends === '2x90R60' && !back.fixed.length, 'a share link carries the bends');
  const bad = cleanCircuit({ elements: [pipe({ bends: '<img>' })] });
  ok(!bad.doc.elements[0].bends && bad.fixed.length === 1, 'an invalid list in a file is replaced and named');
  const v = Object.assign({ id: 2, t: 'valve', x1: 128, y1: 0, x2: 192, y2: 0 }), r = insertPart([e, v], v, (() => { let i = 9; return () => i++; })());
  const pipes = r.filter(x => x.t === 'pipe');
  ok(pipes.length === 2 && pipes.reduce((a, x) => a + bendsOf(x).a, 0) === 180, 'a pipe divided by a new part keeps its bends once');
}
process.exit(fails ? 1 : 0);
