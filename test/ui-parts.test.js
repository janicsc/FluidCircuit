// Search, hints and readings of the parts, pump curves from datasheets.
// Run: node test/ui-parts.test.js   (options: see page.js)
const { ok } = require('./check.js');
const { test, run, open, menuItem } = require('./page.js');

test('parts, search and hints', async p => {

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
});

test('pump curves', async p => {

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
});

run();
