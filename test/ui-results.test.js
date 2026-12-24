// Results shown in the interface against textbook formulas, units and states.
// Run: node test/ui-results.test.js   (options: see page.js)
const { ok, near } = require('./check.js');
const { engine, test, run, open, menuItem, setSpeed, importCircuit, sweep, PUMPDOWN, KV } = require('./page.js');

test('known results', async p => {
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
});

test('substance and state', async p => {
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
});

test('flow meter in a gas circuit', async p => {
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
});

test('refrigerator', async p => {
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
});

test('inputs and units', async p => {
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
  for (const [typed, want] of [['5,10,20', '5,10,20'], ['5 10', '5,10'], ['7,5; 10', '7.5,10'], ['18 m³/h, 10 l/s', '5,10']]) {
    const rows = await sweep(p, 'Pump', 'S', typed, 'cycle');
    ok(rows.slice(1).map(r => r[0]).join() === want, `variants “${typed}” are ${rows.slice(1).map(r => r[0]).join(' | ')}`);
  }
  await p.click('#c-cmp'); await p.selectOption('#v-k', 'S');
  ok(await p.inputValue('#v-vals') === '5, 7.5, 10, 15, 20', 'variants: half to twice the present value are proposed (' + await p.inputValue('#v-vals') + ')');
  await p.fill('#v-vals', '5, x, 20'); await p.click('#v-run');
  ok(await p.isVisible('#v-err'), 'variants: a value that is not understood is reported, not left out');
  await p.keyboard.press('Escape');

  // units typed into a field
  await p.evaluate(() => vacsim.select(vacsim.sim.elements.find(e => e.name === 'Atmosphere'))); await p.waitForTimeout(200);
  const P = () => p.evaluate(() => vacsim.sim.elements.find(e => e.name === 'Atmosphere').p);
  const type = async t => { await p.fill('#i_p', t); await p.press('#i_p', 'Enter'); await p.waitForTimeout(100); };
  for (const [typed, want] of [['7 bar', 7000], ['700 kPa', 7000], ['900 mbar', 900], ['6 bar(g)', 7013], ['7,5', 7.5], ['2·10^3', 2000], ['2e3', 2000]]) {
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
});

test('use a variant, settling time', async p => {
  await importCircuit(p, PUMPDOWN);
  await p.click('#c-cmp'); await p.selectOption('#v-el', { label: 'Pump' }); await p.selectOption('#v-k', 'S'); await p.fill('#v-vals', '5, 20'); await p.click('#v-run');
  await p.click('[data-use="1"]'); await p.waitForTimeout(150);
  ok(await p.evaluate(() => vacsim.sim.elements.find(e => e.name === 'Pump').S) === 20 && /20/.test(await p.textContent('#toast')), 'Use takes a variant over and says so: ' + await p.textContent('#toast'));
  if (await p.$eval('#dlg', d => d.open)) await p.keyboard.press('Escape');
  await p.click('#c-ss'); await p.waitForSelector('#dlg h4');
  ok(/settles after about|Not settled after/.test(await p.textContent('#dlg')), 'the steady state says when it is reached');
});

run();
