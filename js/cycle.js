/* Cycle of switching steps: running it and the dialog to edit it. The run itself is CycleRun in src/core/sequence.ts.
 * app: what the files of the interface share, see js/app.js */
VAC.cycle = function (app) {
  'use strict';
  const { TYPES, fmtNum, fmtTime } = VAC;
  const {
    $, esc, sim, gaugeUnit, shownUnit, scaleOf, shown, unshown, elName, labelOf, stateNow, record, VIEW, scope, traceOf, fmtUnit, clearScope,
    sampleScope, dlg, parseNum, toast, setRunning,
  } = app;

  // ---- Cycle sequencer (UI) -------------------------------------------------------------------
  let crun = null, cyclePause = false; // paused by the end of a cycle, not by the user
  const resume = () => { if (cyclePause) setRunning(true); };
  const dropCycle = () => { crun = null; resume(); };
  const sensorUnit = e => { const s = VAC.sensorOf(e, sim); return s ? s.unit : ''; };
  // target of a cycle step in the unit its sensor has now
  const stepTarget = (u, e) => { const v = VAC.targetOf(u, sensorUnit(e)); return typeof v === 'number' ? +v.toPrecision(10) : v; };
  const elLabel = e => {
    const T = TYPES[e.t], l = !e.name && T.label ? labelOf(e).replace(/^(open|closed)( · | )/, '') : '', lb = l === 'atm' || l === elName(e) ? '' : l;
    const base = elName(e) + (lb ? ' ' + lb : '');
    return base + (sim.elements.filter(x => x !== e && x.t === e.t && (x.name || '') === (e.name || '') && (!lb || labelOf(x) === lb)).length ? ' #' + e.id : '');
  };
  // why a step of a cycle was stopped, with the value its sensor had then
  const failText = r => r.fail + (r.at ? ` (${fmtUnit(r.at.v, r.at.unit)} at the end)` : '');
  const fmtDur = s => (s < 120 ? s.toFixed(s < 10 ? 2 : 1) + ' s' : fmtTime(s));
  // valves open and close, valves with a coil and pumps are switched on and off
  const swWord = (e, on) => (e && VAC.isValve(e) ? (on ? 'open' : 'closed') : on ? 'on' : 'off');
  function startCycle() {
    if (!sim.cycle || !sim.cycle.steps || !sim.cycle.steps.length) { openCycle(); return; }
    record(); clearScope();
    crun = new VAC.CycleRun(sim, sim.cycle);
    crun.reset(); crun.start(); crun.ends = []; app.recorded = stateNow(); sampleScope(true);
    setRunning(true); renderCycle();
  }
  // values of the scope at the end of a step, e.g. the pressures before and after the waiting time of a leak test
  const scopeNow = () => scope.traces.map(t => [sim.elements.find(x => x.id === t.id), t]).filter(([e]) => e).map(([e, t]) => [elName(e), fmtUnit(traceOf(e)[1], t.unit || 'mbar')]);
  function tickCycle() { crun.tick(); sampleScope(); if (crun.res.length > crun.ends.length) { crun.ends.push(scopeNow()); app.recorded = stateNow(); } } // what the cycle switched is no undo step
  // the clock stops at the end of the cycle, so that its curves fill the scope
  function cycleEnd() {
    crun.shown = true; sampleScope(true); setRunning(false); cyclePause = true; renderCycle();
    toast(crun.failed ? 'The cycle has stopped, the simulation is paused' : 'Cycle finished, the simulation is paused', ['Go on', () => setRunning(true)]);
  }
  function stopCycle() { crun = null; renderCycle(); }
  function renderCycle() {
    const box = $('#c-res'), btn = $('#c-run');
    const steps = (sim.cycle && sim.cycle.steps) || [];
    btn.textContent = crun && !crun.done ? 'Stop cycle' : 'Run cycle';
    if (!steps.length) { box.innerHTML = '<p class="d">No cycle defined. “Edit cycle…” lets you script valve/pump switching and wait conditions; the step times are measured.</p>'; return; }
    let cum = 0;
    const rows = steps.map((st, i) => {
      const r = crun && crun.res[i];
      let v = '';
      if (r) { cum += r.dur; v = (r.fail ? '⚠ ' + failText(r) + ', ' : '') + fmtDur(r.dur); }
      else if (crun && !crun.done && crun.i === i) v = '… ' + fmtDur(sim.t - crun.tStart);
      return `<tr class="${crun && crun.i === i && !crun.done ? 'cur' : ''}"><td>${i + 1}. ${esc(st.name || 'Step')}</td><td>${v}</td></tr>` + (r && crun.ends[i] && crun.ends[i].length ? `<tr class="at"><td colspan="2">${crun.ends[i].map(([n, x]) => `${esc(n)} ${esc(x)}`).join(' · ')}</td></tr>` : '');
    });
    const tot = crun && crun.res.length ? `<tr class="tot"><td>${crun.done ? (crun.failed ? 'Stopped' : 'Cycle time') : 'So far'}</td><td>${fmtDur(cum)}</td></tr>${airUsed(crun) ? `<tr class="at"><td colspan="2">${esc(airUsed(crun))}</td></tr>` : ''}` : '';
    box.innerHTML = `<table>${rows.join('')}${tot}</table>`;
  }
  // compressed air that a cycle takes from its supplies, and what a compressor has to deliver if it repeats without a pause
  const airUsed = r => (gaugeUnit() && r.used > 1e-3 && r.total > 0 && !r.failed && r.done !== false ? `${sim.sub === 'air' ? 'Air' : 'Gas'} used: ${fmtNum(r.used)} standard litres; ${fmtNum(r.used / r.total * 60)} sl/min if repeated without a pause` : '');
  function openCycle() {
    const cyc = JSON.parse(JSON.stringify(sim.cycle || { steps: [] }));
    const sw = sim.elements.filter(VAC.switchable), inUse = new Set(((sim.cycle || {}).steps || []).map(st => st.until && st.until.id)),
      // a supply has a constant value: nothing to wait for. Cylinders first, then meters, then chambers
      rank = e => VIEW[e.t].rank ?? 2,
      sens = sim.elements.filter(e => VAC.sensorOf(e, sim) && (e.t !== 'source' || inUse.has(e.id))).sort((a, b) => rank(a) - rank(b));
    // useful start for a condition: end of the stroke, 1 mbar when evacuating, otherwise the present value
    const start = (u, e) => {
      u.id = e.id; u.unit = sensorUnit(e);
      const v = VAC.sensorOf(e, sim).get(sim);
      if (VIEW[e.t].goal) Object.assign(u, VIEW[e.t].goal(e, v));
      else if (u.unit === 'mbar' && shownUnit('mbar') === 'mbar') { u.op = '<'; u.v = 1; }
      else { u.op = u.op || '>'; u.v = v == null ? 1 : unshown(+scaleOf(u.unit)(v).toPrecision(3), u.unit); }
    };
    for (const st of cyc.steps) { const u = st.until, e = u && u.kind === 'value' && sens.find(x => x.id === u.id); if (e) { u.v = stepTarget(u, e); u.unit = sensorUnit(e); } }
    const opt = (list, sel) => list.map(e => `<option value="${esc(e.id)}" ${e.id === sel ? 'selected' : ''}>${esc(elLabel(e))}</option>`).join('');
    dlg.className = 'wide';
    const draw = () => {
      const body = cyc.steps.map((st, i) => {
        const u = st.until || (st.until = { kind: 'time', s: 1 });
        const se = sens.find(e => e.id === u.id);
        return `<div class="step" data-i="${i}">
          <div class="sh"><b>${i + 1}</b><input type="text" class="s-name" value="${esc(st.name || '')}" placeholder="Step name" aria-label="Step ${i + 1} name">
            <button type="button" data-a="up" title="Move up" aria-label="Move up">↑</button><button type="button" data-a="down" title="Move down" aria-label="Move down">↓</button><button type="button" data-a="del" title="Delete step" aria-label="Delete step">×</button></div>
          ${(st.set || []).map((a, j) => `<div class="set" data-j="${j}">Switch <select class="a-el">${opt(sw, a.id)}</select><select class="a-on" aria-label="Position"><option value="1" ${a.on ? 'selected' : ''}>${swWord(sw.find(e => e.id === a.id), true)}</option><option value="0" ${a.on ? '' : 'selected'}>${swWord(sw.find(e => e.id === a.id), false)}</option></select><button type="button" data-a="rmset" aria-label="Remove">×</button></div>`).join('')}
          ${sw.length ? '<button type="button" data-a="addset" class="sm">+ switch a valve / pump</button>' : ''}
          <div class="until">then wait until
            <select class="u-kind"><option value="time" ${u.kind === 'time' ? 'selected' : ''}>time has passed</option>${sens.length ? `<option value="value" ${u.kind === 'value' ? 'selected' : ''}>a sensor reaches</option>` : ''}</select>
            ${u.kind === 'time' ? `<input type="text" inputmode="decimal" class="u-s" value="${esc(u.s ?? 1)}" aria-label="Seconds"> s`
              : `<select class="u-el">${opt(sens, u.id)}</select><select class="u-op"><option value="<" ${u.op === '<' ? 'selected' : ''}>≤ (falls to)</option><option value=">" ${u.op === '>' ? 'selected' : ''}>≥ (rises to)</option></select><input type="text" inputmode="decimal" class="u-v" value="${esc(shown(u.v, se && sensorUnit(se)) ?? '')}" aria-label="Value"> ${esc(se ? shownUnit(sensorUnit(se)) : '')}`}
            </div>${u.kind === 'time' ? '' : `<div class="until">give up after <input type="text" inputmode="decimal" class="u-max" value="${esc(st.max || 600)}" aria-label="Timeout seconds"> s</div>`}</div>`;
      }).join('');
      dlg.innerHTML = `<form method="dialog"><h3>Cycle</h3><p class="desc">Each step switches valves/pumps, then waits for a time or for a sensor (pressure, temperature, flow, cylinder position) to reach a value. “Run cycle” resets the circuit, puts these valves/pumps in their position before the first step and measures every step – also used by “Compare variants”.</p>
        <div class="steps">${body || '<p class="desc">No steps yet.</p>'}</div>
        <button type="button" data-a="add">+ Add step</button>
        <menu><button type="button" data-a="cancel">Cancel</button><button type="button" data-a="save" class="primary">Save</button></menu></form>`;
    };
    draw();
    const num = (t, unit) => { const v = parseNum(t.value, unit), ok = v != null && (v > 0 || !t.classList.contains('u-max')); t.setAttribute('aria-invalid', ok ? 'false' : 'true'); return ok ? v : null; };
    dlg.oninput = dlg.onchange = ev => {
      const t = ev.target, stEl = t.closest('.step'); if (!stEl) return;
      const st = cyc.steps[+stEl.dataset.i], u = st.until;
      const a = t.closest('.set') ? st.set[+t.closest('.set').dataset.j] : null;
      if (t.classList.contains('s-name')) st.name = t.value;
      else if (t.classList.contains('a-el')) { a.id = +t.value; if (ev.type === 'change') draw(); }
      else if (t.classList.contains('a-on')) a.on = t.value === '1';
      else if (t.classList.contains('u-s')) u.s = Math.max(0, num(t, 's') ?? u.s);
      else if (t.classList.contains('u-v')) { const su = sensorUnit(sens.find(e => e.id === u.id)), v = num(t, shownUnit(su)); if (v != null) u.v = unshown(v, su); }
      else if (t.classList.contains('u-max')) st.max = num(t, 's') ?? st.max;
      else if (t.classList.contains('u-op')) u.op = t.value;
      else if (ev.type === 'change' && t.classList.contains('u-el')) { const was = u.unit, e = sens.find(e => e.id === +t.value); if (sensorUnit(e) !== was || VIEW[e.t].goal) start(u, e); else u.id = e.id; draw(); }
      else if (ev.type === 'change' && t.classList.contains('u-kind')) {
        u.kind = t.value;
        if (u.kind === 'value' && !sens.some(e => e.id === u.id)) start(u, sens[0]);
        if (u.kind === 'time' && u.s == null) u.s = 1;
        draw();
      }
    };
    dlg.onclick = ev => {
      const b = ev.target.closest('[data-a]'); if (!b) return;
      const stEl = b.closest('.step'), i = stEl ? +stEl.dataset.i : -1, st = cyc.steps[i];
      switch (b.dataset.a) {
        case 'add': cyc.steps.push({ name: 'Step ' + (cyc.steps.length + 1), set: [], until: { kind: 'time', s: 1 }, max: 600 }); break;
        case 'del': cyc.steps.splice(i, 1); break;
        case 'up': if (i > 0) cyc.steps.splice(i - 1, 0, ...cyc.steps.splice(i, 1)); break;
        case 'down': if (i < cyc.steps.length - 1) cyc.steps.splice(i + 1, 0, ...cyc.steps.splice(i, 1)); break;
        case 'addset': (st.set || (st.set = [])).push({ id: sw[0].id, on: true }); break;
        case 'rmset': st.set.splice(+b.closest('.set').dataset.j, 1); break;
        case 'cancel': dlg.close(); return;
        case 'save': { const bad = dlg.querySelector('[aria-invalid=true]'); if (bad) { bad.focus(); return; } }
          sim.cycle = cyc; crun = null; app.dirty = true; dlg.close(); renderCycle(); return;
        default: return;
      }
      draw();
    };
    dlg.showModal();
  }
  $('#c-run').addEventListener('click', () => (crun && !crun.done ? stopCycle() : startCycle()));
  $('#c-edit').addEventListener('click', () => openCycle());
  $('#c-cmp').addEventListener('click', () => app.openSweep());
  $('#c-ss').addEventListener('click', () => app.openSteady());
  $('#c-ph').addEventListener('click', () => app.openPh());

  return {
    get crun() { return crun; }, get cyclePause() { return cyclePause; }, set cyclePause(v) { cyclePause = v; }, resume, dropCycle, sensorUnit,
    stepTarget, elLabel, failText, fmtDur, swWord, tickCycle, cycleEnd, renderCycle, airUsed,
  };
};
