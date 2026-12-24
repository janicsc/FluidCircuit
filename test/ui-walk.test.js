// Every example, dialog and menu, opened one after the other.
// Run: node test/ui-walk.test.js   (options: see page.js)
const { ok } = require('./check.js');
const { test, run, menuItem, toScreen } = require('./page.js');

const dlgOpen = p => p.$eval('#dlg', d => d.open);
// visible text that betrays a broken value
const badText = p => p.evaluate(() => {
  const t = document.body.innerText;
  const m = t.match(/\bNaN\b|\bundefined\b|\bnull\b|\[object|Infinity/);
  return m ? t.slice(Math.max(0, m.index - 40), m.index + 20).replace(/\s+/g, ' ') : '';
});
// layout defects: page scrolls sideways, clipped button text, open dialog not inside the viewport
const layout = p => p.evaluate(() => {
  const bad = [], W = innerWidth, H = innerHeight;
  if (document.documentElement.scrollWidth > W + 1) bad.push('page scrolls sideways');
  const vis = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden'; };
  for (const b of document.querySelectorAll('button, summary, label')) {
    if (!vis(b)) continue;
    if (b.scrollWidth > b.clientWidth + 2 && getComputedStyle(b).overflow !== 'visible') bad.push('clipped: ' + b.textContent.trim().slice(0, 30));
  }
  const d = document.querySelector('#dlg');
  if (d.open) {
    const r = d.getBoundingClientRect();
    if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1) bad.push('dialog outside viewport ' + JSON.stringify([r.left, r.top, r.right, r.bottom].map(Math.round)));
    for (const el of d.querySelectorAll('*')) if (vis(el) && el.scrollWidth > el.clientWidth + 2 && ['auto', 'scroll'].includes(getComputedStyle(el).overflowX) === false && getComputedStyle(el).overflowX !== 'visible' && el.tagName !== 'CANVAS') { bad.push('dialog content clipped: ' + el.tagName + '.' + el.className); break; }
  }
  return bad;
});

// Every example runs without broken values; every named part can be selected with a click and edited with Enter.
test('examples', async p => {
  const examples = await p.$$eval('#m-ex button', bs => bs.map(b => b.textContent));
  for (const ex of examples) {
    await menuItem(p, 'Examples', ex);
    await p.waitForTimeout(150);
    await p.click('#b-run'); await p.waitForTimeout(1200); await p.click('#b-run');
    const bt = await badText(p), lay = await layout(p);
    if (!(await p.evaluate(() => vacsim.sim.t > 0 && vacsim.sim.net.nodes.every(n => isFinite(n.p) && (n.T == null || isFinite(n.T)))))) lay.push('no finite result');
    // after loading, the circuit is fitted clear of the zoom buttons
    const cover = await p.evaluate(() => {
      const z = document.querySelector('#zoom').getBoundingClientRect(), r = document.querySelector('#cv').getBoundingClientRect(), v = vacsim.view;
      return vacsim.sim.elements.filter(e => [[e.x1, e.y1], [e.x2, e.y2]].some(([x, y]) => { const sx = r.x + v.ox + x * v.s, sy = r.y + v.oy + y * v.s; return sx >= z.left - 4 && sx <= z.right + 4 && sy >= z.top - 4 && sy <= z.bottom + 4; })).map(e => e.name || e.t);
    });
    if (cover.length) lay.push('under the zoom buttons: ' + cover);
    // every named part: select by clicking it, Enter opens its editor
    const els = await p.evaluate(() => vacsim.sim.elements.filter(e => e.name && e.t !== 'wire').map(e => ({ id: e.id, name: e.name, x: (e.x1 + e.x2) / 2, y: (e.y1 + e.y2) / 2 })));
    let picked = 0, edited = 0; const miss = [];
    for (const e of els) {
      const [sx, sy] = await toScreen(p, e.x, e.y);
      const box = await p.$eval('#cv', c => { const r = c.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; });
      if (sx < box[0] || sy < box[1] || sx > box[2] || sy > box[3]) { miss.push(e.name + ' (off screen)'); continue; }
      await p.focus('#cv'); await p.keyboard.press('Escape'); // start from an empty selection
      await p.keyboard.down('Shift'); await p.mouse.click(sx, sy); await p.keyboard.up('Shift');
      // the panel follows within a few frames
      const shown = await p.waitForFunction(nm => { const h = document.querySelector('#info h4'); return h && h.textContent === nm; }, e.name, { timeout: 1500 }).then(() => true, () => false);
      if (!shown) { miss.push(e.name); continue; }
      picked++;
      await p.focus('#cv'); await p.keyboard.press('Enter');
      const opened = await dlgOpen(p) && await p.$eval('#dlg', (d, nm) => [...d.querySelectorAll('input')].some(i => i.value === nm), e.name);
      const dl = await layout(p);
      await p.keyboard.press('Escape');
      if (opened && !dl.length && !(await dlgOpen(p))) edited++; else miss.push(e.name + ' editor ' + dl.join(';'));
    }
    ok(!p.errs.length && !bt && !lay.length && picked === els.length && edited === els.length,
      `"${ex}" runs, ${picked}/${els.length} parts selectable by click, ${edited} editable with Enter` +
      (p.errs.length ? ' ERR ' + p.errs.join(' | ') : '') + (bt ? ' TEXT ' + bt : '') + (lay.length ? ' LAYOUT ' + lay : '') + (miss.length ? ' MISS ' + miss : ''));
    p.errs.length = 0;
  }
});

const DIALOGS = [
  ['cycle editor', p => p.click('#c-edit')],
  ['compare variants', p => p.click('#c-cmp')],
  ['steady state', async p => { await p.click('#c-ss'); await p.waitForSelector('#dlg h4', { timeout: 20000 }); }],
  ['results table', p => menuItem(p, 'File', 'Results table')],
  ['parts library', p => menuItem(p, 'Draw', 'Parts library')],
  ['projects', p => menuItem(p, 'File', 'Projects')],
  ['save / load', p => menuItem(p, 'File', 'Save / load')],
  ['help', p => menuItem(p, 'Help', 'How it works')],
  ['accuracy', p => menuItem(p, 'Help', 'How accurate is it?')],
];

// Every dialog and menu fits the screen; a dialog takes the focus and gives it back.
test('dialogs and menus', async p => {
  for (const mode of ['gas', 'liquid']) {
    await menuItem(p, 'Examples', mode === 'gas' ? 'Vacuum chamber' : 'Chiller loop');
    for (const [name, open] of DIALOGS) {
      await p.focus('#cv');
      await open(p);
      await p.waitForTimeout(150);
      const isOpen = await dlgOpen(p);
      const focusIn = await p.evaluate(() => document.querySelector('#dlg').contains(document.activeElement));
      const lay = await layout(p), bt = await badText(p);
      await p.keyboard.press('Escape');
      await p.waitForTimeout(100);
      const closed = !(await dlgOpen(p));
      const back = await p.evaluate(() => document.activeElement && document.activeElement !== document.body);
      ok(isOpen && focusIn && closed && back && !lay.length && !bt && !p.errs.length,
        `${mode}: ${name} fits the screen, takes focus, Escape closes it and returns focus` +
        (lay.length ? ' LAYOUT ' + lay : '') + (bt ? ' TEXT ' + bt : '') + (!focusIn ? ' (focus not in dialog)' : '') + (!back ? ' (focus lost)' : '') + (p.errs.length ? ' ERR ' + p.errs : ''));
      p.errs.length = 0;
    }
    // menus: every top menu opens inside the viewport
    for (const m of await p.$$eval('#menus .menu > button', bs => bs.map(b => b.textContent))) {
      await p.click(`#menus .menu > button:text-is("${m}")`);
      const inside = await p.evaluate(() => { const it = [...document.querySelectorAll('#menus .items')].find(i => getComputedStyle(i).display !== 'none'); if (!it) return false; const r = it.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; });
      await p.keyboard.press('Escape');
      ok(inside, `${mode}: menu "${m}" opens fully inside the screen`);
    }
  }
});

run();
