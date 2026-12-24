// Systematic walk-through and robustness test of the whole user interface (Chromium via Playwright).
// Run: node test/walkthrough.test.js     (E2E_URL=file:///…/bundle.html tests a bundled copy)
//
// 1. Every example (desktop): loads, runs, shows no broken values (NaN, undefined…),
//    every named part can be selected by clicking it and edited with Enter; the dialog fits the
//    screen and closes with Escape.
// 2. Every dialog with a gas and with a liquid (desktop): fits the viewport, nothing scrolls sideways,
//    no button text is clipped, focus moves into the dialog and back out when it closes.
// 3. Random-input robustness ("monkey") test: thousands of random clicks, drags, keys, tool
//    changes, run/stop, undo/redo with a fixed seed; afterwards no error, no broken value, the
//    saved state survives a reload unchanged.
// 4. Task efficiency: the core tasks are done through the UI, the actions are counted and the
//    expert time is estimated with the keystroke-level model (Card, Moran & Newell 1980).
const path = require('path');
const { browserType, name: engine, interrupted } = require('./browser.js');
const URL = process.env.E2E_URL || 'file://' + path.resolve(__dirname, '..', 'index.html');
const MONKEY = +process.env.MONKEY_STEPS || 500;

let fails = 0, n = 0;
const ok = (cond, msg) => { n++; console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) fails++; };

async function fresh(browser, ctxOpts) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1400, height: 900 } }, ctxOpts));
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', e => p.errs.push('pageerror: ' + e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 4).join(' < ').replace(/file:[^ )]*\//g, '')));
  p.on('console', m => { if (m.type() === 'error' && !interrupted(m.text())) p.errs.push('console: ' + m.text()); });
  await p.goto(URL);
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('vacsim.tour', '1'); });
  await p.reload();
  await p.click('#menus .menu > button:text-is("Examples")'); await p.click('#menus .items button:has-text("Vacuum chamber")'); // most checks use this circuit
  await p.reload(); // saved when the page closes, restored like any own circuit
  await p.waitForTimeout(400);
  return p;
}
const openMenu = async (p, menu) => p.click(`#menus .menu > button:text-is("${menu}")`);
const menuItem = async (p, menu, item) => { await openMenu(p, menu); await p.click(`#menus .items button:has-text("${item}")`); };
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
const toScreen = (p, wx, wy) => p.evaluate(([x, y]) => { const v = vacsim.view, r = document.querySelector('#cv').getBoundingClientRect(); return [r.x + v.ox + x * v.s, r.y + v.oy + y * v.s]; }, [wx, wy]);

// 1 + 2 ---------------------------------------------------------------------------------------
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

async function walk(browser, tag, ctxOpts) {
  const p = await fresh(browser, ctxOpts);
  const examples = await p.$$eval('#m-ex button', bs => bs.map(b => b.textContent));
  for (const ex of examples) {
    await menuItem(p, 'Examples', ex);
    await p.waitForTimeout(150);
    await p.click('#b-run'); await p.waitForTimeout(1200); await p.click('#b-run');
    const bt = await badText(p), lay = await layout(p);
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
      `${tag}: "${ex}" runs, ${picked}/${els.length} parts selectable by click, ${edited} editable with Enter` +
      (p.errs.length ? ' ERR ' + p.errs.join(' | ') : '') + (bt ? ' TEXT ' + bt : '') + (lay.length ? ' LAYOUT ' + lay : '') + (miss.length ? ' MISS ' + miss : ''));
    p.errs.length = 0;
  }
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
        `${tag} ${mode}: ${name} fits the screen, takes focus, Escape closes it and returns focus` +
        (lay.length ? ' LAYOUT ' + lay : '') + (bt ? ' TEXT ' + bt : '') + (!focusIn ? ' (focus not in dialog)' : '') + (!back ? ' (focus lost)' : '') + (p.errs.length ? ' ERR ' + p.errs : ''));
      p.errs.length = 0;
    }
    // menus: every top menu opens inside the viewport
    for (const m of await p.$$eval('#menus .menu > button', bs => bs.map(b => b.textContent))) {
      await openMenu(p, m);
      const inside = await p.evaluate(() => { const it = [...document.querySelectorAll('#menus .items')].find(i => getComputedStyle(i).display !== 'none'); if (!it) return false; const r = it.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; });
      await p.keyboard.press('Escape');
      ok(inside, `${tag} ${mode}: menu "${m}" opens fully inside the screen`);
    }
  }
  await p.context().close();
}

// 3 -------------------------------------------------------------------------------------------
// Three independent runs (own page and seed): with one substance there is one circuit, which would otherwise
// grow to several hundred parts and mostly measure the solver.
async function monkey(browser, seed) {
  const p = await fresh(browser);
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const cv = await p.$eval('#cv', c => { const r = c.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  const pt = () => [cv[0] + 20 + rnd() * (cv[2] - 40), cv[1] + 20 + rnd() * (cv[3] - 40)];
  const KEYS = ['w', 'p', 'v', 'o', 'k', 'a', 'l', 'm', 'r', 'b', 't', 'f', 'c', 'i', 'g', 'n', 'x', 'Escape', 'Delete', 'Control+z', 'Control+y', 'Control+a',
    'ArrowLeft', 'ArrowRight', 'ArrowUp', 'Shift+ArrowRight', 'Enter', 'Enter', 'o'];
  const start = seed, counts = {}, issues = [];
  for (let i = 0; i < MONKEY; i++) {
    if (await dlgOpen(p)) {
      // inside an editor: sometimes type nonsense into the first text field, then close
      const f = await p.$('#dlg input[type=text]');
      const v = pick(['abc', '-5', '0', '1e400', '', '3,5', '1e-3']);
      if (f && rnd() < 0.5) await f.fill(v).then(() => f.press('Tab')).catch(() => {}); // the field may be rebuilt meanwhile
      await p.keyboard.press(rnd() < 0.5 ? 'Escape' : 'Enter');
      if (await dlgOpen(p)) await p.keyboard.press('Escape');
      continue;
    }
    const r = rnd();
    let act;
    if (r < 0.3) { act = 'drag'; const [a, b] = pt(), [c, d] = pt(); await p.mouse.move(a, b); await p.mouse.down(); await p.mouse.move((a + c) / 2, (b + d) / 2); await p.mouse.move(c, d); await p.mouse.up(); }
    else if (r < 0.45) { act = 'click'; const [a, b] = pt(); await p.mouse.click(a, b); }
    else if (r < 0.52) { act = 'shift-click'; const [a, b] = pt(); await p.keyboard.down('Shift'); await p.mouse.click(a, b); await p.keyboard.up('Shift'); }
    else if (r < 0.8) { act = 'key'; await p.focus('#cv'); await p.keyboard.press(pick(KEYS)); }
    else if (r < 0.86) { act = 'run'; await p.click('#b-run'); }
    else if (r < 0.89) { act = 'reset'; await p.click('#b-reset'); }
    else if (r < 0.93) { act = 'wheel'; const [a, b] = pt(); await p.mouse.move(a, b); await p.mouse.wheel(0, rnd() < 0.5 ? -200 : 200); }
    else if (r < 0.96) { act = 'side-panel'; const f = await p.$('#info-edit input[type=text]'); const v = pick(['2', '0.5', 'x', '-1', '1e3']); if (f) await f.fill(v).then(() => f.press('Enter')).catch(() => {}); }
    else { act = 'substance'; await p.selectOption('#sub', pick(['air', 'water', 'He', 'R134a', 'CO2', 'eg30', 'custom', 'water', 'air'])); }
    counts[act] = (counts[act] || 0) + 1;
    if (i % 50 === 49) {
      await p.waitForTimeout(100);
      const bt = await badText(p);
      const nonFinite = await p.evaluate(() => vacsim.sim.elements.flatMap(e => Object.entries(e).filter(([k, v]) => typeof v === 'number' && !isFinite(v) && !k.startsWith('_')).map(([k]) => e.t + '.' + k)));
      if (p.errs.length || bt || nonFinite.length) issues.push(`step ${i}: ${p.errs.join(' | ')} ${bt} ${nonFinite}`);
      p.errs.length = 0;
    }
  }
  if (await p.evaluate(() => document.querySelector('#b-run').textContent.includes('Pause'))) await p.click('#b-run');
  const nEl = await p.evaluate(() => vacsim.sim.elements.length);
  ok(!issues.length, `seed ${start}: ${MONKEY} random actions (${Object.entries(counts).map(([k, v]) => k + ' ' + v).join(', ')}; ${nEl} parts at the end) without error or broken value` + (issues.length ? ' ' + issues.slice(0, 3).join(' / ') : ''));
  // state survives a reload
  // the design: type, position, name and every user parameter (not running state such as temperatures), and the substance
  const snap = () => p.evaluate(() => JSON.stringify([{ sub: vacsim.sim.sub, sel: vacsim.sim.sel, Tamb: vacsim.sim.Tamb }].concat(vacsim.sim.elements.map(e => {
    const keys = ['t', 'id', 'name', 'part', 'x1', 'y1', 'x2', 'y2'].concat(VAC.TYPES[e.t].params.map(q => q.k));
    return Object.fromEntries(keys.map(k => [k, e[k]]));
  }))));
  for (const m of ['air', 'water']) {
    await p.selectOption('#sub', m); await p.waitForTimeout(700); // autosave
    const before = await snap();
    await p.reload(); await p.waitForTimeout(600);
    const after = await snap();
    let diff = '';
    if (before !== after) { const A = JSON.parse(before), B = JSON.parse(after); diff = A.length !== B.length ? `${A.length} vs ${B.length} parts` : JSON.stringify(A.find((x, i) => JSON.stringify(x) !== JSON.stringify(B[i]))) + ' → ' + JSON.stringify(B.find((x, i) => JSON.stringify(x) !== JSON.stringify(A[i]))); }
    ok(!diff, `circuit with ${m} after the random test is restored unchanged after a reload` + (diff ? ' DIFF ' + diff.slice(0, 400) : ''));
  }
  // undo all the way back must not throw
  await p.focus('#cv');
  for (let i = 0; i < 300; i++) await p.keyboard.press('Control+z');
  ok(!p.errs.length, 'undoing 300 steps after the random test causes no error' + (p.errs.length ? ' ' + p.errs : ''));
  await p.context().close();
}

// Regressions found by this walk-through -----------------------------------------------------------
async function regressions(browser) {
  const p = await fresh(browser);
  // a drawing started with the keyboard, then the substance is changed: the preview used to crash every frame
  await p.focus('#cv'); await p.keyboard.press('p'); await p.keyboard.press('Enter');
  await p.selectOption('#sub', 'water'); await p.waitForTimeout(300);
  await p.selectOption('#sub', 'air'); await p.waitForTimeout(300);
  ok(!p.errs.length, 'a drawing started with the keyboard is dropped cleanly when the substance changes' + (p.errs.length ? ' ' + p.errs[0] : ''));
  // the last change before the page is closed is kept (autosave used to be up to 2 s behind)
  await menuItem(p, 'Examples', 'Rough pump-down'); await p.waitForTimeout(2500); // let the timed autosave pass
  const x0 = await p.evaluate(() => vacsim.sim.elements.find(e => e.t === 'chamber').x1);
  await p.focus('#cv'); await p.keyboard.press('Control+a'); await p.keyboard.press('Shift+ArrowRight'); // move everything one grid step
  await p.reload(); await p.waitForTimeout(300);
  const x1 = await p.evaluate(() => vacsim.sim.elements.find(e => e.t === 'chamber').x1);
  ok(x1 === x0 + 16, `a change made just before the page is closed is saved (x ${x0} → ${x1})`);
  // an emptied circuit stays empty after a reload (it used to come back as the first example)
  await menuItem(p, 'File', 'New (empty)'); await p.waitForTimeout(100);
  await p.reload(); await p.waitForTimeout(300);
  ok(await p.evaluate(() => vacsim.sim.elements.length) === 0, 'an emptied circuit is still empty after a reload');
  // focus returns to the menu button after a dialog opened from a menu closes
  await menuItem(p, 'Help', 'How it works'); await p.keyboard.press('Escape'); await p.waitForTimeout(50);
  ok(await p.evaluate(() => document.activeElement.textContent === 'Help'), 'closing a dialog opened from a menu returns focus to that menu');
  // two frames with the same time gave a time step of 0 s, which kept the solver busy for up to a minute in large circuits
  const zero = await p.evaluate(() => new Promise(done => {
    const raf = window.requestAnimationFrame, step = vacsim.sim.step, dts = [];
    let now = performance.now(), k = 0;
    vacsim.sim.step = function (dt) { dts.push(dt); return dt > 0 ? step.call(this, dt) : undefined; };
    window.requestAnimationFrame = f => raf.call(window, () => { if (k++ % 2) now += 16; f(now); }); // every time twice
    setTimeout(() => { window.requestAnimationFrame = raf; delete vacsim.sim.step; done({ n: dts.length, zero: dts.filter(x => !(x > 0)).length }); }, 500);
  }));
  ok(zero.n > 0 && !zero.zero, `frames with the same time cause no time step of 0 s (${zero.n} steps, ${zero.zero} of 0 s)`);
  ok(!p.errs.length, 'no errors in the regression checks' + (p.errs.length ? ' ' + p.errs[0] : ''));
  await p.context().close();
}

// 4 -------------------------------------------------------------------------------------------
// Keystroke-level model operators [s]: K keystroke 0.28 (average typist), P point 1.1, B click 0.1 (press + release 0.2),
// M mental preparation 1.35 (one per step, Card/Moran/Newell rules simplified).
const KLM = { K: 0.28, P: 1.1, BB: 0.2, M: 1.35 };
async function tasks(browser) {
  const p = await fresh(browser);
  const rows = [];
  const task = async (name, ops, fn, check) => {
    await fn();
    const res = await check();
    const steps = ops.length, t = ops.reduce((s, o) => s + KLM.M + (o === 'click' ? KLM.P + KLM.BB : o === 'drag' ? 2 * KLM.P + KLM.BB : o.startsWith('type') ? KLM.K * +o.slice(4) : KLM.K), 0);
    rows.push([name, steps, t]);
    ok(!!res, `task "${name}": ${steps} actions, estimated expert time ${t.toFixed(1)} s` + (res ? ' → ' + res : ' (no result)'));
  };
  await task('pump-down and vent cycle time of the vacuum chamber', ['click', 'click', 'click'],
    async () => { await menuItem(p, 'Examples', 'Vacuum chamber'); await p.click('#c-run'); await p.waitForFunction(() => /Cycle time/.test(document.querySelector('#c-res').innerText), null, { timeout: 60000 }); },
    () => p.$eval('#c-res', e => (e.innerText.match(/Cycle time\s+(\S+.*)/) || [])[1]));
  await task('change the pump speed of the rough-pump example to 20', ['click', 'click', 'type2', 'key'],
    async () => {
      await menuItem(p, 'Examples', 'Rough pump-down');
      const e = await p.evaluate(() => { const e = vacsim.sim.elements.find(x => x.t === 'rotary'); return [(e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2]; });
      const [x, y] = await toScreen(p, ...e);
      await p.keyboard.down('Shift'); await p.mouse.click(x, y); await p.keyboard.up('Shift');
      await p.waitForSelector('#i_S');
      await p.fill('#i_S', '20'); await p.press('#i_S', 'Enter');
    },
    () => p.evaluate(() => vacsim.sim.elements.find(x => x.t === 'rotary').S === 20 && 'S = 20 l/s'));
  await task('compare three pump sizes', ['click', 'click', 'click', 'type8', 'click'],
    async () => {
      await p.click('#c-cmp');
      const id = await p.evaluate(() => vacsim.sim.elements.find(x => x.t === 'rotary').id);
      await p.selectOption('#v-el', String(id)); await p.selectOption('#v-k', 'S');
      await p.fill('#v-vals', '10 20 40'); await p.click('#v-run');
      await p.waitForFunction(() => { const b = document.querySelector('#v-run'); return b && !b.disabled && b.textContent === 'Run'; }, null, { timeout: 60000 });
    },
    async () => { const r = await p.$$eval('.vt tr', t => t.length - 1); await p.keyboard.press('Escape'); return r === 3 && '3 rows'; });
  await task('steady-state flow and temperatures of the chiller loop', ['click', 'click', 'click'],
    async () => { await menuItem(p, 'Examples', 'Chiller loop'); await p.click('#c-ss'); await p.waitForSelector('#dlg h4', { timeout: 20000 }); },
    async () => { const t = await p.$eval('#dlg', d => /l\/min/.test(d.innerText) && /°C/.test(d.innerText)); await p.keyboard.press('Escape'); return t && 'flows and temperatures listed'; });
  await task('draw a pipe between two points', ['key', 'drag'],
    async () => {
      await menuItem(p, 'File', 'New (empty)');
      await p.focus('#cv'); await p.keyboard.press('p');
      const [a, b] = await toScreen(p, 160, 160), [c, d] = await toScreen(p, 320, 160);
      await p.mouse.move(a, b); await p.mouse.down(); await p.mouse.move(c, d, { steps: 4 }); await p.mouse.up();
    },
    () => p.evaluate(() => vacsim.sim.elements.some(e => /pipe/.test(e.t)) && 'pipe placed'));
  ok(rows.every(r => r[1] <= 5), 'every core task needs at most 5 actions');
  await p.context().close();
  return rows;
}

(async () => {
  const browser = await browserType.launch();
  try {
    // PART=walk | monkey | rest runs one part, e.g. all three at the same time
    const part = process.env.PART || (process.env.ONLY_MONKEY ? 'monkey' : ''), run = x => !part || part === x;
    if (run('walk')) await walk(browser, "desktop", {});
    if (run('rest')) await regressions(browser);
    if (run('monkey')) await Promise.all((process.env.SEED ? [+process.env.SEED] : [12345, 777, 2024]).map(x => monkey(browser, x)));
    if (run('rest')) await tasks(browser);
  } catch (e) { ok(false, 'walk-through aborted: ' + (e.stack || e)); }
  await browser.close();
  console.log(`\n${n - fails}/${n} passed`);
  process.exit(fails ? 1 : 0);
})();
