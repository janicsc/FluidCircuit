// Short test of the interface in the real Safari (macOS, safaridriver) or in WebKitGTK (Linux, WebKitWebDriver).
// The other interface tests need Playwright, which cannot control Safari. No packages needed.
// Run: node test/safari.test.mjs    macOS: once "sudo safaridriver --enable"; Linux: apt install webkit2gtk-driver, in a display (xvfb-run)
// SAFARI_URL tests another address than this folder, e.g. the published page; SHOTS=folder saves screenshots.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), mac = process.platform === 'darwin';
let fails = 0, n = 0;
const ok = (cond, msg) => { n++; console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) fails++; };
const wait = ms => new Promise(r => setTimeout(r, ms));

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const srv = createServer(async (q, r) => {
  const f = path.join(root, path.normalize(decodeURIComponent(q.url.split('?')[0])));
  try {
    let d = await readFile(f);
    // errors while the page loads are kept for the test
    if (f.endsWith('index.html')) d = String(d).replace('<head>', '<head><script>window.errs=[];addEventListener("error",e=>errs.push(e.message||"file not loaded: "+(e.target.src||e.target.href)),true);addEventListener("unhandledrejection",e=>errs.push(String(e.reason)))</script>');
    r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d);
  } catch { r.writeHead(404); r.end(); }
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = process.env.SAFARI_URL || `http://127.0.0.1:${srv.address().port}/index.html`;

// ---- WebDriver ------------------------------------------------------------------------------------
const PORT = 4567, driver = spawn(mac ? 'safaridriver' : 'WebKitWebDriver', mac ? ['-p', String(PORT)] : ['--port=' + PORT], { stdio: 'inherit' });
async function wd(method, p, body) {
  const r = await fetch(`http://127.0.0.1:${PORT}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(60000) })
    .catch(e => { throw new Error(`${method} ${p.replace(/session\/[^/]*/, 'session')} ${JSON.stringify(body || '').slice(0, 200)}: ${e.message}`); });
  const v = (await r.json()).value;
  if (v && v.error) throw new Error(`${method} ${p.replace(/session\/[^/]*/, 'session')}: ${v.error} ${v.message}`);
  return v;
}
let S = '';
const go = url => wd('POST', S + '/url', { url });
const run = (fn, ...args) => wd('POST', S + '/execute/sync', { script: `return (${fn}).apply(null, arguments)`, args });
const runAsync = (fn, ...args) => wd('POST', S + '/execute/async', { script: `const done = arguments[arguments.length - 1]; (${fn}).apply(null, arguments).then(done, e => done({ err: String(e) }))`, args });
const find = async css => Object.values(await wd('POST', S + '/element', { using: 'css selector', value: css }))[0];
const click = async css => wd('POST', `${S}/element/${await find(css)}/click`, {});
const type = async (css, text) => wd('POST', `${S}/element/${await find(css)}/value`, { text });
const actions = a => wd('POST', S + '/actions', { actions: a });
const mouse = steps => actions([{ type: 'pointer', id: 'm', parameters: { pointerType: 'mouse' }, actions: steps }]);
const move = (x, y) => ({ type: 'pointerMove', duration: 40, x: Math.round(x), y: Math.round(y) }), down = { type: 'pointerDown', button: 0 }, up = { type: 'pointerUp', button: 0 }, pause = { type: 'pause', duration: 40 };
const keys = (...ks) => actions([{ type: 'key', id: 'k', actions: ks.flatMap(k => (Array.isArray(k) ? [...k.map(value => ({ type: 'keyDown', value })), ...[...k].reverse().map(value => ({ type: 'keyUp', value }))] : [{ type: 'keyDown', value: k }, { type: 'keyUp', value: k }])) }]);
const CMD = mac ? '\uE03D' : '\uE009', ESC = '\uE00C', ENTER = '\uE007', TAB = '\uE004';
const menu = async (m, item) => {
  await run(m => [...document.querySelectorAll('#menus .menu > button')].find(b => b.textContent === m).setAttribute('data-test', m), m);
  await click(`[data-test="${m}"]`);
  await run(i => { document.querySelectorAll('[data-item]').forEach(b => b.removeAttribute('data-item')); [...document.querySelectorAll('#menus .menu.open .items button')].find(b => b.textContent.startsWith(i)).setAttribute('data-item', ''); }, item);
  await click('[data-item]'); await wait(250);
};
const screen = (x, y) => run((x, y) => { const v = vacsim.view, r = document.querySelector('#cv').getBoundingClientRect(); return [r.x + v.ox + x * v.s, r.y + v.oy + y * v.s]; }, x, y);
const middle = async name => screen(...(await run(n => { const e = vacsim.sim.elements.find(x => x.name === n); return [(e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2]; }, name)));
const shot = async name => { if (process.env.SHOTS) await writeFile(path.join(process.env.SHOTS, name + '.png'), Buffer.from(await wd('GET', S + '/screenshot'), 'base64')); };
const errs = async () => (await run(() => window.errs || [])).join(' | ');

// everything a user entered; ids as positions in the list
const circuit = () => run(() => {
  const els = vacsim.sim.elements, at = id => els.findIndex(e => e.id === id);
  return JSON.stringify([vacsim.sim.sub, vacsim.sim.Tamb, vacsim.sim.cycle, document.querySelector('#notes').textContent,
    els.map(e => [e.t, e.x1, e.y1, e.x2, e.y2, e.name, ...VAC.TYPES[e.t].params.map(q => e[q.k])])], (k, v) => (k === 'id' ? at(v) : v));
});
const VALVE = { v: 3, app: 'vacsim', sub: 'air', sel: 'auto', Tamb: 20, notes: 'A note', elements: [
  { id: 1, t: 'chamber', x1: 160, y1: 160, x2: 160, y2: 80, V: 100, name: 'Chamber' },
  { id: 2, t: 'valve', x1: 160, y1: 160, x2: 288, y2: 160, open: false, name: 'Valve' },
  { id: 3, t: 'source', x1: 288, y1: 160, x2: 288, y2: 240, p: 1, name: 'Supply' }], cycle: { steps: [{ name: 'Open', set: [{ id: 2, on: true }], until: { kind: 'time', s: 5 } }] } };

async function main() {
  for (let i = 0; ; i++) try { await wd('GET', '/status'); break; } catch (e) { if (i > 40) throw e; await wait(250); }
  const caps = mac ? { browserName: 'safari' } : { 'webkitgtk:browserOptions': { binary: process.env.MINIBROWSER || '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } };
  const s = await wd('POST', '/session', { capabilities: { alwaysMatch: caps } });
  S = '/session/' + s.sessionId;
  console.log(`${s.capabilities.browserName} ${s.capabilities.browserVersion}`);
  await wd('POST', S + '/window/rect', { width: 1440, height: 900 });
  await wd('POST', S + '/timeouts', { script: 60000 });
  await go(base);
  await run(() => { localStorage.clear(); localStorage.setItem('vacsim.tour', '1'); });
  await go(base + '?a'); await wait(1200);
  ok(await run(() => vacsim.sim.t) > 0, 'the page starts and the simulation runs');
  ok(await run(() => document.fonts.check('14px "IBM Plex Sans"')), 'fonts are loaded');
  await shot('start');

  // every example runs and opens again from its link
  const names = await run(() => VAC_EXAMPLES.map(e => e.name));
  let runs = 0, same = 0, slow = { ms: 0 };
  for (const nm of names) {
    await run(nm => [...document.querySelectorAll('#m-ex button')].find(b => b.textContent === nm).click(), nm);
    const r = await runAsync(() => new Promise(res => { const t0 = performance.now(), s0 = vacsim.sim.t; let f = 0; const tick = () => { f++; const t = performance.now(); if (t - t0 < 800) requestAnimationFrame(tick); else res({ ms: (t - t0) / f, ok: vacsim.sim.t > s0 && vacsim.sim.net.nodes.every(x => isFinite(x.p)) }); }; requestAnimationFrame(tick); }));
    if (r.ok) runs++; else console.log('     does not run: ' + nm);
    if (r.ms > slow.ms) slow = { ms: r.ms, nm };
    if (/Refrigerator/.test(nm)) await shot('refrigerator');
    const before = await circuit();
    await menu('File', 'Share link'); const box = await run(() => !!document.querySelector('#ln-n')); if (box) await click('#ln-n');
    const link = await run(() => document.querySelector('#ln-t').value);
    if (nm === names[0]) { await click('#ln-copy'); await wait(300); ok(await run(() => document.querySelector('#ln-m').textContent) === 'Copied.', 'Copy link copies'); }
    await go('about:blank'); await go(link); await wait(400);
    if (await circuit() === before && !(await run(() => location.hash)) && !(await errs())) same++; else console.log('     differs: ' + nm + ' ' + await errs());
  }
  ok(runs === names.length, `every example runs (${runs}/${names.length})`);
  ok(same === names.length, `every example opens from its share link as it was sent (${same}/${names.length})`);
  console.log(`     slowest example: ${(1000 / slow.ms).toFixed(0)} frames per second (${slow.nm})`);

  // mouse
  await menu('File', 'Save / load as text');
  await run(t => { document.querySelector('#x-t').value = t; }, JSON.stringify(VALVE)); await click('#x-load'); await wait(300);
  const open = () => run(() => vacsim.sim.elements.find(e => e.name === 'Valve').open);
  const [vx, vy] = await middle('Valve');
  await mouse([move(vx, vy), down, up]); await wait(500);
  ok(await open() === true, 'a click switches a valve');
  await mouse([move(vx, vy), down, up, pause, down, up]); await wait(400);
  ok(await run(() => document.querySelector('#dlg').open) && await open() === true, 'a double click opens the edit dialog and leaves the valve as it was');
  await shot('dialog');
  await keys(ESC); await wait(200);
  ok(!(await run(() => document.querySelector('#dlg').open)), 'Escape closes the dialog');
  await run(() => { document.querySelector('#cv').focus(); }); await keys(ESC, 'p');
  const [ax, ay] = await screen(160, 288), [bx, by] = await screen(256, 288);
  const count = () => run(() => vacsim.sim.elements.length);
  await mouse([move(ax, ay), down, move((ax + bx) / 2, by), move(bx, by), up]); await wait(200);
  ok(await count() === 4 && await run(() => { const e = vacsim.sim.elements[3]; return [e.t, e.x1, e.y1, e.x2, e.y2].join(); }) === 'pipe,160,288,256,288', 'P and a drag draw a pipe on the grid');
  await run(() => document.querySelector('#cv').focus()); await keys([CMD, 'z']); await wait(200);
  ok(await count() === 3, (mac ? 'Cmd' : 'Ctrl') + '+Z removes it');
  await mouse([move(vx, vy), { type: 'pointerDown', button: 2 }, { type: 'pointerUp', button: 2 }]); await wait(300);
  ok(await run(() => { const c = document.querySelector('#ctx'); return !c.hidden && c.textContent.includes('Duplicate'); }), 'a right click opens the menu of the part');
  await keys(ESC);

  // values typed in the side panel
  await run(() => vacsim.select(vacsim.sim.elements[0])); await wait(400);
  await run(() => document.querySelector('#i_V').select()); await type('#i_V', '42' + ENTER); await wait(200);
  ok(await run(() => vacsim.sim.elements[0].V) === 42, 'a value typed in the side panel is applied with Enter');
  await run(() => document.querySelector('#cv').focus()); await keys(ESC); await wait(400);
  await run(() => document.querySelector('#tamb').select()); await type('#tamb', '35' + TAB); await wait(200);
  ok(await run(() => vacsim.sim.Tamb) === 35, 'the temperature is applied when the field is left');
  await run(() => { const s = document.querySelector('#speed'); s.value = 2; s.dispatchEvent(new Event('input')); });

  // autosave
  const mine = await circuit();
  await wait(2600); await go(base + '?b'); await wait(600);
  ok(await circuit() === mine, 'the circuit is still there after the page is opened again');

  // PDF report: written, downloaded, read back also with a compressed attachment
  await run(() => { const f = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.blob = b; return f(b); }; HTMLAnchorElement.prototype.click = function () { window.saved = { name: this.download, href: this.href }; }; });
  await menu('File', 'Download PDF report');
  for (let i = 0; i < 80 && !(await run(() => !!window.saved)); i++) await wait(250);
  const file = await run(() => window.saved && window.saved.name) || '';
  const b64 = await runAsync(async () => { const a = new Uint8Array(await window.blob.arrayBuffer()); let s = ''; for (const b of a) s += String.fromCharCode(b); return btoa(s); });
  const pdf = Buffer.from(b64.err ? '' : b64, 'base64'), text = pdf.toString('latin1');
  ok(/\.pdf$/.test(file) && text.startsWith('%PDF-1.7') && text.trimEnd().endsWith('%%EOF') && /DCTDecode/.test(text), `the PDF report is written (${file}, ${(pdf.length / 1024).toFixed(0)} KB)`);
  await wait(3000);
  ok(await runAsync(async () => (await (await fetch(window.saved.href)).blob()).size) === pdf.length, 'the file can still be fetched 3 s later, e.g. after the question whether to allow downloads');
  const m = /(\/Type \/EmbeddedFile [^]*?)\/Length (\d+) >>\nstream\n/.exec(text), a = m.index + m[0].length, raw = pdf.subarray(a, a + +m[2]), z = zlib.deflateSync(raw);
  const packed = Buffer.concat([pdf.subarray(0, m.index), Buffer.from(m[1] + `/Filter /FlateDecode /Length ${z.length} >>\nstream\n`, 'latin1'), z, pdf.subarray(a + +m[2])]);
  const dir = await mkdtemp(path.join(tmpdir(), 'fluidcircuit-'));
  await writeFile(path.join(dir, 'report.pdf'), pdf); await writeFile(path.join(dir, 'packed.pdf'), packed);
  if (process.env.SHOTS) await writeFile(path.join(process.env.SHOTS, 'report.pdf'), pdf);
  for (const f of ['report.pdf', 'packed.pdf']) {
    await menu('File', 'New'); await menu('File', 'Save / load as text');
    const empty = await count();
    await type('#x-f', path.join(dir, f)); await wait(700);
    ok(empty === 0 && await circuit() === mine, `${f === 'report.pdf' ? 'the report' : 'a report with a compressed attachment'} opens as the same circuit`);
  }
  ok(!(await errs()), 'no errors on the page ' + await errs());
}
try { await main(); } catch (e) { ok(false, 'test aborted: ' + (e.stack || e)); await shot('aborted').catch(() => {}); }
if (S) await wd('DELETE', S).catch(() => {});
driver.kill(); srv.close();
console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
