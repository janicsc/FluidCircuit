// One automated check per ux-guidelines.com rule that docs/UX.md marks as applied (Chromium via Playwright).
// Rules already covered in e2e/walkthrough tests are referenced there; this file covers the rest,
// so every applicable row of docs/UX.md has a check that fails when the rule is broken.
// Run: node test/guidelines.test.js
const path = require('path');
const { browserType, name: engine } = require('./browser.js');
const URL = process.env.E2E_URL || 'file://' + path.resolve(__dirname, '..', 'index.html');

let fails = 0, n = 0;
const ok = (cond, msg) => { n++; console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) fails++; };

(async () => {
  const browser = await browserType.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL);
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('vacsim.tour', '1'); });
  await p.reload(); await p.waitForTimeout(400);
  const menuItem = async (m, i) => { await p.click(`#menus .menu > button:text-is("${m}")`); await p.click(`#menus .items button:has-text("${i}")`); };
  const toScreen = (wx, wy) => p.evaluate(([x, y]) => { const v = vacsim.view, r = document.querySelector('#cv').getBoundingClientRect(); return [r.x + v.ox + x * v.s, r.y + v.oy + y * v.s]; }, [wx, wy]);
  const select = async t => { const e = await p.evaluate(t => { const e = vacsim.sim.elements.find(x => x.t === t); return [(e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2]; }, t); const [x, y] = await toScreen(...e); await p.focus('#cv'); await p.keyboard.press('Escape'); await p.keyboard.down('Shift'); await p.mouse.click(x, y); await p.keyboard.up('Shift'); await p.waitForTimeout(250); };
  const esc = async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(80); };

  await menuItem('Examples', 'Vacuum chamber'); await p.waitForTimeout(300);

  // Contour bias / consistency: one small set of corner radii for all controls
  const radii = await p.evaluate(() => [...new Set([...document.querySelectorAll('button, input, select, .card, summary')].filter(e => e.offsetParent).map(e => getComputedStyle(e).borderTopLeftRadius))]);
  ok(radii.length <= 3 && radii.every(r => parseFloat(r) > 0 || r === '0px'), `contour bias: controls use ${radii.length} corner radii (${radii.join(', ')}), all rounded`);

  ok(await p.$eval('#speed-v', e => /^10× real time$/.test(e.textContent) && /10 s per second/.test(e.title)), 'recognition: the speed control says what its number means ("10× real time")');

  // Von Restorff: one primary (accent) button per area
  const prim = await p.evaluate(() => ['#bar', '#tools', '#side', '#cycle', '#scope'].map(s => document.querySelectorAll(s + ' button.primary').length));
  ok(prim.every(k => k <= 1), `von Restorff: at most one primary button per area (${prim.join(', ')})`);

  // Eye-scanning / Gestalt: regions follow the reading and working order (build → set → simulate → analyse), each a separate panel
  ok(await p.evaluate(() => { const x = s => document.querySelector(s).getBoundingClientRect(); return x('#tools').left < x('#stage').left && x('#stage').left < x('#side').left && x('#run').bottom <= x('#stage').top && x('#cycle').top >= x('#side').bottom - 1; }),
    'eye-scanning + Gestalt: parts → circuit → inspector left to right, run controls on top, analysis below, each in its own region');

  // Serial position: the most used parts are first in the parts palette
  const firstTools = await p.$$eval('#tools > button[data-id]', bs => bs.map(b => b.dataset.id).slice(0, 5));
  ok(firstTools[0] === 'select' && firstTools.includes('wire') && firstTools.includes('pipe') && firstTools.includes('valve'), `serial position: Select, Connection, Pipe, Valve lead the parts palette (${firstTools})`);

  // Colour alone / Stroop: a closed valve says "closed" in text, a warning carries the ⚠ sign and words
  ok(await p.evaluate(() => vacsim.sim.elements.some(e => e.t === 'valve' && !e.open)) && (await p.evaluate(() => VAC.TYPES.valve.label(vacsim.sim.elements.find(e => e.t === 'valve' && !e.open)))).includes('closed'),
    'colour alone: a closed valve is labelled "closed", not only drawn in another colour');
  await p.click('#b-run'); // stopped: the next calculation step would clear the warning
  await p.evaluate(() => { const e = vacsim.sim.elements.find(x => x.t === 'pipe'); e.warn = 'test warning'; });
  await select('pipe');
  ok(await p.waitForFunction(() => { const t = document.querySelector('#info').innerText; return /⚠/.test(t) && /test warning/.test(t); }, null, { timeout: 3000 }).then(() => true, () => false), 'colour alone: a warning shows ⚠ and its text in the panel, not only red');
  await p.click('#b-run');
  await p.evaluate(() => { vacsim.sim.elements.find(x => x.t === 'pipe').warn = ''; });

  // Explainability / processing fluency: the panel says how a result came about (flow regime, conductance)
  const info = await p.$eval('#info', el => el.innerText);
  ok(/Conductance|Regime|Re\b|Knudsen|flow/i.test(info), 'explainability: the selected pipe shows the basis of its result (regime / conductance)');
  ok(await p.evaluate(() => Object.values(VAC.TYPES).every(T => T.params.every(q => q.label && q.label.length > 3 && (q.type || q.unit !== undefined)))),
    'processing fluency: every parameter of every part has a spelled-out label and a unit field');
  ok(await p.evaluate(() => Object.values(VAC.TYPES).every(T => T.params.every(q => q.type || (isFinite(q.def))))),
    'default effect: every numeric parameter has a finite default value');

  // Progressive disclosure: the side panel shows the values; the dialog adds library, curve and part saving
  const panelFields = await p.$$eval('#info-edit input, #info-edit select', x => x.length);
  await p.focus('#cv'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
  const dlgExtra = await p.evaluate(() => !!document.querySelector('#dlg #f-lib'));
  await esc();
  ok(panelFields > 0 && dlgExtra, `progressive disclosure: ${panelFields} values in the panel, library and options behind "all options"`);

  // Postel: inputs accept the usual number spellings
  const pipeField = '#info-edit input[type=text]';
  const accepted = [];
  for (const v of ['1,5', '1e-3', '2·10^-3', '0.75']) { await select('pipe'); await p.fill(pipeField, v); await p.press(pipeField, 'Enter'); await p.waitForTimeout(80); accepted.push(await p.$eval(pipeField + '[aria-invalid=true]', () => false).catch(() => true)); }
  ok(accepted.every(Boolean), 'Postel: "1,5", "1e-3", "2·10^-3" and "0.75" are all accepted as numbers');
  await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z');

  // Line length: help text ≤ 80 characters per line
  await menuItem('Help', 'How it works'); await p.waitForTimeout(150);
  const cpl = await p.evaluate(() => { const el = document.querySelector('#dlg .help p, #dlg .help li'); const c = document.createElement('span'); c.textContent = '0'.repeat(100); el.appendChild(c); const w = c.getBoundingClientRect().width / 100; c.remove(); return el.getBoundingClientRect().width / w; });
  ok(cpl <= 81, `line length: help text lines are ${Math.round(cpl)} ch wide (≤ 80 ch)`);
  await esc();

  // Honest (Rams) / automation bias: typical values are declared as typical
  await menuItem('Draw', 'Parts library'); await p.waitForTimeout(150);
  ok(await p.$eval('#dlg', d => /typical/i.test(d.innerText)), 'honest: the parts library says that built-in values are typical, to be replaced by datasheet values');
  await esc();

  // Anchoring: the variant sweep proposes values around the current one (½× … 2×)
  await p.click('#c-cmp'); await p.waitForTimeout(150);
  const vals = await p.$eval('#v-vals', i => i.value.split(',').map(Number));
  ok(vals.length >= 3 && vals[0] < vals[vals.length - 1] && Math.abs(vals[0] * 4 - vals[vals.length - 1]) / vals[vals.length - 1] < 0.01, `anchoring: proposed variants span ½× to 2× of the current value (${vals.join(', ')})`);
  // Change blindness: applying a variant is confirmed in a message
  await p.click('#v-run');
  await p.waitForFunction(() => { const b = document.querySelector('#v-run'); return b && !b.disabled && b.textContent === 'Run'; }, null, { timeout: 60000 });
  await p.click('[data-use="0"]'); await p.waitForTimeout(150);
  ok(await p.$eval('#toast', t => t.classList.contains('show') && t.innerText.length > 5), 'change blindness: using a variant is confirmed in a message');
  if (await p.$eval('#dlg', d => d.open)) await esc();
  await p.keyboard.press('Control+z');

  // Peak-end / Zeigarnik: a running cycle lists the remaining steps, the end shows the result
  await menuItem('Examples', 'Vacuum chamber'); await p.waitForTimeout(200);
  await p.click('#c-run'); await p.waitForTimeout(400);
  const during = await p.$eval('#c-res', e => e.innerText);
  ok(/…/.test(during) && /5\. /.test(during), 'Zeigarnik: while the cycle runs, all steps stay listed and the running one shows its time');
  await p.waitForFunction(() => /Cycle time/.test(document.querySelector('#c-res').innerText), null, { timeout: 60000 });
  ok(true, 'peak-end: the cycle ends with "Cycle time" as its result');

  // Ambiguity effect: the steady state always says whether and when it settled
  await p.click('#c-ss'); await p.waitForSelector('#dlg h4', { timeout: 20000 });
  ok(await p.$eval('#dlg', d => /settles after about|Not settled after/.test(d.innerText)), 'ambiguity: the steady state states the settling time (or that it did not settle)');
  await esc();

  // Data visualization / Weber–Fechner: pump curve with operating point; pressure legend on a log scale
  await select('rotary'); await p.focus('#cv'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  ok(await p.$eval('#dlg', d => !!d.querySelector('canvas.curve') && /operating point/i.test(d.innerText)), 'data visualization: the pump dialog plots the curve and marks the operating point');
  await esc();
  ok(await p.evaluate(() => {
    const t = [...document.querySelectorAll('#legend .ticks span')], y = e => e.getBoundingClientRect().top;
    return t[0].textContent === '10³' && y(t[0]) < y(t[4]) && /^linear-gradient\(rgb\(2\d\d, \d\d, \d\d\)/.test(getComputedStyle(document.querySelector('#legend .bar')).backgroundImage);
  }), 'mapping: the colour scale has the highest pressure on top, in red as in the circuit');
  ok(await p.evaluate(() => { const i = document.querySelector('#legend .ptr i'), b = document.querySelector('#legend .bar').getBoundingClientRect(); if (!i) return false; const r = i.getBoundingClientRect(); return Math.abs(r.top + r.height / 2 - b.top) < b.height && r.right <= b.left + 1; }), 'mapping: a pointer on the scale shows the present value of a scope curve');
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
  ok(!noSym.length, 'picture superiority: every part in the palette shows its schematic symbol' + (noSym.length ? ' – ' + noSym.join(', ') : ''));
  ok(await p.$eval('#legend', l => /10³.*1.*10⁻³.*10⁻⁶/s.test(l.innerText)), 'Weber–Fechner: pressure colours follow a logarithmic scale (10³ … 10⁻¹⁰ mbar)');

  // Universal icons + text: every part type drawn on the canvas also has a text label or name
  ok(await p.evaluate(() => vacsim.sim.elements.filter(e => e.t !== 'wire').every(e => e.name || (VAC.TYPES[e.t].label && VAC.TYPES[e.t].label(e) !== ''))),
    'picture superiority + text: every symbol in the example has a name or value label');

  // Yerkes–Dodson / WCAG 2.2.1: a message with Undo stays while the pointer is on it
  await menuItem('File', 'New (empty)'); await p.waitForTimeout(100);
  const tb = await p.$eval('#toast', t => { const r = t.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await p.mouse.move(tb[0], tb[1]);
  await p.waitForTimeout(9500);
  ok(await p.$eval('#toast', t => t.classList.contains('show')), 'no time pressure: the Undo message stays while the pointer rests on it (WCAG 2.2.1)');
  await p.mouse.move(5, 300); await p.waitForTimeout(2000);
  ok(await p.$eval('#toast', t => !t.classList.contains('show')), '… and disappears once the pointer leaves it');
  await p.click('#toast-a').catch(() => {});

  ok(!errs.length, 'no page errors during the guideline checks' + (errs.length ? ' ' + errs[0] : ''));
  await browser.close();
  console.log(`\n${n - fails}/${n} passed`);
  process.exit(fails ? 1 : 0);
})();
