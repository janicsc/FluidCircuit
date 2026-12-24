/* Editor of FluidCircuit: the circuit with undo, mouse and keyboard, menus and the main loop. It puts the other files of the
 * interface together; each of them gets the object `app` (below) and returns what it offers.
 * The internal id stays "vacsim" (localStorage keys, app field in files, window.vacsim):
 * renaming it would lose circuits and parts already saved in browsers. */
(function () {
  'use strict';
  const { TYPES, Sim, fmtP, fmtNum, fmtTime, clamp, SUBSTANCES, CUSTOM, fmtBar, fmtBarG, fmtT } = VAC;
  const GRID = 16;
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const sim = new Sim('air');
  // gas or liquid follows from substance, pressure and temperature (Sim.updatePhase); the interface shows the matching parts and units
  const isLiq = () => sim.domain === 'liquid';
  let shownPhase = 'gas', shownEvap = false; // state the interface is built for; whether the substance can evaporate (offers the refrigeration parts)
  let running = true;
  const SPEEDS = [0.1, 0.3, 1, 3, 10, 30, 100, 300, 1000, 3000, 10000]; // simulated seconds per second
  const speedStep = exp => clamp(Math.round((exp + 1) * 2), 0, SPEEDS.length - 1); // saved as a power of ten: -1, -0.5 … 4; older circuits also have values between
  let speedI = 4;
  let folds = {}; // folded groups of the parts list
  const SPECIAL = { 'High-vacuum pumps': ['roots', 'turbo', 'diffusion', 'cryo', 'ion'], Refrigeration: ['compressor', 'condenser', 'txv', 'evaporator', 'receiver'] };
  const view = { ox: 40, oy: 40, s: 1 };
  let mode = 'select';
  let selection = new Set();
  let hover = null, hoverPost = null;
  let drag = null;
  let nextId = 1;
  const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const opts = { dots: !reduceMotion, labels: true, grid: true, press: 'auto' }; // moving flow dots off when the user asked for less motion
  let notes = '';
  let undoStack = [], redoStack = [], recorded = null; // recorded: the circuit after the last step, see record()
  let dirty = true;
  let clipboard = null;

  const { HELP, ACCURACY } = VAC.texts; // js/help.js

  // ---- Presets (toolbar + Draw menu) ---------------------------------------
  const ALL_PRESETS = VAC.ALL_PRESETS; // js/presets.js
  const fits = (t, params) => !VAC.offReason(Object.assign({ t }, params), sim.domain, VAC.canPhase(sim.sub, sim.sel));
  function presetsNow() {
    const l = ALL_PRESETS.filter(p => !p.t || ((!p.ph || p.ph === sim.domain) && fits(p.t, p.p)));
    return l.filter((p, i) => !p.g || (l[i + 1] && !l[i + 1].g)); // no empty groups
  }
  let PRESETS = presetsNow();
  const presetById = id => PRESETS.find(p => p.id === id) || libPresets.get(id);

  // ---- Element helpers -----------------------------------------------------
  // usual sizes for liquids and compressed air; the standard values of the parts are those of vacuum lines
  const useOf = () => (isLiq() ? (/^oil/.test(sim.sub) ? 'oil' : 'liquid') : VAC.pressUnit() === 'Pa(g)' ? 'duct' : gaugeUnit() ? 'air' : '');
  const usual = t => (VIEW[t].usual || {})[useOf()];
  function newElement(preset, x1, y1, x2, y2) {
    const T = TYPES[preset.t];
    const e = { id: nextId++, t: preset.t, x1, y1, x2, y2 };
    for (const p of T.params) e[p.k] = p.def;
    Object.assign(e, app.icon ? {} : usual(preset.t), preset.p || {});
    if (preset.id === 'bottle' && !app.icon && !sim.elements.some(x => TYPES[x.t].pump && x.t !== 'fan')) e.p = 7013; // compressed air; beside a vacuum pump it is for venting
    return e;
  }
  function geom(e) {
    const dx = e.x2 - e.x1, dy = e.y2 - e.y1, L = Math.hypot(dx, dy) || 1;
    const ux = dx / L, uy = dy / L;
    let nx = -uy, ny = ux;
    if (ny < -0.01 || (Math.abs(ny) < 0.01 && nx < 0)) { nx = -nx; ny = -ny; }
    return { dx, dy, L, ux, uy, nx, ny, mx: (e.x1 + e.x2) / 2, my: (e.y1 + e.y2) / 2 };
  }
  const typeName = e => (VIEW[e.t].title ? VIEW[e.t].title(e) : TYPES[e.t].name);
  const elName = e => e.name || typeName(e);
  const pOf = (e, i = 0) => (sim.net && e._n ? sim.net.nodes[e._n[i]].p : (isLiq() ? 0 : 1013));
  const labelOf = e => TYPES[e.t].label(e, isLiq());
  const offText = e => (TYPES[e.t].pump && !e.on ? 'off · ' : ''); // valves say “closed” in their label
  // a part that is switched out (does not fit the state) or its design warning
  const warnOf = e => e._off || e.warn || '';

  function serialize(els) {
    return JSON.stringify(els, (k, v) => (k[0] === '_' || k === 'warn' || k === 'wait' ? undefined : v));
  }
  function load(elements, keepIds) {
    sim.elements = elements.map(VAC.migrateEl).filter(e => TYPES[e.t]);
    for (const e of sim.elements) {
      if (!keepIds || !e.id) e.id = nextId++;
    }
    nextId = Math.max(nextId, ...sim.elements.map(e => e.id + 1), 1);
    foldGroups();
    selection.clear(); hover = null;
    sim.rebuild(false); syncPhase();
    dirty = true;
  }
  // ---- Undo ---------------------------------------------------------------------
  // the substance with its settings
  const medium = () => ({ sub: sim.sub, sel: sim.sel, custom: sim.custom, Tamb: sim.Tamb });
  // What the user has made, without the state of the simulation (temperatures, run-up of pumps, timers)
  const design = () => JSON.stringify({ m: medium(), cycle: sim.cycle || null, notes, els: JSON.parse(serialize(sim.elements)).map(e => { for (const k in TYPES[e.t].state) delete e[k]; return e; }) });
  const stateNow = () => ({ design: design(), project: app.curProject, traces: scope.traces.map(t => t.id) });
  function pushStep(step) { undoStack.push(step); if (undoStack.length > 100) undoStack.shift(); redoStack = []; }
  // The only place that makes undo steps: whatever differs from the last step becomes a new one. Nothing has to announce a change.
  function record() {
    const now = stateNow();
    if (now.design !== recorded.design) pushStep(recorded);
    recorded = now;
  }
  // one step for everything that is changed in a dialog or while dragging
  const recordIfDone = () => { if (!dlg.open && !(drag && drag.moved)) record(); };
  function undo() { record(); travel(undoStack, redoStack); }
  function redo() { record(); travel(redoStack, undoStack); }
  // for the button of a message: back to the circuit before the last step, also if it was changed since
  function goBack() { const n = undoStack.length; return () => { record(); while (undoStack.length >= n && n) undo(); }; }
  function travel(from, to) {
    if (!from.length) return;
    const step = from.pop(), o = JSON.parse(step.design);
    to.push({ ...recorded, whole: step.whole });
    if (step.whole) showCircuit({ ...o.m, elements: o.els, cycle: o.cycle, notes: o.notes, project: step.project, traces: step.traces });
    else {
      const ids = new Set([...selection].map(e => e.id)), was = new Map(sim.elements.map(e => [e.id, e]));
      for (const e of o.els) { const w = was.get(e.id); if (w && w.t === e.t) for (const k in TYPES[e.t].state) e[k] = w[k]; } // the simulation goes on
      Object.assign(sim, o.m, { elements: o.els }); hover = null;
      selection = new Set(o.els.filter(e => ids.has(e.id))); // undo keeps what was selected
      if (JSON.stringify(sim.cycle || null) !== JSON.stringify(o.cycle)) { sim.cycle = o.cycle; dropCycle(); renderCycle(); }
      setNotes(o.notes);
      update(); syncMedium();
    }
    recorded = stateNow();
  }
  function setNotes(t) { notes = t; $('#notes').textContent = t; }
  // Shows another circuit: example, file, project, link or an empty one. The only place that replaces the circuit, so nothing of the former one stays.
  function showCircuit(d) {
    Object.assign(sim, { sub: d.sub, sel: d.sel, custom: d.custom, Tamb: d.Tamb });
    load(d.elements, true);
    sim.cycle = d.cycle || { steps: [] }; setNotes(d.notes || ''); app.curProject = d.project || '';
    sim.reset();
    scope.traces = []; dropRefs();
    for (const id of d.traces || []) { const e = sim.elements.find(x => x.id === id); if (e) toggleTrace(e); }
    clearScope(); dropCycle(); renderCycle(); syncMedium(); fit();
  }
  // the same as one undo step
  function replaceCircuit(d) {
    record(); const before = recorded;
    showCircuit(d);
    pushStep({ ...before, whole: true }); recorded = stateNow();
  }
  // The cycle still reads like that of a built-in example. References to deleted parts may be missing, see cleanCycle in circuit-file.js.
  const isExampleCycle = steps => VAC_EXAMPLES.some(x => x.cycle && x.cycle.length === steps.length && VAC.cycleFromNames(x.cycle, x.els.map((e, i) => ({ name: e.name, id: i }))).steps.every((a, i) => {
    const b = steps[i], u = b.until || {}, set = b.set || [];
    return a.name === b.name && a.max === (b.max || 600) && set.length <= a.set.length && (set.length < a.set.length || a.set.every((c, k) => c.on === set[k].on)) &&
      ['kind', 'op', 'v', 's'].every(k => a.until[k] === u[k]);
  }));
  // The description and the cycle of an example go once its parts are gone, e.g. after they were deleted to draw an own circuit.
  // Only what is still word for word that of an example is removed, never text or steps of the user.
  function dropStale() {
    const els = sim.elements, steps = (sim.cycle && sim.cycle.steps) || [];
    const ex = notes && VAC_EXAMPLES.find(x => notes === x.name + ' — ' + x.notes);
    const noNotes = !!ex && !ex.els.some(a => a.name && els.some(b => b.t === a.t && (b.name === a.name || ['x1', 'y1', 'x2', 'y2'].every(k => a[k] === b[k]))));
    const used = (id, can) => els.some(e => e.id === id && can(e));
    const noCycle = steps.length > 0 && isExampleCycle(steps) &&
      !steps.some(s => (s.set || []).some(a => used(a.id, VAC.switchable)) || s.until.kind === 'value' && used(s.until.id, e => VAC.sensorOf(e, sim)));
    if (noNotes) setNotes('');
    if (noCycle) { sim.cycle = { steps: [] }; dropCycle(); renderCycle(); }
  }
  function changed() { dropStale(); update(); recordIfDone(); }
  function update() {
    sim.rebuild(true); dirty = true;
    if (syncPressUnit() && !isLiq()) { showPressUnit(); toast(`Pressures are now shown in ${gaugeUnit() ? VAC.pressUnit() + ', above the atmosphere' : VAC.pressUnit() + ' absolute'} – choose another unit under Options`); }
    if (syncPhase()) toast(sim.two ? 'Now calculated with evaporation and condensation' : `Now calculated as a ${isLiq() ? 'liquid' : 'gas'} – parts and units follow`);
  }

  // What the files of the interface share. State that changes is always read and written through it, so there is one copy only.
  // Each file adds what it offers itself.
  const app = {
    GRID, $, esc, sim, isLiq, speedStep, view, opts, ALL_PRESETS, fits, presetById, newElement, geom, typeName, elName, pOf, labelOf, offText, warnOf,
    serialize, medium, stateNow, record, undo, goBack, replaceCircuit, dropStale, changed, setMode, fit, deleteEls, openEdit, toast, download, showText,
    closeMenus, setRunning, showSpeed, exampleSpeed, stateReason, updateLegend, updatePointers,
    // state
    get running() { return running; }, get speedI() { return speedI; }, set speedI(v) { speedI = v; }, get mode() { return mode; },
    get selection() { return selection; }, set selection(v) { selection = v; }, get hover() { return hover; }, set hover(v) { hover = v; },
    get hoverPost() { return hoverPost; }, set hoverPost(v) { hoverPost = v; }, get drag() { return drag; }, get nextId() { return nextId; },
    set nextId(v) { nextId = v; }, get notes() { return notes; }, get recorded() { return recorded; }, set recorded(v) { recorded = v; },
    get dirty() { return dirty; }, set dirty(v) { dirty = v; }, get kc() { return kc; }, get panels() { return panels; },
    get ownSpeed() { return ownSpeed; }, set ownSpeed(v) { ownSpeed = v; },
    // defined further down
    get VIEW() { return VIEW; }, get dlg() { return dlg; }, get parseField() { return parseField; }, get parseNum() { return parseNum; },
    get ZERO_OK() { return ZERO_OK; }, get NEG_OK() { return NEG_OK; }, get toastEl() { return toastEl; },
  };
  // A name that no file offers (yet) is reported at once, instead of going on as undefined.
  const known = k => { if (!(k in app)) throw new Error(`app.${String(k)} is not defined, see js/app.js`); };
  const shared = new Proxy(app, { get(o, k) { known(k); return o[k]; }, set(o, k, v) { known(k); o[k] = v; return true; } });
  const add = make => { const m = make(shared); Object.defineProperties(app, Object.getOwnPropertyDescriptors(m)); return m; };
  // Colours, canvas and drawing of the circuit (js/circuit-view.js)
  const {
    gaugeUnit, autoUnit, syncPressUnit, shown, prange, shade, pcol, trange, tcol, tOf, ncol, cv, resize, toWorld, snap, sup, bodyDist, hitElement,
    hitPost, postAt, isOn, canToggle, partIcon, render,
  } = add(VAC.circuitView);

  // ---- Parts -----------------------------------------------------------------------------------
  // what the interface knows about each type of part, see js/parts.js
  const VIEW = VAC.partViews({ sim, isLiq, gaugeUnit, byMass: () => byMass(), pOf, tOf, ncol, pcol, tcol, labelOf, stateText: i => stateText(i), flowText: e => flowText(e), gasFlow: v => gasFlow(v), gasFlowRow: (n, q) => gasFlowRow(n, q), fmtUnit: (v, u) => fmtUnit(v, u) });

  // Curves over time (js/scope.js)
  const { traceCol, scope, byMass, flowText, gasFlow, traceOf, fmtUnit, toggleTrace, dropRefs, clearScope, sampleScope, drawScope } = add(VAC.scopePanel);

  // Readings and fields of a part (js/inspector.js)
  const { stateText, gasFlowRow, buildPanelEdit, fieldsOf, syncSpec, fieldHtml, bindField, updateTip, updateInfo } = add(VAC.inspector);

  // ---- Interaction -----------------------------------------------------------------------
  let spaceDown = false;
  function setMode(m) {
    if (m !== mode && drag && drag.kind === 'draw') drag = null; // a drawing started with another part is dropped
    mode = m;
    for (const b of document.querySelectorAll('#tools button[data-id]')) b.classList.toggle('on', b.dataset.id === m);
    cv.style.cursor = m === 'select' ? 'default' : 'crosshair';
    const pr = presetById(m);
    for (const r of document.querySelectorAll('#empty .row')) r.hidden = m !== 'select'; // the buttons would be in the way of drawing
    $('#hint').textContent = m === 'select'
      ? 'Drag to move · click valves/pumps to switch (Shift-click: only select) · double-click to edit · wheel to zoom · Alt/middle-drag to pan'
      : `Drag on the grid to place: ${pr.label}${TYPES[pr.t].n === 1 ? ' (start at the connection point)' : TYPES[pr.t].pump || TYPES[pr.t].opens ? ' (from inlet to outlet)' : ''} · Esc to stop`;
  }

  // a part that lies on a tube or connection becomes part of it
  function insert(e) {
    const els = VAC.insertPart(sim.elements, e, () => nextId++);
    if (els) sim.elements = els;
    return !!els;
  }
  // ends that lie on a line are joined to it
  function join(parts, over) { sim.elements = VAC.joinTees(sim.elements, parts, over, () => nextId++) || sim.elements; }

  function placeDrawn(d) {
    if (d.x1 === d.x2 && d.y1 === d.y2) return null;
    const e = newElement(presetById(mode), d.x1, d.y1, d.x2, d.y2);
    sim.elements.push(e);
    if (insert(e)) toast(`${elName(e)} inserted into the line`, ['Undo', undo]); else join([e], true);
    selection = new Set(sim.elements.includes(e) ? [e] : []); // its values are in the inspector at once
    changed();
    if (e.t === 'gauge' && !isLiq()) toggleTrace(e);
    return e;
  }

  // ---- Keyboard operation of the canvas (no mouse needed) --------------------------------------
  // select mode: arrows pick the next / previous element, Shift+arrows move it, Enter edits, O switches it;
  // draw mode: arrows move a grid cursor, Enter sets the start, Enter again places the element.
  let kc = null;
  const say = msg => { $('#sr').textContent = msg; };
  const describe = e => elLabel(e) + (canToggle(e) ? ', ' + (e[TYPES[e.t].toggle] ? 'on / open' : 'off / closed') : '');
  const ordered = () => [...sim.elements].filter(e => e.t !== 'wire').sort((a, b) => (Math.min(a.y1, a.y2) - Math.min(b.y1, b.y2)) || (Math.min(a.x1, a.x2) - Math.min(b.x1, b.x2)));
  cv.addEventListener('focus', () => {
    if (!kc) { const w = toWorld(app.W / 2, app.H / 2); kc = { x: snap(w.x), y: snap(w.y) }; }
    say(mode === 'select' ? 'Circuit editor. Arrow keys select elements, Enter edits, O switches valves and pumps, Shift+arrows move, Delete removes.'
      : `Placing ${presetById(mode).label}. Arrow keys move the cursor, Enter sets the start point, Enter again places it, Escape stops.`);
  });
  cv.addEventListener('keydown', ev => {
    const k = ev.key, arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    let done = true;
    if (mode !== 'select') {
      if (!kc) { const w = toWorld(app.W / 2, app.H / 2); kc = { x: snap(w.x), y: snap(w.y) }; }
      if (arrows[k]) {
        const st = ev.shiftKey ? 4 * GRID : GRID;
        kc.x += arrows[k][0] * st; kc.y += arrows[k][1] * st;
        if (drag && drag.kind === 'draw' && drag.kb) { drag.x2 = kc.x; drag.y2 = kc.y; }
        say(`x ${kc.x / GRID}, y ${kc.y / GRID}`);
      } else if (k === 'Enter') {
        if (drag && drag.kind === 'draw' && drag.kb) {
          const d = drag; drag = null;
          const e = placeDrawn(d);
          say(e ? `${elName(e)} placed` : 'Start and end are the same point – move the cursor first');
          if (!e) drag = d;
        } else { drag = { kind: 'draw', kb: true, x1: kc.x, y1: kc.y, x2: kc.x, y2: kc.y }; say('Start set. Move with the arrow keys, Enter to place.'); }
      } else if (k === 'Escape') { drag = null; done = false; }
      else done = false;
    } else {
      const list = ordered(), cur = selection.size === 1 ? [...selection][0] : null;
      if (arrows[k] && ev.shiftKey && selection.size) {
        const mv = new VAC.PartMove(sim.elements, [...selection], () => nextId++), ok = mv.to(arrows[k][0] * GRID, arrows[k][1] * GRID, sim.net);
        sim.elements = mv.done(); join([...selection]);
        changed(); say(ok ? 'Moved' : 'No room: the ends of a part would be connected with each other');
      } else if (arrows[k] && list.length) {
        const i = list.indexOf(cur), nx = list[(i + (k === 'ArrowRight' || k === 'ArrowDown' ? 1 : -1) + list.length + (i < 0 ? 1 : 0)) % list.length];
        selection = new Set([nx]); say(describe(nx) + ` (${list.indexOf(nx) + 1} of ${list.length})`);
        updateInfo(); // at once: a value typed right away must not go to the part selected before
      } else if (k === 'Enter' && cur) { ev.preventDefault(); openEdit(cur); }
      else if ((k === 'o' || k === 'O') && cur && canToggle(cur)) { toggle(cur); say(describe(cur)); }
      else done = false;
    }
    if (done) { ev.preventDefault(); ev.stopPropagation(); }
  });

  cv.addEventListener('pointerdown', ev => {
    closeMenus();
    cv.setPointerCapture(ev.pointerId);
    const w = toWorld(ev.offsetX, ev.offsetY);
    const sx0 = snap(w.x), sy0 = snap(w.y);
    if (ev.button === 2) return;
    if (ev.button === 1 || ev.altKey || spaceDown) { drag = { kind: 'pan', mx: ev.offsetX, my: ev.offsetY, ox: view.ox, oy: view.oy }; return; }
    if (mode !== 'select') { drag = { kind: 'draw', x1: sx0, y1: sy0, x2: sx0, y2: sy0 }; return; }
    const e = hitElement(w);
    if (e) {
      const which = hitPost(w, e);
      if (which && !(which === 2 && TYPES[e.t].n === 1 && bodyDist(e, w) === 0)) {
        drag = { kind: 'post', e, which, moved: false };
      } else {
        if (!selection.has(e)) { if (!ev.shiftKey) selection.clear(); selection.add(e); }
        const alone = ev.ctrlKey || ev.metaKey; // Ctrl: without the lines
        drag = { kind: 'move', w0: w, mv: new VAC.PartMove(sim.elements, [...selection], () => nextId++, alone), at: '0,0', moved: false, click: e };
      }
      return;
    }
    if (ev.pointerType === 'touch') { drag = { kind: 'pan', mx: ev.offsetX, my: ev.offsetY, ox: view.ox, oy: view.oy }; return; }
    if (!ev.shiftKey) selection.clear();
    drag = { kind: 'box', x0: w.x, y0: w.y, x: w.x, y: w.y };
  });
  cv.addEventListener('pointerleave', () => { app.tipAt = null; hover = null; hoverPost = null; updateTip(); });
  cv.addEventListener('pointermove', ev => {
    app.tipAt = { x: ev.offsetX, y: ev.offsetY };
    const w = toWorld(ev.offsetX, ev.offsetY);
    if (!drag) {
      hover = hitElement(w);
      const pp = postAt(w);
      hoverPost = pp && (!hover || hitPost(w, hover)) ? pp : null;
      return;
    }
    if (drag.kind === 'pan') { view.ox = drag.ox + ev.offsetX - drag.mx; view.oy = drag.oy + ev.offsetY - drag.my; return; }
    if (drag.kind === 'draw') { drag.x2 = snap(w.x); drag.y2 = snap(w.y); return; }
    if (drag.kind === 'box') { drag.x = w.x; drag.y = w.y; return; }
    if (drag.kind === 'post') {
      const x = snap(w.x), y = snap(w.y), e = drag.e;
      const k = drag.which === 1 ? ['x1', 'y1'] : ['x2', 'y2'];
      if (e[k[0]] !== x || e[k[1]] !== y) { e[k[0]] = x; e[k[1]] = y; drag.moved = true; changed(); }
      return;
    }
    if (drag.kind === 'move') {
      const dx = snap(w.x - drag.w0.x), dy = snap(w.y - drag.w0.y);
      if (drag.at === dx + ',' + dy) return;
      drag.at = dx + ',' + dy;
      drag.mv.to(dx, dy, sim.net); sim.elements = drag.mv.elements;
      drag.moved = true; changed();
    }
  });
  cv.addEventListener('pointerup', ev => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.kind === 'draw') {
      const at = d.x1 === d.x2 && d.y1 === d.y2 && !d.kb && hitElement(toWorld(ev.offsetX, ev.offsetY));
      if (at) { setMode('select'); selection = new Set([at]); } else placeDrawn(d); // a click on a part means the part, not a new one
      return;
    }
    if (d.kind === 'box') {
      const x0 = Math.min(d.x0, d.x), x1 = Math.max(d.x0, d.x), y0 = Math.min(d.y0, d.y), y1 = Math.max(d.y0, d.y);
      for (const e of sim.elements) {
        const mx = (e.x1 + e.x2) / 2, my = (e.y1 + e.y2) / 2;
        if (mx >= x0 && mx <= x1 && my >= y0 && my <= y1) selection.add(e);
      }
      return;
    }
    if (d.kind === 'post' || d.kind === 'move') {
      if (d.moved) {
        if (d.kind === 'move') {
          sim.elements = d.mv.done();
          if (!d.mv.attached && selection.size === 1 && insert(d.click)) toast(`${elName(d.click)} inserted into the line`, ['Undo', undo]); else join([...selection]);
          changed();
        } else { join([d.e], true); changed(); }
        return;
      }
      if (d.kind === 'move' && canToggle(d.click) && ev.detail < 2 && !ev.shiftKey && !ev.ctrlKey && !ev.metaKey) { // Shift/Ctrl-click: select only
        toggle(d.click);
      }
    }
  });
  cv.addEventListener('dblclick', ev => {
    const e = hitElement(toWorld(ev.offsetX, ev.offsetY));
    if (e) {
      if (canToggle(e)) toggle(e); // undo the single-click toggle
      openEdit(e);
    }
  });
  cv.addEventListener('pointerleave', () => { if (!drag) { hover = null; hoverPost = null; } });
  cv.addEventListener('wheel', ev => {
    ev.preventDefault();
    zoomAt(ev.offsetX, ev.offsetY, Math.exp(-ev.deltaY * 0.0015));
  }, { passive: false });
  function zoomAt(mx, my, f) {
    const s = clamp(view.s * f, 0.3, 4);
    view.ox = mx - (mx - view.ox) * s / view.s; view.oy = my - (my - view.oy) * s / view.s; view.s = s;
  }
  function fit() {
    const els = sim.elements;
    if (!els.length) { view.ox = 40; view.oy = 40; view.s = 1; return; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const e of els) for (const p of [{ x: e.x2, y: e.y2 }, ...VAC.postsOf(e)]) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    const left = els.some(e => VIEW[e.t].meter && e.x2 < e.x1 && e.x2 < x0 + 40) ? 130 : 100; // the reading stands beside it
    x0 -= left; y0 -= 60; x1 += 140; y1 += 50;
    const top = 40, Hf = app.H - top - 24, Wf = app.W - 60; // keep clear of the zoom buttons (top), the hint line (bottom) and the colour scale (right)
    view.s = clamp(Math.min(Wf / (x1 - x0), Hf / (y1 - y0)), 0.3, 1.8);
    view.ox = (Wf - (x1 - x0) * view.s) / 2 - x0 * view.s;
    view.oy = top + (Hf - (y1 - y0) * view.s) / 2 - y0 * view.s;
  }

  let timerByReset = false; // timers run since Reset, for circuits without a valve; the first switching starts them again
  function toggle(e) {
    const k = TYPES[e.t].toggle;
    if (!k) return;
    if (!sim.timerRunning() || timerByReset) { sim.startTimer(); timerByReset = false; }
    if (VIEW[e.t].toggle) VIEW[e.t].toggle(e); else e[k] = !e[k];
    changed(); resume();
  }
  function deleteEls(list) {
    if (!list.length) return;
    const s = new Set(list);
    sim.elements = sim.elements.filter(e => !s.has(e));
    scope.traces = scope.traces.filter(t => sim.elements.some(e => e.id === t.id));
    selection.clear(); hover = null;
    changed();
  }
  function flip(e) { [e.x1, e.y1, e.x2, e.y2] = [e.x2, e.y2, e.x1, e.y1]; if (VIEW[e.t].flip) VIEW[e.t].flip(e); changed(); }
  function duplicate(list) {
    if (!list.length) return;
    const copies = JSON.parse(serialize(list)).map(e => Object.assign(e, { id: nextId++, x1: e.x1 + 32, y1: e.y1 + 32, x2: e.x2 + 32, y2: e.y2 + 32 }));
    sim.elements.push(...copies);
    selection = new Set(copies);
    changed();
  }

  // context menu
  const ctxEl = $('#ctx');
  cv.addEventListener('contextmenu', ev => {
    ev.preventDefault();
    const w = toWorld(ev.offsetX, ev.offsetY);
    const e = hitElement(w);
    const items = [];
    if (e) {
      const T = TYPES[e.t];
      items.push(['Edit…', () => openEdit(e)]);
      if (canToggle(e)) items.push([isOn(e) ? (TYPES[e.t].toggle === 'open' ? 'Close' : 'Switch off') : (TYPES[e.t].toggle === 'open' ? 'Open' : 'Switch on'), () => toggle(e)]);
      if (e.t !== 'wire') items.push([scope.traces.some(t => t.id === e.id) ? 'Remove from scope' : 'Show in scope', () => { toggleTrace(e); if (scope.traces.some(t => t.id === e.id)) panels.open('scope'); }]);
      items.push([T.pump && T.n === 2 ? 'Reverse direction' : 'Swap ends', () => flip(e)]);
      items.push(['Duplicate', () => duplicate(selection.has(e) ? [...selection] : [e])]);
      items.push(['Delete', () => deleteEls(selection.has(e) ? [...selection] : [e])]);
    } else {
      items.push(['Paste', paste], ['Select all', () => { selection = new Set(sim.elements); }], ['Fit circuit', fit]);
    }
    ctxEl.innerHTML = items.map((it, i) => `<button type="button" data-i="${i}">${esc(it[0])}</button>`).join('');
    ctxEl.hidden = false;
    const r = ctxEl.getBoundingClientRect();
    ctxEl.style.left = Math.min(ev.clientX, innerWidth - r.width - 4) + 'px';
    ctxEl.style.top = Math.min(ev.clientY, innerHeight - r.height - 4) + 'px';
    ctxEl.onclick = ce => { const b = ce.target.closest('button'); if (!b) return; ctxEl.hidden = true; items[+b.dataset.i][1](); };
  });
  document.addEventListener('pointerdown', ev => { if (!ctxEl.contains(ev.target)) ctxEl.hidden = true; });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') ctxEl.hidden = true; });
  addEventListener('blur', () => { ctxEl.hidden = true; });
  cv.addEventListener('wheel', () => { ctxEl.hidden = true; }, { passive: true });

  function copySel() { if (selection.size) clipboard = serialize([...selection]); }
  function paste() {
    if (!clipboard) return;
    const els = JSON.parse(clipboard).map(e => Object.assign(e, { id: nextId++, x1: e.x1 + 32, y1: e.y1 + 32, x2: e.x2 + 32, y2: e.y2 + 32 }));
    clipboard = serialize(els);
    sim.elements.push(...els);
    selection = new Set(els);
    changed();
  }

  document.addEventListener('keydown', ev => {
    const k = ev.key;
    const mod = ev.ctrlKey || ev.metaKey;
    if (mod && k.toLowerCase() === 's') ev.preventDefault(); // never the browser's “Save page”
    if (ev.target.closest('dialog')) return;
    if (mod && k.toLowerCase() === 's') { if (document.activeElement) document.activeElement.blur(); openProjects(true); return; }
    const field = ev.target.closest('input,select,textarea');
    if (field) { // lists, switches and applied values: undo the change in the circuit; while typing: the browser undoes the typing
      const typing = field.matches('textarea,input:not([type=checkbox],[type=range])') && field.value !== field.defaultValue;
      if (typing || !mod || !['z', 'y'].includes(k.toLowerCase())) return;
      cv.focus({ preventScroll: true });
    }
    if (mod && k.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); return; }
    if (mod && k.toLowerCase() === 'y') { ev.preventDefault(); redo(); return; }
    if (mod && k.toLowerCase() === 'a') { ev.preventDefault(); selection = new Set(sim.elements); return; }
    if (mod && k.toLowerCase() === 'c') { copySel(); return; }
    if (mod && k.toLowerCase() === 'v') { paste(); return; }
    if (mod && k.toLowerCase() === 'd') { ev.preventDefault(); duplicate([...selection]); return; }
    if (mod && k.toLowerCase() === 'o') { ev.preventDefault(); openFile(); return; }
    if (mod) return;
    if (k === 'Delete' || k === 'Backspace') { deleteEls(selection.size ? [...selection] : hover ? [hover] : []); return; }
    if (k === 'Escape') { if (mode === 'select') selection.clear(); setMode('select'); closeMenus(); return; } // first stop placing, then deselect
    if (k === ' ') { ev.preventDefault(); setRunning(!running); return; }
    if ('+=-−'.includes(k)) { setSpeed(speedI + (k === '+' || k === '=' ? 1 : -1)); return; }
    if (k === 'Home' && (ev.target === cv || ev.target === document.body || ev.target.closest('#run'))) { ev.preventDefault(); resetSim(); return; }
    if (!ev.altKey && panels.key(k)) return;
    const pr = PRESETS.find(p => p.key === k.toLowerCase());
    if (pr) { if (pr.id === 'lib') openLibrary(); else setMode(pr.id); }
  });

  // ---- Edit dialog --------------------------------------------------------------------------
  const dlg = $('#dlg');
  // Return focus to where the user was when a dialog closes (WCAG 2.4.3). A dialog opened from a menu
  // returns to the menu's button, because the menu item itself is hidden by then.
  let dlgOpener = null;
  const showModal0 = dlg.showModal.bind(dlg);
  dlg.showModal = () => {
    const a = document.activeElement;
    const m = a && a.closest && a.closest('.menu');
    dlgOpener = m ? m.firstElementChild : a && a !== document.body && !dlg.contains(a) ? a : cv;
    showModal0();
  };
  dlg.addEventListener('close', () => {
    const o = dlgOpener; dlgOpener = null;
    if (!dlg.open) { dlg.onclick = dlg.oninput = dlg.onchange = null; record(); } // what was changed in it is one undo step
    if (app.editFor) { const e = app.editFor; app.editFor = null; buildPanelEdit(e); } // the dialog may have changed values shown in the inspector
    setTimeout(() => { if (dlg.open) return; (o && o.isConnected && o.offsetParent !== null ? o : cv).focus({ preventScroll: true }); });
  });
  const { parseField } = VAC; // typed number with or without a unit, js/units.js
  const parseNum = (s, unit) => parseField(s, unit).v;
  const ZERO_OK = ['rough', 'dz', 'lm', 'bend', 'open', 'p0', 'K', 'eps', 'Rc', 'hamb', 'P', 'target', 'pos', 'T0', 'T', 'p', 'QL', 'sccm', 'Qset', 'b', 'b2', 'tsw', 'pult'];
  const NEG_OK = ['p', 'T', 'T0', 'dz'];
  function openEdit(e) {
    const T = TYPES[e.t];
    const field = p => fieldHtml(e, p, 'f_');
    dlg.className = '';
    dlg.innerHTML = `<form method="dialog"><h3>${esc(typeName(e))}</h3><p class="desc">${esc(T.desc || '')}</p>
      ${e._off ? `<p class="w">⚠ ${esc(e._off)}</p>` : ''}
      <div class="part"><span>Part: <b>${esc(e.part || '— (own values)')}</b></span><button type="button" id="f-lib">Library…</button><button type="button" id="f-save">Save as my part…</button></div>
      <div class="f"><label for="f__name">Label</label><input type="text" id="f__name" value="${esc(e.name || '')}" placeholder="${esc(typeName(e))}"></div>
      ${fieldsOf(e).map(field).join('')}
      ${VIEW[e.t].hint ? `<p class="desc">${VIEW[e.t].hint}</p>` : ''}
      ${hasCurve(e) ? `<h4 class="ch">${isLiq() ? 'Pump curve – flow over pressure rise' : 'Pumping speed over inlet pressure'}</h4><canvas id="f-curve" class="curve" role="img" aria-label="Pump curve with the current operating point"></canvas><p class="d">Curve: pump running at full speed${isLiq() ? '' : ', at the present fore-vacuum (outlet) pressure'}. Dot: current operating point${isLiq() ? ' – where the circuit’s resistance meets the curve' : ''}. Rings: points from the table.</p>` : ''}
      <menu><button type="button" id="f-del">Delete</button><button value="ok" class="primary">Done</button></menu></form>`;
    dlg.querySelector('#f__name').addEventListener('input', ev => { e.name = ev.target.value; dirty = true; });
    for (const p of fieldsOf(e)) bindField(e, p, dlg, 'f_', false);
    syncSpec(e, dlg, 'f_');
    if (hasCurve(e)) { const redraw = () => pumpCurve(dlg.querySelector('#f-curve'), e); dlg.addEventListener('input', redraw); dlg.addEventListener('change', redraw); setTimeout(redraw, 0); }
    dlg.querySelector('#f-lib').addEventListener('click', () => openLibrary(e));
    dlg.querySelector('#f-save').addEventListener('click', () => {
      const box = dlg.querySelector('.part');
      box.innerHTML = `<label for="f-pn">Name of the part (e.g. manufacturer and order code)</label><div class="pn"><input type="text" id="f-pn" value="${esc(e.part ? e.part.replace(/ \(modified\)$/, '') : e.name || typeName(e))}"><button type="button" id="f-pok" class="primary">Save</button><button type="button" id="f-pno">Cancel</button></div>`;
      const inp = box.querySelector('#f-pn');
      const ok = () => { if (saveAsPart(e, inp.value)) openEdit(e); else { inp.setAttribute('aria-invalid', 'true'); inp.focus(); } };
      box.querySelector('#f-pok').onclick = ok;
      box.querySelector('#f-pno').onclick = () => openEdit(e);
      inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); ok(); } });
      inp.focus(); inp.select();
    });
    dlg.querySelector('#f-del').addEventListener('click', () => { dlg.close(); deleteEls([e]); });
    if (!dlg.open) dlg.showModal();
  }

  // ---- Toast notifications (aria-live, auto-dismiss) --------------------------------------------
  let toastT = 0;
  // action: optional [label, fn], e.g. ['Undo', …] instead of a confirmation question
  const toastEl = $('#toast'), toastBtn = $('#toast-a'), toastMsg = $('#toast-m'); // kept: dialogs rebuild their content
  function toast(msg, action) {
    const t = toastEl, a = toastBtn;
    const host = dlg.open ? dlg : document.body; // modal dialogs sit in the top layer
    if (t.parentNode !== host) host.appendChild(t);
    toastMsg.textContent = msg;
    a.hidden = !action;
    a.onclick = action ? () => { t.classList.remove('show'); action[1](); } : null;
    if (action) a.textContent = action[0];
    t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(hideToast, action ? 8000 : 3500);
  }
  // a message never disappears while the pointer or the keyboard focus is on it (WCAG 2.2.1)
  function hideToast() { if (toastEl.matches(':hover') || toastEl.contains(document.activeElement)) { toastT = setTimeout(hideToast, 1500); return; } toastEl.classList.remove('show'); }
  // inside the claude.ai artifact viewer files go through its downloads capability; elsewhere a plain link
  let dlCap = null;
  if (window.claude && typeof window.claude.use === 'function') window.claude.use('downloads').then(d => { dlCap = d; }, () => {});
  function download(name, text, type) {
    if (dlCap) { dlCap.save({ filename: name, data: text }).then(() => {}, () => toast('Download not saved')); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'application/json' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000); // Safari fetches the file only after its question about downloads is answered
  }
  function showText(title, html, wide) {
    dlg.className = wide ? 'wide' : '';
    dlg.innerHTML = `<form method="dialog"><h3>${esc(title)}</h3>${html}<menu><button value="ok" class="primary">Close</button></menu></form>`;
    dlg.showModal();
  }
  function newEmpty() {
    if (!sim.elements.length) { fit(); setMode('select'); return; }
    replaceCircuit({ ...medium(), Tamb: 20, elements: [] }); showPressUnit();
    exampleSpeed(); setMode('select'); // the examples by field show again
    toast('Circuit cleared', ['Undo', undo]);
  }

  // Parts library (js/library.js)
  const { libFor, libPresets, partPreset, saveAsPart, matches, openLibrary } = add(VAC.library);

  // Files, links and examples (js/files.js)
  const { openFile, openExport, loadExample, openShare, openLink } = add(VAC.files);

  // ---- Menus & toolbar --------------------------------------------------------------------------
  function closeMenus() {
    for (const m of document.querySelectorAll('.menu.open')) { m.classList.remove('open'); m.firstElementChild.setAttribute('aria-expanded', 'false'); }
  }
  function toggleMenu(m, kb) {
    const was = m.classList.contains('open'); closeMenus();
    if (was) return;
    m.classList.add('open'); m.firstElementChild.setAttribute('aria-expanded', 'true');
    if (kb) { const f = m.querySelector('.items button'); if (f) f.focus(); }
  }
  function initMenu(m) {
    const b = m.firstElementChild;
    b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false');
    b.addEventListener('click', ev => { ev.stopPropagation(); toggleMenu(m, ev.detail === 0); });
  }
  for (const m of document.querySelectorAll('#menus .menu')) initMenu(m);
  document.addEventListener('click', ev => { if (!ev.target.closest('.menu')) closeMenus(); });
  // keyboard inside open menus: arrows move, Escape closes and returns focus
  document.addEventListener('keydown', ev => {
    const m = ev.target.closest && ev.target.closest('.menu.open');
    if (!m) return;
    const items = [...m.querySelectorAll('.items button')], i = items.indexOf(ev.target);
    if (ev.key === 'Escape') { ev.stopPropagation(); closeMenus(); m.firstElementChild.focus(); }
    else if (ev.key === 'ArrowDown') { ev.preventDefault(); (items[i + 1] || items[0]).focus(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); (items[i - 1] || items[items.length - 1]).focus(); }
    else return;
  }, true);
  function menu(sel, items) {
    const old = $(sel), box = old.cloneNode(false); // fresh node drops old listeners
    old.replaceWith(box);
    box.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : it.h ? `<div class="h">${esc(it.h)}</div>` :
      `<button type="button" data-i="${i}"><span>${esc(it[0])}</span>${it[2] ? `<kbd>${esc(it[2])}</kbd>` : ''}</button>`).join('');
    box.setAttribute('role', 'menu');
    for (const b of box.querySelectorAll('button')) b.setAttribute('role', 'menuitem');
    box.addEventListener('click', ev => { const b = ev.target.closest('button'); closeMenus(); if (b) items[+b.dataset.i][1](); });
  }
  menu('#m-file', [
    ['New (empty)', newEmpty],
    ['Projects…', () => openProjects(), 'Ctrl+S'],
    ['Open file…', openFile, 'Ctrl+O'],
    ['Download PDF report', () => pdfReport()],
    ['Results table…', () => openResults()],
    ['Save / load as text…', openExport],
    ['Share link…', openShare],
    '-',
    ['Undo', undo, 'Ctrl+Z'], ['Redo', redo, 'Ctrl+Y'],
    ['Select all', () => { selection = new Set(sim.elements); }, 'Ctrl+A'],
    ['Delete selection', () => deleteEls([...selection]), 'Del'],
  ]);
  {
    const exItems = [];
    for (const g of ['Compressed air and ventilation', 'Hydraulics', 'Cooling and pumps', 'Vacuum', 'Refrigeration and boiling'])
      exItems.push({ h: g }, ...VAC_EXAMPLES.filter(ex => (ex.group || 'Vacuum') === g).map(ex => [ex.name, () => loadExample(ex)]));
    menu('#m-ex', exItems);
  }
  const keyLbl = p => (p.key === 'Escape' ? 'Esc' : (p.key || '').toUpperCase());
  // toolbar: Select, library, the most used parts directly, the rest in one dropdown per group
  const paintIcons = () => { for (const p of PRESETS) if (p.t) $(`#tools [data-id="${p.id}"] .sym`).style.maskImage = `url(${partIcon(p)})`; };
  document.fonts.load('600 11.5px "Sofia Sans Semi Condensed"').then(paintIcons, () => { /* the letters keep the fallback font */ });
  // groups of the parts list can be folded; those for special fields start folded unless the circuit has such a part
  try { folds = JSON.parse(localStorage.getItem('vacsim.folds')) || {}; } catch (_) { /* storage blocked */ }
  function isFolded(g) { return folds[g] ?? (!!SPECIAL[g] && !(g === 'Refrigeration' && ['CO2', 'propane', 'R134a'].includes(sim.sub)) && !sim.elements.some(e => SPECIAL[g].includes(e.t))); }
  function foldGroups() {
    let shut = false;
    for (const el of $('#tools').children) {
      if (el.tagName === 'H3') { const b = el.querySelector('.fold'); shut = !!b && isFolded(b.textContent); if (b) b.setAttribute('aria-expanded', String(!shut)); } else if (el.tagName === 'BUTTON') el.classList.toggle('shut', shut);
    }
  }
  function buildDrawUI() {
    const drawItems = [];
    for (const p of PRESETS) {
      if (p.g) { drawItems.push({ h: p.g }); continue; }
      drawItems.push([p.label, () => (p.id === 'lib' ? openLibrary() : setMode(p.id)), keyLbl(p)]);
    }
    menu('#m-draw', drawItems);
    // parts palette: every part visible, grouped, with its key – recognition instead of recall
    const pbtn = p => `<button type="button" data-id="${p.id}" title="${esc(p.label)}${p.find ? ' – ' + esc(p.find) : ''}${p.key && p.key !== 'Escape' ? ' – key ' + p.key.toUpperCase() : ''}">${p.t ? '<i class="sym"></i>' : ''}<span>${esc(p.label)}</span>${p.key ? `<kbd>${esc(keyLbl(p))}</kbd>` : ''}</button>`;
    let html = '<input type="search" class="pq" id="p-q" placeholder="Find a part…" aria-label="Find a part">';
    for (const p of PRESETS) html += p.g ? `<h3><button type="button" class="fold" aria-expanded="true">${esc(p.g)}</button></h3>` : pbtn(p);
    html += '<div id="p-lib"></div><p class="none" hidden>No part matches.</p>';
    $('#tools').innerHTML = html;
    paintIcons(); foldGroups();
    $('#p-q').addEventListener('input', ev => {
      const q = ev.target.value.trim().toLowerCase();
      let any = false, head = null, inGroup = false;
      const flush = () => { if (head) head.hidden = !inGroup; };
      // matching parts of the library with their values, e.g. a scroll pump or an elbow
      const lib = q ? libFor().filter(p => matches(p.name, q)).slice(0, 12) : [];
      $('#p-lib').innerHTML = lib.length ? '<h3>From the library</h3>' + lib.map(p => pbtn({ id: partPreset(p).id, label: p.name })).join('') : '';
      for (const el of $('#tools').children) {
        if (el.tagName === 'H3') { flush(); head = el; inGroup = false; continue; }
        if (el.tagName !== 'BUTTON') continue;
        const show = !q || el.dataset.id === 'lib' || matches(el.textContent + ' ' + el.title, q);
        el.hidden = !show; if (show && el.dataset.id !== 'select' && el.dataset.id !== 'lib') { any = true; inGroup = true; }
      }
      flush();
      $('#tools').classList.toggle('searching', !!q); // hits in folded groups show as well
      const none = $('#tools .none'), miss = [...new Set(ALL_PRESETS.filter(p => p.t && !PRESETS.includes(p) && !PRESETS.some(x => x.id === p.id) && matches(p.label + ' ' + (p.find || ''), q)))].filter((p, i, l) => l.findIndex(x => x.label === p.label) === i && (TYPES[p.t].only === 'phase') === (TYPES[l[0].t].only === 'phase')).slice(0, 3);
      none.hidden = any || lib.length || !q;
      none.textContent = !miss.length ? 'No part matches.' : `${miss.map(p => p.label).join(', ')}: only for ${TYPES[miss[0].t].only === 'phase' ? 'refrigerants, choose e.g. Propane' : isLiq() ? 'gases, choose e.g. Air' : 'liquids, choose e.g. Water'} under Substance at the top.`;
    });
    $('#p-q').addEventListener('keydown', ev => { if (ev.key === 'Enter') { const b = [...$('#tools').querySelectorAll('button')].find(x => !x.hidden && x.dataset.id && x.dataset.id !== 'select' && x.dataset.id !== 'lib'); if (b) b.click(); } });
    setMode(presetById(mode) ? mode : 'select'); // a part that does not fit the state is not offered
  }
  function optMenu() {
    const tick = (on, s) => (on ? '✓ ' : ' ') + s, lbl = (k, s) => tick(opts[k], s);
    const flipOpt = k => () => { opts[k] = !opts[k]; optMenu(); };
    const units = Object.keys(VAC.PRESS_UNITS), auto = autoUnit();
    const press = [['auto', `Automatic (${auto})`], ...units.map(u => [u, u + (/\(g\)/.test(u) ? ' – above the atmosphere' : ' absolute')])];
    menu('#m-opt', [[tick(panels.shown('tools'), 'Show parts'), () => panels.toggle('tools'), '1'], [tick(panels.shown('scope'), 'Show scope'), () => panels.toggle('scope'), '2'],
      [tick(panels.shown('side'), 'Show properties'), () => panels.toggle('side'), '3'], [tick(panels.isOnly(), 'Drawing only'), panels.only, '0'], [tick(false, 'Reset panels'), panels.reset], '-',
      [lbl('dots', 'Show flow dots'), flipOpt('dots')], [lbl('labels', 'Show labels'), flipOpt('labels')], [lbl('grid', 'Show grid'), flipOpt('grid')],
      [lbl('cvd', 'Colours for red-green colour blindness'), () => { flipOpt('cvd')(); try { localStorage.setItem('vacsim.cvd', opts.cvd ? '1' : '0'); } catch (_) { /* storage blocked */ } updateLegend(true); }], '-',
      ...(isLiq() ? [] : [{ h: 'Gas pressures in' }, ...press.map(([u, l]) => [tick(opts.press === u, l), () => { opts.press = u; try { localStorage.setItem('vacsim.press', u); } catch (_) { /* storage blocked */ } syncPressUnit(); showPressUnit(); }]), '-']),
      [isLiq() ? 'Restart gauge timers' : 'Restart gauge cycle timers', () => { sim.startTimer(); toast('Timers restarted'); }]]);
  }
  let panels = null;
  panels = window.initPanels(() => { if (panels) { optMenu(); if (app.tourI >= 0) placeTour(); } });
  optMenu();

  menu('#m-help', [['How it works', () => showText('How it works', HELP, true)], ['How accurate is it?', () => showText('How accurate is it?', ACCURACY, true)], ['Quick tour', () => startTour()]]);
  const tools = $('#tools');
  tools.addEventListener('click', ev => {
    const b = ev.target.closest('button');
    if (!b) return;
    closeMenus();
    if (b.classList.contains('fold')) { const g = b.textContent; folds[g] = !isFolded(g); try { localStorage.setItem('vacsim.folds', JSON.stringify(folds)); } catch (_) { /* storage blocked */ } foldGroups(); return; }
    if (b.dataset.id === 'lib') openLibrary(); else setMode(b.dataset.id);
  });

  // side panel
  function setRunning(r) { running = r; if (r) lastError = ''; app.cyclePause = false;
    const b = $('#b-run');
    b.innerHTML = r ? '<svg viewBox="0 0 11 12" aria-hidden="true"><path d="M1 0h3v12H1zM7 0h3v12H7z"/></svg>Pause' : '<svg viewBox="0 0 11 12" aria-hidden="true"><path d="M1 0 11 6 1 12Z"/></svg>Run';
    b.title = r ? 'Pause the simulation (Space)' : 'Continue the simulation (Space)';
    b.classList.toggle('primary', !r); // stands out while nothing moves
  }
  $('#b-run').addEventListener('click', () => setRunning(!running));
  function resetSim() { sim.reset(); sim.startTimer(); timerByReset = true; clearScope(); resume(); }
  $('#b-reset').addEventListener('click', resetSim);
  // Speed in fixed steps instead of a slider: one click or key per step, or any step directly from the list
  const speedName = v => `${v}×`;
  const perSecond = v => (v < 1 ? `1 s takes ${Math.round(1 / v)} s` : v === 1 ? 'real time' : `${v < 60 ? v + ' s' : v < 3600 ? +(v / 60).toPrecision(2) + ' min' : +(v / 3600).toPrecision(2) + ' h'} per second`);
  function showSpeed() {
    const v = SPEEDS[speedI], b = $('#speed-v');
    b.innerHTML = `${speedName(v)}<span> real time</span>`;
    b.title = `Simulation speed: ${perSecond(v)}. Click for all speeds`;
    b.setAttribute('aria-label', `Speed ${speedName(v)} real time`);
    $('#spd-dn').disabled = speedI === 0; $('#spd-up').disabled = speedI === SPEEDS.length - 1;
    menu('#m-speed', [{ h: 'Simulation speed (keys − and +)' }, ...SPEEDS.map((x, i) => [(i === speedI ? '✓ ' : '\u2003') + speedName(x), () => setSpeed(i), perSecond(x)])]);
  }
  function setSpeed(i) { speedI = clamp(i, 0, SPEEDS.length - 1); ownSpeed = true; showSpeed(); dirty = true; }
  initMenu($('.spd .menu'));
  $('#spd-dn').addEventListener('click', () => setSpeed(speedI - 1));
  $('#spd-up').addEventListener('click', () => setSpeed(speedI + 1));
  // examples with fast motions run slower; the next circuit goes back unless the speed was set by hand
  let ownSpeed = true;
  function exampleSpeed(v) {
    if (v == null && ownSpeed) return;
    ownSpeed = v == null; speedI = speedStep(v ?? 1); showSpeed();
  }
  // ---- Substance and state ---------------------------------------------------------------------------
  {
    const kind = ([k, u]) => (!u.gas ? 'Liquids' : k === 'water' ? 'Liquids' : ['CO2', 'propane', 'R134a'].includes(k) ? 'Refrigerants' : 'Gases'), all = Object.entries(SUBSTANCES).sort((a, b) => (b[0] === 'water') - (a[0] === 'water'));
    $('#sub').innerHTML = ['Gases', 'Liquids', 'Refrigerants'].map(g => `<optgroup label="${g}">${all.filter(x => kind(x) === g).map(([k, u]) => `<option value="${k}">${esc(u.name)}</option>`).join('')}</optgroup>`).join('');
  }
  const CUSTOM_F = [['rho', 'Density', 'kg/m³', 1], ['mu', 'Viscosity', 'mPa·s', 1e3], ['cp', 'Heat capacity', 'J/(kg·K)', 1], ['k', 'Thermal conductivity', 'W/(m·K)', 1], ['pv', 'Vapour pressure', 'bar abs.', 1]];
  $('#custom').innerHTML = CUSTOM_F.map(([k, l, u]) => `<label class="lab" for="cu_${k}">${esc(l)} <span class="u">${esc(u)}</span></label><input type="text" inputmode="decimal" id="cu_${k}">`).join('');
  for (const [k, , u, f] of CUSTOM_F) $('#cu_' + k).addEventListener('change', ev => {
    const v = parseNum(ev.target.value, u), bad = v == null || (k === 'pv' ? v < 0 : v <= 0);
    ev.target.setAttribute('aria-invalid', bad ? 'true' : 'false');
    if (bad) return;
    sim.custom = Object.assign({}, CUSTOM, sim.custom, { [k]: v / f }); changed();
  });
  function showPressUnit() { // fields, colours and scope follow
    app.editFor = null; const a = document.activeElement; if (a && a.closest('#info-edit')) a.blur();
    updateLegend(true); optMenu();
  }
  function syncMedium() {
    syncPressUnit();
    const liq = isLiq(), u = SUBSTANCES[sim.sub];
    $('#sub').value = sim.sub;
    $('#tamb').value = $('#tamb').defaultValue = sim.Tamb; $('#tamb').setAttribute('aria-invalid', 'false');
    $('#sel-row').hidden = !(u.sat && u.d.Tc > sim.Tamb);
    $('#sel').value = sim.sel;
    $('#custom').hidden = !u.custom;
    if (u.custom) for (const [k, , , f] of CUSTOM_F) $('#cu_' + k).value = +(Object.assign({}, CUSTOM, sim.custom)[k] * f).toPrecision(6);
    optMenu();
    $('#sc').setAttribute('aria-label', liq ? 'Temperature, flow and pressure over time' : 'Pressure over time');
    updateLegend(true); updateState();
  }
  // why the circuit is calculated as a gas or a liquid, and where the state would change
  function stateReason() {
    const u = SUBSTANCES[sim.sub], ph = sim.phase, w = isLiq() ? 'liquid' : 'gas';
    if (!u.gas) return 'Always calculated as a liquid; there are no data for its phase change.';
    if (!u.sat) return 'Always calculated as a gas.';
    if (sim.two) return 'Calculated with evaporation and condensation: pressure and energy of each point decide how much is vapour' + (sim.boiled ? ' (since the liquid reached its boiling point; Reset starts again as a liquid).' : '.') + ' Hover over a point to see its vapour share.';
    const at = ph.p != null ? `${isLiq() ? fmtBar(ph.p) + ' abs' : fmtP(ph.p * 1000)}, ${fmtT(ph.T)}` : '';
    const where = ph.el ? `“${elName(ph.el)}” (${at})` : `normal conditions (${at})`;
    const pv = VAC.psat(sim.sub, ph.T), lim = isFinite(pv) ? ` At ${fmtT(ph.T)} it is liquid above ${fmtBar(pv)} abs.` : ph.T >= u.d.Tc ? ` Above ${fmtT(u.d.Tc)} it is always a gas.` : '';
    if (ph.forced) return `Calculated as a ${w} because you chose it, although ${where} says otherwise.${lim}`;
    return `Calculated as a ${w}, from ${where}.${lim}` + (ph.mixed ? ' Other supplies or chambers start in the other state; that change is calculated only with State set to Automatic.' : '');
  }
  let stateKey = '', shownMass = false;
  function updateState() {
    const limits = sim.elements.map(e => ((e._warns || []).find(w => w.state) || {}).state).filter(Boolean), n = limits.length, off = sim.elements.filter(e => e._off).length;
    const txt = sim.two ? 'liquid + vapour' : isLiq() ? 'liquid' : 'gas', why = stateReason();
    const key = [txt, n, off, why].join('|');
    if (key === stateKey) return;
    stateKey = key;
    const el = $('#state');
    el.textContent = txt + (n ? ` ⚠ ${['boils', 'condenses'].find(x => limits.includes(x)) || (sim.two ? 'limit' : 'changes state')}` : ''); el.className = n ? 'warn' : '';
    el.title = why;
    $('#state-why').textContent = why + (n ? ` ${n} part${n > 1 ? 's' : ''} ${sim.two ? 'reach the limit of the tables' : 'would change the state'} (marked red); that is not calculated here.` : '') +
      (off ? ` ${off} part${off > 1 ? 's do' : ' does'} not fit and ${off > 1 ? 'are' : 'is'} left out.` : '');
  }
  // rebuild palette, units and scope when the substance changed between gas and liquid
  function syncPhase() {
    $('#c-ph').hidden = !sim.two;
    if (byMass() !== shownMass) { shownMass = byMass(); for (const t of scope.traces) { const e = sim.elements.find(x => x.id === t.id), u = e && traceOf(e)[0]; if (e && u !== t.unit) { t.unit = u; t.t = []; t.v = []; } } }
    const evap = VAC.canPhase(sim.sub, sim.sel), other = sim.domain !== shownPhase;
    if (!other && evap === shownEvap) return false;
    shownPhase = sim.domain; shownEvap = evap;
    PRESETS = presetsNow();
    for (const t of scope.traces) { const e = sim.elements.find(x => x.id === t.id); if (e) t.unit = traceOf(e)[0]; }
    dropRefs(); clearScope(); dropCycle();
    buildDrawUI(); syncMedium(); renderCycle();
    const e = app.editFor;
    if (e) { app.editFor = null; const box = $('#info-edit'); if (box.contains(document.activeElement)) document.activeElement.blur(); box.innerHTML = ''; updateInfo(); } // fields change their units
    return other;
  }
  let legendKey = '';
  function updateLegend(force) {
    const liq = isLiq();
    const lin = !liq && gaugeUnit(), key = liq && app.byP ? 'p' + fmtBarG(prange.lo) + fmtBarG(prange.hi) : liq ? trange.lo.toFixed(1) + '/' + trange.hi.toFixed(1) : VAC.pressUnit() + (lin ? fmtP(prange.lo) + fmtP(prange.hi) : '');
    if (!force && key === legendKey) return;
    legendKey = key;
    const top = liq ? 235 : 270, stops = Array.from({ length: 13 }, (_, i) => shade(top * i / 12, top));
    $('#legend .bar').style.background = `linear-gradient(${stops})`;
    $('#legend .unit').textContent = liq ? (app.byP ? 'bar(g)' : 'Temperature') : VAC.pressUnit();
    // highest value on top; the pressure marks sit where hueOf() puts their colour
    $('#legend .ticks').innerHTML = (liq && app.byP ? [[0, fmtNum(prange.hi)], [1, fmtNum(prange.lo)]] : liq ? [[0, fmtT(trange.hi)], [1, fmtT(trange.lo)]] : lin ? [[0, fmtNum(shown(prange.hi, 'mbar'))], [1, fmtNum(shown(prange.lo, 'mbar'))]] : (VAC.pressUnit() === 'Pa' ? [5, 2, -1, -4, -8] : [VAC.pressUnit() === 'Torr' ? 2 : 3, 0, -3, -6, -10]).map(d => [(3 - Math.log10(VAC.fromPress(10 ** d))) / 13, d ? '10' + sup(d) : '1']))
      .map(([y, x]) => `<span style="top:${(y * 100).toFixed(1)}%">${esc(x)}</span>`).join(' ');
  }
  // pointers on the colour scale: present value of every scope curve with that unit, in the colour of the curve
  function updatePointers() {
    const liq = isLiq(), box = $('#legend .ptr'), l = [];
    for (const tr of scope.traces) {
      const v = tr.v[tr.v.length - 1];
      if (tr.unit !== (liq ? (app.byP ? 'bar' : '°C') : 'mbar') || !isFinite(v)) continue;
      l.push([traceCol(tr), clamp(liq && !app.byP ? (trange.hi - v) / (trange.hi - trange.lo) : liq || gaugeUnit() ? (prange.hi - v) / (prange.hi - prange.lo) : (3 - Math.log10(Math.max(v, 1e-14))) / 13, 0, 1)]);
    }
    while (box.children.length > l.length) box.lastChild.remove();
    while (box.children.length < l.length) box.append(document.createElement('i'));
    l.forEach(([col, y], i) => { box.children[i].style.background = col; box.children[i].style.top = (y * 100).toFixed(1) + '%'; });
  }
  function changeMedium(fn) {
    const before = isLiq(), off0 = sim.elements.filter(e => e._off).length;
    fn(); changed(); syncMedium();
    const off = sim.elements.filter(e => e._off).length;
    if (isLiq() !== before || off !== off0) toast(`${SUBSTANCES[sim.sub].name.replace(/…$/, '')}: calculated as a ${isLiq() ? 'liquid' : 'gas'}` + (off ? `. ${off} part${off > 1 ? 's' : ''} that only work${off > 1 ? '' : 's'} with a ${isLiq() ? 'gas' : 'liquid'} ${off > 1 ? 'are' : 'is'} kept but left out` : ''), ['Undo', undo]);
  }
  $('#sub').addEventListener('change', ev => changeMedium(() => { sim.sub = ev.target.value; sim.sel = 'auto'; }));
  $('#sel').addEventListener('change', ev => changeMedium(() => { sim.sel = ev.target.value; }));
  $('#tamb').addEventListener('change', ev => {
    const v = parseNum(ev.target.value, '°C'), bad = v == null || v <= -273.15;
    ev.target.setAttribute('aria-invalid', bad ? 'true' : 'false');
    if (!bad) changeMedium(() => { sim.Tamb = v; });
  });
  $('#s-logt').addEventListener('change', ev => { scope.logT = ev.target.checked; });
  $('#s-clear').addEventListener('click', clearScope);
  function keepRun() {
    const tr = scope.traces.filter(t => t.t.length > 1);
    if (!tr.length) { toast('Nothing to keep yet – run the simulation first'); return; }
    scope.refs = tr.map(t => ({ t: t.t.slice(), v: t.v.slice(), color: t.color, unit: t.unit }));
    scope.refLabel = 'run kept at ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    $('#s-ref').hidden = false;
    toast('Run kept as dashed reference – change the circuit and run again to compare');
  }
  $('#s-keep').addEventListener('click', keepRun);
  $('#s-ref').addEventListener('click', dropRefs);
  $('#z-in').addEventListener('click', () => zoomAt(app.W / 2, app.H / 2, 1.25));
  $('#z-out').addEventListener('click', () => zoomAt(app.W / 2, app.H / 2, 0.8));
  $('#z-fit').addEventListener('click', fit);

  // Cycle: running and editing it (js/cycle.js)
  const { resume, dropCycle, elLabel, tickCycle, cycleEnd, renderCycle } = add(VAC.cycle);

  // Steady state, variants and charts (js/analysis.js)
  const { hasCurve, pumpCurve } = add(VAC.analysis);

  // Table of results and PDF report (js/design-report.js)
  const { openResults, pdfReport } = add(VAC.designReport);

  // Saving in the browser (js/projects.js)
  const { KEY, save, openProjects, restoreSaved } = add(VAC.projectStore);

  // ---- Empty state -----------------------------------------------------------------------------
  let wasEmpty = null;
  function updateEmpty() {
    const em = !sim.elements.length;
    if (em !== wasEmpty) { wasEmpty = em; $('#empty').hidden = !em; }
  }
  const TOPICS = { Pneumatics: 'pneu', 'Vacuum gripping': 'grip', Hydraulics: 'hydr', 'Liquid cooling': 'loop', Ventilation: 'fan', Vacuum: 'cycle', Refrigeration: 'fridge' };
  $('#e-ex').innerHTML = Object.entries(TOPICS).map(([n, id]) => `<button type="button" data-ex="${id}">${n}</button>`).join('');
  $('#e-ex').addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) loadExample(VAC_EXAMPLES.find(e => e.id === b.dataset.ex)); });
  $('#e-tour').addEventListener('click', () => startTour());

  // Quick tour (js/tour.js)
  const { TOUR_KEY, placeTour, startTour } = add(VAC.tour);

  // ---- Main loop ---------------------------------------------------------------------------------
  let last = performance.now(), saveT = 0;
  // The simulation chooses its own steps (Sim.next), so the result does not depend on the speed. If the computer is too slow, the
  // clock runs slower. While a cycle is measured, its conditions are checked at least this often.
  const BUDGET = 25; // ms of calculation per picture
  function advance(simDt) {
    const end = performance.now() + BUDGET, most = sim.two ? 2 : app.crun && !app.crun.done ? (isLiq() ? 0.2 : 0.05) : Infinity;
    for (let left = simDt; left > 1e-9 * simDt && performance.now() < end;) {
      left -= sim.next(Math.min(left, most));
      if (app.crun && !app.crun.done) { tickCycle(); if (app.crun.done) break; } else sampleScope();
    }
    if (app.crun && app.crun.done && !app.crun.shown) cycleEnd();
  }
  // Any error ends here: pause and say so. The next picture is ordered first, so the page never stands still.
  let lastError = '';
  function failed(err) {
    setRunning(false);
    if (String(err) === lastError) return; // the same one with every picture
    lastError = String(err); console.error(String(err), err);
    toast(`Paused, because the calculation failed (${err.message}). Your circuit is kept. Undo the last change or press Run to go on.`, undoStack.length ? ['Undo', undo] : undefined);
  }
  function frame(now) {
    requestAnimationFrame(frame);
    const realDt = Math.min((now - last) / 1000, 0.1);
    last = now;
    try {
      if (running && sim.net) advance(SPEEDS[speedI] * realDt);
      $('#clock').textContent = 't = ' + fmtTime(sim.t);
      render(realDt);
      drawScope();
      app.infoTimer += realDt;
      if (app.infoTimer > 0.15) { app.infoTimer = 0; updateInfo(); updateLegend(); updatePointers(); updateState(); updateEmpty(); if (app.crun) renderCycle(); }
    } catch (err) { failed(err); }
    saveT += realDt;
    if (saveT > 2 && dirty) { saveT = 0; dirty = false; save(); }
  }

  // the timed autosave can be up to 2 s behind: save at once when the page is hidden or closed
  addEventListener('pagehide', () => { if (dirty) { dirty = false; save(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && dirty) { dirty = false; save(); } });

  // another tab has saved its circuit
  let toldTabs = false;
  addEventListener('storage', ev => {
    if (ev.key !== KEY || toldTabs) return;
    toldTabs = true;
    toast('FluidCircuit is open in another tab, too. Each tab keeps its own circuit; the one changed last opens in a new tab', ['Save this one…', () => openProjects()]);
  });

  window.vacsim = { sim, view, scope, opts, select: e => { selection = new Set([e]); updateInfo(); }, edit: e => openEdit(e) }; // handle for tests and the console
  resize();
  buildDrawUI();
  recorded = stateNow();
  if (!restoreSaved()) loadExample(VAC_EXAMPLES.find(e => e.id === 'pneu')); // first visit: a circuit that most engineers know;
  undoStack = []; redoStack = []; recorded = stateNow();
  syncMedium();
  renderCycle();
  showSpeed();
  setMode('select');
  setRunning(true);
  updateEmpty();
  let seen = true;
  try { seen = !!localStorage.getItem(TOUR_KEY); } catch (_) { /* storage unavailable */ }
  if (!seen) setTimeout(() => { toast('New here? A 1-minute tour shows the main controls.', ['Take the tour', startTour]); try { localStorage.setItem(TOUR_KEY, '1'); } catch (_) { /* storage unavailable */ } }, 600);
  requestAnimationFrame(t => { last = t; requestAnimationFrame(frame); });
  addEventListener('hashchange', openLink); // a link pasted into a tab that already shows FluidCircuit
  openLink();
})();
