// PDF report and share link.
// Run: node test/ui-share.test.js   (options: see page.js)
const path = require('path');
const { ok, near } = require('./check.js');
const { URL, engine, test, run, open, newPage, menuItem, importCircuit, PUMPDOWN } = require('./page.js');

test('PDF report', async p => {
  const fs = require('fs'), os = require('os'), zlib = require('zlib');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vacsim-pdf-'));
  await importCircuit(p, Object.assign({ notes: 'Chamber 100 l – report test', Tamb: 20 }, PUMPDOWN));
  const before = await p.evaluate(() => JSON.stringify({ els: vacsim.sim.elements.map(e => Object.fromEntries(Object.entries(e).filter(([k]) => k[0] !== '_' && k !== 'warn' && k !== 'wait'))), cycle: vacsim.sim.cycle, notes: document.querySelector('#notes').textContent }));
  const expect = await p.evaluate(() => VAC.runCycle({ domain: 'gas', elements: vacsim.sim.elements, cycle: vacsim.sim.cycle, sub: vacsim.sim.sub }).total);
  await p.click('#menus .menu > button:text-is("File")');
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#menus .items button:has(span:text-is("Download PDF report"))')]);
  const file = path.join(tmp, 'report.pdf'); await dl.saveAs(file);
  const buf = fs.readFileSync(file), s = buf.toString('latin1');
  ok(/\.pdf$/.test(dl.suggestedFilename()), 'report is offered as a .pdf file: ' + dl.suggestedFilename());
  ok(s.startsWith('%PDF-1.7') && s.trimEnd().endsWith('%%EOF'), 'file is a complete PDF');
  // every object offset in the cross-reference table points at its object
  const xo = +/startxref\n(\d+)/.exec(s)[1], rows = s.slice(xo).split('\n').slice(3).filter(l => / n $/.test(l)).map(l => +l.slice(0, 10));
  ok(rows.length > 5 && rows.every((o, i) => s.startsWith(`${i + 1} 0 obj`, o)), `cross-reference table matches all ${rows.length} objects`);
  // text drawn on the pages (hex strings of the content streams)
  const text = [...s.matchAll(/BT ([^]*?) ET/g)].map(m => [...m[1].matchAll(/<([0-9a-f]*)> Tj/g)].map(x => Buffer.from(x[1], 'hex').toString('latin1')).join('')).join('\n');
  ok(/Design report/.test(text) && /Chamber 100 l/.test(text), 'report shows its title and the circuit notes');
  const ct = /Cycle time\n*([\d.]+) s/.exec(text);
  ok(ct && near(+ct[1], expect, 0.01) && near(+ct[1], 100 / 10 * Math.log(1013), 0.03), `cycle time in the report ${ct && ct[1]} s = headless run ${expect.toFixed(1)} s ≈ V/S·ln(p0/p) ${(10 * Math.log(1013)).toFixed(1)} s`);
  ok(/Input data/.test(text) && /Pumping speed = 10 l\/s/.test(text), 'input data lists the part values (pumping speed 10 l/s)');
  ok(/Steady state/.test(text) && /Basis of calculation/.test(text), 'report has steady state and basis of calculation');
  // the circuit diagram (first image) is printed light: white corners, mostly bright
  const im = /\/Filter \/DCTDecode \/Length (\d+) >>\nstream\n/.exec(s), jpg = buf.subarray(im.index + im[0].length, im.index + im[0].length + +im[1]);
  const lum = await p.evaluate(async b64 => {
    const img = new Image(); img.src = 'data:image/jpeg;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data; let sum = 0; for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
    return { mean: sum / (d.length / 4), corner: Math.min(d[0], d[1], d[2]) };
  }, Buffer.from(jpg).toString('base64'));
  ok(lum.mean > 225 && lum.corner > 245, `circuit diagram is printed on white to save ink (mean brightness ${lum.mean.toFixed(0)}, corner ${lum.corner})`);
  ok(/\/Type \/EmbeddedFile/.test(s) && /\/EmbeddedFiles << \/Names \[\(circuit\.json\)/.test(s), 'circuit is embedded as the PDF attachment circuit.json');
  // open it again after the circuit was changed
  await menuItem(p, 'Examples', 'Vacuum chamber');
  const openPdf = async f => { await p.click('#menus .menu > button:text-is("File")'); const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#menus .items button:has(span:text-is("Open file…"))')]); await fc.setFiles(f); await p.waitForTimeout(400); };
  await openPdf(file);
  const after = await p.evaluate(() => JSON.stringify({ els: vacsim.sim.elements.map(e => Object.fromEntries(Object.entries(e).filter(([k]) => k[0] !== '_' && k !== 'warn' && k !== 'wait'))), cycle: vacsim.sim.cycle, notes: document.querySelector('#notes').textContent }));
  const flat = j => { const o = JSON.parse(j); return JSON.stringify({ ...o, els: o.els.map(e => Object.entries(e).sort(([a], [b]) => (a < b ? -1 : 1))) }); }; // the order of the fields does not matter
  ok(flat(after) === flat(before), 'opening the PDF restores the circuit, cycle and notes exactly');
  // a PDF re-saved by another program usually compresses the attachment (FlateDecode)
  const m = /(\/Type \/EmbeddedFile [^]*?)\/Length (\d+) >>\nstream\n/.exec(s), a = m.index + m[0].length, raw = buf.subarray(a, a + +m[2]);
  const packed = Buffer.concat([buf.subarray(0, m.index), Buffer.from(m[1] + `/Filter /FlateDecode /Length ${zlib.deflateSync(raw).length} >>\nstream\n`, 'latin1'), zlib.deflateSync(raw), buf.subarray(a + +m[2])]);
  fs.writeFileSync(path.join(tmp, 'packed.pdf'), packed);
  await menuItem(p, 'Examples', 'Vacuum chamber');
  await openPdf(path.join(tmp, 'packed.pdf'));
  ok(await p.evaluate(() => vacsim.sim.elements.length) === PUMPDOWN.elements.length, 'a PDF with a compressed attachment opens too');
  // a PDF without a circuit is refused with an explanation, the circuit stays
  fs.writeFileSync(path.join(tmp, 'other.pdf'), '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n');
  await openPdf(path.join(tmp, 'other.pdf'));
  ok(/holds no circuit/.test(await p.textContent('#dlg')) && await p.evaluate(() => vacsim.sim.elements.length) === PUMPDOWN.elements.length, 'a foreign PDF is refused with a message, the circuit is kept');
  await p.keyboard.press('Escape');
});

test('share link', async p => {
  const root = path.resolve(__dirname, '..'), mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  const srv = require('http').createServer((q, r) => {
    const f = path.join(root, path.normalize(decodeURIComponent(q.url.split('?')[0])));
    require('fs').readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(e ? '' : d); });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const page = URL.startsWith('file:') ? path.relative(root, require('url').fileURLToPath(URL)) : 'index.html'; // the page under test, also the one-file version
  const base = `http://127.0.0.1:${srv.address().port}/${page.split(path.sep).join('/')}`;
  const visit = async (url, store = {}) => {
    const p = await newPage(engine === 'chromium' ? { permissions: ['clipboard-read', 'clipboard-write'] } : {});
    await p.addInitScript(s => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); localStorage.setItem('vacsim.tour', '1'); for (const k in s) localStorage.setItem(k, s[k]); }, store);
    await p.goto(url); await p.waitForTimeout(400);
    return p;
  };
  // everything a user entered (ids as positions in the list); values that the running simulation changes are left out
  const circuit = p => p.evaluate(() => {
    const els = vacsim.sim.elements, at = id => els.findIndex(e => e.id === id);
    return JSON.stringify([vacsim.sim.sub, vacsim.sim.Tamb, vacsim.sim.cycle, document.querySelector('#notes').textContent,
      els.map(e => [e.t, e.x1, e.y1, e.x2, e.y2, e.name, ...VAC.TYPES[e.t].params.map(q => e[q.k])])], (k, v) => (k === 'id' ? at(v) : v)) + vacsim.scope.traces.map(t => at(t.id)).join();
  });
  const names = p => p.evaluate(() => vacsim.sim.elements.map(e => e.name).filter(Boolean).join(','));
  const projects = p => p.evaluate(() => JSON.parse(localStorage.getItem('vacsim.projects') || '[]').map(x => x.name));
  const pack = (p, o) => p.evaluate(x => VAC.packCircuit(x), o);

  // the content of every example is checked in share-link.test.js, here one each as gas, as liquid and with a cycle and evaporation
  const s = await visit(base), exs = ['Vacuum chamber', 'Chiller loop', 'Refrigerator'];
  let same = 0, link = '';
  for (const nm of exs) {
    await s.evaluate(n => [...document.querySelectorAll('#m-ex button')].find(b => b.textContent.startsWith(n)).click(), nm);
    await menuItem(s, 'File', 'Share link');
    await s.waitForSelector('#ln-t'); await s.check('#ln-n'); link = await s.inputValue('#ln-t');
    const q = await visit(link);
    if (await circuit(q) === await circuit(s) && !q.errs.length) same++; else console.log('     differs: ' + nm + ' ' + q.errs.join(' | '));
    await q.context().close();
    if (nm !== exs[exs.length - 1]) await s.click('#dlg button[value=ok]');
  }
  ok(same === exs.length, `examples open from their link as it was sent (${same}/${exs.length})`);
  const long = link.length;
  await s.uncheck('#ln-n'); const short = await s.inputValue('#ln-t'); await s.check('#ln-n');
  const nn = await visit(short);
  ok(short.length < long && await names(nn) === await names(s) && !(await nn.textContent('#notes')), `without notes the link is shorter (${short.length} instead of ${long} characters) and opens`);
  await nn.context().close();
  await s.click('#ln-copy'); await s.waitForTimeout(100);
  // WebKit does not let a script read the clipboard: there only the message is checked
  ok(engine === 'webkit' ? await s.textContent('#ln-m') === 'Copied.' : await s.evaluate(() => navigator.clipboard.readText()) === link, 'Copy link puts the link on the clipboard');

  // receiver with own work
  const state = JSON.stringify({ v: 3, speed: 0, doc: Object.assign({ sub: 'air', sel: 'auto', Tamb: 20, notes: 'mine', cycle: { steps: [] }, traces: [] }, PUMPDOWN) });
  const mine = PUMPDOWN.elements.map(e => e.name).filter(Boolean).join(','), sent = await names(s);
  const r = await visit(link, { 'vacsim.v3': state });
  ok(await names(r) === sent && (await projects(r)).join() === 'My circuit (before opening a link)', 'own circuit is kept as a project when a link is opened: ' + (await projects(r)).join());
  ok(!(await r.evaluate(() => location.hash)), 'the link is taken out of the address after opening');
  await r.evaluate(() => { vacsim.sim.elements[0].name = 'Edited'; }); await r.click('#toast-a'); await r.waitForTimeout(100);
  ok(await names(r) === mine, 'Go back restores the own circuit');
  await r.evaluate(h => { location.hash = h; }, link.slice(link.indexOf('#'))); await r.waitForTimeout(400);
  ok(await names(r) === sent && (await projects(r)).length === 1, 'link pasted into an open tab: opened, own circuit not stored twice');
  await r.evaluate(() => { vacsim.sim.elements[0].name = 'Edited'; dispatchEvent(new Event('pagehide')); });
  await r.waitForTimeout(2500); await r.reload(); await r.waitForTimeout(400);
  ok(await r.evaluate(() => vacsim.sim.elements.length > 0) && await names(r) !== mine, 'a reload keeps the shared circuit');

  // links that must not open
  const bad = { 'cut off': link.slice(0, -6), 'one character changed': link.slice(0, -20) + (link[link.length - 20] === 'A' ? 'B' : 'A') + link.slice(-19), 'newer format': base + '#2abcdef', 'no data': base + '#1' };
  for (const k in bad) {
    const q = await visit(bad[k], { 'vacsim.v3': state });
    const t = await q.evaluate(() => (document.querySelector('#dlg').open ? document.querySelector('#dlg h3').textContent : ''));
    ok(t === 'Could not open the link' && await names(q) === mine && !(await projects(q)).length && !q.errs.length, `link refused, own circuit untouched: ${k}`);
    await q.context().close();
  }
  // a link made by hand with content that a file may not have either: goes through the same check as files
  const evil = JSON.parse(JSON.stringify(PUMPDOWN));
  evil.elements[0].name = '<img src=x onerror="window.hacked=1">'; evil.elements[0][Object.keys(evil.elements[0]).find(k => typeof evil.elements[0][k] === 'number' && !/^(id|[xy][12])$/.test(k))] = '<img src=x onerror="window.hacked=1">';
  const h = await visit(base + '#' + await pack(s, evil));
  ok(await h.evaluate(() => !window.hacked && /with changes/.test(document.querySelector('#dlg').textContent)) && !h.errs.length, 'manipulated link: no script runs, replaced values are listed');
  await h.context().close();
  await s.keyboard.press('Escape'); await s.evaluate(() => { location.hash = '#cv'; }); await s.waitForTimeout(100);
  ok(!(await s.evaluate(() => document.querySelector('#dlg').open)), 'other addresses with # are left alone');
  if (URL.startsWith('file:')) { await menuItem(p, 'File', 'Share link'); ok(/own web address/.test(await p.textContent('#dlg')), 'opened as a local file: explains that links need a web address'); }
  ok(![s, r].some(p => p.errs.length), 'no page errors (links)');
  for (const x of [s, r]) await x.context().close();
  srv.close();
});

run();
