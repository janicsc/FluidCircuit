// Regions, panels, tour, colours and contrast.
// Run: node test/ui-layout.test.js   (options: see page.js)
const { ok } = require('./check.js');
const { test, run, menuItem } = require('./page.js');

test('tour on the first visit', async p => {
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
}, {}, true);

test('panels: hide, resize, fold in narrow windows', async p => {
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
});

test('reduced motion', async p => {
  ok(await p.evaluate(() => !vacsim.opts.dots), 'reduced motion turns the moving flow dots off');
}, { reducedMotion: 'reduce' });

// Contrast of all visible text (WCAG 1.4.3 AA) as gas, as liquid and in dialogs
for (const colorScheme of ['light', 'dark']) test(`colours and contrast, ${colorScheme}`, async p => {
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
}, { colorScheme });

test('symbols, colour scale and messages', async p => {
  ok(await p.evaluate(() => document.fonts.load('600 20px Oxanium').then(f => f.length === 1)) && await p.locator('link[rel=icon]').count() === 1, 'the title font loads and the page has a tab icon');
  // the longest state text is that of a boiling substance
  await menuItem(p, 'Examples', 'Refrigerator'); await p.waitForFunction(() => /vapour/.test(document.getElementById('state').textContent));
  const cut = [];
  for (const width of [1440, 1436, 1435, 1331, 1330, 1241, 1240, 1100]) {
    await p.setViewportSize({ width, height: 900 });
    const over = await p.evaluate(() => Math.round(document.getElementById('run').getBoundingClientRect().right - innerWidth));
    if (over > 0) cut.push(width + ' px: ' + over + ' px');
  }
  ok(!cut.length, 'the top bar fits from 1100 px window width ' + cut.join(', '));
  await p.setViewportSize({ width: 1400, height: 900 });
  await menuItem(p, 'Examples', 'Vacuum chamber'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => {
    const t = [...document.querySelectorAll('#legend .ticks span')], y = e => e.getBoundingClientRect().top;
    return t[0].textContent === '10³' && y(t[0]) < y(t[4]) && /^linear-gradient\(rgb\(2\d\d, \d\d, \d\d\)/.test(getComputedStyle(document.querySelector('#legend .bar')).backgroundImage);
  }), 'the colour scale has the highest pressure on top, in red as in the circuit');
  ok(await p.evaluate(() => { const i = document.querySelector('#legend .ptr i'), b = document.querySelector('#legend .bar').getBoundingClientRect(); if (!i) return false; const r = i.getBoundingClientRect(); return Math.abs(r.top + r.height / 2 - b.top) < b.height && r.right <= b.left + 1; }), 'a pointer on the scale shows the present value of a scope curve');
  const noSym = await p.$$eval('#tools button[data-id]', async bs => {
    const bad = [];
    for (const b of bs) {
      if (b.dataset.id === 'select' || b.dataset.id === 'lib') continue;
      const m = /^url\("?(data:image\/png[^")]+)/.exec(b.querySelector('.sym').style.maskImage), im = new Image();
      let n = 0;
      if (m) { im.src = m[1]; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); n = g.getImageData(0, 0, c.width, c.height).data.filter((v, k) => k % 4 === 3 && v > 100).length; }
      if (n < 100) bad.push(`${b.dataset.id}: ${m ? n + ' px' : 'no image'}`);
    }
    return bad;
  });
  ok(!noSym.length, 'every part in the palette shows its schematic symbol' + (noSym.length ? ' – ' + noSym.join(', ') : ''));
  // WCAG 2.2.1: a message with Undo stays while the pointer is on it
  await menuItem(p, 'File', 'New (empty)'); await p.waitForTimeout(100);
  const tb = await p.$eval('#toast', t => { const r = t.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await p.mouse.move(tb[0], tb[1]);
  await p.waitForTimeout(9500);
  ok(await p.$eval('#toast', t => t.classList.contains('show')), 'the Undo message stays while the pointer rests on it');
  await p.mouse.move(5, 300); await p.waitForTimeout(2000);
  ok(await p.$eval('#toast', t => !t.classList.contains('show')), '… and disappears once the pointer leaves it');
});

run();
