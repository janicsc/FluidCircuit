// Share links: exact content, old links, damaged links.
// Run: node test/share-link.test.js
for (const f of ['substance-data', 'core', 'circuit-file', 'share-link', 'catalog', 'examples']) require('../js/' + f + '.js');
const { TYPES, Sim, cleanCircuit, cycleFromNames, packCircuit, unpackCircuit } = globalThis.VAC;
const sha = s => require('crypto').createHash('sha256').update(s).digest('hex').slice(0, 16);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const copy = o => JSON.parse(JSON.stringify(o));
const throws = f => { try { f(); return ''; } catch (e) { return e.message; } };
// what a user entered; ids become positions in the list
function entered(o) {
  const id = new Map(o.elements.map((e, i) => [e.id, i + 1]));
  return JSON.stringify([o.sub, o.sel, o.custom || null, o.Tamb, o.notes, JSON.parse(JSON.stringify(o.cycle), (k, v) => (k === 'id' ? id.get(v) : v)), o.traces.map(i => id.get(i)),
    o.elements.map(e => ['t', 'x1', 'y1', 'x2', 'y2', 'name', 'part', ...(TYPES[e.t] ? TYPES[e.t].params.map(p => p.k) : [])].map(k => (e[k] === undefined ? '-' : e[k])))]);
}
const files = VAC_EXAMPLES.map(ex => {
  const s = new Sim(ex.sub || 'air'); s.elements = copy(ex.els); s.elements.forEach((e, i) => { e.id = 3 * i + 5; }); s.reset();
  return copy({ sub: ex.sub || 'air', sel: 'auto', custom: null, Tamb: ex.Tamb == null ? 20 : ex.Tamb, notes: ex.notes, traces: [5], cycle: ex.cycle ? cycleFromNames(ex.cycle, s.elements) : { steps: [] },
    elements: s.elements.map(e => Object.fromEntries(Object.entries(e).filter(([k]) => k[0] !== '_'))) });
});

// 1. Links made with the first version of the format still open with the same content ------------------
// If one of these fails, js/share-link.js was changed in a way that breaks links people have already sent. Do not
// update the expected value: undo the change or add a new format next to the old one.
const OLD = [
  ['cycle',
    '1m2Rd4ajKeZ63MoDd737q-YnEfNtWGC7zwkWM0IrS3k_KHQ3BcAy9Xyi0W7ug3OQ2UQVOdItVzAEgt6tthRKnysyA-TYk27myUIqbxh2A3gPA-bcy52PncztOHpO6Xq1gfer7_PhP6mxyw89agImim2zEnTtbZ2ArxN0Ez7EmpAnabmvKRWFRNbwmi0vhD-f4rp_7GTw5SCQga51NiX-xxOZbKxyuxyMBCkszKSXpPXp7sjS8yw5v',
    'c61451f171a3358a'],
  ['chiller',
    '14e46tszA2b72JdlReEOevAdRZ432nam_UlORxLijlIxyozchCA6rH3YUENySN3v47-ouwYh_Fe4zdUXge2IL5m59mF5Bc7ZeDcKXWEDxj3ny-RauA3SwX1B18-NX-jaNhIJtkT6hnGAfZbZgosnn4GzSpvdW',
    '92a4aca7876453d1'],
  ['fridge',
    '1OGq7dlKjqOx4rCPINQXgEMldKQmdQhSfuAB5PW040eJxIsCjvNkUroMxeFGGm3CiSuxM7xsLsRgpoc1eHN3XEHMnixjY9i1n9lQeynjshjjm5tZwgOBU73X9b8x1Zo1FNOwT_9bwAYUjVXEu-ds',
    '23bbdb0585def985'],
];
for (const [name, link, sum] of OLD) ok(sha(JSON.stringify(unpackCircuit(link))) === sum, `old link opens unchanged: ${name}`);

// 2. Examples ------------------------------------------------------------------------------------------
const len = files.map((f, i) => {
  const l = packCircuit(f), back = unpackCircuit(l), c = cleanCircuit(back);
  if (entered(back) !== entered(f) || c.fixed.length) ok(false, `example ${VAC_EXAMPLES[i].id} is not the same after the link`);
  return packCircuit({ ...f, notes: '' }).length;
}).sort((a, b) => a - b);
ok(true, `${files.length} examples packed, without notes ${len[0]} to ${len[len.length - 1]} characters`);

// 3. Random circuits: any values, texts and positions -----------------------------------------------------
let seed = 5; const R = () => (seed = seed * 48271 % 2147483647) / 2147483647, pick = a => a[Math.floor(R() * a.length)];
let bad = 0, longest = 0;
for (let n = 0; n < 60; n++) {
  const els = Array.from({ length: Math.floor(R() * 25) }, (_, i) => {
    const t = pick(Object.keys(TYPES)), e = { id: 1000 - i, t };
    for (const k of ['x1', 'y1', 'x2', 'y2']) e[k] = R() < 0.05 ? R() * 100 : 16 * Math.floor(R() * 80 - 40);
    for (const p of TYPES[t].params) if (p.type === 'bends') { if (R() < 0.3) e[p.k] = '2x90R60;1x45R30.5'; } else if (R() < 0.9) e[p.k] = R() < 0.4 ? p.def : p.type === 'bool' ? R() < 0.5 : p.type === 'enum' ? pick(Object.keys(p.opts)) : p.type === 'curve' ? '1000:15; 1:3' : p.type === 'optnum' && R() < 0.3 ? null : (R() - 0.3) * 10 ** Math.floor(R() * 30 - 15);
    if (R() < 0.5) e.name = pick(['V1', 'Kühler 2 “groß”', '真空', '🧊', '<b>x</b>', 'a'.repeat(50)]);
    if (R() < 0.1) e.part = 'My pump';
    return e;
  });
  const f = { sub: pick(['air', 'water', 'R134a']), sel: pick(['auto', 'gas']), custom: R() < 0.2 ? { rho: 1234.5, mu: 2.5 } : null, Tamb: 21.35, notes: pick(['', 'Überströmventil\nline 2']), traces: els.slice(0, 2).map(e => e.id),
    cycle: { steps: els.length ? [{ name: 'Öffnen', max: 600, set: [{ id: els[0].id, on: true }], until: { kind: 'value', id: els[0].id, op: '<', v: 1e-3 } }] : [] }, elements: els };
  const l = packCircuit(f); longest = Math.max(longest, l.length);
  if (entered(unpackCircuit(l)) !== entered(f)) bad++;
}
ok(!bad, `60 random circuits come back exactly (longest link ${longest} characters)`);

// 4. Later versions of the simulator: new part, new value, changed default -------------------------------
{
  const f = copy(files[1]), t = f.elements.find(e => TYPES[e.t].params.some(p => typeof p.def === 'number')).t, p = TYPES[t].params.find(q => typeof q.def === 'number');
  f.elements[0].newValue = 7; f.elements.push({ id: 900, t: 'futurePart', x1: 0, y1: 0, x2: 32, y2: 48, a: 1, b: 'two' });
  const before = packCircuit(f), def = p.def;
  p.def = def * 2 + 1;
  const back = unpackCircuit(before), last = back.elements[back.elements.length - 1];
  ok(packCircuit(f) === before && entered(back) === entered(f), 'a changed default value does not change links');
  p.def = def;
  ok(back.elements[0].newValue === 7 && last.t === 'futurePart' && last.a === 1 && last.b === 'two' && last.y2 === 48, 'parts and values added later are carried along');
}

// 5. Links that must not open -----------------------------------------------------------------------------
{
  const l = packCircuit(files[0]);
  let open = 0;
  for (let i = 1; i < l.length; i++) if (!throws(() => unpackCircuit(l.slice(0, i) + (l[i] === 'A' ? 'B' : 'A') + l.slice(i + 1)))) open++;
  // the last character can hold unused bits that change nothing
  ok(open <= 1, `one changed character is noticed (${l.length - 1} places tried)`);
  ok([10, 50, l.length - 1].every(n => /incomplete or damaged/.test(throws(() => unpackCircuit(l.slice(0, n))))), 'cut links are refused');
  ok(/newer version/.test(throws(() => unpackCircuit('2abcdef'))), 'a link of a later format says so');
  ok(/too large/.test(throws(() => packCircuit({ ...files[0], notes: 'x'.repeat(2e5) }))), 'too much text: no link');
  // random data with a valid checksum, as an attacker could make it: ends quickly, with a circuit or an error
  const crc = a => { let c = 0xffff; for (const b of a) { c ^= b << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; } return c; };
  let slow = 0;
  for (let n = 0; n < 60; n++) {
    const a = Array.from({ length: 5 + Math.floor(R() * 400) }, () => (n % 3 ? Math.floor(R() * 256) : n % 2 ? 0 : 255)), c = crc(a), t = Date.now();
    throws(() => cleanCircuit(unpackCircuit('1' + Buffer.from([...a, c >> 8, c & 255]).toString('base64url'))));
    slow = Math.max(slow, Date.now() - t);
  }
  ok(slow < 3000, `made-up links end quickly (slowest ${slow} ms)`);
  const t = Date.now(), big = { ...files[0], elements: Array.from({ length: 200 }, (_, i) => ({ ...files[0].elements[i % files[0].elements.length], id: i + 1, x1: i * 16, x2: i * 16 + 64 })) };
  unpackCircuit(packCircuit(big)); ok(true, `200 parts packed and opened in ${Date.now() - t} ms`);
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
