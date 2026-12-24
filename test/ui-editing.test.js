// Drawing and editing circuits with the mouse and the keyboard.
// Run: node test/ui-editing.test.js   (options: see page.js)
const { ok, near } = require('./check.js');
const { test, run, open, menuItem, importCircuit, sweep, toScreen, mid } = require('./page.js');

test('draw, switch, edit, undo', async p => {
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
});

test('common workflows without detours', async p => {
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
});

test('keyboard only', async p => {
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

  // steady state: a centrifugal pump against a Kv valve (operating point from the curves)
  const PUMP = { v: 2, domain: 'liquid', fluid: 'water20', elements: [
    { id: 1, t: 'lsrc', x1: 96, y1: 160, x2: 96, y2: 96, p: 0, T: 20, name: 'Tank' },
    { id: 2, t: 'lpump', x1: 96, y1: 160, x2: 192, y2: 160, kind: 'centrifugal', H0: 30, Qmax: 40, on: true, name: 'Pump' },
    { id: 3, t: 'lfit', x1: 192, y1: 160, x2: 288, y2: 160, spec: 'kv', Kv: 1, name: 'Valve' },
    { id: 4, t: 'lflow', x1: 288, y1: 160, x2: 384, y2: 160, name: 'Flow' },
    { id: 5, t: 'lsrc', x1: 384, y1: 160, x2: 384, y2: 96, p: 0, T: 20, name: 'Return' }] };
  await importCircuit(p, PUMP);
  await p.click('#c-ss'); await p.waitForSelector('#dlg h4');
  const rho = await p.evaluate(() => VAC.FLUIDS.water20.rho);
  const q2 = await p.evaluate(() => parseFloat([...document.querySelectorAll('#dlg tr')].find(r => /Flow/.test(r.cells[0].textContent)).cells[1].textContent));
  // ρgH0(1 − (q/40)²)/1e5 = (0.06 q / Kv)² ρ/1000 (bar), q in l/min
  let lo = 0, hi = 40;
  for (let i = 0; i < 60; i++) { const q = (lo + hi) / 2; if (rho * 9.81 * 30 * (1 - (q / 40) ** 2) / 1e5 > (0.06 * q) ** 2 * rho / 1000) lo = q; else hi = q; }
  ok(!/#\d/.test(await p.textContent('#dlg')), 'steady state names elements without internal ids');
  ok(near(q2, lo, 0.01), `pump H0 30 m / 40 l/min against Kv 1: ${q2} l/min vs intersection of the curves ${lo.toFixed(2)} l/min`);
  await p.click('#dlg menu button[value=ok]');
  // the dialog of the pump draws its curve
  const [px, py] = await toScreen(p, ...(await mid(p, 'Pump')));
  await p.mouse.dblclick(px, py);
  await p.waitForTimeout(200);
  const lit = await p.$eval('#f-curve', c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i + 2] - d[i] > 100) n++; return n; });
  ok(lit > 200, `the pump dialog draws the pump curve (${lit} curve pixels)`);
  ok(/operating point/i.test(await p.textContent('#dlg')), 'and marks the operating point');
  await p.click('#dlg menu button[value=ok]');
  await p.focus('#cv');
  for (let i = 0; i < 8; i++) { await p.keyboard.press('ArrowRight'); if (/^Tank/.test(await p.textContent('#sr'))) break; }
  const info = await p.textContent('#info-live');
  ok(/bar\(g\)/.test(info), 'liquid pressures are labelled as gauge pressure, bar(g)');
});

test('valve and fitting are one block', async p => {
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
});

test('valve without a datasheet: smallest diameter', async p => {
  await menuItem(p, 'Examples', 'Vacuum chamber');
  await p.evaluate(() => vacsim.select(vacsim.sim.elements.find(x => x.name === 'Soft-pump valve'))); await p.waitForTimeout(300);
  const shown = () => p.evaluate(() => ['C', 'b', 'Kv', 'Cv', 'deq', 'inlet', 'shape'].filter(k => { const f = document.querySelector('#i_' + k); return f && f.offsetParent; }).join(','));
  ok(await shown() === 'deq,inlet,shape', 'shows diameter, inlet edge and flow path (' + await shown() + ')');
  const hint = k => p.textContent('#i_' + k + '-hint'), round = await hint('inlet');
  await p.selectOption('#i_inlet', 'sharp'); await p.selectOption('#i_shape', 'elbow'); await p.waitForTimeout(200);
  ok(/push-in/i.test(round) && /drilled hole/i.test(await hint('inlet')) && /turns 90°/.test(await hint('shape')), 'every choice is explained below its field');
  const e = await p.evaluate(() => { const e = vacsim.sim.elements.find(x => x.name === 'Soft-pump valve'); return [e.inlet, e.shape, VAC.TYPES.cvalve.label(e)]; });
  ok(e[0] === 'sharp' && e[1] === 'elbow' && /sharp 90°/.test(e[2]), 'the choices are stored and shown in the label (' + e[2] + ')');
});

test('bends of a pipe', async p => {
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
  await p.click('#i_bends [data-del]'); await p.waitForTimeout(100);
  ok(await pipe() === '' && await p.isHidden('#i_bends-err'), 'a bend can be removed');
  await p.focus('#cv'); await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
  ok(await pipe() === '2x45R60', 'Ctrl+Z brings it back');
  await p.evaluate(() => vacsim.edit(vacsim.sim.elements.find(x => x.t === 'pipe' && x.dmm === 25))); await p.waitForTimeout(200);
  await p.click('#f_bends [data-add]');
  ok(await pipe() === '2x45R60;1x90R37.5' && await p.$eval('#dlg', d => d.open), 'the edit dialog has the same list');
  await p.keyboard.press('Escape');
});

test('3/2 valve', async p => {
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
});

run();
