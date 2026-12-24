// End-to-end tests of the user interface in a real browser (Chromium via Playwright).
// Run: node test/e2e.test.js        (needs `npm i playwright` or a global Playwright with Chromium)
// Every result that the UI shows is checked against an independent reference:
// textbook formulas (Leybold 2.36, Kv definition IEC 60534) or the headless engine, which is
// itself validated in validation.test.js.
const path = require('path');
const { browserType, name: engine, interrupted } = require('./browser.js');
const URL = process.env.E2E_URL || 'file://' + path.resolve(__dirname, '..', 'index.html'); // E2E_URL: test a bundled copy

let fails = 0, n = 0;
const ok = (cond, msg) => { n++; console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) fails++; };
const near = (a, b, rel) => isFinite(a) && Math.abs(a / b - 1) <= rel;

async function fresh(browser, ctxOpts = {}, keepTour = false) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1400, height: 900 }, acceptDownloads: true }, ctxOpts));
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', e => p.errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !interrupted(m.text())) p.errs.push('console: ' + m.text()); });
  await p.goto(URL);
  if (!keepTour) { // a new context is a first visit already; a reload could come after the tour was offered
    await p.evaluate(() => { localStorage.clear(); localStorage.setItem('vacsim.tour', '1'); });
    await p.reload();
    await p.click('#menus .menu > button:text-is("Examples")'); await p.click('#menus .items button:has-text("Vacuum chamber")'); // most checks use this circuit
    await p.reload(); // saved when the page closes, restored like any own circuit
  }
  await p.waitForTimeout(500);
  return p;
}
const setSpeed = async (p, v) => { await p.click('#speed-v'); await p.click(`#m-speed button:has(span:text-matches("^\\\\W*${v}$"))`); };
const menuItem = async (p, menu, item) => { await p.click(`#menus .menu > button:text-is("${menu}")`); await p.click(`#menus .items button:has-text("${item}")`); };
async function importCircuit(p, doc) {
  await menuItem(p, 'File', 'Save / load as text');
  await p.fill('#x-t', JSON.stringify(doc));
  await p.click('#x-load');
  await p.waitForTimeout(100);
}
async function sweep(p, elName, key, vals, mode) {
  await p.click('#c-cmp');
  const id = await p.evaluate(n => vacsim.sim.elements.find(e => e.name === n).id, elName);
  await p.selectOption('#v-el', String(id));
  await p.selectOption('#v-k', key);
  if (mode) await p.selectOption('#v-mode', mode);
  await p.fill('#v-vals', vals);
  await p.click('#v-run');
  await p.waitForFunction(() => { const b = document.querySelector('#v-run'); return b && !b.disabled && b.textContent === 'Run'; }, null, { timeout: 60000 });
  const rows = await p.$$eval('.vt tr', trs => trs.map(tr => [...tr.children].map(td => td.textContent.trim())));
  await p.click('#dlg menu button[value=ok]');
  return rows; // rows[0] = header
}
const toScreen = (p, wx, wy) => p.evaluate(([x, y]) => { const v = vacsim.view, r = document.querySelector('#cv').getBoundingClientRect(); return [r.x + v.ox + x * v.s, r.y + v.oy + y * v.s]; }, [wx, wy]);
const mid = (p, name) => p.evaluate(n => { const e = vacsim.sim.elements.find(x => x.name === n); return [(e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2]; }, name);

// Reference circuits ------------------------------------------------------------------------
// 100 l chamber pumped by a pump of S l/s: t(1013 → 1 mbar) = V/S · ln(p0/p) (Leybold eq. 2.36)
const PUMPDOWN = {
  v: 2, domain: 'gas', gas: 'air', elements: [
    { id: 1, t: 'chamber', x1: 160, y1: 160, x2: 160, y2: 80, V: 100, name: 'Chamber' },
    { id: 2, t: 'gauge', x1: 160, y1: 160, x2: 96, y2: 160, kind: 'cdg', fs: 2000, name: 'CDG' },
    { id: 3, t: 'wire', x1: 160, y1: 160, x2: 160, y2: 240 },
    { id: 4, t: 'rotary', x1: 160, y1: 240, x2: 288, y2: 240, S: 10, pult: 1e-3, on: false, name: 'Pump' },
    { id: 5, t: 'source', x1: 288, y1: 240, x2: 288, y2: 304, name: 'Atmosphere' }],
  cycle: { steps: [{ name: 'Pump down', set: [{ id: 4, on: true }], until: { kind: 'value', id: 2, op: '<', v: 1 } }] },
};
// valve Kv between 1 bar(g) supply and 0 bar(g) return: Q = Kv·√(Δp·1000/ρ) m³/h (IEC 60534)
const KV = {
  v: 2, domain: 'liquid', fluid: 'water20', elements: [
    { id: 1, t: 'lsrc', x1: 96, y1: 160, x2: 96, y2: 96, p: 1, T: 20, name: 'Supply' },
    { id: 2, t: 'lfit', x1: 96, y1: 160, x2: 192, y2: 160, spec: 'kv', Kv: 1, name: 'Valve' },
    { id: 3, t: 'lflow', x1: 192, y1: 160, x2: 288, y2: 160, name: 'Flow' },
    { id: 4, t: 'lsrc', x1: 288, y1: 160, x2: 288, y2: 96, p: 0, T: 20, name: 'Return' }],
};

(async () => {
  const browser = await browserType.launch();

  // 1. First visit: tour, then never again --------------------------------------------------
  {
    const p = await fresh(browser, {}, true);
    await p.waitForTimeout(900);
    ok(await p.isHidden('#tour'), 'no forced tour on the first visit (Shneiderman 7: user in control)');
    ok(await p.isVisible('#toast-a') && (await p.textContent('#toast-a')) === 'Take the tour', 'the first visit offers the tour in a message');
    ok(await p.evaluate(() => vacsim.sim.elements.some(e => e.t === 'cyl')), 'the first visit starts with the pneumatic cylinder');
    await p.click('#toast-a');
    ok(await p.isVisible('#tour-card'), 'the tour opens when asked for');
    ok(await p.isDisabled('#tour-back'), 'tour: Back disabled on step 1');
    await p.click('#tour-next'); await p.click('#tour-back');
    ok(/^Step 1 of \d+$/.test(await p.textContent('#tour-n')), 'tour: Back returns to step 1');
    await p.keyboard.press('Escape');
    ok(await p.isHidden('#tour'), 'tour: Escape skips it');
    await p.reload(); await p.waitForTimeout(800);
    ok(await p.isHidden('#tour') && !(await p.evaluate(() => document.querySelector('#toast').classList.contains('show'))), 'the tour is not offered again');
    await p.keyboard.press('Tab');
    ok(await p.evaluate(() => document.activeElement.classList.contains('skip')), 'first Tab stop is the skip link');
    await menuItem(p, 'Help', 'Quick tour');
    ok(await p.isVisible('#tour-card'), 'tour can be replayed from Help');
    const steps = +(await p.textContent('#tour-n')).match(/of (\d+)/)[1];
    for (let i = 0; i < steps; i++) await p.click('#tour-next');
    ok(await p.isHidden('#tour'), 'tour: Done on the last step closes it');
    ok(!p.errs.length, 'no console errors (tour) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 1b. Panels: hide, resize, fold in narrow windows -----------------------------------------------
  {
    const p = await fresh(browser);
    const size = s => p.$eval(s, e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; });
    const shown = async () => (await Promise.all(['#tools', '#scope', '#side'].map(s => p.isVisible(s)))).map(v => (v ? 1 : 0)).join('');
    const key = async k => { await p.keyboard.press(k); await p.waitForTimeout(120); };
    const drag = async (s, dx, dy) => { const b = await size(s), x = (b.l + b.r) / 2, y = (b.t + b.b) / 2; await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx / 2, y + dy / 2); await p.mouse.move(x + dx, y + dy); await p.mouse.up(); await p.waitForTimeout(120); };
    const w0 = await p.evaluate(() => innerWidth), stage0 = await size('#stage'), s0 = await p.evaluate(() => vacsim.view.s);
    await p.focus('#cv');
    const seen = []; for (const k of ['1', '2', '3']) { await key(k); seen.push(await shown()); await key(k); }
    ok(seen.join() === '011,101,110' && await shown() === '111', `keys 1, 2, 3 hide and show parts, scope and properties (${seen})`);
    await key('0');
    ok(await shown() === '000' && (await size('#stage')).w > w0 - 20 && await p.evaluate(() => vacsim.view.s) > s0, 'key 0: drawing only, and the circuit fills the new space');
    await key('0'); ok(await shown() === '111' && Math.abs((await size('#stage')).w - stage0.w) < 1, 'key 0 again brings the panels back');
    await p.click('#v-side'); ok(await shown() === '110' && await p.getAttribute('#v-side', 'aria-pressed') === 'false', 'button hides the properties and says so');
    await p.click('#menus .menu > button:text-is("Options")'); await p.click('#m-opt button:has-text("Show properties")'); ok(await shown() === '111', 'Options shows the properties again');
    await p.click('#p-q'); await p.keyboard.type('1'); ok(await shown() === '111', 'digits typed into a field do not hide panels'); await p.fill('#p-q', '');

    const [t0, r0, h0] = [(await size('#tools')).w, (await size('#side')).w, (await size('#scope')).h];
    await p.evaluate(() => { vacsim.view.ox += 30; }); const v0 = await p.evaluate(() => vacsim.view.ox);
    await drag('#sp-tools', 40, 0); await drag('#sp-side', -60, 0); await drag('#sp-scope', 0, -50);
    const near = (a, b) => Math.abs(a - b) < 2;
    ok(near((await size('#tools')).w, t0 + 40) && near((await size('#side')).w, r0 + 60) && near((await size('#scope')).h, h0 + 50), 'dragging the borders resizes parts, properties and scope');
    ok(await p.evaluate(() => vacsim.view.ox) === v0, 'a view set by hand is kept when panels change');
    await p.waitForTimeout(100); await p.reload(); await p.waitForTimeout(400);
    ok(near((await size('#tools')).w, t0 + 40) && near((await size('#side')).w, r0 + 60) && near((await size('#scope')).h, h0 + 50), 'sizes are kept after a reload');
    await p.dblclick('#sp-side'); ok(near((await size('#side')).w, r0), 'a double-click on a border restores the size');
    await p.focus('#sp-side'); await key('ArrowLeft'); ok(near((await size('#side')).w, r0 + 16) && +(await p.getAttribute('#sp-side', 'aria-valuenow')) === Math.round((await size('#side')).w), 'arrow keys move a border');
    await key('End'); ok((await size('#stage')).w >= 399, 'the drawing keeps a minimum width');
    await key('Enter'); ok(await shown() === '110' && await p.evaluate(() => document.activeElement.id) === 'v-side', 'Enter on a border hides the panel, the focus goes to its button');
    await p.reload(); await p.waitForTimeout(400); ok(await shown() === '110', 'a hidden panel stays hidden after a reload');
    await p.click('#menus .menu > button:text-is("Help")'); await p.click('#m-help button:has-text("Quick tour")');
    for (let i = 0; i < 4; i++) await p.click('#tour-next');
    ok(await shown() === '110', 'tour: hidden panels stay hidden while not needed');
    await p.click('#tour-back'); ok(await shown() === '111', 'the tour shows a hidden panel for its step');
    await p.click('#tour-skip'); ok(await shown() === '110', 'and hides it again afterwards');
    await p.click('#menus .menu > button:text-is("Options")'); await p.click('#m-opt button:has-text("Reset panels")');
    ok(await shown() === '111' && near((await size('#tools')).w, t0) && near((await size('#side')).w, r0), 'Reset panels restores everything');
    const sh = (await size('#side')).h; await p.click('#c-h'); await p.waitForTimeout(100);
    ok(!(await p.isVisible('#c-run')) && (await size('#side')).h > sh + 100, 'folding Cycle & analysis gives its room to the properties'); await p.click('#c-h');

    // narrow windows and page zoom: nothing is cut off, the arrangement returns with the space
    const cut = () => p.evaluate(() => [...document.querySelectorAll('#bar button, #bar select, #bar input, #clock, #zoom button, #tools, #side, #scope, #cycle, .shead button')].filter(e => e.offsetParent && !e.closest('.items')).filter(e => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1; }).map(e => e.id || e.textContent));
    const seenAt = [];
    for (const [w, h] of [[1280, 633], [1100, 700], [960, 475], [800, 700], [683, 384], [560, 700]]) {
      await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(150);
      const c = await cut(), st = await size('#stage'); seenAt.push(`${w}: ${await shown()}`);
      ok(!c.length && st.w >= 399 && st.h >= 159, `${w} × ${h}: nothing cut off, drawing ${Math.round(st.w)} × ${Math.round(st.h)}, panels ${await shown()}` + (c.length ? ' – ' + c : ''));
    }
    ok(await shown() === '010', 'very narrow: parts and properties are folded');
    await p.click('#v-tools'); ok(await shown() === '110', 'a folded panel can still be opened'); await p.click('#v-tools');
    await p.setViewportSize({ width: 1400, height: 900 }); await p.waitForTimeout(150);
    ok(await shown() === '011', 'with enough room the chosen arrangement returns');
    // hidden scope: still in the PDF report
    await p.focus('#cv'); await key('0'); await p.evaluate(() => { vacsim.sim.cycle = { steps: [] }; });
    const [dl] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => [...document.querySelectorAll('#m-file button')].find(b => /PDF/.test(b.textContent)).click())]);
    const pdf = require('fs').readFileSync(await dl.path(), 'latin1');
    ok(/\/Width 1800/.test(pdf), 'the PDF report contains the scope although it is hidden');
    ok(!p.errs.length, 'no page errors (panels)' + p.errs.join(' | '));
    await p.context().close();
  }

  // 2. Layout by workflow, parts palette, menus, keyboard -----------------------------------------
  {
    const p = await fresh(browser);
    const box = sel => p.$eval(sel, e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; });
    const [tools, stage, side, scope, cyc, run] = [await box('#tools'), await box('#stage'), await box('#side'), await box('#scope'), await box('#cycle'), await box('#run')];
    ok(tools.r <= stage.l + 1 && stage.r <= side.l + 1 && scope.t >= stage.b - 1 && cyc.t >= side.b - 1 && run.b <= stage.t + 1,
      'layout follows the workflow: parts left · circuit centre · inspector right · scope and cycle/analysis below · run controls in the top bar');
    const vis = await p.$$eval('#tools button[data-id]', bs => bs.filter(b => { const r = b.getBoundingClientRect(); return r.height > 0; }).length);
    ok(vis >= 21, `all ${vis} gas parts are listed in the palette without opening a menu`);
    await p.fill('#p-q', 'scroll');
    const shown = await p.$$eval('#tools button[data-id]', bs => bs.filter(b => !b.hidden && b.dataset.id !== 'select' && b.dataset.id !== 'lib').map(b => b.dataset.id));
    ok(shown[0] === 'rotary' && shown.length === 4 && shown.slice(1).every(x => x.startsWith('lib:')), `"Find a part" finds the backing pump by its other name, and the scroll pumps of the library (${shown})`);
    await p.press('#p-q', 'Enter');
    ok(await p.$eval('#tools [data-id=rotary]', b => b.classList.contains('on')), 'Enter in the search field picks the part found');
    await p.fill('#p-q', 'xyz');
    ok(await p.isVisible('#tools .none'), 'no match says so and points to the parts library');
    await p.fill('#p-q', '');
    ok(await p.$$eval('#tools h3', hs => hs.every(h => !h.hidden)), 'clearing the search shows every group again');
    await p.keyboard.press('Escape'); await p.focus('#cv'); await p.keyboard.press('Escape');
    await p.click('#menus .menu > button:text-is("File")');
    ok(await p.getAttribute('#menus .menu > button:text-is("File")', 'aria-expanded') === 'true', 'menu button reports aria-expanded');
    await p.keyboard.press('Escape');
    ok(!(await p.isVisible('#m-file')), 'Escape closes a menu');
    await p.keyboard.press('Escape');
    await p.focus('#b-reset'); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab'); // focus set by script shows no ring in Firefox
    const focusRing = await p.$eval('#b-reset', b => (document.activeElement === b ? getComputedStyle(b).outlineStyle : 'none'));
    ok(focusRing !== 'none', 'keyboard focus is visible (outline ' + focusRing + ')');
    const unnamed = await p.$$eval('button', bs => bs.filter(b => b.offsetParent && !(b.getAttribute('aria-label') || b.textContent.trim() || b.title)).length);
    ok(unnamed === 0, 'every visible button has an accessible name');
    ok(await p.$$eval('canvas', cs => cs.every(c => c.getAttribute('aria-label'))), 'canvases have aria-labels');

    // context menu: really disappears (not only its hidden attribute) on a click elsewhere, Escape or a click in the panel
    const at = async t => { const [x, y] = await p.evaluate(t => { const e = vacsim.sim.elements.find(x => x.t === t); const v = vacsim.view, r = document.querySelector('#cv').getBoundingClientRect(); return [r.x + v.ox + (e.x1 + e.x2) / 2 * v.s, r.y + v.oy + (e.y1 + e.y2) / 2 * v.s]; }, t); return [x, y]; };
    const ctxShown = () => p.$eval('#ctx', e => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0);
    const [cx0, cy0] = await at('chamber');
    await p.mouse.click(cx0, cy0, { button: 'right' });
    ok(await ctxShown(), 'right-click on a part opens its context menu');
    const cvb = await p.$eval('#cv', c => { const r = c.getBoundingClientRect(); return [r.x + 30, r.y + 30]; });
    await p.mouse.click(cvb[0], cvb[1]);
    ok(!(await ctxShown()), 'a left click elsewhere on the canvas closes the context menu');
    await p.mouse.click(cx0, cy0, { button: 'right' }); await p.keyboard.press('Escape');
    ok(!(await ctxShown()), 'Escape closes the context menu');
    await p.mouse.click(cx0, cy0, { button: 'right' }); await p.click('#c-h');
    ok(!(await ctxShown()), 'a click in the panels closes the context menu');
    ok(await p.evaluate(() => [...document.querySelectorAll('[hidden]')].every(e => getComputedStyle(e).display === 'none')), 'every element marked hidden is really invisible');
    // inspector: follows the selection, hover shows a tooltip instead; nothing is cut off
    await p.focus('#cv'); await p.keyboard.press('Escape');
    const [gx, gy] = await at('gauge');
    await p.keyboard.down('Shift'); await p.mouse.click(gx, gy); await p.keyboard.up('Shift'); await p.waitForTimeout(300);
    const selName = await p.textContent('#info-live h4');
    const [px, py] = await at('valve');
    await p.mouse.move(px, py); await p.waitForTimeout(350);
    ok(await p.isVisible('#tip') && (await p.textContent('#info-live h4')) === selName, `hovering another part shows a tooltip; the inspector stays on "${selName}"`);
    await p.mouse.move(cvb[0], cvb[1]); await p.waitForTimeout(250);
    ok(await p.isHidden('#tip'), 'the tooltip goes away when the pointer leaves the part');
    const clipped = await p.$$eval('#side select, #side input[type=text]', els => els.filter(e => e.offsetParent).filter(e => { const r = e.getBoundingClientRect(), s = document.querySelector('#side').getBoundingClientRect(); return r.width < 150 || r.right > s.right - 4 || e.scrollWidth > e.clientWidth + 1; }).map(e => e.id));
    ok(!clipped.length, 'inspector fields are full width, nothing is cut off' + (clipped.length ? ' – ' + clipped : ''));
    ok(await p.$$eval('#info-live td', l => l.length > 1 && l.every(d => d.scrollWidth <= d.clientWidth + 1)), 'live values stay inside their column');
    const longest = await p.$eval('#i_kind', sel => { const c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(sel).font; return Math.max(...[...sel.options].map(o => c.measureText(o.text).width)) + 40 <= sel.clientWidth; });
    ok(longest, 'the longest option of a drop-down in the inspector fits its width');
    await p.focus('#cv'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    ok(await p.isVisible('#tamb') && /Calculated as|Always/.test(await p.textContent('#state-why')) && (await p.textContent('#info-live h4')) === 'Circuit', 'with nothing selected the inspector shows the circuit (temperature, state, notes)');

    // draw / undo / redo
    await p.keyboard.press('Escape');
    const n0 = await p.evaluate(() => vacsim.sim.elements.length);
    await p.click('#tools [data-id=pipe]');
    const r = await p.$eval('#cv', c => { const b = c.getBoundingClientRect(); return [b.x, b.y]; });
    const [ax, ay] = [r[0] + 64, r[1] + 64], [bx, by] = [r[0] + 192, r[1] + 64]; // empty corner of the vacuum chamber example
    await p.mouse.move(ax, ay); await p.mouse.down(); await p.mouse.move(bx, by, { steps: 4 }); await p.mouse.up();
    ok(await p.evaluate(() => vacsim.sim.elements.length) === n0 + 1, 'dragging on the grid places a pipe');
    await p.keyboard.press('Escape'); await p.keyboard.press('Control+z');
    ok(await p.evaluate(() => vacsim.sim.elements.length) === n0, 'Ctrl+Z removes it');
    await p.keyboard.press('Control+y');
    ok(await p.evaluate(() => vacsim.sim.elements.length) === n0 + 1, 'Ctrl+Y brings it back');

    // click switches, Shift-click only selects, Ctrl+Z reverts a switch
    const [vx, vy] = await toScreen(p, ...(await mid(p, 'Vent valve')));
    const vOpen = () => p.evaluate(() => vacsim.sim.elements.find(e => e.name === 'Vent valve').open);
    const v0 = await vOpen();
    await p.keyboard.down('Shift'); await p.mouse.click(vx, vy); await p.keyboard.up('Shift');
    ok(await vOpen() === v0, 'Shift-click selects a valve without switching it');
    await p.mouse.click(vx, vy);
    ok(await vOpen() !== v0, 'a click switches the valve');
    await p.keyboard.press('Control+z');
    ok(await vOpen() === v0, 'Ctrl+Z undoes the switch');
    await p.mouse.click(10, 300); await p.keyboard.press('Escape');

    // edit dialog with inline validation
    const [cx, cy] = await toScreen(p, ...(await mid(p, 'Test chamber')));
    await p.mouse.dblclick(cx, cy);
    ok(await p.$eval('#dlg', d => d.open), 'double-click opens the edit dialog');
    await p.fill('#f_V', 'abc');
    ok(await p.isVisible('#f_V-err') && (await p.getAttribute('#f_V', 'aria-invalid')) === 'true', 'invalid input shows an inline error');
    ok(await p.getAttribute('#f_V-err', 'role') === 'alert', 'the error is announced (role=alert)');
    await p.fill('#f_V', '-3');
    ok((await p.textContent('#f_V-err')).includes('greater than 0'), 'negative volume is explained');
    await p.fill('#f_V', '12');
    ok(await p.isHidden('#f_V-err') && await p.evaluate(() => vacsim.sim.elements.find(e => e.name === 'Test chamber').V) === 12, 'valid input clears the error and is applied');

    // save as my part (inline, no browser prompt)
    await p.click('#f-save');
    await p.fill('#f-pn', 'Test chamber 12 l');
    await p.click('#f-pok');
    ok((await p.textContent('#dlg .part b')) === 'Test chamber 12 l', 'save as my part names the element');
    await p.click('#f-lib');
    ok(await p.isVisible('#lib-list button:has-text("Test chamber 12 l")'), 'the part is listed under My parts');
    await p.click('#lib-list [data-del]');
    ok(!(await p.isVisible('#lib-list button:has-text("Test chamber 12 l")')), 'deleting a part removes it');
    await p.click('#toast-a');
    ok(await p.isVisible('#lib-list button:has-text("Test chamber 12 l")'), 'Undo in the toast restores it');
    await p.click('#dlg menu button[value=ok]');

    // new (empty) → empty state → undo
    const before = await p.evaluate(() => [vacsim.sim.elements.length, vacsim.sim.cycle.steps.length]);
    await menuItem(p, 'File', 'New (empty)');
    await p.waitForTimeout(300);
    ok(await p.isVisible('#empty'), 'an empty circuit shows guidance');
    await p.click('#toast-a'); await p.waitForTimeout(300);
    const after = await p.evaluate(() => [vacsim.sim.elements.length, vacsim.sim.cycle.steps.length]);
    ok(after[0] === before[0] && after[1] === before[1] && await p.isHidden('#empty'), 'Undo restores circuit and cycle');
    ok(!p.errs.length, 'no console errors (editing) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 2b. Common workflows without detours ---------------------------------------------------------
  {
    const p = await fresh(browser);
    const S = () => p.evaluate(() => vacsim.sim.elements.find(e => e.name === 'Dry pump').S);
    const state = () => p.evaluate(() => JSON.stringify([vacsim.sim.sub, vacsim.sim.elements.length, vacsim.sim.cycle, document.querySelector('#notes').textContent, vacsim.scope.traces.map(t => t.id)]));
    // a placed part is selected: its values can be typed at once
    await p.click('#tools [data-id=pipe]');
    const r = await p.$eval('#cv', c => { const b = c.getBoundingClientRect(); return [b.x, b.y]; });
    await p.mouse.move(r[0] + 64, r[1] + 64); await p.mouse.down(); await p.mouse.move(r[0] + 192, r[1] + 64, { steps: 4 }); await p.mouse.up();
    await p.waitForSelector('#i_lm');
    await p.fill('#i_lm', '7'); await p.keyboard.press('Enter');
    ok(await p.evaluate(() => vacsim.sim.elements[vacsim.sim.elements.length - 1].lm === 7), 'the values of a part just placed can be typed at once');
    await p.focus('#cv'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    ok(await p.$eval('#tools .on', b => b.dataset.id) === 'select' && await p.isVisible('#i_lm'), 'the first Escape stops placing and keeps the part selected');
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    ok(!(await p.$('#i_lm')), 'the second Escape deselects');
    await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z');

    // Ctrl+Z with the focus in a field: applied value → circuit, half-typed value → text
    const m = await toScreen(p, ...await mid(p, 'Dry pump'));
    await p.keyboard.down('Shift'); await p.mouse.click(...m); await p.keyboard.up('Shift');
    await p.waitForSelector('#i_S');
    const s0 = await S();
    await p.fill('#i_S', '20'); await p.keyboard.press('Enter'); const s1 = await S();
    await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
    ok(s1 === 20 && await S() === s0 && +(await p.inputValue('#i_S')) === s0, 'Ctrl+Z after Enter in a field undoes the value, field and circuit agree');
    await p.focus('#i_S'); await p.keyboard.press('End'); await p.keyboard.type('5'); await p.keyboard.press('Control+z'); await p.waitForTimeout(100);
    ok(await S() === s0 && await p.evaluate(() => document.activeElement.id) === 'i_S', 'Ctrl+Z while typing stays in the field');
    await p.focus('#cv'); await p.keyboard.press('Escape');
    await p.selectOption('#sub', 'Ar'); await p.focus('#sub'); await p.keyboard.press('Control+z');
    ok(await p.evaluate(() => vacsim.sim.sub) === 'air', 'Ctrl+Z with the focus in a list undoes the choice');

    // Ctrl+S saves as a project; an example does not take over its name
    await p.focus('#cv'); await p.keyboard.press('Control+s');
    await p.waitForSelector('#pj-n'); await p.keyboard.type('Quick'); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
    ok(!(await p.$eval('#dlg', d => d.open)) && await p.evaluate(() => JSON.parse(localStorage.getItem('vacsim.projects')).some(x => x.name === 'Quick')), 'Ctrl+S, name, Enter saves a project');
    const before = await state();
    await menuItem(p, 'Examples', 'Chiller loop');
    await p.keyboard.press('Control+s'); await p.waitForSelector('#pj-n');
    ok(await p.inputValue('#pj-n') === '', 'after opening an example Ctrl+S does not offer the name of the last project');
    await p.keyboard.press('Escape'); await p.waitForTimeout(100);

    // undo of a replaced circuit brings back everything, redo too
    const chiller = await state();
    await p.focus('#cv'); await p.keyboard.press('Control+z'); await p.waitForTimeout(100);
    ok(await state() === before, 'Ctrl+Z after opening an example restores circuit, cycle, notes and scope curves');
    await p.keyboard.press('Control+y'); await p.waitForTimeout(100);
    ok(await state() === chiller, 'Ctrl+Y opens the example again');
    await p.keyboard.press('Control+z');

    // a moved part takes its lines along and keeps its pressure; Ctrl-drag leaves them; undo is one step
    const dragBy = async (name, dx, dy, key) => {
      const [x, y] = await mid(p, name), a = await toScreen(p, x, y), b = await toScreen(p, x + dx, y + dy);
      await p.mouse.move(...a); if (key) await p.keyboard.down(key);
      await p.mouse.down(); await p.mouse.move(...b, { steps: 6 }); await p.mouse.up(); if (key) await p.keyboard.up(key);
      await p.waitForTimeout(100);
    };
    const loose = () => p.evaluate(() => { const c = {}; for (const e of vacsim.sim.elements) for (const q of [[e.x1, e.y1], ...(VAC.TYPES[e.t].n === 2 ? [[e.x2, e.y2]] : [])]) c[q] = (c[q] || 0) + 1; return Object.values(c).filter(v => v === 1).length; });
    const drawn = () => p.evaluate(() => JSON.stringify(vacsim.sim.elements.map(e => [e.t, e.x1, e.y1, e.x2, e.y2])));
    const run0 = await p.textContent('#b-run'); if (run0 === 'Pause') await p.click('#b-run');
    const d0 = await drawn(), l0 = await loose();
    const pIn = () => p.evaluate(() => { const e = vacsim.sim.elements.find(x => x.name === 'Dry pump'); return vacsim.sim.net.nodes[e._n[0]].p; });
    const p0 = await pIn();
    await dragBy('Dry pump', 32, 32);
    ok(await drawn() !== d0 && await loose() === l0 && near(await pIn(), p0, 1e-6), 'dragging a pump keeps its lines connected and its pressures');
    await p.focus('#cv'); await p.keyboard.press('Control+z'); await p.waitForTimeout(100);
    ok(await drawn() === d0, 'one Ctrl+Z takes the move back');
    await dragBy('Dry pump', 0, 32, 'Control');
    ok(await loose() > l0, 'Ctrl-drag moves the part without its lines');
    await p.focus('#cv'); await p.keyboard.press('Control+z'); await p.waitForTimeout(100);
    // a valve drawn on a tube is inserted
    const count = t => p.evaluate(t => vacsim.sim.elements.filter(e => e.t === t).length, t);
    const n1 = [await count('pipe'), await count('valve')], tube = await p.evaluate(() => { const e = vacsim.sim.elements.find(x => x.t === 'pipe' && x.x1 === x.x2 && Math.abs(x.y2 - x.y1) >= 96); return [e.x1, Math.min(e.y1, e.y2)]; });
    await p.click('#tools [data-id=valve]');
    const t1 = await toScreen(p, tube[0], tube[1] + 16), t2 = await toScreen(p, tube[0], tube[1] + 64);
    await p.mouse.move(...t1); await p.mouse.down(); await p.mouse.move(...t2, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(100);
    ok(await count('pipe') === n1[0] + 1 && await count('valve') === n1[1] + 1 && await loose() === l0, 'a valve drawn on a tube is inserted into it');
    await p.focus('#cv'); await p.keyboard.press('Control+z'); await p.waitForTimeout(100);
    ok(await drawn() === d0, 'one Ctrl+Z removes the valve and joins the tube again');
    await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
    if (run0 === 'Pause') await p.click('#b-run');

    // compare variants: total time first, “Use” in view, choices kept
    const rows = await sweep(p, 'Dry pump', 'S', '5, 20', 'cycle');
    ok(rows[0][1] === 'Cycle time [s]', 'the total cycle time is the first result column');
    await p.click('#c-cmp');
    ok(await p.$eval('#v-el', s => s.selectedOptions[0].textContent) === 'Dry pump' && await p.inputValue('#v-vals') === '5, 20', 'Compare variants offers the last choices again');
    await p.click('#v-run'); await p.waitForSelector('[data-use="1"]');
    ok(await p.evaluate(() => { const b = document.querySelector('[data-use="0"]').getBoundingClientRect(), v = document.querySelector('.vt').getBoundingClientRect(); return b.right <= v.right + 1 && b.left >= v.left; }), '“Use” is visible without scrolling sideways');
    await p.waitForFunction(() => document.querySelector('#v-run').textContent === 'Run');
    await p.keyboard.press('Escape');
    ok(!p.errs.length, 'no console errors (workflows) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 3. Known results through the UI -----------------------------------------------------------
  {
    const p = await fresh(browser);
    await importCircuit(p, PUMPDOWN);
    const rows = await sweep(p, 'Pump', 'S', '5, 10, 20', 'cycle');
    for (const r of rows.slice(1)) {
      const S = +r[0], t = +r[2], ref = 100 / S * Math.log(1013.25 / 1);
      ok(near(t, ref, 0.01), `pump-down 100 l, S = ${S} l/s to 1 mbar: ${t} s vs V/S·ln(p0/p) = ${ref.toFixed(1)} s`);
    }
    await importCircuit(p, KV);
    ok(await p.evaluate(() => vacsim.sim.domain) === 'liquid' && await p.inputValue('#sub') === 'water' && await p.textContent('#state') === 'liquid', 'importing a liquid circuit of the two-mode version selects water, shown as liquid');
    const kr = await sweep(p, 'Valve', 'Kv', '0.5, 1, 2', 'steady');
    const ci = kr[0].findIndex(h => /l\/min/.test(h));
    const rho = await p.evaluate(() => VAC.FLUIDS.water20.rho);
    for (const r of kr.slice(1)) {
      const Kv = +r[0], q = +r[ci], ref = Kv * Math.sqrt(1000 / rho) * 1000 / 60;
      ok(near(q, ref, 0.005), `Kv ${Kv} at Δp 1 bar: ${q} l/min vs Kv·√(Δp/ρ) = ${ref.toFixed(2)} l/min`);
    }
    // time controls: pause, reset and speed with one click or key each
    await menuItem(p, 'Examples', 'vacuum chamber');
    {
      const speed = () => p.textContent('#speed-v'), time = () => p.evaluate(() => vacsim.sim.t);
      await p.click('#spd-up'); const up = await speed(); await p.click('#spd-dn'); await p.click('#spd-dn');
      ok(up === '30× real time' && await speed() === '3× real time', 'speed: + and − change it by one step');
      await p.focus('#cv'); await p.keyboard.press('+'); ok(await speed() === '10× real time', 'speed: the keys + and − do the same');
      await setSpeed(p, '10000×'); ok(await speed() === '10000× real time' && await p.isDisabled('#spd-up'), 'speed: every step can be chosen from the list, + ends at the fastest');
      const width = await p.$eval('#b-run', b => b.offsetWidth);
      await p.focus('#cv'); await p.keyboard.press('Space'); const t0 = await time(); await p.waitForTimeout(200);
      ok(await time() === t0 && t0 > 0 && await p.textContent('#b-run') === 'Run' && await p.$eval('#b-run', b => b.offsetWidth) === width, 'Space pauses, the button keeps its size');
      await p.keyboard.press('Home'); ok(await time() === 0 && await p.textContent('#b-run') === 'Run', 'Home resets the time, a paused simulation stays paused');
      await p.keyboard.press('Space'); await setSpeed(p, '100×'); await p.waitForTimeout(2300);
      await p.reload(); await p.waitForTimeout(600); ok(await speed() === '100× real time', 'the speed is kept after a reload');
    }
    // live cycle in the editor = headless engine
    await menuItem(p, 'Examples', 'vacuum chamber');
    const ref = await p.evaluate(() => VAC.runCycle(JSON.parse(JSON.stringify({ elements: vacsim.sim.elements.map(e => { const o = {}; for (const k in e) if (k[0] !== '_') o[k] = e[k]; return o; }), cycle: vacsim.sim.cycle, sub: vacsim.sim.sub }))).total);
    await setSpeed(p, '100×');
    await p.click('#c-run');
    await p.waitForFunction(() => /Cycle time/.test(document.querySelector('#c-res').textContent), null, { timeout: 60000 });
    const live = await p.evaluate(() => { const t = document.querySelector('#c-res tr.tot td+td').textContent; return parseFloat(t) * (/min/.test(t) ? 60 : 1); });
    ok(near(live, ref, 0.03), `pump-down and vent cycle run live ${live} s vs headless ${ref.toFixed(1)} s (±3 %)`);
    const t1 = await p.evaluate(() => vacsim.sim.t); await p.waitForTimeout(300);
    ok(await p.textContent('#b-run') === 'Run' && await p.evaluate(() => vacsim.sim.t) === t1 && /Cycle finished/.test(await p.textContent('#toast')), 'the clock stops at the end of the cycle');
    ok(await p.locator('#c-res tr.at').count() === 5 && /Diaphragm (5|4)\d mbar/.test(await p.locator('#c-res tr.at').first().textContent()), 'the values of the scope are listed for the end of each step');
    await p.click('#toast-a'); await p.waitForTimeout(300); ok(await p.evaluate(() => vacsim.sim.t) > t1, 'and goes on with one click');
    // comparing a leak test: all steps have a given time, so the pressure at the end is what counts
    await menuItem(p, 'Examples', 'Leak test'); await p.waitForTimeout(300);
    const lt = await sweep(p, 'Leak', 'QL', '10, 40', 'cycle');
    ok(lt[0].join('|').includes('Pressure at the end [bar(g)]') && !lt[0].join().includes('Settle') && +lt[1][2] > 5.95 && +lt[2][2] < 5.9, 'leak test: pressure at the end for each leak rate: ' + JSON.stringify(lt)); await p.keyboard.press('Escape');
    await menuItem(p, 'Examples', 'vacuum chamber'); await p.waitForTimeout(300);
    // results report
    await menuItem(p, 'File', 'Results table');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#r-csv')]);
    const csv = require('fs').readFileSync(await dl.path(), 'utf8');
    ok(/Test chamber/.test(csv) && csv.split('\n').length > 20, `results CSV has the element rows (${csv.split('\n').length} lines)`);
    await p.click('#dlg menu button[value=ok]');
    ok(!p.errs.length, 'no console errors (references) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 4. Every example runs, persistence ---------------------------------
  {
    const p = await fresh(browser);
    const names = await p.$$eval('#m-ex button', b => b.map(x => x.textContent));
    for (const nm of names) {
      await menuItem(p, 'Examples', nm);
      await p.waitForTimeout(700);
      const st = await p.evaluate(() => ({ n: vacsim.sim.elements.length, finite: vacsim.sim.net.nodes.every(x => isFinite(x.p) && (x.T == null || isFinite(x.T))), t: vacsim.sim.t }));
      ok(st.n > 0 && st.finite && st.t > 0, `example “${nm}” runs (${st.n} elements, finite state)`);
    }
    await menuItem(p, 'Examples', 'Chiller loop');
    await p.selectOption('#sub', 'eg30'); await p.fill('#tamb', '25'); await p.press('#tamb', 'Tab');
    const l = await p.evaluate(() => vacsim.sim.elements.length);
    await p.waitForTimeout(2500); // autosave
    await p.reload(); await p.waitForTimeout(800);
    ok(await p.evaluate(n => vacsim.sim.elements.length === n && vacsim.sim.sub === 'eg30' && vacsim.sim.Tamb === 25 && vacsim.sim.domain === 'liquid', l), 'reload restores the circuit with its substance and temperature');
    ok(!p.errs.length, 'no console errors (examples) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 4b. One mode: the substance and its state decide about parts, units and calculation ------------------
  {
    const p = await fresh(browser);
    const ids = () => p.$$eval('#tools button[data-id]', bs => bs.map(b => b.dataset.id));
    const off = () => p.evaluate(() => vacsim.sim.elements.filter(e => e._off).map(e => e.t).sort().join());
    ok(await p.$('#modes') === null && await p.inputValue('#sub') === 'air' && await p.textContent('#state') === 'gas', 'one mode: the top bar shows the substance (air) and its state (gas)');
    const gasIds = await ids();
    ok(gasIds.includes('turbo') && gasIds.includes('chamber') && !gasIds.includes('lpump'), 'gas: vacuum pumps and chamber offered, liquid pumps not');
    await p.selectOption('#sub', 'water'); await p.waitForTimeout(200);
    const liqIds = await ids();
    ok(await p.textContent('#state') === 'liquid' && liqIds.includes('lpump') && !liqIds.includes('turbo') && ['pipe', 'valve', 'orifice', 'gauge', 'lflow'].every(x => gasIds.includes(x) && liqIds.includes(x)), 'water is recognised as liquid; tubes, valves, fittings, gauges and flow meters are offered for both, pumps change');
    ok(await off() === 'chamber,gauge,rotary', 'parts that only work with gases stay in the circuit but are left out (' + await off() + ')');
    ok(/3 parts that only work with a gas/.test(await p.textContent('#toast-m')), 'a message says so and offers Undo');
    await p.click('#toast-a'); await p.waitForTimeout(200);
    ok(await p.inputValue('#sub') === 'air' && await p.textContent('#state') === 'gas' && await off() === '', 'Undo brings back air and all parts');
    // the state follows from pressure and temperature: water pulled below its vapour pressure becomes vapour
    await importCircuit(p, { v: 3, sub: 'water', sel: 'auto', Tamb: 20, elements: [
      { id: 1, t: 'source', x1: 96, y1: 160, x2: 96, y2: 96, p: 3013, name: 'Supply' }, { id: 2, t: 'pipe', x1: 96, y1: 160, x2: 192, y2: 160, dmm: 8, lm: 1, ends: false },
      { id: 3, t: 'source', x1: 192, y1: 160, x2: 192, y2: 96, p: 1013, name: 'Drain' }] });
    await p.evaluate(() => vacsim.select(vacsim.sim.elements[0])); await p.waitForTimeout(250);
    ok(await p.inputValue('#i_p') === '2' && /bar\(g\)/.test(await p.textContent('label[for=i_p]')), 'liquid: the supply pressure is shown and entered in bar gauge');
    await p.fill('#i_p', '3'); await p.press('#i_p', 'Enter');
    ok(await p.evaluate(() => vacsim.sim.elements[0].p) === 4013, '3 bar gauge is stored as 4013 mbar absolute');
    await p.fill('#i_p', '-2'); await p.press('#i_p', 'Enter');
    ok(/Below vacuum/.test(await p.textContent('#i_p-err')), 'a pressure below vacuum is explained');
    await p.focus('#cv'); await p.keyboard.press('Escape');
    await p.fill('#tamb', '150'); await p.press('#tamb', 'Tab'); await p.waitForTimeout(200);
    // steam table: at 150 °C water is liquid above 4.76 bar
    ok(await p.evaluate(() => vacsim.sim.domain) === 'gas' && /4\.76 bar abs/.test(await p.textContent('#state-why')), 'at 150 °C water at 4 bar absolute is steam; the reason names the vapour pressure 4.76 bar');
    await p.evaluate(() => vacsim.select(vacsim.sim.elements[0])); await p.waitForTimeout(250);
    ok(await p.inputValue('#i_p') === '3', 'gas above atmospheric pressure without a pump: shown in bar gauge as well');
    await p.fill('#i_p', '6000 mbar(a)'); await p.press('#i_p', 'Enter'); await p.waitForTimeout(400);
    ok(await p.evaluate(() => vacsim.sim.domain) === 'liquid' && await p.inputValue('#i_p') === '4.987', 'raising it above the vapour pressure makes it liquid, the field follows in bar gauge');
    ok(await p.textContent('#state') === 'liquid + vapour' && await p.evaluate(() => vacsim.sim.two), 'the badge says that the water evaporates on its way to the open drain');
    await p.focus('#cv'); await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
    ok(await p.evaluate(() => vacsim.sim.domain === 'gas' && vacsim.sim.elements[0].p === 4013), 'Undo restores pressure and state');
    // the same change in the edit dialog rebuilds its fields
    await p.evaluate(() => vacsim.edit(vacsim.sim.elements[0])); await p.fill('#f_p', '4.987'); await p.press('#f_p', 'Tab'); await p.waitForTimeout(200);
    ok(await p.inputValue('#f_p') === '4.987', 'edit dialog: units follow the state too');
    await p.keyboard.press('Escape');
    // own liquid
    await p.keyboard.press('Escape'); await p.selectOption('#sub', 'custom'); await p.focus('#cv'); await p.keyboard.press('Escape'); await p.waitForTimeout(250);
    await p.fill('#cu_rho', '850'); await p.press('#cu_rho', 'Tab');
    ok(await p.evaluate(() => vacsim.sim.fluid.rho) === 850 && await p.isHidden('#sel-row'), 'own liquid: density can be entered');
    // the published boiling point, seen in the interface
    await menuItem(p, 'Examples', 'Water boils'); await setSpeed(p, '10×');
    const tb = await p.waitForFunction(() => { const e = vacsim.sim.elements.find(x => x.name === 'T outlet'); return vacsim.sim.two ? vacsim.sim.nodeT(e) : false; }, null, { timeout: 30000 }).then(h => h.jsonValue());
    ok(Math.abs(tb - 120.2) < 1, `example “Water boils”: evaporation starts at ${tb.toFixed(1)} °C (steam table: 120.2 °C at 2 bar)`);
    ok(await p.waitForFunction(() => document.querySelector('#state').textContent === 'liquid + vapour', null, { timeout: 3000 }).then(() => true, () => false), 'the badge changes from liquid to liquid + vapour');
    ok(!p.errs.length, 'no console errors (substance) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 4b-1. Flow meter in a gas circuit: meter, inspector, scope, steady state, file with a cycle waiting for the flow
  {
    const p = await fresh(browser);
    const LEAK = { v: 3, app: 'vacsim', sub: 'N2', elements: [
      { id: 1, t: 'mfc', x1: 96, y1: 160, x2: 96, y2: 96, sccm: 2000, name: 'Inlet' },
      { id: 2, t: 'lflow', x1: 96, y1: 160, x2: 224, y2: 160, name: 'Flow' },
      { id: 3, t: 'chamber', x1: 224, y1: 160, x2: 224, y2: 64, V: 5, p0: 1, name: 'Chamber' },
      { id: 4, t: 'rotary', x1: 224, y1: 160, x2: 352, y2: 160, S: 10, name: 'Pump' },
      { id: 5, t: 'source', x1: 352, y1: 160, x2: 352, y2: 96, name: 'Outlet' }],
      cycle: { steps: [{ name: 'Fill', set: [], until: { kind: 'value', id: 2, op: '>', v: 1.5, unit: 'sl/min' }, max: 60 }] } };
    await importCircuit(p, LEAK);
    ok(await p.inputValue('#sub') === 'N2', 'opening a file with another gas updates the substance in the top bar');
    const flow = () => p.evaluate(() => { const r = [...document.querySelectorAll('#info tr')].find(r => r.cells[0].textContent === 'Flow'); return r ? r.cells[1].textContent : ''; });
    await p.evaluate(() => { for (let i = 0; i < 50; i++) vacsim.sim.step(0.2); vacsim.select(vacsim.sim.elements[1]); }); await p.waitForTimeout(400);
    ok(await flow() === '2.00 sl/min', `gas flow meter: 2000 sccm are shown as ${await flow()}`);
    await p.click('#i-trace'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => { const t = vacsim.scope.traces.find(t => t.id === 2); return t && t.unit === 'sl/min'; }), 'gas flow meter: scope curve in sl/min');
    await p.click('#c-ss'); await p.waitForSelector('#dlg h4');
    ok(/Flow\s*2\.00 sl\/min/.test(await p.textContent('#dlg')), 'gas flow meter: listed in the steady state');
    await p.click('#dlg menu button[value=ok]');
    ok(await p.evaluate(() => vacsim.sim.cycle.steps[0].until.unit) === 'sl/min', 'a cycle step that waits for a gas flow keeps its unit');
    await p.evaluate(() => { vacsim.sim.elements[0].sccm = 1e-4; for (let i = 0; i < 200; i++) vacsim.sim.step(0.5); }); await p.waitForTimeout(400);
    ok(await flow() === '1.7·10⁻⁶ mbar·l/s', `gas flow meter: very small flows are shown as throughput (${await flow()})`);
    await p.selectOption('#sub', 'eg30'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => !vacsim.sim.elements[1]._off && vacsim.scope.traces.find(t => t.id === 2).unit === 'l/min'), 'the same flow meter goes on in l/min when the substance is liquid');
    ok(!p.errs.length, 'no console errors (gas flow meter) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 4b-2. Refrigerator: example, p–h diagram, steady state, drawing one from scratch ------------------------
  {
    const p = await fresh(browser);
    ok(await p.isHidden('#c-ph'), 'the p–h diagram is offered only with evaporation and condensation');
    await menuItem(p, 'Examples', 'Refrigerator'); await setSpeed(p, '100×');
    ok(await p.evaluate(() => vacsim.sim.Tamb === 25 && vacsim.sim.two) && await p.textContent('#state') === 'liquid + vapour', 'refrigerator example starts at 25 °C');
    ok(await p.waitForFunction(() => vacsim.sim.elements.find(e => e.t === 'evaporator').T < 20, null, { timeout: 20000 }).then(() => true, () => false), 'the compartment cools down');
    await p.evaluate(() => vacsim.select(vacsim.sim.elements.find(e => e.t === 'compressor'))); await p.waitForTimeout(300);
    const info = await p.textContent('#info');
    ok(/COP/.test(info) && /g\/s/.test(info) && /superheated/.test(info), 'inspector of the compressor: mass flow, superheat and COP');
    await p.click('#c-ph'); await p.waitForTimeout(400);
    ok(/Pressure–enthalpy/.test(await p.textContent('#dlg')) && await p.$eval('#ph', c => c.width > 300 && new Set(c.getContext('2d').getImageData(0, 0, c.width, c.height).data).size > 20), 'the p–h diagram opens and is drawn');
    await p.keyboard.press('Escape');
    await p.click('#c-ss'); await p.waitForSelector('#dlg h4', { timeout: 30000 });
    ok(/COP of the circuit/.test(await p.textContent('#dlg')) && /-20\.\d °C/.test(await p.textContent('#dlg')), 'steady state lists compartment temperature, power and COP');
    await p.keyboard.press('Escape');
    // the same parts with air: left out, with the reason
    await p.focus('#cv'); await p.keyboard.press('Escape'); await p.selectOption('#sub', 'air'); await p.waitForTimeout(200);
    ok(await p.evaluate(() => vacsim.sim.elements.filter(e => e._off && /evaporate/.test(e._off)).length) === 5, 'with air the five refrigeration parts are left out and say why');
    await p.selectOption('#sub', 'propane'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => vacsim.sim.two && !vacsim.sim.elements.some(e => e._off)), 'with propane they work again');
    // from scratch with the mouse
    await menuItem(p, 'File', 'New'); await p.waitForTimeout(200);
    if (await p.$eval('#dlg', d => d.open)) await p.keyboard.press('Escape');
    await p.selectOption('#sub', 'R134a');
    const at = (x, y) => p.evaluate(([x, y]) => { const v = vacsim.view, r = document.querySelector('#cv').getBoundingClientRect(); return [r.x + v.ox + x * v.s, r.y + v.oy + y * v.s]; }, [x, y]);
    const c = await p.evaluate(() => { const v = vacsim.view, r = document.querySelector('#cv').getBoundingClientRect(); return [Math.round((r.width / 2 - v.ox) / v.s / 16) * 16, Math.round((r.height / 2 - v.oy) / v.s / 16) * 16]; });
    for (const [id, x1, y1, x2, y2] of [['compressor', 80, 80, 80, -80], ['condenser', 80, -80, -80, -80], ['txv', -80, -80, -80, 80], ['evaporator', -80, 80, 80, 80], ['receiver', -80, -80, -160, -80]]) {
      await p.click(`#tools button[data-id="${id}"]`);
      const a = await at(c[0] + x1, c[1] + y1), b = await at(c[0] + x2, c[1] + y2);
      await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...b, { steps: 5 }); await p.mouse.up();
    }
    await p.keyboard.press('Escape');
    if (await p.textContent('#b-run') !== 'Pause') await p.click('#b-run');
    await p.waitForTimeout(3000);
    const own = await p.evaluate(() => { const g = t => vacsim.sim.elements.find(e => e.t === t); return [vacsim.sim.elements.length, vacsim.sim.net.nodes.length, vacsim.sim.t, g('evaporator') && g('evaporator')._r.q, g('compressor') && g('compressor')._m]; });
    ok(own[0] === 5 && own[1] === 4 && own[3] > 0 && own[4] > 0, 'five parts drawn with the mouse make a working refrigerator: ' + own.map(x => typeof x === 'number' ? +x.toPrecision(3) : x).join(', '));
    ok(!p.errs.length, 'no console errors (refrigerator) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 4c. Circuits saved by the two-mode version ------------------------------------------------------------
  {
    const p = await fresh(browser);
    const start = async (state, projects) => {
      // the page saves on leaving, so the old entries are put in place before the next start
      await p.context().addInitScript(([s, pr]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.clear(); sessionStorage.setItem('seeded', '1'); localStorage.clear(); localStorage.setItem('vacsim.tour', '1'); localStorage.setItem('vacsim.v2', s); if (pr) localStorage.setItem('vacsim.projects', pr); localStorage.setItem('vacsim.parts', JSON.stringify([{ id: 'my1', dom: 'liquid', t: 'lpipe', name: 'My hose', p: { d: 7, L: 3, K: 0, eps: 0.0015 } }])); } }, [JSON.stringify(state), projects && JSON.stringify(projects)]);
      await p.reload(); await p.waitForTimeout(1200);
    };
    const state = { active: 'gas', speed: 1, gas: Object.assign({ traces: [2], notes: 'mine' }, PUMPDOWN), liquid: Object.assign({ traces: [], Tamb: 22 }, KV) };
    await start(state, [{ name: 'Old project', at: 1, state }]);
    ok(await p.evaluate(() => vacsim.sim.elements.length === 5 && vacsim.sim.sub === 'air' && vacsim.scope.traces.length === 1), 'first start after the update opens the circuit that was active');
    ok(/other circuit is kept as project/.test(await p.textContent('#toast-m')), 'a message says where the other circuit is');
    await menuItem(p, 'File', 'Projects');
    const names = await p.$$eval('#dlg [data-open] span', x => x.map(y => y.textContent));
    ok(names.join('|') === 'My liquid cooling circuit|Old project|Old project (liquid circuit)', 'the other circuit and both halves of old projects are listed: ' + names.join(', '));
    await p.click('[data-open="0"]'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => vacsim.sim.domain === 'liquid' && vacsim.sim.Tamb === 22 && vacsim.sim.elements.length === 4 && vacsim.sim.elements[0].p === 2013), 'the liquid circuit opens with converted parts');
    ok(await p.evaluate(() => !!localStorage.getItem('vacsim.v2')), 'the old saved state is left in the browser');
    await menuItem(p, 'Draw', 'Parts library'); await p.click('#lib-list button:has-text("My hose")');
    const r = await p.$eval('#cv', c => { const b = c.getBoundingClientRect(); return [b.x, b.y]; });
    await p.mouse.move(r[0] + 64, r[1] + 400); await p.mouse.down(); await p.mouse.move(r[0] + 192, r[1] + 400, { steps: 4 }); await p.mouse.up();
    ok(await p.evaluate(() => vacsim.sim.elements.some(e => e.t === 'pipe' && e.part === 'My hose' && e.dmm === 7 && e.lm === 3)), 'own parts of the old version still work');
    ok(!p.errs.length, 'no console errors (old files) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 5. Reduced motion (desktop) --------------------------------------------------------------------
  {
    const p = await fresh(browser, { reducedMotion: 'reduce' });
    ok(await p.evaluate(() => !vacsim.opts.dots), 'reduced motion turns the moving flow dots off');
    ok(!p.errs.length, 'no console errors (reduced motion) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 6. Keyboard-only editing (WCAG 2.1.1), side panel, steady state, pump operating point --------------
  {
    const p = await fresh(browser);
    await p.focus('#cv');
    let found = false;
    for (let i = 0; i < 20 && !found; i++) { await p.keyboard.press('ArrowRight'); found = /^Vent valve/.test(await p.textContent('#sr')); }
    ok(found, 'arrow keys walk through the elements and announce them (' + (await p.textContent('#sr')) + ')');
    const open0 = await p.evaluate(() => vacsim.sim.elements.find(e => e.name === 'Vent valve').open);
    await p.keyboard.press('o');
    ok(await p.evaluate(o => vacsim.sim.elements.find(e => e.name === 'Vent valve').open !== o, open0), 'O switches the selected valve');
    await p.keyboard.press('o'); await p.waitForTimeout(300);
    ok(await p.isVisible('#info-edit') && await p.$$eval('#info-edit input', x => x.length) > 0, 'the selected element’s values are editable in the side panel');
    for (let i = 0; i < 20; i++) { await p.keyboard.press('ArrowRight'); if (/^Pipe.*3 m/.test(await p.textContent('#sr'))) break; }
    ok(await p.evaluate(() => { // without waiting for the next refresh of the panel
      const key = k => document.querySelector('#cv').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
      key('ArrowRight'); const other = !document.querySelector('#i_lm'); key('ArrowLeft');
      return other && document.querySelector('#i_lm').value === '3';
    }), 'the side panel follows the arrow keys at once');
    await p.fill('#i_lm', '5'); await p.press('#i_lm', 'Enter');
    ok(await p.evaluate(() => vacsim.sim.elements.some(e => e.t === 'pipe' && e.lm === 5)), 'side panel: new length applied on Enter');
    await p.fill('#i_lm', 'x'); await p.press('#i_lm', 'Enter');
    ok(await p.isVisible('#i_lm-err'), 'side panel: invalid value explained inline');
    await p.focus('#cv'); await p.keyboard.press('Control+z');
    ok(await p.evaluate(() => !vacsim.sim.elements.some(e => e.t === 'pipe' && e.lm === 5)), 'side panel change is undoable');
    await p.keyboard.press('Enter');
    ok(await p.$eval('#dlg', d => d.open), 'Enter opens the full edit dialog');
    await p.keyboard.press('Escape');
    const pipes = () => p.evaluate(() => vacsim.sim.elements.filter(e => e.t === 'pipe').length), n0 = await pipes(); // it may lie on a connection and split it
    await p.keyboard.press('Escape'); await p.keyboard.press('p'); await p.focus('#cv');
    for (const k of ['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'Enter', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter']) await p.keyboard.press(k);
    ok(await pipes() === n0 + 1 && /placed/.test(await p.textContent('#sr')), 'a pipe can be placed with the keyboard alone');

    // steady state: Kv valve, then a centrifugal pump against it (operating point from the curves)
    await importCircuit(p, KV);
    await p.click('#c-ss'); await p.waitForSelector('#dlg h4');
    const rho = await p.evaluate(() => VAC.FLUIDS.water20.rho);
    const q1 = await p.evaluate(() => parseFloat([...document.querySelectorAll('#dlg tr')].find(r => /Flow/.test(r.cells[0].textContent)).cells[1].textContent));
    ok(near(q1, Math.sqrt(1000 / rho) * 1000 / 60, 0.005), `steady state, Kv 1 at 1 bar: ${q1} l/min`);
    await p.click('#dlg menu button[value=ok]');
    const PUMP = { v: 2, domain: 'liquid', fluid: 'water20', elements: [
      { id: 1, t: 'lsrc', x1: 96, y1: 160, x2: 96, y2: 96, p: 0, T: 20, name: 'Tank' },
      { id: 2, t: 'lpump', x1: 96, y1: 160, x2: 192, y2: 160, kind: 'centrifugal', H0: 30, Qmax: 40, on: true, name: 'Pump' },
      { id: 3, t: 'lfit', x1: 192, y1: 160, x2: 288, y2: 160, spec: 'kv', Kv: 1, name: 'Valve' },
      { id: 4, t: 'lflow', x1: 288, y1: 160, x2: 384, y2: 160, name: 'Flow' },
      { id: 5, t: 'lsrc', x1: 384, y1: 160, x2: 384, y2: 96, p: 0, T: 20, name: 'Return' }] };
    await importCircuit(p, PUMP);
    await p.click('#c-ss'); await p.waitForSelector('#dlg h4');
    const q2 = await p.evaluate(() => parseFloat([...document.querySelectorAll('#dlg tr')].find(r => /Flow/.test(r.cells[0].textContent)).cells[1].textContent));
    // ρgH0(1 − (q/40)²)/1e5 = (0.06 q / Kv)² ρ/1000 (bar), q in l/min
    let lo = 0, hi = 40;
    for (let i = 0; i < 60; i++) { const q = (lo + hi) / 2; if (rho * 9.81 * 30 * (1 - (q / 40) ** 2) / 1e5 > (0.06 * q) ** 2 * rho / 1000) lo = q; else hi = q; }
    ok(!/#\d/.test(await p.textContent('#dlg')), 'steady state names elements without internal ids');
    ok(near(q2, lo, 0.01), `pump H0 30 m / 40 l/min against Kv 1: ${q2} l/min vs intersection of the curves ${lo.toFixed(2)} l/min`);
    await p.click('#dlg menu button[value=ok]');
    // liquid fitting without a datasheet: smallest diameter with explained choices
    await p.evaluate(() => vacsim.select(vacsim.sim.elements.find(x => x.name === 'Valve'))); await p.waitForTimeout(200);
    const lvis = () => p.evaluate(() => ['Kv', 'K', 'd', 'deq', 'inlet', 'shape'].filter(k => { const f = document.querySelector('#i_' + k); return f && f.offsetParent; }).join(','));
    ok(await lvis() === 'Kv', 'liquid fitting: Kv shows Kv only (' + await lvis() + ')');
    await p.selectOption('#i_spec', 'dia'); await p.waitForTimeout(200);
    ok(await lvis() === 'deq,inlet,shape', 'liquid fitting: smallest diameter shows diameter, edge and flow path (' + await lvis() + ')');
    await p.selectOption('#i_inlet', 'sharp'); await p.selectOption('#i_shape', 'elbow'); await p.waitForTimeout(200);
    const lh = await p.evaluate(() => ['spec', 'inlet', 'shape'].map(k => document.querySelector('#i_' + k + '-hint').textContent).join('|'));
    ok(/textbook.*\|.*drilled hole.*\|.*turns 90°/.test(lh), 'liquid fitting: every choice is explained');
    await p.selectOption('#i_spec', 'K'); await p.waitForTimeout(200);
    ok(await lvis() === 'K,d', 'liquid fitting: K shows K and its bore (' + await lvis() + ')');
    await p.selectOption('#i_spec', 'kv'); await p.waitForTimeout(200);
    const [px, py] = await toScreen(p, ...(await mid(p, 'Pump')));
    await p.mouse.dblclick(px, py);
    await p.waitForTimeout(200);
    const lit = await p.$eval('#f-curve', c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i + 2] - d[i] > 100) n++; return n; });
    ok(lit > 200, `the pump dialog draws the pump curve (${lit} curve pixels)`);
    await p.click('#dlg menu button[value=ok]');
    await p.focus('#cv');
    for (let i = 0; i < 8; i++) { await p.keyboard.press('ArrowRight'); if (/^Tank/.test(await p.textContent('#sr'))) break; }
    const info = await p.textContent('#info-live');
    ok(/Pressure0 bar\(g\)/.test(info.replace(/\s+/g, '')) || /bar\(g\)/.test(info), 'liquid pressures are labelled as gauge pressure, bar(g)');
    ok(!p.errs.length, 'no console errors (keyboard, steady state) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 7. Projects and the kept reference run ------------------------------------------------------
  {
    const p = await fresh(browser);
    await setSpeed(p, '100×');
    await p.waitForTimeout(1500);
    await p.click('#s-keep');
    ok(await p.isVisible('#s-ref') && await p.evaluate(() => vacsim.scope.refs.length > 0), 'Keep as reference stores the curves');
    await p.click('#b-reset');
    ok(await p.evaluate(() => vacsim.scope.refs.length > 0), 'the reference survives Reset (compare the next run)');
    await p.click('#s-ref');
    ok(await p.isHidden('#s-ref') && await p.evaluate(() => !vacsim.scope.refs.length), 'Remove reference clears it');
    const g = await p.evaluate(() => vacsim.sim.elements.length);
    await menuItem(p, 'File', 'Projects');
    await p.click('#pj-s');
    ok(await p.isVisible('#pj-e'), 'saving a project without a name is explained');
    await p.fill('#pj-n', 'Chamber A'); await p.click('#pj-s');
    ok(await p.isVisible('#dlg [data-open]'), 'the project is listed');
    await p.click('#dlg menu button[value=ok]');
    await menuItem(p, 'File', 'New (empty)');
    await menuItem(p, 'File', 'Projects');
    await p.click('[data-open="0"]'); await p.waitForTimeout(200);
    ok(await p.evaluate(() => vacsim.sim.elements.length) === g && await p.evaluate(() => vacsim.sim.cycle.steps.length) === 5, 'opening the project restores circuit and cycle');
    await menuItem(p, 'File', 'Projects');
    await p.click('[data-del="0"]');
    ok(!(await p.isVisible('#dlg [data-open]')), 'deleting a project removes it');
    await p.click('#toast-a');
    ok(await p.isVisible('#dlg [data-open]'), 'Undo brings the project back');
    await p.click('#dlg menu button[value=ok]');
    ok(!p.errs.length, 'no console errors (projects) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 7b. Results and inputs that were wrong without a message ---------------------------------------
  {
    const p = await fresh(browser);
    // steady state: the first result after the click equals the one for the chosen pumping time
    await menuItem(p, 'Examples', 'Turbo pumping station');
    const chamber = () => p.evaluate(() => [...document.querySelectorAll('#dlg tr')].find(r => r.cells[0].textContent === 'Chamber').cells[1].textContent);
    await p.click('#c-ss'); await p.waitForSelector('#dlg h4');
    const first = await chamber();
    const ref = await p.evaluate(() => { const v = vacsim.sim; return VAC.steadyState({ sub: v.sub, sel: v.sel, Tamb: v.Tamb, elements: v.elements.map(e => ({ ...e })) }, { outgasT: 3600 }).vals.find(x => x.e.name === 'Chamber').v; });
    ok(ref < 1e-4 && first === await p.evaluate(v => VAC.fmtP(v), ref), `steady state with wall outgassing: ${first}`);
    await p.keyboard.press('Escape');

    // compare variants: lists with and without spaces, units, and values that are not understood
    await importCircuit(p, PUMPDOWN);
    for (const [typed, want] of [['5,10,20', '5,10,20'], ['5, 10, 20', '5,10,20'], ['5 10 20', '5,10,20'], ['7,5; 10', '7.5,10'], ['7.5,10', '7.5,10'], ['18 m³/h, 10 l/s', '5,10']]) {
      const rows = await sweep(p, 'Pump', 'S', typed, 'cycle');
      ok(rows.slice(1).map(r => r[0]).join() === want, `variants “${typed}” are ${rows.slice(1).map(r => r[0]).join(' | ')}`);
    }
    await p.click('#c-cmp'); await p.fill('#v-vals', '5, x, 20'); await p.click('#v-run');
    ok(await p.isVisible('#v-err'), 'variants: a value that is not understood is reported, not left out');
    await p.keyboard.press('Escape');

    // units typed into a field
    await p.evaluate(() => vacsim.select(vacsim.sim.elements.find(e => e.name === 'Atmosphere'))); await p.waitForTimeout(200);
    const P = () => p.evaluate(() => vacsim.sim.elements.find(e => e.name === 'Atmosphere').p);
    const type = async t => { await p.fill('#i_p', t); await p.press('#i_p', 'Enter'); await p.waitForTimeout(100); };
    for (const [typed, want] of [['7 bar', 7000], ['700 kPa', 7000], ['900 mbar', 900], ['6 bar(g)', 7013], ['7,5', 7.5], ['2e3', 2000]]) {
      await type(typed);
      ok(Math.abs(await P() - want) < 0.3 && !(await p.isVisible('#i_p-err')) && !/[a-z]{2}/i.test(await p.inputValue('#i_p')), `“${typed}” in a field in mbar: ${await P()}, shown as ${await p.inputValue('#i_p')}`);
    }
    for (const typed of ['7,000', '7 mm', '7 xyz']) {
      await type(typed);
      ok(await P() === 2000 && await p.isVisible('#i_p-err'), `“${typed}” is refused: ${await p.textContent('#i_p-err')}`);
    }
    await type('1013.25');
    await p.click('#c-edit');
    await p.fill('.u-v', '0,002 bar'); await p.click('[data-a=save]');
    ok(await p.evaluate(() => vacsim.sim.cycle.steps[0].until.v) === 2, 'cycle: a target of 0,002 bar is 2 mbar');
    await p.click('#c-edit'); await p.fill('.u-v', '3 mm'); await p.click('[data-a=save]');
    ok(await p.$eval('#dlg', d => d.open) && await p.getAttribute('.u-v', 'aria-invalid') === 'true', 'cycle: a unit that does not fit is marked and not saved');
    await p.click('[data-a=cancel]');

    // a number in a pump curve that can mean two things is refused, too
    await p.evaluate(() => vacsim.edit(vacsim.sim.elements.find(e => e.name === 'Pump')));
    const pt = p.locator('#f_curve input'); await pt.nth(0).fill('1,000'); await pt.nth(1).fill('15'); await p.focus('#f__name'); await p.waitForTimeout(100);
    ok(await pt.nth(0).getAttribute('aria-invalid') === 'true' && !(await p.evaluate(() => vacsim.sim.elements.find(e => e.name === 'Pump').curve)), 'pump curve: 1,000 is refused');
    await p.keyboard.press('Escape');

    // the list of bends takes units as well
    await menuItem(p, 'Examples', 'Rough pump-down');
    await p.evaluate(() => vacsim.select(vacsim.sim.elements.find(e => e.t === 'pipe'))); await p.waitForTimeout(200);
    await p.click('#info-edit [data-add]'); await p.fill('#info-edit [data-k=r]', '12 cm'); await p.press('#info-edit [data-k=r]', 'Enter'); await p.waitForTimeout(100);
    ok(/R120$/.test(await p.evaluate(() => vacsim.sim.elements.find(e => e.t === 'pipe').bends)) && await p.inputValue('#info-edit [data-k=r]') === '120', 'bend radius: 12 cm is 120 mm');
    await importCircuit(p, PUMPDOWN);

    // saving under an existing name can be undone
    const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('vacsim.projects')).map(x => x.name + ':' + x.state.doc.elements.length).join());
    const save = async () => { await p.focus('#cv'); await p.keyboard.press('Control+s'); await p.waitForSelector('#pj-n'); await p.fill('#pj-n', 'Lesson 1'); await p.press('#pj-n', 'Enter'); await p.waitForTimeout(100); };
    await save(); const s0 = await saved();
    await menuItem(p, 'Examples', 'Rough pump-down'); await save();
    ok(await saved() !== s0 && await p.isVisible('#toast-a'), 'saving under an existing name replaces the project and offers Undo');
    await p.click('#toast-a');
    ok(await saved() === s0, 'Undo brings the replaced project back');
    ok(!p.errs.length, 'no console errors (inputs) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 8. Contrast of all visible text (WCAG 1.4.3 AA) as gas, as liquid and in dialogs -------------------------
  for (const colorScheme of ['light', 'dark']) {
    const p = await fresh(browser, { colorScheme });
    const check = () => p.evaluate(() => {
      const lum = c => { const m = c.match(/[\d.]+/g).map(Number); const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return [0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]), m[3] == null ? 1 : m[3]]; };
      const bgOf = el => { for (let x = el; x; x = x.parentElement) { const b = getComputedStyle(x).backgroundColor; const a = b.match(/[\d.]+/g); if (a && (a[3] == null || +a[3] > 0.5)) return b; } return 'rgb(11,13,16)'; };
      const bad = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let t; (t = walker.nextNode());) {
        const el = t.parentElement;
        if (!t.textContent.trim() || !el.offsetParent || el.closest('[hidden],.sr,.skip,button:disabled')) continue;
        const cs = getComputedStyle(el);
        if (+cs.opacity < 1 || cs.visibility === 'hidden') continue;
        const [lf] = lum(cs.color), [lb] = lum(bgOf(el));
        const r = (Math.max(lf, lb) + 0.05) / (Math.min(lf, lb) + 0.05);
        const large = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && +cs.fontWeight >= 700);
        if (r < (large ? 3 : 4.5)) bad.push(`${t.textContent.trim().slice(0, 24)} ${r.toFixed(2)}`);
      }
      return [...new Set(bad)];
    });
    const lum = await p.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector('#side select, #tamb')).color].map(c => +c.match(/\d+/)[0]));
    ok(colorScheme === 'dark' ? lum[0] < 80 && lum[1] > 180 : lum[0] > 180 && lum[1] < 80, `the panel follows the system setting (${colorScheme})`);
    const scale = await p.evaluate(() => {
      const L = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
      const px = document.querySelector('#cv').getContext('2d').getImageData(2, 2, 1, 1).data, css = getComputedStyle(document.querySelector('#stage')).backgroundColor.match(/\d+/g).map(Number), b = L(px);
      const cols = getComputedStyle(document.querySelector('#legend .bar')).backgroundImage.match(/rgb\([^)]*\)/g).map(c => L(c.match(/\d+/g).map(Number)));
      return { same: css.every((v, i) => Math.abs(v - px[i]) < 2), white: px[0] > 200, min: Math.min(...cols.map(l => (Math.max(l, b) + 0.05) / (Math.min(l, b) + 0.05))) };
    });
    ok(scale.same && scale.white === (colorScheme === 'light'), `the drawing pane follows the system setting (${colorScheme})`);
    ok(scale.min >= (colorScheme === 'light' ? 3 : 2.5), `every pressure colour stands out from the drawing pane (${colorScheme}, ≥ ${scale.min.toFixed(1)}:1)`);
    if (colorScheme === 'dark') {
      await p.emulateMedia({ colorScheme: 'light' }); await p.waitForTimeout(200);
      ok(await p.$eval('#cv', c => c.getContext('2d').getImageData(2, 2, 1, 1).data[0]) > 200, 'a change of the system setting is taken over without a reload');
      await p.emulateMedia({ colorScheme }); await p.waitForTimeout(200);
    }
    let bad = await check();
    ok(!bad.length, 'text contrast ≥ 4.5:1 (gas, ' + colorScheme + ')' + (bad.length ? ' – ' + bad.slice(0, 6).join(', ') : ''));
    await menuItem(p, 'Examples', 'Water boils'); await p.waitForFunction(() => document.querySelector('#state').textContent === 'liquid + vapour', null, { timeout: 30000 }); await p.focus('#cv'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300);
    bad = await check();
    ok(!bad.length, 'text contrast ≥ 4.5:1 (liquid that boils, a part in the inspector, ' + colorScheme + ')' + (bad.length ? ' – ' + bad.slice(0, 6).join(', ') : ''));
    await menuItem(p, 'Draw', 'Parts library');
    bad = await check();
    ok(!bad.length, 'text contrast ≥ 4.5:1 (parts library, ' + colorScheme + ')' + (bad.length ? ' – ' + bad.slice(0, 6).join(', ') : ''));
    await p.context().close();
  }

  // 8b. Valve / fitting is one block: flow data and switch are chosen in the inspector ---------------------
  {
    const p = await fresh(browser);
    await menuItem(p, 'File', 'New'); await p.waitForTimeout(200);
    if (await p.$eval('#dlg', d => d.open)) await p.keyboard.press('Escape');
    await p.focus('#cv'); await p.keyboard.press('v');
    const box = await p.$eval('#cv', c => { const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await p.mouse.move(...box); await p.mouse.down(); await p.mouse.move(box[0] + 96, box[1], { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(200);
    const el = () => p.evaluate(() => { const e = vacsim.sim.elements[0]; return { t: e.t, id: e.id, spec: e.spec, C: e.C, sw: e.sw, open: e.open, dmm: e.dmm, d: e.d }; });
    const seen = () => p.$$eval('#info-edit .f', fs => fs.filter(f => f.offsetParent).map(f => f.querySelector('input,select').id.slice(2)).join());
    const first = await el();
    ok(first.t === 'valve' && await p.inputValue('#i_spec') === 'bore' && await seen() === 'sw,spec,dmm,lmm,K,angle,open', 'key V places a valve described by its bore (' + await seen() + ')');
    await p.selectOption('#i_spec', 'iso'); await p.waitForTimeout(200);
    const iso = await el();
    ok(iso.t === 'cvalve' && iso.id === first.id && iso.C > 50 && await seen() === 'sw,spec,C,b,pos,open', `choosing C, b keeps the valve and starts from its size (C ${iso.C}; ${await seen()})`);
    await p.keyboard.press('Escape'); await p.focus('#cv'); await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
    ok((await el()).t === 'valve' && (await el()).dmm === 40, 'one Ctrl+Z brings the bore back');
    await p.evaluate(() => vacsim.select(vacsim.sim.elements[0])); await p.waitForTimeout(200);
    await p.uncheck('#i_sw'); await p.waitForTimeout(200);
    const fit = await el();
    ok(fit.sw === false && fit.open && fit.d === 40 && await seen() === 'sw,spec,K,d' && /Fitting/.test(await p.textContent('#info')), 'without “Can be switched” it is a fitting with the same bore (' + await seen() + ')');
    ok(!(await p.$$eval('#i_spec option', os => os.map(o => o.value))).includes('bore'), 'a fitting offers its own flow data only');
    await p.evaluate(() => vacsim.edit(vacsim.sim.elements[0])); await p.waitForTimeout(200);
    await p.check('#f_sw'); await p.selectOption('#f_spec', 'bore'); await p.waitForTimeout(200);
    ok(await p.$eval('#dlg', d => d.open) && await p.inputValue('#f_dmm') === '40' && (await el()).t === 'valve', 'the same choices work in the edit dialog');
    await p.click('#f-lib'); await p.fill('#lib-q', 'quick coupling dn5'); await p.click('#lib-list .it button'); await p.waitForTimeout(200);
    ok((await el()).t === 'cvalve' && (await el()).sw === false, 'the library offers fittings for a valve as well');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    ok(await p.inputValue('#i_Kv') === '0.5' && await seen() === 'sw,spec,Kv', 'closing the dialog updates the inspector (' + await seen() + ')');
    if (process.env.SHOT_VALVE) await p.screenshot({ path: process.env.SHOT_VALVE });
    ok(!p.errs.length, 'no console errors (valve / fitting) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 8c. Bends of a pipe ---------------------------------------------------------------------------------
  {
    const p = await fresh(browser);
    await menuItem(p, 'Examples', 'Vacuum chamber');
    const pipe = () => p.evaluate(() => { const e = vacsim.sim.elements.find(x => x.t === 'pipe' && x.dmm === 25); return e.bends || ''; });
    await p.evaluate(() => vacsim.select(vacsim.sim.elements.find(x => x.t === 'pipe' && x.dmm === 25))); await p.waitForTimeout(200);
    ok(await p.isHidden('#i_bend'), 'the old angle sum is not offered when it is not used');
    await p.click('#i_bends [data-add]'); await p.waitForTimeout(100);
    ok(await pipe() === '1x90R37.5', 'Add bend: one of 90° with 1.5 × the diameter as radius (' + await pipe() + ')');
    await p.keyboard.type('2'); await p.keyboard.press('Tab'); await p.keyboard.type('45'); await p.keyboard.press('Tab'); await p.keyboard.type('60'); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
    ok(await pipe() === '2x45R60' && /90°, K 0\.\d\d, 94\.\d mm/.test(await p.textContent('#i_bends small')), 'number, angle and radius by keyboard; sums are shown (' + await p.textContent('#i_bends small') + ')');
    await p.fill('#i_bends [data-k=a]', '270'); await p.keyboard.press('Enter');
    ok(await p.isVisible('#i_bends-err') && await pipe() === '2x45R60', 'an angle above 180° is explained and not applied');
    if (process.env.SHOT_BENDS) await p.screenshot({ path: process.env.SHOT_BENDS });
    await p.click('#i_bends [data-del]'); await p.waitForTimeout(100);
    ok(await pipe() === '' && await p.isHidden('#i_bends-err'), 'a bend can be removed');
    await p.focus('#cv'); await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
    ok(await pipe() === '2x45R60', 'Ctrl+Z brings it back');
    await p.evaluate(() => vacsim.edit(vacsim.sim.elements.find(x => x.t === 'pipe' && x.dmm === 25))); await p.waitForTimeout(200);
    await p.click('#f_bends [data-add]');
    ok(await pipe() === '2x45R60;1x90R37.5' && await p.$eval('#dlg', d => d.open), 'the edit dialog has the same list');
    await p.keyboard.press('Escape');
    ok(!p.errs.length, 'no console errors (bends) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 8d. 3/2 valve ---------------------------------------------------------------------------------------
  {
    const p = await fresh(browser);
    await importCircuit(p, { v: 3, sub: 'air', elements: [
      { id: 1, t: 'source', x1: 96, y1: 160, x2: 96, y2: 96, p: 7000, name: 'Supply' }, { id: 3, t: 'chamber', x1: 192, y1: 160, x2: 288, y2: 160, V: 0.5, p0: 1013, name: 'Cylinder' },
      { id: 4, t: 'source', x1: 144, y1: 192, x2: 144, y2: 256, p: 1013, name: 'Exhaust' }] });
    await p.evaluate(() => document.activeElement.blur());
    await p.focus('#cv'); await p.keyboard.press('x');
    const a = await toScreen(p, 96, 160), b = await toScreen(p, 192, 160);
    await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...b, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(200);
    const v = () => p.evaluate(() => { const e = vacsim.sim.elements.find(x => x.t === 'valve3'); return { on: e.on, n: new Set(e._n).size, nodes: vacsim.sim.net.nodes.length }; });
    ok((await v()).n === 3 && (await v()).nodes === 3, 'key X places a 3/2 valve; its three ports are connected');
    ok(/2 ↔ 3 open, 1 closed/.test(await p.textContent('#info')), 'the inspector shows which ports are connected');
    ok(await p.isVisible('#i_C2') && await p.isHidden('#i_Kv2'), 'only the chosen flow data are shown, one value per path');
    await p.keyboard.press('Escape'); if (await p.textContent('#b-run') !== 'Pause') await p.click('#b-run');
    await p.mouse.click(...await toScreen(p, 144, 160)); await p.waitForTimeout(1500);
    ok((await v()).on && /1 ↔ 2 open, 3 closed/.test(await p.textContent('#info')) && await p.isChecked('#i_on'), 'a click switches it, and the inspector follows');
    ok(await p.evaluate(() => vacsim.sim.nodeP(vacsim.sim.elements.find(e => e.t === 'chamber')) > 5000), 'and the cylinder is filled');
    if (process.env.SHOT_32) await p.screenshot({ path: process.env.SHOT_32 });
    ok(!p.errs.length, 'no console errors (3/2 valve) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 9. PDF design report: readable report, circuit embedded, opened again -----------------------------
  {
    const fs = require('fs'), os = require('os'), zlib = require('zlib'), { spawnSync } = require('child_process');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vacsim-pdf-'));
    const p = await fresh(browser);
    // datasheet valve: the inspector shows only the fields of the chosen datasheet value
    await menuItem(p, 'Examples', 'Vacuum chamber');
    await p.evaluate(() => { const e = vacsim.sim.elements.find(x => x.name === 'Soft-pump valve'); vacsim.select(e); });
    await p.waitForTimeout(300);
    const vis = () => p.evaluate(() => ['C', 'b', 'Kv', 'Cv', 'deq', 'inlet', 'shape'].filter(k => { const f = document.querySelector('#i_' + k); return f && f.offsetParent; }).join(','));
    ok(await vis() === 'deq,inlet,shape', 'inspector: “Smallest diameter” valve shows diameter, inlet edge and flow path (' + await vis() + ')');
    // every choice is explained under the field, and the explanation follows the selection
    const hint = k => p.evaluate(k => document.querySelector('#i_' + k + '-hint').textContent, k);
    ok(/narrowest diameter/i.test(await hint('spec')), 'inspector: flow-data choice is explained (' + (await hint('spec')).slice(0, 40) + '…)');
    ok(/push-in/i.test(await hint('inlet')), 'inspector: rounded inlet explained with examples');
    await p.selectOption('#i_inlet', 'sharp'); await p.waitForTimeout(200);
    ok(/drilled hole/i.test(await hint('inlet')), 'inspector: explanation changes to the sharp-edged bore');
    await p.selectOption('#i_shape', 'elbow'); await p.waitForTimeout(200);
    ok(/turns 90°/.test(await hint('shape')), 'inspector: 90° elbow explained');
    const est = await p.evaluate(() => { const e = vacsim.sim.elements.find(x => x.name === 'Soft-pump valve'); return [e.inlet, e.shape, VAC.TYPES.cvalve.label(e)]; });
    ok(est[0] === 'sharp' && est[1] === 'elbow' && /sharp 90°/.test(est[2]), 'inlet and shape stored and shown in the label (' + est[2] + ')');
    await p.selectOption('#i_spec', 'iso'); await p.waitForTimeout(200);
    ok(await vis() === 'C,b', 'inspector: switching to ISO 6358 shows C and b only (' + await vis() + ')');
    await p.selectOption('#i_spec', 'kv'); await p.waitForTimeout(200);
    ok(await vis() === 'Kv', 'inspector: switching to Kv shows Kv only (' + await vis() + ')');
    await p.evaluate(() => vacsim.edit(vacsim.sim.elements.find(x => x.name === 'Soft-pump valve')));
    const dvis = await p.evaluate(() => ['C', 'b', 'Kv', 'Cv', 'deq', 'inlet', 'shape'].filter(k => { const f = document.querySelector('#f_' + k); return f && f.offsetParent; }).join(','));
    ok(dvis === 'Kv', 'edit dialog shows the same single field (' + dvis + ')');
    await p.keyboard.press('Escape');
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
    const u16 = t => [...t].map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join(''), low = s.toLowerCase(); // PDF metadata is UTF-16 hex
    ok(/FluidCircuit design report/.test(text) && low.includes(`/creator <feff${u16('FluidCircuit')}>`) && !/VacSim/.test(text) && !low.includes(u16('VacSim')), 'report text and metadata carry the name FluidCircuit, not the old one');
    // independent PDF readers (poppler), when installed
    const pt = spawnSync('pdftotext', ['-layout', file, '-']), pd = spawnSync('pdfdetach', ['-list', file]);
    if (!pt.error) ok(/Design report/.test(pt.stdout) && /Cycle time/.test(pt.stdout), 'pdftotext reads the report text');
    if (!pd.error) ok(/circuit\.json/.test(pd.stdout), 'pdfdetach lists the embedded circuit.json');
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
    ok(!p.errs.length, 'no console errors (PDF report) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 9b. Parts, search and hints for people who do not know vacuum terms ---------------------------
  {
    const p = await fresh(browser);
    await menuItem(p, 'File', 'New'); await p.waitForTimeout(200);
    const find = async q => { await p.fill('#p-q', q); return p.evaluate(() => ({ l: [...document.querySelectorAll('#tools button[data-id]')].filter(b => !b.hidden && !['select', 'lib'].includes(b.dataset.id)).map(b => b.dataset.id), none: document.querySelector('#tools .none').hidden ? '' : document.querySelector('#tools .none').textContent })); };
    const has = async (q, id) => (await find(q)).l.includes(id);
    await p.fill('#p-q', 'heat pump'); await p.waitForTimeout(50); const refr = await p.textContent('#tools .none'); await p.fill('#p-q', ''); // for a circuit with water or air
    ok(/^Compressor: only for refrigerants, choose e\.g\. Propane/.test(refr), 'search: a part for refrigerants names a substance that fits');
    ok(await has('vacuum generator', 'ejector') && await has('gripper', 'cup'), 'ejector and suction cup are found by other names');
    ok(await has('safety', 'relief') && await has('non-return', 'check') && await has('reducing', 'regulator') && await has('vacuum pump', 'rotary') && await has('capacitance', 'pirani') && await has('compressed air', 'bottle'), 'search finds parts by everyday names');
    ok((await find('DN25')).l.length > 0, 'search finds KF25 parts as DN25');
    const r = await find('heat exchanger');
    ok(!r.l.length && /Radiator.*only for liquids.*Water/.test(r.none), 'a part for the other state is named: ' + r.none);
    await p.fill('#p-q', '');
    const place = (id, x1, y1, x2, y2) => p.evaluate(([t, a, b, c, d]) => { const T = VAC.TYPES[t], e = { t, id: 900 + vacsim.sim.elements.length, x1: a * 16, y1: b * 16, x2: c * 16, y2: d * 16 }; for (const q of T.params) e[q.k] = q.def; vacsim.sim.elements.push(e); vacsim.sim.rebuild(true); }, [id, x1, y1, x2, y2]);
    await p.click('#tools [data-id="rotary"]');
    ok(await p.locator("#e-ex").isHidden(), 'empty canvas: the buttons give way to drawing once a part is picked');
    await p.keyboard.press('Escape');
    ok(await p.locator("#e-ex").isVisible(), 'and come back with Escape');
    await place('chamber', 10, 10, 10, 5); await place('rotary', 10, 10, 16, 10); await p.waitForTimeout(300);
    const info = async t => { await p.evaluate(t => vacsim.select(vacsim.sim.elements.find(x => x.t === t)), t); await p.waitForTimeout(250); return p.textContent('#info'); };
    ok(/outlet is not connected/.test(await info('rotary')) && /to Atmosphere/.test(await info('rotary')), 'pump with an open outlet: warning with what to do');
    await place('source', 16, 10, 16, 14);
    ok(!/not connected/.test(await info('rotary')), 'the warning goes away with Atmosphere');
    await p.evaluate(() => { vacsim.sim.elements.find(x => x.t === 'rotary').on = false; });
    await p.click('text=Compare variants…');
    ok(/switched off/.test(await p.textContent('#dlg')), 'Compare variants says that the chosen pump is off');
    await p.keyboard.press('Escape');
    await place('relief', 20, 10, 26, 10); await info('relief');
    await p.fill('#i_pset', '6 bar(g)'); await p.press('#i_pset', 'Enter'); await p.waitForTimeout(200);
    ok(Math.abs(await p.evaluate(() => vacsim.sim.elements.find(x => x.t === 'relief').pset) - 7013) < 0.01 && /6 bar above/.test(await p.textContent('#i_pset-hint')), 'a gauge pressure can be typed for a gas, the hint shows it');
    await menuItem(p, 'Examples', 'Closed cooling loop'); await p.waitForTimeout(400);
    ok(/W\/K/.test(await info('radiator')) && await p.evaluate(() => !vacsim.sim.elements.some(e => e.warn)), 'cooling loop with a radiator runs without a warning');
    // rarely needed values are folded away until they are opened or changed
    await info('pipe');
    ok(await p.isVisible('#i_dmm') && !await p.isVisible('#i_rough'), 'inspector: only the main values at first');
    await p.click('#info-edit .rare summary'); await p.fill('#i_rough', '0.05'); await p.press('#i_rough', 'Enter');
    await p.click('#info-edit .rare summary'); await info('lpump'); await info('pipe');
    ok(await p.isVisible('#i_rough') && await p.inputValue('#i_rough') === '0.05', 'inspector: a changed value stays in sight');
    // a click on a part while another part is being placed selects it
    const box = await p.evaluate(() => { const e = vacsim.sim.elements.find(x => x.t === 'radiator'), v = vacsim.view, r = document.querySelector('#cv').getBoundingClientRect(); return [r.x + v.ox + (e.x1 + e.x2) / 2 * v.s, r.y + v.oy + (e.y1 + e.y2) / 2 * v.s, vacsim.sim.elements.length]; });
    await p.click('#tools [data-id="pipe"]'); await p.mouse.click(box[0], box[1]); await p.waitForTimeout(250);
    ok(/W\/K/.test(await p.textContent('#info')) && await p.locator('#tools [data-id="select"].on').count() === 1 && await p.evaluate(() => vacsim.sim.elements.length) === box[2], 'a click on a part while placing selects it');
    await place('lflow', 40, 40, 46, 40);
    ok(/belongs in the line/.test(await p.evaluate(() => vacsim.sim.elements.at(-1).warn)), 'a flow meter beside the line is explained');
    // words from electrical engineering find the matching part
    for (const [q, id] of [['resistor', 'pipe'], ['diode', 'check'], ['ammeter', 'lflow'], ['voltmeter', 'gauge'], ['ground', 'return'], ['current source', 'lgear']]) {
      await p.fill('#p-q', q); await p.waitForTimeout(60);
      ok(await p.isVisible(`#tools [data-id="${id}"]`), `“${q}” finds ${id}`);
    }
    await p.fill('#p-q', '');
    ok(await p.evaluate(() => { const e = vacsim.sim.elements.find(x => x.t === 'lpart'); return !e || !e._n || Math.abs(e._Q) > 1e-7 || /keeps heating up/.test(e.warn); }), 'a heated part without flow is explained');
    // empty canvas: examples by field; groups of the parts list fold, special fields start folded, the search finds their parts
    await p.evaluate(() => { [...document.querySelectorAll('#m-file button')].find(b => b.textContent.startsWith('New (empty)')).click(); });
    await p.click('#e-ex button:has-text("Pneumatics")'); await p.waitForTimeout(300);
    ok(await p.isHidden('#tools [data-id="turbo"]') && await p.isVisible('#tools [data-id="cyl"]'), 'high-vacuum pumps are folded in a pneumatic circuit');
    await p.fill('#p-q', 'turbo'); await p.waitForTimeout(100);
    ok(await p.isVisible('#tools [data-id="turbo"]'), 'the search shows parts of folded groups');
    await p.fill('#p-q', ''); await p.click('#tools .fold:has-text("High-vacuum pumps")');
    ok(await p.isVisible('#tools [data-id="turbo"]') && await p.getAttribute('#tools .fold:has-text("High-vacuum pumps")', 'aria-expanded') === 'true', 'a click on the heading unfolds a group');
    await p.click('#tools .fold:has-text("High-vacuum pumps")');
    // circuits with a fan: pressures against the surroundings in Pa, flows in m³/h
    await p.evaluate(() => { [...document.querySelectorAll('#m-ex button')].find(b => b.textContent.startsWith('Cabinet ventilation')).click(); });
    await p.waitForTimeout(500);
    ok(await p.textContent('#legend .unit') === 'Pa(g)' && +await p.textContent('#legend .ticks span') < 60, 'fan: colour scale in Pa above the surroundings');
    await info('fan');
    ok(/m³\/h/.test(await p.textContent('#info-live')) && /Heat carried off/.test(await p.textContent('#info-live')), 'fan: flow in m³/h and the heat it carries off');
    // cylinder with 5/2 valve: moves, shows its stroke in mm, a click on the valve box switches it
    await p.evaluate(() => { [...document.querySelectorAll('#m-ex button')].find(b => b.textContent.startsWith('Pneumatic cylinder')).click(); });
    await p.waitForTimeout(300);
    const at = (t, dx, dy) => p.evaluate(([t, dx, dy]) => { const e = vacsim.sim.elements.find(x => x.t === t), v = vacsim.view, r = document.querySelector('#cv').getBoundingClientRect(); return [r.x + v.ox + ((e.x1 + e.x2) / 2 + dx) * v.s, r.y + v.oy + ((e.y1 + e.y2) / 2 + dy) * v.s]; }, [t, dx, dy]);
    await p.mouse.click(...await at('valve4', 0, 24));
    await p.waitForFunction(() => vacsim.sim.elements.find(e => e.t === 'cyl')._out > 0, null, { timeout: 15000 });
    await p.mouse.click(...await at('cyl', 0, -17)); await p.waitForTimeout(300);
    ok(/extended/.test(await p.textContent('#info')) && /Last stroke out/.test(await p.textContent('#info')) && !await p.isVisible('#i_spring'), 'cylinder: extended after a click on the valve, inspector shows the stroke time');
    await p.click('#c-ss'); await p.waitForFunction(() => /force on the rod/.test(document.querySelector('#dlg').textContent), null, { timeout: 10000 }).catch(() => {});
    ok(/Cylinder, force on the rod\s*4\d\d N/.test(await p.textContent('#dlg')), 'steady state lists the force of a cylinder');
    await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    // a new step that waits for a sensor starts with the cylinder, not with the constant supply
    await p.click('#c-edit'); await p.click('#dlg [data-a=add]'); await p.locator('#dlg .step').last().locator('.u-kind').selectOption('value');
    const st = p.locator('#dlg .step').last();
    ok(/^(1|99)$/.test(await st.locator('.u-v').inputValue()) && await st.locator('.u-el option:checked').textContent() === 'Cylinder' && !/Shop air/.test(await st.textContent()), 'cycle: a new sensor step starts with the end of the cylinder stroke');
    await p.click('#dlg [data-a=cancel]');
    // supplies: "7 bar" in a field in mbar absolute is asked back, the consumption is listed
    await menuItem(p, 'File', 'New'); await p.waitForTimeout(300);
    const put = async (id, x1, y1, x2, y2) => { await p.click(`#tools [data-id="${id}"]`); const c = await p.evaluate(l => { const v = vacsim.view, r = document.querySelector('#cv').getBoundingClientRect(); return l.map(([x, y]) => [r.x + v.ox + x * 16 * v.s, r.y + v.oy + y * 16 * v.s]); }, [[x1, y1], [x2, y2]]);
      await p.mouse.move(...c[0]); await p.mouse.down(); await p.mouse.move(...c[1], { steps: 4 }); await p.mouse.up(); await p.keyboard.press('Escape'); };
    await put('bottle', 8, 10, 8, 6); await put('orifice', 8, 10, 14, 10); await put('atm', 14, 10, 18, 10);
    await p.evaluate(() => { vacsim.sim.elements.find(e => e.t === 'orifice').dia = 2; });
    ok(await p.evaluate(() => vacsim.sim.elements[0].p) === 7013, 'a gas supply without a vacuum pump starts at 6 bar(g)');
    await info('orifice'); await p.waitForTimeout(300);
    ok(/Δp\s*6.00 bar/.test(await p.innerText('#info')) && !/Conductance/.test(await p.innerText('#info')), 'compressed air: Δp is listed, the conductance is folded away');
    ok(await p.textContent('#legend .unit') === 'bar(g)', 'any pressure above the atmosphere without a vacuum pump is shown in bar(g)');
    await put('leak', 8, 10, 8, 14); await info('leak'); await p.waitForTimeout(300); ok(/ml\/min/.test(await p.innerText('#info-edit')) && +await p.inputValue('#i_QL') === 10, 'compressed air: leak rate in ml/min'); await p.fill('#i_QL', '20'); await p.press('#i_QL', 'Tab');
    ok(await p.evaluate(() => Math.abs(vacsim.sim.elements.find(e => e.t === 'leak').QL - 20 * VAC.PATM / 60000) < 1e-6), 'and stored in mbar·l/s'); await p.evaluate(() => { vacsim.sim.elements.find(e => e.t === 'leak').QL = 0; });
    await menuItem(p, 'Options', 'mbar absolute'); await p.waitForTimeout(150);
    await info('source'); await p.fill('#i_p', '7 bar'); await p.press('#i_p', 'Enter'); await p.waitForTimeout(400);
    ok(/taken as absolute/.test(await p.textContent('#toast')) && await p.evaluate(() => vacsim.sim.elements[0].p) === 7000, 'a pressure without (g) is taken as absolute, and this is said');
    await p.click('#toast-a'); await menuItem(p, 'Options', 'Automatic'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => vacsim.sim.elements[0].p) === 8013 && /Gas supply/.test(await p.textContent('#info')) && /Supplied flow\s*2\d\d/.test(await p.textContent('#info')), 'one click makes it 7 bar(g); the supply shows its flow');
    await p.click('#c-ss'); await p.waitForFunction(() => /supplied flow/.test(document.querySelector('#dlg').textContent), null, { timeout: 10000 }).catch(() => {});
    ok(/Gas supply.*supplied flow\s*2\d\d/.test(await p.textContent('#dlg')), 'steady state lists the air consumption'); await p.keyboard.press('Escape');
    // height of a pipe: its share of the pressure drop, and only for liquids
    await menuItem(p, 'Examples', 'Pump fills a tank'); await p.waitForTimeout(400); await p.evaluate(() => vacsim.select(vacsim.sim.elements.find(e => e.name === 'Riser'))); await p.waitForTimeout(300);
    ok(/Δp from height\s*0\.98 bar/.test(await p.innerText('#info')) && await p.inputValue('#i_dz') === '10' && !(await p.evaluate(() => vacsim.sim.elements.some(e => e.warn))), 'riser of 10 m: 0.98 bar from the height');
    await p.fill('#i_dz', '-3'); await p.press('#i_dz', 'Tab'); await p.waitForTimeout(300); ok(await p.evaluate(() => vacsim.sim.elements.find(e => e.name === 'Riser').dz) === -3 && /↓|Δp from height\s*0\.29 bar/.test(await p.innerText('#info')), 'a pipe can lead down');
    await menuItem(p, 'Examples', 'Pneumatic cylinder'); await p.waitForTimeout(300); await p.evaluate(() => vacsim.select(vacsim.sim.elements.find(e => e.name === 'Tube A'))); await p.waitForTimeout(300);
    ok(!(await p.isVisible('#i_dz')) && await p.isVisible('#i_lm'), 'no height for gases');
    // refrigeration parts follow the substance, also in an empty circuit where nothing changes between gas and liquid
    const cool = () => p.locator('#tools [data-id="compressor"]').count();
    await menuItem(p, 'File', 'New'); await p.selectOption('#sub', 'R134a'); await p.waitForTimeout(200); const withR = await cool();
    await p.selectOption('#sub', 'air'); await p.waitForTimeout(200); ok(withR === 1 && await cool() === 0, 'parts list: refrigeration parts with R134a, not with air');
    // hydraulic oil: usual pressures of new parts; New shows the grid at its normal size again
    await p.selectOption('#sub', 'oil46'); await p.click('#z-in').catch(() => {}); await menuItem(p, 'File', 'New'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => vacsim.view.s) === 1, 'New resets the zoom');
    await put('lgear', 8, 14, 8, 8); await put('relief', 12, 8, 12, 14);
    ok(await p.evaluate(() => vacsim.sim.elements.find(e => e.t === 'lpump').prelief) === 200 && await p.evaluate(() => vacsim.sim.elements.find(e => e.t === 'relief').pset) === 101013, 'oil: gear pump and relief valve start with hydraulic pressures');
    await menuItem(p, 'File', 'New'); await p.waitForTimeout(300);
    ok(await p.textContent('#info-edit') === '' && await p.isVisible('#e-ex'), 'New: no fields of a deleted part, examples by field are offered');
    await p.selectOption('#sub', 'air'); await menuItem(p, 'Examples', 'Vacuum gripper'); await p.waitForTimeout(300);
    // colour scale for red-green colour blindness, kept after a reload
    const bar = () => p.$eval('#legend .bar', b => b.style.background), rainbow = await bar();
    await menuItem(p, 'Options', 'Colours for red-green'); const cvd = await bar();
    ok(cvd !== rainbow && await p.evaluate(() => localStorage.getItem('vacsim.cvd')) === '1', 'Options: colour scale for red-green colour blindness');
    await menuItem(p, 'Options', 'Colours for red-green'); ok(await bar() === rainbow, 'and back to the rainbow');
    // vacuum gripper: force and state of the cups, workpiece taken away by a click
    await menuItem(p, 'Examples', 'Vacuum gripper'); await p.waitForTimeout(400); await p.mouse.click(...await at('valve', 0, 0));
    await p.waitForFunction(() => { const e = vacsim.sim.elements.find(e => e.t === 'cup'); return vacsim.sim.nodeP(e) < 220; }, null, { timeout: 20000 });
    ok(/Holding force\s*1\d\d N/.test(await info('cup')) && /workpiece held/.test(await info('cup')) && /Vacuum at V\s*8\d %/.test(await info('ejector')), 'vacuum gripper: holding force and vacuum are shown');
    await p.click('#c-ss'); await p.waitForFunction(() => /holding force/.test(document.querySelector('#dlg').textContent), null, { timeout: 10000 }).catch(() => {});
    ok(/Suction cups, holding force\s*1\d\d N/.test(await p.textContent('#dlg')), 'steady state lists the holding force'); await p.keyboard.press('Escape');
    // accumulator, thermal resistance typed as K/W, cooled part from its datasheet
    await menuItem(p, 'Examples', 'Accumulator for a fast stroke'); await p.waitForTimeout(400);
    await p.waitForFunction(() => vacsim.sim.elements.find(e => e.t === 'accu')._vl > 0.01, null, { timeout: 20000 }).catch(() => {});
    ok(/filling/.test(await info('accu')) && await p.inputValue('#i_ppre') === '60', 'accumulator: state and precharge in bar(g)');
    await menuItem(p, 'Examples', 'Closed cooling loop'); await p.waitForTimeout(400); await info('radiator');
    await p.fill('#i_UA', '0.02 K/W'); await p.press('#i_UA', 'Enter'); ok(await p.inputValue('#i_UA') === '50', 'thermal resistance is accepted for U·A');
    await info('lpart'); await p.selectOption('#i_cool', 'sheet');
    ok(await p.isVisible('#i_Rth') && !await p.isVisible('#i_dch') && await p.inputValue('#i_Rth') === '0.02', 'cooled part: values of the datasheet instead of the channel');
    await p.click('#c-ss'); await p.waitForFunction(() => /heat given off/.test(document.querySelector('#dlg').textContent), null, { timeout: 10000 }).catch(() => {});
    ok(/Radiator, heat given off\s*(800|799) W/.test(await p.textContent('#dlg')), 'steady state lists the heat of the radiator'); await p.keyboard.press('Escape');
    // search: words in any order, everyday names; hydraulic motor
    { const hits = async q => { await p.fill('#p-q', q); return p.evaluate(() => [...document.querySelectorAll('#tools button')].filter(b => !b.hidden && b.dataset.id && !['select', 'lib'].includes(b.dataset.id)).map(b => b.dataset.id).join()); };
      await p.selectOption('#sub', 'oil46'); await p.waitForTimeout(200);
      ok(/supply/.test(await hits('water cooling')) && /lpart/.test(await hits('cooling plate')) && await hits('hydraulic motor') !== '' && /pipe/.test(await hits('pipe elbow')) && await hits('motor xyz') === '', 'search finds the words in any order'); await p.fill('#p-q', ''); }
    // air that a cycle uses, title of the scope
    await menuItem(p, 'Examples', 'Pneumatic cylinder'); await p.waitForTimeout(300); await p.click('#c-run');
    await p.waitForFunction(() => /Air used: [\d.]+ standard litres/.test(document.body.innerText), null, { timeout: 20000 }).catch(() => {});
    ok(/Air used: 1\.\d+ standard litres; 2\d\d sl\/min/.test(await p.evaluate(() => document.body.innerText)), 'a cycle lists the compressed air it uses');
    ok(await p.textContent('#s-title') === 'Scope – position, pressure vs. time', 'the scope names what it shows');
    // Compare variants: a design value first, a note if a value changes nothing, ventilation in m³/h
    await menuItem(p, 'Examples', 'Cabinet ventilation'); await p.waitForTimeout(400); await p.click('#c-cmp');
    ok(await p.$eval('#v-el', s => s.selectedOptions[0].textContent) === 'Filter mat' && !/p duct/.test(await p.textContent('#v-el')), 'Compare variants starts with a part that is designed, gauges are not offered');
    await p.selectOption('#v-el', { label: 'Cabinet' }); await p.click('#v-run'); await p.waitForSelector('#v-none', { timeout: 15000 }).catch(() => {});
    ok(/makes no difference.*A volume only decides/.test(await p.textContent('#v-out')) && /Flow \[m³\/h\]/.test(await p.textContent('#v-out')), 'Compare variants says when a value changes nothing'); await p.keyboard.press('Escape');
    // compressed air in bar above the atmosphere
    await menuItem(p, 'Examples', 'Compressed air'); await p.waitForTimeout(400);
    ok(/bar\(g\)/.test(await info('regulator')) && await p.inputValue('#i_pset') === '5' && await p.textContent('#legend .unit') === 'bar(g)', 'compressed air: pressures and fields in bar(g)');
    await p.fill('#i_pset', '4'); await p.press('#i_pset', 'Enter');
    ok(await p.evaluate(() => vacsim.sim.elements.find(x => x.t === 'regulator').pset) === 5013, 'a set pressure entered in bar(g) is stored in mbar absolute');
    await p.click('text=Edit cycle…');
    ok(await p.locator('#dlg .u-v').first().inputValue() === '4', 'cycle: target in bar(g)');
    await p.locator('#dlg .u-v').first().fill('3.5'); await p.click('#dlg [data-a="save"]');
    ok(await p.evaluate(() => vacsim.sim.cycle.steps[0].until.v) === 4513, 'cycle: target stored in mbar absolute');
    await menuItem(p, 'Options', 'psi(g)'); await p.waitForTimeout(250);
    ok(/116 psi\(g\)/.test(await p.textContent('#info-live')), 'Options: another unit');
    await menuItem(p, 'Options', 'Automatic');
    await menuItem(p, 'Examples', 'Vacuum chamber'); await p.waitForTimeout(300);
    ok(/mbar/.test(await info('chamber')) && await p.textContent('#legend .unit') === 'mbar', 'vacuum circuits stay in mbar absolute');
    // a timer without any valve starts with Reset; the time of a warm-up is not guessed
    await menuItem(p, 'Examples', 'Vacuum chamber'); await p.waitForTimeout(200);
    await p.evaluate(() => { const g = vacsim.sim.elements.find(e => e.t === 'gauge'); g.target = 1; });
    await p.click('#b-reset');
    ok(await p.evaluate(() => vacsim.sim.elements.find(e => e.t === 'gauge').pStart > 1), 'Reset starts the timer of a gauge');
    await menuItem(p, 'Examples', 'Closed cooling loop'); await p.click('#c-ss'); await p.waitForSelector('#dlg h4', { timeout: 20000 });
    ok(/Final state/.test(await p.textContent('#dlg')) && !/settles after/.test(await p.textContent('#dlg')), 'steady state with cooled parts names no settling time');
    await p.keyboard.press('Escape');
    // units as engineers type them
    await menuItem(p, 'Examples', 'Compressed air'); await p.waitForTimeout(300);
    const typed = async (t, k, v) => {
      await p.evaluate(t => vacsim.select(vacsim.sim.elements.find(x => x.t === t)), t); await p.waitForTimeout(150);
      await p.fill('#i_' + k, v); await p.press('#i_' + k, 'Tab'); return p.inputValue('#i_' + k);
    };
    const got = []; for (const v of ['1/4"', '1 1/2 in', 'DN25', '1 cm']) got.push(await typed('pipe', 'dmm', v));
    ok(got.join() === '6.35,38.1,25,10', 'pipe diameter in inches, as DN and in cm: ' + got.join());
    ok(!p.errs.length, 'no console errors (parts and hints) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 10. Pumping-speed curve from the datasheet ------------------------------------------------------
  {
    const p = await fresh(browser);
    await menuItem(p, 'Examples', 'Vacuum chamber');
    await p.evaluate(() => vacsim.select(vacsim.sim.elements.find(x => x.t === 'rotary')));
    await p.waitForTimeout(200);
    ok(await p.locator('#i_curve').isVisible(), 'inspector: backing pump offers the speed curve');
    await p.click('#i_curve'); await p.waitForTimeout(200);
    const cell = (r, c) => p.locator(`#f_curve tbody tr:nth-child(${r}) td:nth-child(${c}) input`);
    const st = () => p.evaluate(() => { const e = vacsim.sim.elements.find(x => x.t === 'rotary'), er = document.querySelector('#f_curve-err'); return { c: e.curve || '', l: VAC.TYPES.rotary.label(e), q: VAC.TYPES.rotary.flow(e, 500, 1013, { gas: VAC.GASES.air }), err: er.hidden ? '' : er.textContent, S: !document.querySelector('#f_S').closest('.f').hidden }; });
    ok(await cell(1, 1).evaluate(i => i === document.activeElement), 'the button leads to the first point of the table');
    await cell(1, 1).fill('1000'); await cell(1, 2).fill('18'); await cell(2, 1).fill('1'); await p.focus('#f-del');
    let r = await st();
    ok(r.err && r.c === '' && r.S, 'unfinished speed curve: inline error, value not applied (' + r.err + ')');
    await cell(2, 2).fill('18'); await p.selectOption('#f_curve [data-ax=y]', 'm³/h');
    r = await st();
    ok(r.c === 'mbar:m³/h; 1000:18; 1:18' && !r.err && r.l === 'S(p) ≤ 5 l/s' && !r.S, 'speed curve in m³/h applied, nominal speed hidden, label ' + r.l);
    ok(Math.abs(r.q / 500 - 5) < 0.3, 'pump flow follows the curve: Q/p = ' + (r.q / 500).toFixed(2) + ' l/s');
    await p.click('#dlg menu button[value=ok]'); await p.waitForTimeout(200);
    ok(/2 points/.test(await p.textContent('#i_curve')), 'inspector names the number of points');
    // liquid pump: paste two columns, remove, undo
    await menuItem(p, 'Examples', 'Pump operating point'); await p.waitForTimeout(200);
    const lp = () => p.evaluate(() => { const e = vacsim.sim.elements.find(x => x.t === 'lpump'); return { c: e.curve || '', l: VAC.TYPES.lpump.label(e), vis: ['H0', 'Qmax', 'Qset', 'prelief'].filter(k => { const f = document.querySelector('#f_' + k); return f && f.offsetParent; }).join(',') }; });
    await p.evaluate(() => vacsim.select(vacsim.sim.elements.find(x => x.t === 'lpump'))); await p.waitForTimeout(200);
    await p.click('#i_curve'); await p.waitForTimeout(200);
    ok((await lp()).vis === 'H0,Qmax', 'centrifugal pump without a curve: head and maximum flow only');
    await p.selectOption('#f_curve [data-ax=x]', 'psi');
    await cell(1, 1).evaluate(i => { const d = new DataTransfer(); d.setData('text', '5\t4,6\n10\t3,8\n15\t2,4\n18\t1,2\n20\t0'); const ev = new Event('paste', { bubbles: true, cancelable: true }); Object.defineProperty(ev, 'clipboardData', { value: d }); i.dispatchEvent(ev); }); // Firefox drops the data given to a new ClipboardEvent
    let q = await lp();
    ok(q.c === 'psi:l/min; 5:4.6; 10:3.8; 15:2.4; 18:1.2; 20:0' && q.vis === '' && q.l === 'Q(p) ≤ 4.6 l/min', 'pump curve pasted from a spreadsheet in psi, single values hidden: ' + q.c);
    await p.click('#dlg menu button[value=ok]');
    await p.click('#c-ss'); await p.waitForSelector('#dlg h4');
    ok(await p.evaluate(() => { const S = vacsim.sim, e = S.elements.find(x => x.t === 'lpump'); return VAC.parseCurve(e.curve, 'flow').length === 5 && /l\/min/.test(document.querySelector('#dlg').textContent); }), 'steady state with a pump curve');
    await p.click('#dlg menu button[value=ok]');
    await p.click('#i_curve'); await p.click('#f_curve-clear'); q = await lp();
    ok(q.c === '' && q.vis === 'H0,Qmax', 'removing the curve goes back to the single values');
    await p.click('#dlg menu button[value=ok]'); await p.focus('#cv'); await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
    ok((await lp()).c.startsWith('psi:l/min; 5:4.6'), 'undo brings the curve back');
    ok(!p.errs.length, 'no console errors (speed curve) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 11. Product name, and data saved under the former name (VacSim) still loads ----------------------
  {
    const p = await fresh(browser);
    ok(await p.title() === 'FluidCircuit – vacuum & liquids circuit simulator' && await p.textContent('h1.brand') === 'FluidCircuit', 'page title and header show FluidCircuit');
    ok(await p.evaluate(() => document.fonts.load('600 20px Oxanium').then(f => f.length === 1)) && await p.locator('link[rel=icon]').count() === 1, 'the title font loads and the page has a tab icon');
    // the longest state text is that of a boiling substance
    await p.evaluate(() => [...document.querySelectorAll('#m-ex button')].find(b => /refrigerator/i.test(b.textContent)).click());
    await p.waitForFunction(() => /vapour/.test(document.getElementById('state').textContent));
    const cut = [];
    for (const width of [1440, 1436, 1435, 1331, 1330, 1241, 1240, 1100]) {
      await p.setViewportSize({ width, height: 900 });
      const over = await p.evaluate(() => Math.round(document.getElementById('run').getBoundingClientRect().right - innerWidth));
      if (over > 0) cut.push(width + ' px: ' + over + ' px');
    }
    ok(!cut.length, 'the top bar with the logo fits from 1100 px window width' + (cut.length ? ' – cut off at ' + cut.join(', ') : ''));
    await p.setViewportSize({ width: 1400, height: 900 });
    // description and cycle of an example go with its parts, and come back with undo
    const doc = () => p.evaluate(() => [document.querySelector('#notes').textContent.length > 0, vacsim.sim.cycle.steps.length].join());
    const full = await doc();
    await p.focus('#cv'); await p.keyboard.press('Control+a'); await p.keyboard.press('Delete');
    const gone = await doc();
    await p.keyboard.press('Control+z');
    const back = await doc();
    await p.keyboard.press('Control+y');
    ok(full === 'true,3' && gone === 'false,0' && back === full && await doc() === gone, `description and cycle go with the parts of an example, undo and redo included (${full} / ${gone} / ${back})`);
    // states saved before that: an own circuit with the text and the steps of the vacuum example, unchanged or changed by the user
    const saved = async change => {
      const q = await fresh(browser);
      await q.evaluate(ch => {
        const ex = VAC_EXAMPLES[0], src = (id, x, name) => ({ id, t: 'source', x1: x, y1: 160, x2: x, y2: 96, p: 2000, T: 20, name });
        const d = { sub: 'water', sel: 'auto', custom: null, Tamb: 20, notes: ex.name + ' — ' + ex.notes, cycle: VAC.cycleFromNames(ex.cycle, ex.els.map((e, i) => ({ name: e.name, id: i + 1 }))), traces: [],
          elements: [src(101, 96, 'Supply'), { id: 102, t: 'wire', x1: 96, y1: 160, x2: 288, y2: 160 }, src(103, 288, 'Return')] };
        if (ch === 'notes') d.notes += ' My remark.';
        if (ch === 'name') d.cycle.steps[2].name = 'Leak test';
        if (ch === 'value') d.cycle.steps[0].until.v = 40;
        if (ch === 'time') d.cycle.steps[2].until.s = 60;
        if (ch === 'step') d.cycle.steps.push({ name: 'Wait', set: [], until: { kind: 'time', s: 5 } });
        if (ch === 'empty') d.elements = [];
        window.addEventListener('pagehide', () => sessionStorage.setItem('vacsim.v3', JSON.stringify({ v: 3, speed: 1, doc: d })));
      }, change);
      await q.reload(); await q.waitForTimeout(500);
      const r = await q.evaluate(() => [document.querySelector('#notes').textContent.length > 0, vacsim.sim.cycle.steps.length].join());
      await q.context().close();
      return r;
    };
    const left = {}; for (const c of ['none', 'empty', 'notes', 'name', 'value', 'time', 'step']) left[c] = await saved(c);
    ok(left.none === 'false,0' && left.empty === 'false,0', 'a saved own circuit loses the left-over text and steps of an example (' + left.none + ' / ' + left.empty + ')');
    ok(left.notes === 'true,0' && left.name === 'false,5' && left.value === 'false,5' && left.time === 'false,5' && left.step === 'false,6', 'text and steps that the user changed stay (' + JSON.stringify(left) + ')');
    // own text and steps also stay when every part is deleted
    await importCircuit(p, Object.assign({ notes: 'My own text' }, PUMPDOWN));
    await p.focus('#cv'); await p.keyboard.press('Control+a'); await p.keyboard.press('Delete');
    ok(await p.evaluate(() => vacsim.sim.elements.length) === 0 && await doc() === 'true,1', 'deleting all parts keeps own text and steps (' + await doc() + ')');
    const names = () => p.evaluate(() => vacsim.sim.elements.map(e => e.name).filter(Boolean).join(','));
    const want = PUMPDOWN.elements.map(e => e.name).filter(Boolean).join(',');
    await importCircuit(p, Object.assign({ app: 'vacsim' }, PUMPDOWN));
    ok(await names() === want, 'a circuit file written by VacSim opens (' + await names() + ')');
    await p.keyboard.press('Escape');
    // browser storage as the former version wrote it; set before the page starts so that its own autosave cannot interfere
    for (const [key, val] of [['vacsim.v2', { active: 'gas', speed: 1, gas: PUMPDOWN }], ['vacsim.v1', Object.assign({ speed: 1 }, PUMPDOWN)]]) {
      const q = await (await browser.newContext()).newPage();
      await q.addInitScript(([k, v]) => { localStorage.setItem('vacsim.tour', '1'); localStorage.setItem(k, v); localStorage.setItem('vacsim.parts', JSON.stringify([{ id: 'my1', dom: 'gas', t: 'pipe', name: 'Old hose', p: { d: 4 } }])); }, [key, JSON.stringify(val)]);
      await q.goto(URL); await q.waitForTimeout(400);
      const got = await q.evaluate(() => vacsim.sim.elements.map(e => e.name).filter(Boolean).join(','));
      ok(got === want, `circuit saved in the browser under ${key} is restored (${got})`);
      await menuItem(q, 'Draw', 'Parts library');
      ok(/Old hose/.test(await q.textContent('#dlg')), `own parts saved in the browser are still listed (${key})`);
      await q.context().close();
    }
    ok(!p.errs.length, 'no console errors (name) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // Several tabs, undo and the report: nothing is lost and nothing stays behind -----------------------------
  {
    const p = await fresh(browser), q = await p.context().newPage(); await q.goto(URL); await q.waitForTimeout(400);
    const save = async (x, n) => { await x.bringToFront(); await x.focus('#cv'); await x.keyboard.press('Control+s'); await x.fill('#pj-n', n); await x.click('#pj-s'); await x.waitForTimeout(150); };
    await save(p, 'From tab A'); await save(q, 'From tab B');
    const names = await q.evaluate(() => JSON.parse(localStorage.getItem('vacsim.projects')).map(x => x.name).join());
    ok(names === 'From tab B,From tab A', `projects saved in two tabs are both kept (${names})`);
    const rename = async (x, n) => { await x.bringToFront(); await x.evaluate(() => vacsim.edit(vacsim.sim.elements.find(e => e.t !== 'wire'))); await x.fill('#f__name', n); await x.click('#dlg button:text-is("Done")'); await x.waitForTimeout(2300); };
    await rename(p, 'Work A'); await rename(q, 'Work B');
    const has = (x, n) => x.evaluate(n => vacsim.sim.elements.some(e => e.name === n), n);
    await p.bringToFront(); await p.reload(); await p.waitForTimeout(300); await q.reload(); await q.waitForTimeout(300);
    ok(await has(p, 'Work A') && await has(q, 'Work B'), 'each tab keeps its own circuit after a reload');
    await q.close();

    await menuItem(p, 'Examples', 'Vacuum chamber');
    const V = () => p.evaluate(() => (vacsim.sim.elements.find(e => e.t === 'chamber') || {}).V), steps = () => p.evaluate(() => vacsim.sim.cycle.steps.length);
    const key = async k => { await p.focus('#cv'); await p.keyboard.press(k); await p.waitForTimeout(50); };
    const edit = async v => { await p.evaluate(() => vacsim.edit(vacsim.sim.elements.find(e => e.t === 'chamber'))); if (v) await p.fill('#f_V', v); };
    const done = () => p.click('#dlg button:text-is("Done")'), V0 = await V(), n0 = await steps();
    await edit('99'); await p.click('#f-save'); await p.click('#f-pno'); await done(); await key('Control+z');
    ok(await V() === V0, 'undo after “Save as my part” and Cancel brings the value back');
    await edit('99'); await p.click('#f-del'); await key('Control+z'); ok(await V() === V0, 'undo of a part that was edited and deleted in the dialog');
    await edit('99'); await done(); await edit(); await done(); await key('Control+z'); ok(await V() === V0, 'a dialog closed without a change makes no undo step');
    await key('Control+y'); ok(await V() === 99, 'redo'); await key('Control+z');
    await p.click('#c-edit'); await p.click('#dlg [data-a=del]'); await p.click('#dlg [data-a=save]'); const n1 = await steps(); await key('Control+z');
    ok(n1 === n0 - 1 && await steps() === n0 && await V() === V0, 'a change of the cycle can be undone and the circuit stays');
    await p.waitForTimeout(300); await p.click('#s-keep'); const kept = await p.isVisible('#s-ref'); await menuItem(p, 'Examples', 'Leak test');
    ok(kept && await p.evaluate(() => !vacsim.scope.refs.length) && await p.isHidden('#s-ref'), 'the reference curves of the former circuit go with it');

    const look = () => p.evaluate(() => { const c = document.querySelector('#cv'); return [vacsim.view.s, vacsim.view.ox, JSON.stringify(vacsim.opts), getComputedStyle(c).cursor, [...c.getContext('2d').getImageData(3, 3, 1, 1).data]].join(); });
    await p.emulateMedia({ colorScheme: 'dark' }); await p.waitForTimeout(200); const l0 = await look();
    await p.evaluate(() => { const o = HTMLCanvasElement.prototype.toDataURL; HTMLCanvasElement.prototype.toDataURL = function () { HTMLCanvasElement.prototype.toDataURL = o; throw new Error('test'); }; });
    await menuItem(p, 'File', 'Download PDF report'); await p.waitForSelector('#dlg :text("could not be created")'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    ok(await look() === l0, 'a report that fails leaves the screen as it was');
    ok(!p.errs.length, 'no page errors (tabs, undo, report) ' + p.errs.join());
    await p.context().close();
  }

  // Faults inside the program: a message, the page goes on, no work is lost ----------------------------------
  {
    const p = await fresh(browser), time = () => p.evaluate(() => vacsim.sim.t), msg = () => p.textContent('#toast');
    await p.evaluate(() => { const s = vacsim.sim, next = s.next; s.next = () => { s.next = next; throw new Error('test fault'); }; });
    await p.waitForTimeout(300);
    ok(await p.textContent('#b-run') === 'Run' && /Paused.*test fault/.test(await msg()), 'an error in one step pauses with a message (' + await msg() + ')');
    const t = await time(); await p.click('#b-run'); await p.waitForTimeout(300);
    ok(await time() > t, 'Run goes on after the error');
    await p.evaluate(() => vacsim.edit(vacsim.sim.elements[0])); await p.fill('#f__name', 'MY OWN WORK'); await p.click('#dlg button:text-is("Done")'); // saved when the page closes
    await p.addInitScript(() => { // the first circuit of the next start cannot be opened
      if (sessionStorage.failed) return; sessionStorage.failed = 1;
      let V; Object.defineProperty(window, 'VAC', { configurable: true, get: () => V, set(v) { V = v; let S = v.Sim; const f = S && S.prototype.rebuild; if (f) S.prototype.rebuild = function (k) { S.prototype.rebuild = f; throw new Error('test fault at the start'); }; } });
    });
    await p.reload(); await p.waitForTimeout(1200);
    const kept = () => p.evaluate(() => (localStorage.getItem('vacsim.projects') || '').includes('MY OWN WORK'));
    ok(/could not be opened. It is kept/.test(await msg()) && await kept(), 'a circuit that cannot be opened is kept as a project (' + await msg() + ')');
    await p.click('#toast-a'); await p.click('#dlg :text("could not be opened")'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => vacsim.sim.elements.some(e => e.name === 'MY OWN WORK')), 'and opens from the list of projects');
    ok(p.errs.length === 2 && p.errs.every(e => /test fault/.test(e)), 'only the two test faults are logged ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 12. Files from other people: no code runs, no freeze, the user is told what was replaced --------------
  {
    const p = await fresh(browser);
    const X = '"><img src=x onerror="window.pwn=1">';
    const good = await p.evaluate(() => vacsim.sim.elements.map(e => Object.fromEntries(Object.entries(e).filter(([k, v]) => k[0] !== '_' && typeof v !== 'object'))));
    const cycle = { steps: [{ name: X, max: X, set: [{ id: X, on: true }, { id: good[0].id, on: true }], until: { kind: 'time', s: X } }, { until: { kind: 'value', id: X, op: '<', v: X, unit: X } }] };
    const evil = { v: 3, sub: 'air', notes: X, project: X, cycle, elements: good.map(e => ({ ...e, id: e.t === 'wire' ? e.id : X, name: X, part: X })) };
    await importCircuit(p, evil);
    ok(await p.isVisible('#dlg .fixed'), 'a dialog names the values of the file that were replaced');
    await p.evaluate(async () => {
      const d = document.querySelector('#dlg'), wait = ms => new Promise(r => setTimeout(r, ms));
      d.close();
      for (const e of vacsim.sim.elements) { vacsim.select(e); await wait(20); vacsim.edit(e); await wait(5); d.close(); }
      for (const id of ['#c-edit', '#c-cmp', '#c-ss', '#c-run']) { document.querySelector(id).click(); await wait(80); if (d.open) d.close(); }
    });
    await menuItem(p, 'File', 'Projects'); await p.waitForTimeout(80); await p.keyboard.press('Escape');
    ok(!(await p.evaluate(() => window.pwn)), 'a manipulated circuit file cannot run code');
    await importCircuit(p, { v: 3, sub: 'air', elements: good.map(e => ({ ...e, V: X, p: X, p0: X, S: X, dmm: X, lm: X })) });
    const t0 = await p.evaluate(() => vacsim.sim.t); await p.waitForTimeout(400);
    ok(await p.evaluate(t => vacsim.sim.t > t && vacsim.sim.net.nodes.every(n => isFinite(n.p)), t0), 'text instead of numbers does not freeze the simulation');
    await p.evaluate(() => document.querySelector('#dlg').close());
    await importCircuit(p, { v: 3, sub: 'air', elements: good });
    ok(await p.isHidden('#dlg'), 'a valid file opens without a message');
    // a circuit stored in the browser before files were checked
    await p.addInitScript(d => { if (!sessionStorage.done) { sessionStorage.done = 1; sessionStorage.setItem('vacsim.v3', d); } }, JSON.stringify({ v: 3, speed: 1, doc: evil }));
    await p.reload(); await p.waitForTimeout(600);
    await p.click('#c-edit'); await p.waitForTimeout(80);
    ok(!(await p.evaluate(() => window.pwn)) && await p.evaluate(() => vacsim.sim.elements.every(e => Number.isInteger(e.id))), 'a stored circuit is checked as well');
    ok(!p.errs.length, 'no console errors (files) ' + p.errs.join(' | '));
    await p.context().close();
  }

  // 13. Sharing by link ------------------------------------------------------------------------------
  {
    const root = path.resolve(__dirname, '..'), mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
    const srv = require('http').createServer((q, r) => {
      const f = path.join(root, path.normalize(decodeURIComponent(q.url.split('?')[0])));
      require('fs').readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(e ? '' : d); });
    });
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    const page = URL.startsWith('file:') ? path.relative(root, require('url').fileURLToPath(URL)) : 'index.html'; // the page under test, also the one-file version
    const base = `http://127.0.0.1:${srv.address().port}/${page.split(path.sep).join('/')}`;
    const visit = async (url, store = {}) => {
      const p = await (await browser.newContext({ viewport: { width: 1400, height: 900 }, ...(engine === 'chromium' ? { permissions: ['clipboard-read', 'clipboard-write'] } : {}) })).newPage();
      p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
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

    const s = await visit(base), exs = await s.evaluate(() => VAC_EXAMPLES.map(e => e.name));
    let same = 0, link = '';
    for (const nm of exs) {
      await s.evaluate(n => [...document.querySelectorAll('#m-ex button')].find(b => b.textContent === n).click(), nm);
      await menuItem(s, 'File', 'Share link');
      await s.waitForSelector('#ln-t'); await s.check('#ln-n'); link = await s.inputValue('#ln-t');
      const q = await visit(link);
      if (await circuit(q) === await circuit(s) && !q.errs.length) same++; else console.log('     differs: ' + nm + ' ' + q.errs.join(' | '));
      await q.context().close();
      if (nm !== exs[exs.length - 1]) await s.click('#dlg button[value=ok]');
    }
    ok(same === exs.length, `every example opens from its link as it was sent (${same}/${exs.length})`);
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
    const f = await fresh(browser);
    if (URL.startsWith('file:')) { await menuItem(f, 'File', 'Share link'); ok(/own web address/.test(await f.textContent('#dlg')), 'opened as a local file: explains that links need a web address'); }
    ok(![s, r, f].some(p => p.errs.length), 'no page errors (links)');
    for (const p of [s, r, f]) await p.context().close();
    srv.close();
  }

  // Moving dots on every line that carries flow, in every picture ----------------------------------------
  for (const colorScheme of ['dark', 'light']) {
    const p = await fresh(browser, { colorScheme });
    // lines with flow but without a dot on the screen, collected over some pictures
    const missing = () => p.evaluate(async () => {
      const { sim, view } = vacsim, cv = document.querySelector('#cv'), out = new Set(); let lines = 0;
      const rgb = matchMedia('(prefers-color-scheme: light)').matches ? [28, 37, 40] : [255, 210, 63];
      const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r)));
      for (let k = 0; k < 8; k++) {
        await frame();
        const flows = VAC.lineFlows(sim), im = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height), f = cv.width / cv.clientWidth * view.s;
        for (const e of sim.elements) {
          const q = Math.abs((flows.has(e) ? flows.get(e) : e._Q) || 0), L = Math.hypot(e.x2 - e.x1, e.y2 - e.y1);
          if (e.t === 'gauge' || L < (VAC.TYPES[e.t].n === 2 && e.t !== 'wire' ? 64 : 48) || q < 1e-5) continue; // shorter lines: the dot may be in the ends, which are not searched
          lines++;
          let seen = false;
          for (let s = 5; s <= L - 5 && !seen; s += 0.5) { // without the ends: connection points look like dots
            const x = Math.round((e.x1 + (e.x2 - e.x1) * s / L) * f + view.ox * cv.width / cv.clientWidth), y = Math.round((e.y1 + (e.y2 - e.y1) * s / L) * f + view.oy * cv.height / cv.clientHeight), i = 4 * (y * im.width + x);
            seen = rgb.every((c, j) => Math.abs(im.data[i + j] - c) < 3);
          }
          if (!seen) out.add(e.t + ' ' + (e.name || e.id));
        }
      }
      return { lines, out: [...out] };
    });
    let lines = 0; const bad = [];
    for (const [id, name] of await p.evaluate(() => VAC_EXAMPLES.map(e => [e.id, e.name]))) {
      await menuItem(p, 'Examples', name);
      await p.evaluate(() => { for (const e of vacsim.sim.elements) if (e.open === false) e.open = true; });
      await p.waitForTimeout(250);
      const m = await missing(); lines += m.lines; bad.push(...m.out.map(x => id + ': ' + x));
    }
    ok(lines > 500 && !bad.length, `${colorScheme}: dots on every line with flow in all examples${bad.length ? ' – missing: ' + bad.join(', ') : ''}`);
    // the same while a part is dragged and after it is dropped
    await importCircuit(p, KV); await p.waitForTimeout(200);
    const [x, y] = await toScreen(p, ...await mid(p, 'Valve'));
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x, y + 30); await p.mouse.move(x, y + 70);
    const d1 = await missing(); await p.mouse.up(); const d2 = await missing();
    ok(d1.lines > 0 && d2.lines > 0 && !d1.out.length && !d2.out.length && await p.evaluate(() => vacsim.sim.elements.some(e => e.t === 'wire')), `${colorScheme}: dots on the new connections while a part is moved and afterwards ${[...d1.out, ...d2.out].join(', ')}`);
    // 3/2 valve: a dot on the leads of the two connected ports, none on the closed one
    await importCircuit(p, { v: 3, sub: 'air', elements: [
      { id: 1, t: 'source', x1: 0, y1: 160, x2: 0, y2: 96, p: 7000 }, { id: 2, t: 'wire', x1: 0, y1: 160, x2: 96, y2: 160 },
      { id: 3, t: 'valve3', x1: 96, y1: 160, x2: 224, y2: 160, on: true, tsw: 0, name: '3/2' }, { id: 4, t: 'wire', x1: 224, y1: 160, x2: 320, y2: 160 },
      { id: 5, t: 'source', x1: 320, y1: 160, x2: 320, y2: 96, p: 1013 }, { id: 6, t: 'source', x1: 160, y1: 192, x2: 160, y2: 256, p: 500 }] });
    if (await p.textContent('#b-run') !== 'Pause') await p.click('#b-run');
    const leads = () => p.evaluate(async () => {
      const { sim, view } = vacsim, cv = document.querySelector('#cv'), e = sim.elements.find(x => x.t === 'valve3'), m = VAC.middle(e), n = [0, 0, 0];
      const rgb = matchMedia('(prefers-color-scheme: light)').matches ? [28, 37, 40] : [255, 210, 63], k = cv.width / cv.clientWidth;
      for (let t = 0; t < 8; t++) {
        await new Promise(r => requestAnimationFrame(() => setTimeout(r)));
        const im = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height);
        VAC.postsOf(e).forEach((q, i) => {
          const L = Math.hypot(m.x - q.x, m.y - q.y);
          for (let s = 0; s < L - 14; s += 0.5) { // the whole visible lead: it is little longer than the distance of the dots
            const x = Math.round((q.x + (m.x - q.x) * s / L) * view.s * k + view.ox * k), y = Math.round((q.y + (m.y - q.y) * s / L) * view.s * k + view.oy * k), j = 4 * (y * im.width + x);
            if (rgb.every((c, u) => Math.abs(im.data[j + u] - c) < 3)) { n[i]++; break; }
          }
        });
      }
      return n;
    });
    await p.waitForTimeout(300);
    const l1 = await leads(), m1 = await missing();
    await p.evaluate(() => { vacsim.sim.elements.find(x => x.t === 'valve3').on = false; vacsim.sim.rebuild(true); }); await p.waitForTimeout(300);
    const l2 = await leads(), m2 = await missing();
    ok(l1[0] === 8 && l1[1] === 8 && l1[2] === 0 && l2[0] === 0 && l2[1] === 8 && l2[2] === 8 && m1.lines > 0 && ![...m1.out, ...m2.out].some(x => !/^valve3/.test(x)), `${colorScheme}: 3/2 valve, dots on the two connected leads only (${l1} / ${l2}) ${[...m1.out, ...m2.out].join(', ')}`);
    ok(!p.errs.length, 'no page errors (dots) ' + p.errs.join());
    await p.context().close();
  }

  await browser.close();
  console.log(`\n${n - fails}/${n} passed`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
