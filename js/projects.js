/* What is kept in the browser: the circuit on screen and the named projects.
 * app: what the files of the interface share, see js/app.js */
VAC.projectStore = function (app) {
  'use strict';
  const { TYPES, Sim } = VAC;
  const { $, esc, sim, speedStep, serialize, medium, stateNow, goBack, replaceCircuit, dropStale, scope, usedParam, dlg, toast, mediumOf, showSpeed } = app;

  // ---- Persistence -------------------------------------------------------------------------------
  const KEY = 'vacsim.v3';
  // {v: 3, speed, doc}: one circuit. Up to v2 there were two, {active, gas, liquid}; that entry is left untouched in the browser.
  // The browser keeps two copies: one for this tab, so that several tabs do not disturb each other, and the last one of all tabs for a new tab.
  const fullState = () => ({ v: 3, speed: app.speedI / 2 - 1, ...(app.ownSpeed ? {} : { exSpeed: true }), doc: { ...medium(), cycle: sim.cycle || null, notes: app.notes, elements: JSON.parse(serialize(sim.elements)), traces: scope.traces.map(t => t.id) } });
  function save() {
    try { const s = JSON.stringify(fullState()); localStorage.setItem(KEY, s); sessionStorage.setItem(KEY, s); $('#saved').textContent = '✓ Saved'; $('#saved').title = 'Saved in this browser'; }
    catch (_) { $('#saved').textContent = 'Not saved – browser storage unavailable'; }
  }
  function openState(o, project) {
    const { doc, fixed } = VAC.cleanCircuit(o.doc); // may have been saved before files were checked
    if (Number.isFinite(o.speed)) { app.speedI = speedStep(o.speed); app.ownSpeed = !o.exSpeed; showSpeed(); }
    replaceCircuit({ ...doc, ...mediumOf(doc), project });
    dropStale(); // saved before they were removed with the parts
    app.recorded = stateNow();
    if (fixed.length) toast(`${fixed.length} invalid value${fixed.length > 1 ? 's' : ''} of the saved circuit replaced or left out: ${fixed.slice(0, 3).join(', ')}${fixed.length > 3 ? ' …' : ''}`);
  }
  // Two-circuit state (v1, v2) → [the active circuit, the other one if it holds own work]
  function splitOld(o) {
    const doc = d => { const x = o[d]; return x && Array.isArray(x.elements) ? { v: 3, speed: o.speed, doc: Object.assign({}, x, { domain: d }) } : null; };
    const act = o.active === 'liquid' ? 'liquid' : 'gas', other = act === 'gas' ? 'liquid' : 'gas';
    const a = doc(act), b = doc(other);
    return [a, b && b.doc.elements.length && !isExample(b.doc) ? b : null];
  }
  // an example that was only opened, not changed (switch positions do not count)
  function isExample(d) {
    const norm = els => { const s = new Sim('air'); s.elements = JSON.parse(JSON.stringify(els)); s.rebuild(false); return s.elements; };
    const strip = e => JSON.stringify([e.t, e.x1, e.y1, e.x2, e.y2, e.name || '', ...TYPES[e.t].params.filter(p => p.type !== 'bool' && usedParam(e, p)).map(p => e[p.k])]);
    let mine; try { mine = norm(d.elements).map(strip); } catch (_) { return false; }
    return VAC_EXAMPLES.some(ex => ex.els.length === mine.length && norm(ex.els).every((e, i) => strip(e) === mine[i]));
  }

  // the circuit on screen is an unchanged example or equals a saved project (switch positions do not count)
  function isStored() {
    const key = d => JSON.stringify([d.sub, d.Tamb, d.custom || null, d.notes || '', d.cycle || { steps: [] },
      d.elements.map(e => [e.id, e.t, e.x1, e.y1, e.x2, e.y2, e.name || '', ...TYPES[e.t].params.filter(p => p.k !== TYPES[e.t].toggle).map(p => e[p.k])])]);
    const cur = fullState().doc;
    if (projects.some(x => { try { return key(x.state.doc) === key(cur); } catch (_) { return false; } })) return true;
    return isExample(cur) && VAC_EXAMPLES.some(ex => cur.notes === ex.name + ' — ' + ex.notes && cur.sub === (ex.sub || 'air') && cur.Tamb === (ex.Tamb == null ? 20 : ex.Tamb) &&
      JSON.stringify(cur.cycle) === JSON.stringify(ex.cycle ? VAC.cycleFromNames(ex.cycle, sim.elements) : { steps: [] }));
  }

  // ---- Named projects (circuit, substance, cycle, scope), kept in this browser ----------------------------
  const PROJ_KEY = 'vacsim.projects';
  let projects = [];
  // a project of the two-mode version held two circuits: the second one becomes a project of its own
  function newProject(x) {
    if (x.state.doc) return [x];
    const [a, b] = splitOld(x.state), out = [];
    if (a) out.push(Object.assign({}, x, { state: a }));
    if (b) out.push(Object.assign({}, x, { name: `${x.name} (${b.doc.domain === 'liquid' ? 'liquid' : 'gas'} circuit)`, state: b }));
    return out;
  }
  const readProjects = () => { try { return JSON.parse(localStorage.getItem(PROJ_KEY) || '[]').filter(x => x && x.name && x.state).flatMap(newProject); } catch (_) { return projects; } };
  projects = readProjects();
  let curProject = '';
  // Every change starts from the stored list, because another tab may have changed it. false: nothing could be stored, the list stays as it was
  function changeProjects(fn) {
    const l = fn(readProjects());
    try { localStorage.setItem(PROJ_KEY, JSON.stringify(l)); } catch (_) { return false; }
    projects = l; return true;
  }
  // keeps a circuit under a name that is still free; returns the name or ''
  function keepAsProject(base, state) {
    let name = base;
    const ok = changeProjects(l => { for (let i = 2; l.some(x => x.name === name); i++) name = `${base} ${i}`; return [{ name, at: Date.now(), state }, ...l]; });
    return ok ? name : '';
  }
  // quick: opened with Ctrl+S, closes after saving
  function openProjects(quick) {
    dlg.className = 'wide'; projects = readProjects();
    const draw = () => {
      const list = projects.map((x, i) => `<div class="it"><button type="button" data-open="${i}"><span>${esc(x.name)}</span><small>saved ${esc(new Date(x.at).toLocaleString())}</small></button><button type="button" class="del" data-del="${i}" aria-label="Delete ${esc(x.name)}" title="Delete">×</button></div>`).join('');
      dlg.innerHTML = `<form method="dialog"><h3>Projects</h3>
        <p class="desc">A project keeps the circuit with its substance, cycle and scope settings. Stored in this browser – use File › Save / load as text to move one to another computer.${/^Apple/.test(navigator.vendor) ? ' Safari deletes this data after 7 days of use without a visit to this page, so keep important circuits as a file, too.' : ''}</p>
        <label class="lab" for="pj-n">Save the current circuit as</label>
        <div class="pn"><input type="text" id="pj-n" value="${esc(curProject)}" placeholder="e.g. Chamber v2 – 6 mm vent line"><button type="button" id="pj-s" class="primary">Save</button></div>
        <small class="err" id="pj-e" role="alert" hidden></small>
        <div class="lib">${list ? '<h4>Saved projects</h4>' + list : '<p class="desc">No projects saved yet.</p>'}</div>
        <menu><button value="ok">Close</button></menu></form>`;
      const inp = dlg.querySelector('#pj-n'), er = dlg.querySelector('#pj-e');
      const doSave = () => {
        const name = inp.value.trim();
        if (!name) { er.textContent = 'Enter a name for the project'; er.hidden = false; inp.setAttribute('aria-invalid', 'true'); inp.focus(); return; }
        const entry = { name, at: Date.now(), state: fullState() }, put = x => l => (l.some(y => y.name === name) ? l.map(y => (y.name === name ? x : y)) : [x, ...l]);
        const old = readProjects().find(x => x.name === name);
        if (!changeProjects(put(entry))) { er.textContent = 'Could not save – browser storage is full or blocked'; er.hidden = false; return; }
        curProject = name; if (quick) dlg.close(); else draw(); 
        if (!old) { toast(`Project “${name}” saved`); return; }
        toast(`Project “${name}” replaced`, ['Undo', () => { changeProjects(put(old)); if (dlg.open && dlg.querySelector('#pj-n')) draw(); }]);
      };
      dlg.querySelector('#pj-s').onclick = doSave;
      inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); doSave(); } });
      dlg.querySelectorAll('[data-open]').forEach(b => { b.onclick = () => {
        const x = projects[+b.dataset.open];
        dlg.close(); openState(JSON.parse(JSON.stringify(x.state)), x.name);
        toast(`Opened “${x.name}”`, ['Undo', goBack()]);
      }; });
      dlg.querySelectorAll('[data-del]').forEach(b => { b.onclick = () => {
        const i = +b.dataset.del, gone = projects[i];
        changeProjects(l => l.filter(x => x.name !== gone.name)); draw();
        toast(`Deleted “${gone.name}”`, ['Undo', () => { changeProjects(l => l.toSpliced(i, 0, gone)); if (dlg.open && dlg.querySelector('#pj-n')) draw(); }]);
      }; });
    };
    draw();
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('#pj-n').focus();
    if (quick) dlg.querySelector('#pj-n').select();
  }

  function restoreSaved() {
    let o = null;
    try {
      const get = k => JSON.parse(localStorage.getItem(k) || 'null');
      o = JSON.parse(sessionStorage.getItem(KEY) || 'null') || get(KEY);
      if (!o) { // first start after the two modes were merged
        const v2 = get('vacsim.v2'), v1 = get('vacsim.v1');
        const [a, b] = splitOld(v2 || (v1 ? { active: 'gas', speed: v1.speed, gas: v1 } : {}));
        if (!a) return false;
        o = a;
        if (b) {
          const name = `My ${b.doc.domain === 'liquid' ? 'liquid cooling' : 'vacuum / gas'} circuit`;
          if (!projects.some(x => x.name === name)) keepAsProject(name, b);
          setTimeout(() => toast(`There is one circuit now instead of two modes. Your other circuit is kept as project “${name}”`, ['Projects…', () => openProjects()]), 700);
        }
        openState(o);
        return true;
      }
      openState(o);
      app.dirty = false; // only opened: the circuit of another tab stays the last one
      return true;
    } catch (err) { // the example that is shown instead will be saved in its place, so it is kept as a project
      console.error(String(err), err);
      sim.elements = [];
      if (!o || !o.doc) return false;
      const name = keepAsProject(`Circuit that could not be opened (${new Date().toLocaleString()})`, o);
      setTimeout(() => toast(name ? `Your last circuit could not be opened. It is kept as project “${name}”` : 'Your last circuit could not be opened', name ? ['Projects…', () => openProjects()] : undefined), 700);
      return false;
    }
  }

  return {
    KEY, fullState, save, isStored, get curProject() { return curProject; }, set curProject(v) { curProject = v; }, keepAsProject, openProjects,
    restoreSaved,
  };
};
