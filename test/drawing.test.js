// Moving parts with their lines and inserting parts into tubes (js/drawing.js).
// Run: node test/drawing.test.js
for (const f of ['substance-data', 'core', 'drawing', 'catalog', 'examples']) require('../js/' + f + '.js');
const { TYPES, Sim, PartMove, insertPart } = globalThis.VAC;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
let id = 1000;
const newId = () => id++;
const el = (t, x1, y1, x2, y2, p) => Object.assign({ id: newId(), t, x1, y1, x2, y2 }, p);
const pos = els => els.map(e => [e.t, e.x1, e.y1, e.x2, e.y2].join(' '));

// which terminals are connected with each other, wires left out
function joints(els) {
  const s = new Sim('air'); s.elements = els; s.rebuild(false);
  const m = new Map();
  for (const e of els) if (e.t !== 'wire') e._n.forEach((n, i) => m.set(n, [...(m.get(n) || []), e.id + '/' + i]));
  return JSON.stringify([...m.values()].map(x => x.sort().join('+')).sort());
}
// moves a part and drops it on free ground; true if every connection is the same as before
function keeps(els, group, steps) {
  const before = joints(els);
  for (const [dx, dy] of steps) { const mv = new PartMove(els, group, newId); mv.to(dx, dy); els = mv.done(); }
  return { els, same: joints(els) === before };
}

// 1. Every part of every example, moved in all directions ------------------------------------------------
const G = 16, FAR = 2000;
for (const ex of VAC_EXAMPLES) {
  const bad = [], make = () => { const s = new Sim(ex.sub || 'air'); s.elements = JSON.parse(JSON.stringify(ex.els)); s.elements.forEach((e, i) => { e.id = i + 1; }); s.rebuild(false); return s.elements; };
  const n = make().length;
  let k = 0;
  for (let i = 0; i < n; i++) for (const [dx, dy] of [[FAR, 0], [0, FAR], [-FAR, FAR + G], [FAR + G, -FAR]]) {
    const els = make(); k++;
    if (!keeps(els, [els[i]], [[dx, dy]]).same) bad.push(`${els[i].name || els[i].t} by ${dx},${dy}`);
  }
  ok(!bad.length, `${ex.id}: ${k} moves of single parts keep every connection ${bad.slice(0, 4).join('; ')}`);
}

// 2. Shape of the lines ----------------------------------------------------------------------------------
{
  const line = () => [el('pipe', 0, 0, 160, 0, { lm: 1 }), el('valve', 160, 0, 224, 0), el('pipe', 224, 0, 384, 0, { lm: 1 })];
  let l = line(), r = keeps(l, [l[1]], [[32, 0]]);
  ok(r.same && r.els.length === 3 && l[0].x2 === 192 && l[2].x1 === 256 && l[0].lm === 1, 'along the line: the tubes are only drawn longer or shorter');
  l = line(); r = keeps(l, [l[1]], [[0, 48]]);
  ok(r.same && r.els.length === 5 && r.els.every(e => e.x1 === e.x2 || e.y1 === e.y2), 'sideways: two connections at right angles');
  r = keeps(l = r.els, [l[1]], [[16, 32], [-48, 16], [32, -32]]);
  ok(r.same && r.els.length === 5, 'moving again adds no further corners');
  r = keeps(l = r.els, [l[1]], [[0, 0 - l[1].y1]]);
  ok(r.same && r.els.length === 3, 'moving back removes the connections again');
  l = [el('chamber', 0, 0, 0, -80), el('wire', 0, 0, 96, 0), el('gauge', 96, 0, 96, -48), el('wire', 0, 0, 0, 80), el('valve', 0, 80, 0, 144)];
  r = keeps(l, [l[0]], [[0, -48]]);
  ok(r.same && l[1].y1 === 0 && r.els.length === 6, 'a part at a branch gets one connection, the branch stays where it is');
  l = line(); const both = [l[0], l[1]];
  r = keeps(l, both, [[0, 64]]);
  ok(r.same && l[0].y1 === 64 && l[1].y2 === 64, 'several selected parts move as one');
  l = line(); const mv = new PartMove(l, [l[1]], newId, true); mv.to(0, 64);
  ok(!mv.attached && mv.done().length === 3, 'detached: the lines stay behind');
  // pressures move along
  const s = new Sim('air'), c = el('chamber', 0, 0, 0, -80, { V: 10, p0: 5 }), t = el('pipe', 0, 0, 160, 0, { lm: 1 }), v = el('valve', 160, 0, 224, 0, { open: false });
  s.elements = [c, t, v]; s.reset();
  s.net.nodes[v._n[1]].p = 7; s.net.nodes[c._n[0]].p = 3;
  for (const [g, x, y] of [[c, 0, -32], [c, 48, 64], [v, 64, 48], [v, 0, -64]]) { const m = new PartMove(s.elements, [g], newId); m.to(x / 2, y / 2, s.net); s.elements = m.elements; s.rebuild(true); m.to(x, y, s.net); s.elements = m.done(); s.rebuild(true); }
  ok(s.net.nodes[c._n[0]].p === 3 && s.net.nodes[v._n[1]].p === 7, 'the pressures reached so far move along');
  // the inlet on the old outlet would bypass the part
  l = [el('pipe', 0, 0, 0, 64, { lm: 1 }), el('valve', 0, 0, 64, 0), el('pipe', 64, 0, 64, 64, { lm: 1 })];
  const m2 = new PartMove(l, [l[1]], newId); const good = m2.to(0, 32), blocked = m2.to(64, 0);
  ok(good && !blocked && l[1].x1 === 0 && l[1].y1 === 32, 'a position that would connect inlet and outlet is not taken');
}

// 3. Random moves ----------------------------------------------------------------------------------------
{
  let seed = 7; const rnd = n => { seed = (seed * 48271) % 2147483647; return seed % n; };
  let shorts = 0, lost = 0;
  for (let run = 0; run < 60; run++) {
    const ex = VAC_EXAMPLES[rnd(VAC_EXAMPLES.length)], s = new Sim(ex.sub || 'air');
    s.elements = JSON.parse(JSON.stringify(ex.els)); s.elements.forEach((e, i) => { e.id = i + 1; }); s.rebuild(false);
    let els = s.elements;
    for (let i = 0; i < 12; i++) {
      const parts = els.filter(e => e.t !== 'wire'), e = parts[rnd(parts.length)], old = JSON.parse(joints(els));
      const mv = new PartMove(els, [e], newId); mv.to((rnd(21) - 10) * G, (rnd(21) - 10) * G); els = mv.done();
      const now = JSON.parse(joints(els)).map(x => x.split('+'));
      // a part may touch new neighbours, but nothing that was connected comes apart
      if (!old.every(x => now.some(y => x.split('+').every(z => y.includes(z))))) lost++;
      if (els.some(x => x.t !== 'wire' && TYPES[x.t].n === 2 && x._n[0] === x._n[1])) shorts++;
    }
  }
  ok(!lost && !shorts, `720 random moves: no connection lost (${lost}), no part bypassed (${shorts})`);
}

// 4. Inserting -------------------------------------------------------------------------------------------
{
  const pipe = () => el('pipe', 0, 0, 320, 0, { dmm: 25, lm: 2, K: 1.2, ends: true, bend: 90, rough: 0.0015, name: 'Hose' });
  let p = pipe(), v = el('valve', 128, 0, 192, 0), r = insertPart([p, v], v, newId);
  ok(r.length === 3 && pos(r).join() === 'pipe 0 0 128 0,pipe 192 0 320 0,valve 128 0 192 0', 'a valve on a tube splits it');
  ok(r[0].lm + r[1].lm === 2 && r[0].lm === 1 && r[1].dmm === 25 && r[0].K + r[1].K === 1.2 && !r[1].ends && r[1].bend === 0, 'length, bends and end losses stay the same in total');
  p = pipe(); v = el('rotary', 192, 0, 128, 0); r = insertPart([p, v], v, newId);
  ok(r[0].x2 === 128 && r[1].x1 === 192 && v.x1 === 192, 'a pump against the direction of the tube keeps its own direction');
  p = pipe(); v = el('valve', 0, 0, 64, 0); r = insertPart([p, v], v, newId);
  ok(r.length === 2 && p.x1 === 64 && p.lm === 2, 'at the end of a tube nothing is split');
  const w = el('wire', 0, 0, 0, 320); v = el('valve', 0, 64, 0, 128); r = insertPart([w, v], v, newId);
  ok(r.length === 3 && r[1].t === 'wire' && r[1].y1 === 128, 'also into a connection');
  p = pipe(); const no = [el('valve', 128, 0, 128, 64), el('valve', 0, 0, 320, 0), el('wire', 128, 0, 192, 0), el('gauge', 128, 0, 192, 0), el('valve', 256, 0, 384, 0)];
  ok(no.every(x => insertPart([p, x], x, newId) === null) && p.x2 === 320, 'across, exactly parallel, a connection, a gauge or half beside it: nothing is inserted');
  // the inserted, open valve really carries the flow
  const s = new Sim('air'); p = pipe(); v = el('valve', 128, 0, 192, 0, { open: false });
  s.elements = insertPart([p, v], v, newId).concat(el('source', 0, 0, 0, 48, { p: 2000 }), el('source', 320, 0, 320, 48, { p: 1000 })); s.reset();
  for (let i = 0; i < 50; i++) s.step(0.01);
  const q0 = Math.abs(v._Q); v.open = true; s.rebuild(true); for (let i = 0; i < 50; i++) s.step(0.01);
  ok(q0 === 0 && Math.abs(v._Q) > 1, 'the closed valve stops the flow, the open one lets it through');
}
// ---- Ends on a line are joined to it, lines that only cross are not ------------------------------------
{
  const { joinTees } = globalThis.VAC, ends = l => l.map(e => [e.x1, e.y1, e.x2, e.y2].join()).join(' ');
  const w = el('wire', 160, 0, 160, 320), v = el('valve', 160, 128, 320, 128); let r = joinTees([w, v], [v], true, newId);
  ok(r && r.length === 3 && ends(r.filter(e => e.t === 'wire')) === '160,0,160,128 160,128,160,320', 'a part that ends on a connection is joined there');
  const c = el('wire', 0, 64, 320, 64);
  ok(joinTees([el('wire', 160, 0, 160, 320), c], [c], true, newId) === null, 'two connections that cross stay separate');
  const p = el('pipe', 0, 0, 320, 0, { lm: 4, dmm: 10 }), g = el('gauge', 80, 0, 80, -48); r = joinTees([p, g], [g], true, newId);
  ok(r && r.filter(e => e.t === 'pipe').map(e => e.lm).join() === '1,3', 'a gauge on a tube divides it, the length stays the same');
  const a = el('valve', 0, 0, 96, 0), b = el('valve', 0, 64, 96, 64), n = el('wire', 0, -64, 0, 128); r = joinTees([a, b, n], [n], true, newId);
  ok(r && r.filter(e => e.t === 'wire').length === 3, 'a new connection joins the ends it passes over');
  const x = el('valve', 64, 0, 128, 0), l = el('wire', 0, 0, 256, 0); r = joinTees([x, l], [l], true, newId);
  ok(r && ends(r.filter(e => e.t === 'wire')) === '0,0,64,0 128,0,256,0', 'a connection drawn across a part does not bypass it');
}
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
