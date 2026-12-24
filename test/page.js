// What the interface tests (ui-*.test.js) use to work with the page in a real browser.
// BROWSER=firefox or webkit: another browser than Chromium. E2E_URL: another page than index.html, e.g. the one-file version.
// node test/ui-editing.test.js bends    runs only the tests of the file with this word in their name
const path = require('path'), { pathToFileURL } = require('url');
const playwright = require('playwright');
const { ok, done } = require('./check.js');
const engine = process.env.BROWSER || 'chromium';
if (!['chromium', 'firefox', 'webkit'].includes(engine)) throw new Error(`BROWSER=${engine}: use chromium, firefox or webkit`);
const URL = process.env.E2E_URL || pathToFileURL(path.resolve(__dirname, '..', 'index.html')).href;
let browser;

// Errors of the page. Firefox reports a font as failed when a reload interrupts its download; a missing font has another status.
function watch(p) {
  p.errs = [];
  p.on('pageerror', e => p.errs.push('page: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/downloadable font: download failed .*status=2152398850\b/.test(m.text())) p.errs.push('console: ' + m.text()); });
  return p;
}
const newPage = async (options = {}) => watch(await (await browser.newContext({ viewport: { width: 1400, height: 900 }, ...options })).newPage());
// The program with the vacuum chamber as an own circuit, or as on the very first visit
async function open(options = {}, firstVisit = false) {
  const p = await newPage(options);
  await p.goto(URL);
  if (!firstVisit) {
    await p.evaluate(() => localStorage.setItem('vacsim.tour', '1'));
    await menuItem(p, 'Examples', 'Vacuum chamber');
    await p.reload(); // saved when the page closes, restored like any own circuit
  }
  await p.waitForTimeout(500);
  return p;
}

// test(name, async p => …) gets a fresh page; an error of the page or in the test counts as failed.
const tests = [];
const test = (name, fn, options, firstVisit) => tests.push({ name, fn, options, firstVisit });
async function run() {
  browser = await playwright[engine].launch();
  for (const t of tests.filter(t => t.name.toLowerCase().includes((process.argv[2] || '').toLowerCase()))) {
    console.log('\n' + t.name);
    let p;
    try { p = await open(t.options, t.firstVisit); await t.fn(p); ok(!p.errs.length, 'no error in the page ' + p.errs.join(' | ')); } catch (e) { ok(false, 'stopped: ' + (e.stack || e)); }
    if (p) await p.context().close();
  }
  await browser.close();
  done();
}

// Working with the page
const menuItem = async (p, menu, item) => { await p.click(`#menus .menu > button:text-is("${menu}")`); await p.click(`#menus .items button:has-text("${item}")`); };
const setSpeed = async (p, v) => { await p.click('#speed-v'); await p.click(`#m-speed button:has(span:text-matches("^\\\\W*${v}$"))`); };
async function importCircuit(p, doc) {
  await menuItem(p, 'File', 'Save / load as text');
  await p.fill('#x-t', JSON.stringify(doc)); await p.click('#x-load'); await p.waitForTimeout(100);
}
// Compare variants: the rows of the table, the first one is the heading
async function sweep(p, part, key, values, mode) {
  await p.click('#c-cmp');
  await p.selectOption('#v-el', String(await p.evaluate(n => vacsim.sim.elements.find(e => e.name === n).id, part)));
  await p.selectOption('#v-k', key);
  if (mode) await p.selectOption('#v-mode', mode);
  await p.fill('#v-vals', values); await p.click('#v-run');
  await p.waitForFunction(() => { const b = document.querySelector('#v-run'); return b && !b.disabled && b.textContent === 'Run'; }, null, { timeout: 60000 });
  const rows = await p.$$eval('.vt tr', l => l.map(r => [...r.children].map(c => c.textContent.trim())));
  await p.click('#dlg menu button[value=ok]');
  return rows;
}
const toScreen = (p, x, y) => p.evaluate(([x, y]) => { const v = vacsim.view, r = document.querySelector('#cv').getBoundingClientRect(); return [r.x + v.ox + x * v.s, r.y + v.oy + y * v.s]; }, [x, y]);
const mid = (p, name) => p.evaluate(n => { const e = vacsim.sim.elements.find(x => x.name === n); return [(e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2]; }, name);

// 100 l chamber and a pump of S l/s: t(1013 → 1 mbar) = V/S · ln(p0/p) (Leybold eq. 2.36). Both circuits are files of the first versions.
const PUMPDOWN = {
  v: 2, domain: 'gas', gas: 'air', elements: [
    { id: 1, t: 'chamber', x1: 160, y1: 160, x2: 160, y2: 80, V: 100, name: 'Chamber' },
    { id: 2, t: 'gauge', x1: 160, y1: 160, x2: 96, y2: 160, kind: 'cdg', fs: 2000, name: 'CDG' },
    { id: 3, t: 'wire', x1: 160, y1: 160, x2: 160, y2: 240 },
    { id: 4, t: 'rotary', x1: 160, y1: 240, x2: 288, y2: 240, S: 10, pult: 1e-3, on: false, name: 'Pump' },
    { id: 5, t: 'source', x1: 288, y1: 240, x2: 288, y2: 304, name: 'Atmosphere' }],
  cycle: { steps: [{ name: 'Pump down', set: [{ id: 4, on: true }], until: { kind: 'value', id: 2, op: '<', v: 1 } }] },
};
// valve between 1 bar(g) and 0 bar(g): Q = Kv·√(Δp·1000/ρ) m³/h (IEC 60534)
const KV = {
  v: 2, domain: 'liquid', fluid: 'water20', elements: [
    { id: 1, t: 'lsrc', x1: 96, y1: 160, x2: 96, y2: 96, p: 1, T: 20, name: 'Supply' },
    { id: 2, t: 'lfit', x1: 96, y1: 160, x2: 192, y2: 160, spec: 'kv', Kv: 1, name: 'Valve' },
    { id: 3, t: 'lflow', x1: 192, y1: 160, x2: 288, y2: 160, name: 'Flow' },
    { id: 4, t: 'lsrc', x1: 288, y1: 160, x2: 288, y2: 96, p: 0, T: 20, name: 'Return' }],
};
module.exports = { URL, engine, test, run, open, newPage, menuItem, setSpeed, importCircuit, sweep, toScreen, mid, PUMPDOWN, KV };
