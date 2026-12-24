// Random clicks, drags, keys and inputs: no error, no broken value, everything restored after a reload.
// Run: node test/ui-random.test.js   (STEPS=5000 SEED=1 for a longer run with another start; other options: see page.js)
const { ok } = require('./check.js');
const { test, run, open, menuItem } = require('./page.js');
const STEPS = +process.env.STEPS || 500, SEEDS = process.env.SEED ? [+process.env.SEED] : [12345, 777, 2024];

const dlgOpen = p => p.$eval('#dlg', d => d.open);
// visible text that betrays a broken value
const badText = p => p.evaluate(() => {
  const t = document.body.innerText;
  const m = t.match(/\bNaN\b|\bundefined\b|\bnull\b|\[object|Infinity/);
  return m ? t.slice(Math.max(0, m.index - 40), m.index + 20).replace(/\s+/g, ' ') : '';
});
// Three independent runs (own page and seed): with one substance there is one circuit, which would otherwise
// grow to several hundred parts and mostly measure the solver.
async function random(p, seed) {
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const cv = await p.$eval('#cv', c => { const r = c.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  const pt = () => [cv[0] + 20 + rnd() * (cv[2] - 40), cv[1] + 20 + rnd() * (cv[3] - 40)];
  const KEYS = ['w', 'p', 'v', 'o', 'k', 'a', 'l', 'm', 'r', 'b', 't', 'f', 'c', 'i', 'g', 'n', 'x', 'Escape', 'Delete', 'Control+z', 'Control+y', 'Control+a',
    'ArrowLeft', 'ArrowRight', 'ArrowUp', 'Shift+ArrowRight', 'Enter', 'Enter', 'o'];
  const start = seed, counts = {}, issues = [];
  for (let i = 0; i < STEPS; i++) {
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
  ok(!issues.length, `seed ${start}: ${STEPS} random actions (${Object.entries(counts).map(([k, v]) => k + ' ' + v).join(', ')}; ${nEl} parts at the end) without error or broken value` + (issues.length ? ' ' + issues.slice(0, 3).join(' / ') : ''));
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
}
test('random actions', async () => {
  await Promise.all(SEEDS.map(async seed => { const p = await open(); await random(p, seed); await p.context().close(); }));
});

// Faults that random actions have found
test('found by random actions', async p => {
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
});

run();
