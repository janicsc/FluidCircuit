// Nothing gets lost: reload, projects, tabs, old and damaged data, faults of the program.
// Run: node test/ui-saving.test.js   (options: see page.js)
const { ok } = require('./check.js');
const { URL, test, run, open, menuItem, setSpeed, importCircuit, PUMPDOWN, KV } = require('./page.js');

test('restored after a reload', async p => {
  await menuItem(p, 'Examples', 'Chiller loop');
  await p.selectOption('#sub', 'eg30'); await p.fill('#tamb', '25'); await p.press('#tamb', 'Tab');
  const l = await p.evaluate(() => vacsim.sim.elements.length);
  await p.waitForTimeout(2500); // autosave
  await p.reload(); await p.waitForTimeout(800);
  ok(await p.evaluate(n => vacsim.sim.elements.length === n && vacsim.sim.sub === 'eg30' && vacsim.sim.Tamb === 25 && vacsim.sim.domain === 'liquid', l), 'reload restores the circuit with its substance and temperature');
});

test('circuits of the version with two modes', async p => {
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
});

test('projects and the reference run', async p => {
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
});

// the page saves on leaving, so the old entries are put in place before the page starts
test('circuit and parts of the first version', async p => {
  await p.addInitScript(([v]) => { sessionStorage.clear(); localStorage.clear(); localStorage.setItem('vacsim.tour', '1'); localStorage.setItem('vacsim.v1', v); localStorage.setItem('vacsim.parts', JSON.stringify([{ id: 'my1', dom: 'gas', t: 'pipe', name: 'Old hose', p: { d: 4 } }])); }, [JSON.stringify({ speed: 1, ...PUMPDOWN })]);
  await p.reload(); await p.waitForTimeout(400);
  const names = await p.evaluate(() => vacsim.sim.elements.map(e => e.name).filter(Boolean).join());
  ok(names === 'Chamber,CDG,Pump,Atmosphere', `the circuit is restored (${names})`);
  await menuItem(p, 'Draw', 'Parts library');
  ok(/Old hose/.test(await p.textContent('#dlg')), 'own parts are still listed');
});

test('text and cycle of an example', async p => {
  await menuItem(p, 'Examples', 'Refrigerator'); await p.waitForTimeout(200);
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
  const q = await open(), saved = async change => {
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
    return r;
  };
  const left = {}; for (const c of ['none', 'empty', 'notes', 'name', 'value', 'time', 'step']) left[c] = await saved(c);
  ok(left.none === 'false,0' && left.empty === 'false,0', 'a saved own circuit loses the left-over text and steps of an example (' + left.none + ' / ' + left.empty + ')');
  ok(left.notes === 'true,0' && left.name === 'false,5' && left.value === 'false,5' && left.time === 'false,5' && left.step === 'false,6', 'text and steps that the user changed stay (' + JSON.stringify(left) + ')');
  // own text and steps also stay when every part is deleted
  await importCircuit(p, Object.assign({ notes: 'My own text' }, PUMPDOWN));
  await p.focus('#cv'); await p.keyboard.press('Control+a'); await p.keyboard.press('Delete');
  ok(await p.evaluate(() => vacsim.sim.elements.length) === 0 && await doc() === 'true,1', 'deleting all parts keeps own text and steps (' + await doc() + ')');
  await q.context().close();
});

test('several tabs, undo, a failed report', async p => {
  const q = await p.context().newPage(); await q.goto(URL); await q.waitForTimeout(400);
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
});

test('faults inside the program', async p => {
  const time = () => p.evaluate(() => vacsim.sim.t), msg = () => p.textContent('#toast');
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
  p.errs.length = 0;
});

test('files from other people', async p => {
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
});

run();
