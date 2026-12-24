/* Editor, renderer and scope of FluidCircuit.
 * The internal id stays "vacsim" (localStorage keys, app field in files, window.vacsim):
 * renaming it would lose circuits and parts already saved in browsers. */
(function () {
  'use strict';
  const { TYPES, GAUGES, MATERIALS, Sim, fmtP, fmtQ, fmtNum, fmtTime, clamp, SUBSTANCES, CUSTOM, PATM, fmtBar, fmtBarG, fmtLmin, fmtT, fmtW } = VAC;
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

  // ---- Presets (toolbar + Draw menu) ---------------------------------------
  // ph: offered only while the substance is gaseous / liquid; parts whose type fits one state only follow from TYPES[t].only
  // find: other names, for the search field and the tooltip
  const VF = 'valve, angle or gate valve, ball valve, shut-off valve, datasheet valve, fitting, coupling, connector, elbow, bend, filter, silencer, muffler, throttle, switch, resistor, bypass, dryer, tap, faucet, stopcock, butterfly valve, flap, damper, diaphragm valve, radiator valve, lubricator, strainer, quick connector, coupling, bleed valve, bellows valve';
  const ALL_PRESETS = [
    { id: 'select', label: 'Select', key: 'Escape' },
    { id: 'lib', label: 'Parts library…', key: 'y' },
    { g: 'Lines & valves' },
    { id: 'wire', t: 'wire', label: 'Connection', key: 'w', q: 1, find: 'ideal line, wire, joint, tee, T-piece, manifold, distributor, flow divider, splitter, valve block, conductor, node, junction' },
    { id: 'pipe', t: 'pipe', label: 'Pipe / hose', key: 'p', q: 1, find: 'tube, tubing, line, bellows, duct, elbow, bend, riser, height, resistor, inductor, cable' },
    // one block for everything that only resists the flow; the inspector offers bore or datasheet values and whether it can be switched
    { id: 'valve', t: 'valve', label: 'Valve / fitting', key: 'v', q: 1, ph: 'gas', find: VF },
    { id: 'valve', t: 'cvalve', label: 'Valve / fitting', key: 'v', q: 1, ph: 'liquid', find: VF, p: { spec: 'kv', Kv: 1.5 } },
    { id: 'valve3', t: 'valve3', label: '3/2 valve', key: 'x', find: 'three-way valve, changeover valve, solenoid valve, vent valve, relay, pilot valve' },
    { id: 'valve4', t: 'valve4', label: '4/2, 5/2 valve', find: 'directional valve, four-way valve, five-way valve, spool valve, solenoid valve, cylinder valve, manifold, relay, pilot valve' },
    { id: 'check', t: 'check', label: 'Check valve', find: 'non-return valve, one-way valve, diode' },
    { id: 'regulator', t: 'regulator', label: 'Pressure regulator', find: 'reducing valve, pressure reducer, controller, air preparation, service unit, FRL, voltage regulator' },
    { id: 'relief', t: 'relief', label: 'Relief valve', find: 'safety valve, overpressure valve, overflow valve, pressure limiter, back pressure, bypass, fuse, circuit breaker' },
    { id: 'needle', t: 'needle', label: 'Needle valve', key: 'n', find: 'variable leak valve, dosing valve, throttle, flow control valve, proportional valve, servo valve, control valve, variable resistor, potentiometer, bypass' },
    { id: 'orifice', t: 'orifice', label: 'Orifice', key: 'o', find: 'aperture, nozzle, restrictor, throttle, resistor, air gun, blow-off, spray nozzle, leak hole, sprinkler, injector, jet, air knife' },
    { g: 'Volumes & supplies' },
    { id: 'chamber', t: 'chamber', label: 'Chamber', key: 'k', find: 'vessel, tank, volume, reservoir, receiver, accumulator, buffer, capacitor, expansion vessel, air spring, dryer' },
    { id: 'atm', t: 'source', label: 'Atmosphere', key: 'a', ph: 'gas', find: 'ambient air, exhaust, outlet, open end, ground, earth, vent, silencer, muffler, drain' },
    { id: 'bottle', t: 'source', label: 'Gas supply', ph: 'gas', find: 'compressed air, compressor, shop air, bottle, cylinder, gas bottle, gas cylinder, constant pressure, voltage source, battery', p: { p: 1500, name: 'Gas supply' } },
    { id: 'supply', t: 'source', label: 'Supply', key: 'a', ph: 'liquid', find: 'tap water, cooling water, chiller, constant pressure, voltage source, battery, water mains', p: { p: 5013, name: 'Supply' } },
    { id: 'return', t: 'source', label: 'Return / open tank', ph: 'liquid', find: 'sump, reservoir, expansion tank, drain, outlet, ground, pressure of a closed loop', p: { name: 'Return' } },
    { id: 'accu', t: 'accu', label: 'Accumulator', find: 'hydraulic accumulator, expansion vessel, pressure tank, bladder, diaphragm, pulsation damper, buffer, capacitor, energy storage, water hammer', p: { name: 'Accumulator' } },
    { id: 'leak', t: 'leak', label: 'Leak', key: 'l', find: 'leakage, leak test, tightness, seal, pressure loss over time' },
    { id: 'mfc', t: 'mfc', label: 'Gas inlet (MFC)', key: 'm', find: 'current source, constant flow, dosing, mass flow controller' },
    { g: 'Pumps' },
    { id: 'rotary', t: 'rotary', label: 'Backing pump', key: 'r', find: 'vacuum pump, roughing pump, fore pump, rotary vane, scroll, diaphragm or screw pump, suction' },
    { id: 'ejector', t: 'ejector', label: 'Vacuum ejector', find: 'vacuum generator, venturi, suction, jet pump, vacuum pump with compressed air, gripper' },
    { id: 'lpump', t: 'lpump', label: 'Centrifugal pump', key: 'u', find: 'circulation pump, water pump, voltage source', p: { H0: 10, Qmax: 20 } },
    { id: 'lgear', t: 'lpump', label: 'Gear pump', find: 'positive displacement pump, metering pump, piston pump, current source, constant flow, hydraulic pump', p: { kind: 'positive', name: 'Gear pump' } },
    { id: 'fan', t: 'fan', label: 'Fan', find: 'blower, ventilator, side channel blower, ventilation, duct, cabinet cooling, extraction, vacuum cleaner' },
    { g: 'High-vacuum pumps' },
    { id: 'roots', t: 'roots', label: 'Roots', key: 'b', find: 'blower, booster' },
    { id: 'turbo', t: 'turbo', label: 'Turbo', key: 't', find: 'turbomolecular pump' },
    { id: 'diffusion', t: 'diffusion', label: 'Diffusion', key: 'f' },
    { id: 'cryo', t: 'cryo', label: 'Cryo', key: 'c' },
    { id: 'ion', t: 'ion', label: 'Ion pump', key: 'i' },
    { g: 'Cooling' },
    { id: 'lpart', t: 'lpart', label: 'Cooled part', key: 'k', q: 1, find: 'heat sink, cold plate, cooling plate, cooling block, water block, heat load, heater, boiler, heating element, heat source, motor, drive, inverter, power electronics, brake, housing', p: { dch: 10 } },
    { id: 'radiator', t: 'radiator', label: 'Radiator', find: 'heat exchanger, cooler, chiller, fan, blower, thermal resistance' },
    { g: 'Drives' },
    { id: 'speed', t: 'needle', label: 'Speed controller', find: 'one-way flow control valve, throttle check valve, exhaust throttle, meter-out', p: { back: true, amax: 5, open: 20, name: 'Speed controller' } },
    { id: 'cyl', t: 'cyl', label: 'Cylinder', find: 'actuator, piston, ram, jack, linear drive, press, clamp, pneumatic, hydraulic, motor, lift, gas spring, force, weight' },
    { id: 'hmotor', t: 'hmotor', label: 'Hydraulic motor', find: 'gear motor, orbital motor, piston motor, rotary drive, rotary actuator, gearbox, winch, conveyor, torque, speed, rpm' },
    { id: 'cup', t: 'cup', label: 'Suction cup', find: 'vacuum gripper, suction pad, vacuum cup, handling, pick and place, lifting, clamping, holding force, weight' },
    { g: 'Refrigeration' },
    { id: 'compressor', t: 'compressor', label: 'Compressor', find: 'refrigerator, heat pump, air conditioner, chiller', p: { c: 5, eta: 45 } },
    { id: 'condenser', t: 'condenser', label: 'Condenser' },
    { id: 'txv', t: 'txv', label: 'Expansion valve' },
    { id: 'evaporator', t: 'evaporator', label: 'Evaporator' },
    { id: 'receiver', t: 'receiver', label: 'Receiver / filling' },
    { g: 'Gauges & sensors' },
    { id: 'gauge', t: 'gauge', label: 'Pressure gauge', key: 'g', find: 'manometer, pressure sensor, transmitter, voltmeter, pressure switch, vacuum switch', p: { kind: 'mano' } },
    // one entry for the gauges with a limited range; the inspector offers the kinds
    { id: 'pirani', t: 'gauge', label: 'Vacuum gauge', find: 'Pirani, capacitance diaphragm gauge, ion gauge, combi gauge, sensor', p: { kind: 'pirani' } },
    { id: 'lflow', t: 'lflow', label: 'Flow meter', key: 'q', find: 'flow sensor, ammeter, flow switch, rotameter' },
    { id: 'ltemp', t: 'ltemp', label: 'Temperature sensor', key: 'h', find: 'thermometer, thermocouple, thermostat, temperature switch, Pt100' },
  ];
  const fits = (t, params) => !VAC.offReason(Object.assign({ t }, params), sim.domain, VAC.canPhase(sim.sub, sim.sel));
  function presetsNow() {
    const l = ALL_PRESETS.filter(p => !p.t || ((!p.ph || p.ph === sim.domain) && fits(p.t, p.p)));
    return l.filter((p, i) => !p.g || (l[i + 1] && !l[i + 1].g)); // no empty groups
  }
  let PRESETS = presetsNow();
  const presetById = id => PRESETS.find(p => p.id === id) || libPresets.get(id);

  // ---- Colours of circuit, scope and charts -----------------------------------
  // one set for the light and one for the dark system setting; screen is --screen in style.css. The PDF report always uses LIGHT.
  const DARK = {
    screen: '#101a1e', plate: 'rgba(16,26,30,.85)', grid: '#26343a', ink: '#e8eef4', body: '#c9d2dc', label: '#9aa6b4', off: '#68727e',
    warn: '#ff6b5b', note: '#ffb38a', leak: '#ff9b7a', channel: '#cfe8ff', acc: '#46c8ff', dot: '#ffd23f', sel: 'rgba(70,200,255,.35)', hov: 'rgba(255,255,255,.12)',
    lcd: '#1a1405', lcdLine: '#5c4a12', lcdInk: '#ffc94a', lcdDim: '#a08440', timer: '#06121a', timerLine: '#1b5a78', timerInk: '#46c8ff', timerDim: '#7fa8bd',
    axis: '#93a4a8', rule: '#223037', frame: '#33454c', cross: '#ffffff55', area: 'rgba(70,200,255,.09)',
    traces: ['#ffc94a', '#46c8ff', '#ff6b9a', '#7cf29c', '#c99bff', '#ff9b4a'], light: () => 58, cvd: [60, 75],
  };
  const LIGHT = {
    screen: '#ffffff', plate: 'rgba(255,255,255,.88)', grid: '#d3dad9', ink: '#1c2528', body: '#3f4b50', label: '#4f5c61', off: '#8b979b',
    warn: '#b3261e', note: '#a8430f', leak: '#b8431a', channel: '#2f4a5c', acc: '#0a6fb8', dot: '#1c2528', sel: 'rgba(10,111,184,.25)', hov: 'rgba(28,37,40,.1)',
    lcd: '#fff4d1', lcdLine: '#d2ab4c', lcdInk: '#6b4600', lcdDim: '#8a6a2a', timer: '#e8f4fb', timerLine: '#8fbdd8', timerInk: '#0a5f9e', timerDim: '#456a80',
    axis: '#4f5c61', rule: '#e1e6e5', frame: '#b3bcba', cross: '#1c252866', area: 'rgba(10,111,184,.08)',
    traces: ['#946200', '#0a6fb8', '#c2255c', '#1c7c3a', '#7a3fc4', '#cc4408'], light: h => lightOf[Math.round(h)], cvd: [25, 50],
  };
  // yellow, green and cyan are bright: on white every hue is darkened until it reaches a contrast of 3.2 : 1
  const lightOf = Array.from({ length: 361 }, (_, h) => {
    const lin = v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    for (let l = 52; ; l--) {
      const a = 0.85 * Math.min(l, 100 - l) / 100, ch = n => { const k = (n + h / 30) % 12; return lin(l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
      if (1.05 / (0.2126 * ch(0) + 0.7152 * ch(8) + 0.0722 * ch(4) + 0.05) >= 3.2) return l;
    }
  });
  const lightMode = matchMedia('(prefers-color-scheme: light)');
  let C = lightMode.matches ? LIGHT : DARK;

  // ---- Pressure colours ----------------------------------------------------
  // Unit for the pressures of gases (Options). Automatic: compressed-air circuits in bar above the atmosphere, others in mbar absolute
  const gaugeUnit = () => /\(g\)$/.test(VAC.pressUnit());
  try { opts.press = localStorage.getItem('vacsim.press') || 'auto'; } catch (_) { /* storage blocked */ }
  const ventilated = () => !isLiq() && sim.elements.some(e => e.t === 'fan') && !sim.elements.some(e => TYPES[e.t].pump && e.t !== 'fan' && !e._off);
  const autoUnit = () => (ventilated() ? 'Pa(g)' : compressed() ? 'bar(g)' : 'mbar');
  const compressed = () => !isLiq() && !sim.elements.some(e => TYPES[e.t].pump && !e._off) && sim.elements.some(e => (e.t === 'source' ? e.p : e.t === 'chamber' ? e.p0 : 0) > 1100);
  function syncPressUnit() { // true if it changed
    const u = opts.press === 'auto' ? autoUnit() : opts.press;
    if (u === VAC.pressUnit()) return false;
    VAC.setPressUnit(u); return true;
  }
  // a value of a sensor in the unit it is shown in: pressure of a gas (mbar), of a liquid (bar), flow of a gas (sl/min, in ventilation m³/h)
  const inM3h = u => u === 'sl/min' && VAC.pressUnit() === 'Pa(g)';
  const shownUnit = u => (u === 'mbar' ? VAC.pressUnit() : u === 'bar' ? 'bar(g)' : inM3h(u) ? 'm³/h' : u);
  const scaleOf = u => (u === 'mbar' ? VAC.toPress : inM3h(u) ? v => v * 0.06 : v => v);
  const shown = (v, u) => (typeof v === 'number' && scaleOf(u)(v) !== v ? +scaleOf(u)(v).toPrecision(8) : v);
  const unshown = (v, u) => (u === 'mbar' ? +VAC.fromPress(v).toPrecision(8) : inM3h(u) ? +(v / 0.06).toPrecision(8) : v);
  const prange = { lo: PATM, hi: PATM + 1000 }; // gauge pressures: linear scale over the pressures in the circuit
  const hueOf = p => gaugeUnit() ? 270 * (1 - clamp((p - prange.lo) / (prange.hi - prange.lo), 0, 1)) : 270 * (1 - clamp((Math.log10(Math.max(p, 1e-14)) + 10) / 13, 0, 1));
  try { opts.cvd = localStorage.getItem('vacsim.cvd') === '1'; } catch (_) { /* storage blocked */ }
  // Colour of a value; h from 0 (highest) to top (lowest value). For colour-blind users from dark blue over magenta to bright orange:
  // simulated red- or green-blindness, values 30 % of the scale apart differ at least twice as much as with the rainbow
  const shade = (h, top, a) => { const s = 1 - h / top, x = opts.cvd ? (240 + 165 * s) % 360 : h, l = opts.cvd ? Math.min(C.cvd[0] + (C.cvd[1] - C.cvd[0]) * s, C === LIGHT ? C.light(x) : 100) : C.light(x); return `hsl(${x.toFixed(0)} 85% ${l.toFixed(0)}%${a != null ? ' / ' + a : ''})`; };
  const pcol = (p, a) => shade(hueOf(p), 270, a);
  const trange = { lo: 18, hi: 22 };
  const thue = t => 235 * (1 - clamp((t - trange.lo) / (trange.hi - trange.lo), 0, 1));
  const tcol = (t, a) => shade(thue(t), 235, a);
  const tOf = (e, i = 0) => (sim.net && e._n ? sim.net.nodes[e._n[i]].T : 20);
  // liquids: temperature, but pressure while everything has the same temperature
  let byP = false;
  const lcol = (p, a) => { const h = 235 * (1 - clamp((p - prange.lo) / (prange.hi - prange.lo), 0, 1)); return shade(h, 235, a); };
  const ncol = (e, i, a) => (isLiq() ? (byP ? lcol(pOf(e, i), a) : tcol(tOf(e, i), a)) : pcol(pOf(e, i), a));
  function updateTRange() {
    if (!isLiq() && sim.net && gaugeUnit()) {
      const l = sim.net.nodes.filter(x => x.conn).map(x => x.p);
      prange.lo = Math.min(PATM, ...l); prange.hi = Math.max(PATM + (VAC.pressUnit() === 'Pa(g)' ? 0.1 : 100), ...l);
    }
    if (!isLiq() || !sim.net) return;
    let lo = Infinity, hi = -Infinity;
    for (const n of sim.net.nodes) { lo = Math.min(lo, n.T); hi = Math.max(hi, n.T); }
    for (const e of sim.elements) if (e.t === 'lpart' && e.T != null) { lo = Math.min(lo, e.T); hi = Math.max(hi, e.T); }
    for (const e of sim.elements) if (e.t === 'evaporator' && sim.two) { const t = TYPES.evaporator.T(e, sim); lo = Math.min(lo, t); hi = Math.max(hi, t); }
    if (!isFinite(lo)) { lo = 18; hi = 22; }
    const same = hi - lo < 0.5;
    if (hi - lo < 2) { const m = (hi + lo) / 2; lo = m - 1; hi = m + 1; }
    trange.lo = lo; trange.hi = hi;
    byP = !sim.two && same && !sim.elements.some(e => ['lpart', 'radiator', 'ltemp'].includes(e.t));
    if (byP) { const l = sim.net.nodes.filter(x => x.conn).map(x => x.p); prange.lo = Math.min(0, ...l); if (prange.lo > -5e-3) prange.lo = 0; prange.hi = Math.max(0.1, ...l); }
  }

  // ---- Canvas setup -------------------------------------------------------
  const cv = $('#cv');
  let cx = cv.getContext('2d'); // partIcon() draws the symbols of the palette through it as well
  const sc = $('#sc'); let sx = sc.getContext('2d');
  let W = 0, H = 0, SW = 0, SH = 0, DPR = 1;
  function resize() {
    const v = { ...view }; fit(); // a drawing that fills the view fills it again in the new size; a view set by hand stays
    const fitted = ['s', 'ox', 'oy'].every(k => Math.abs(view[k] - v[k]) < 1e-6);
    DPR = window.devicePixelRatio || 1;
    const r = cv.getBoundingClientRect();
    W = r.width; H = r.height;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    const r2 = sc.getBoundingClientRect();
    SW = r2.width; SH = r2.height;
    sc.width = Math.round(SW * DPR); sc.height = Math.round(SH * DPR);
    if (fitted) fit(); else Object.assign(view, v);
  }
  const ro = new ResizeObserver(() => { resize(); render(0); drawScope(); }); // a new size empties the canvases: draw before they are shown
  ro.observe(cv); ro.observe(sc);

  const toWorld = (mx, my) => ({ x: (mx - view.ox) / view.s, y: (my - view.oy) / view.s });
  const snap = v => Math.round(v / GRID) * GRID;
  const sup = n => String(n).replace(/./g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'['0123456789'.indexOf(c)] || (c === '-' ? '⁻' : c));

  // ---- Element helpers -----------------------------------------------------
  // usual sizes for liquids and compressed air; the standard values of the parts are those of vacuum lines
  const usual = t => (isLiq() && /^oil/.test(sim.sub) ? { pipe: { dmm: 10 }, cyl: { dbore: 40, drod: 25, stroke: 300, load: 5000, mass: 50 }, valve4: { Kv: 3 }, lpump: { prelief: 200 }, relief: { pset: 1e5 + 1013 }, accu: { ppre: 6e4 + 1013, gasn: 'fast' }, regulator: { pset: 5e4 + 1013 }, needle: { amax: 10, open: 50 } } : isLiq() ? { pipe: { dmm: 10 }, cyl: { dbore: 40, drod: 25, stroke: 300, load: 500, mass: 50 }, valve4: { Kv: 3 }, needle: { amax: 50, open: 50 } } : VAC.pressUnit() === 'Pa(g)' ? { pipe: { dmm: 100, lm: 2 }, valve: { dmm: 100, lmm: 100 }, orifice: { dia: 50 }, chamber: { V: 200 } } : gaugeUnit() ? { pipe: { dmm: 6 }, valve: { dmm: 6, lmm: 20 }, chamber: { V: 2 }, leak: { QL: 10 * VAC.PATM / 60000 }, needle: { amax: 5, open: 50 } } : {})[t];
  function newElement(preset, x1, y1, x2, y2) {
    const T = TYPES[preset.t];
    const e = { id: nextId++, t: preset.t, x1, y1, x2, y2 };
    for (const p of T.params) e[p.k] = p.def;
    Object.assign(e, icon ? {} : usual(preset.t), preset.p || {});
    if (preset.id === 'bottle' && !icon && !sim.elements.some(x => TYPES[x.t].pump && x.t !== 'fan')) e.p = 7013; // compressed air; beside a vacuum pump it is for venting
    return e;
  }
  function geom(e) {
    const dx = e.x2 - e.x1, dy = e.y2 - e.y1, L = Math.hypot(dx, dy) || 1;
    const ux = dx / L, uy = dy / L;
    let nx = -uy, ny = ux;
    if (ny < -0.01 || (Math.abs(ny) < 0.01 && nx < 0)) { nx = -nx; ny = -ny; }
    return { dx, dy, L, ux, uy, nx, ny, mx: (e.x1 + e.x2) / 2, my: (e.y1 + e.y2) / 2 };
  }
  const typeName = e => (VAC.isValve(e) ? (e.sw === false ? 'Fitting' : 'Valve') : e.t === 'lpump' ? (e.kind === 'positive' ? 'Gear pump' : 'Centrifugal pump') : e.t === 'source' && e.p != null ? (Math.abs(e.p - VAC.PATM) < 1 ? (isLiq() ? 'Return / open tank' : 'Atmosphere') : isLiq() ? 'Supply' : 'Gas supply') : e.t === 'gauge' && e.kind !== 'mano' ? 'Vacuum gauge' : TYPES[e.t].name);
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
  const stateNow = () => ({ design: design(), project: curProject, traces: scope.traces.map(t => t.id) });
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
    sim.cycle = d.cycle || { steps: [] }; setNotes(d.notes || ''); curProject = d.project || '';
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

  // ---- Hit testing -----------------------------------------------------------
  function distSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
    const t = l2 ? clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1) : 0;
    return Math.hypot(px - x1 - t * dx, py - y1 - t * dy);
  }
  function bodyDist(e, w) {
    if (e.t === 'cyl') { // the body lies beside the line
      const g = geom(e), dx = w.x - g.mx, dy = w.y - g.my;
      return Math.hypot(Math.max(0, Math.abs(dx * g.ux + dy * g.uy) - CYL), Math.max(0, Math.abs(dx * g.nx + dy * g.ny + 17) - 15));
    }
    if (TYPES[e.t].n !== 1) return Infinity;
    if (e.t === 'chamber') {
      const ddx = Math.abs(w.x - e.x2) - 42, ddy = Math.abs(w.y - e.y2) - 24;
      return Math.max(ddx, ddy, 0) === 0 ? 0 : Math.hypot(Math.max(ddx, 0), Math.max(ddy, 0));
    }
    return Math.max(0, Math.hypot(w.x - e.x2, w.y - e.y2) - 16);
  }
  function boxDist4(e, w) { const l = VAC.leadsOf(e); return Math.hypot(...['x', 'y'].map(k => { const v = l.map(p => p[k]); return Math.max(Math.min(...v) - w[k], w[k] - Math.max(...v), 0); })); }
  function hitElement(w) {
    let best = null, bd = 9 / view.s + 2;
    for (let i = sim.elements.length - 1; i >= 0; i--) {
      const e = sim.elements[i];
      const d = Math.min(distSeg(w.x, w.y, e.x1, e.y1, e.x2, e.y2), bodyDist(e, w), ...VAC.postsOf(e).map((p, i) => { const m = VAC.leadsOf(e)[i] || p; return distSeg(w.x, w.y, m.x, m.y, p.x, p.y); }).slice(2), e.t === 'valve4' ? boxDist4(e, w) : Infinity);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  function hitPost(w, e) {
    const r = 7 / view.s + 2;
    if (Math.hypot(w.x - e.x1, w.y - e.y1) < r) return 1;
    if (Math.hypot(w.x - e.x2, w.y - e.y2) < r) return 2;
    return 0;
  }
  function postAt(w) {
    const r = 7 / view.s + 2;
    for (const e of sim.elements) {
      const l = VAC.postsOf(e), i = l.findIndex(p => Math.hypot(w.x - p.x, w.y - p.y) < r);
      if (i >= 0) return { ...l[i], e, i };
    }
    return null;
  }

  // ---- Rendering --------------------------------------------------------------
  function line(x1, y1, x2, y2, col, w) {
    cx.strokeStyle = col; cx.lineWidth = w;
    cx.beginPath(); cx.moveTo(x1, y1); cx.lineTo(x2, y2); cx.stroke();
  }
  let texts = null, pipeLabels = []; // places taken by texts, and the labels of pipes, which give way to them
  function text(s, x, y, col, align, font, base) {
    if (icon && !/^600 11\.5px/.test(font)) return; // only the letters inside symbols
    cx.fillStyle = col; cx.textAlign = align || 'center'; cx.textBaseline = base || 'middle';
    cx.font = font || '12px "Sofia Sans Semi Condensed", sans-serif';
    cx.fillText(s, x, y);
    if (texts) { const w = cx.measureText(s).width; texts.push([x - (align === 'left' ? 0 : align === 'right' ? w : w / 2), y - 6, w, 12]); }
  }
  function drawPipeLabels() {
    for (const { parts, x, y, up, col, sel } of pipeLabels) {
      cx.font = '12px "Sofia Sans Semi Condensed", sans-serif';
      const w = Math.max(...parts.map(s => cx.measureText(s).width)), h = 13 * parts.length;
      const free = y0 => !texts.some(([a, b, c, d]) => a < x + w / 2 + 2 && a + c > x - w / 2 - 2 && b < y0 + h - 7 && b + d > y0 - 6);
      const at = [y, up - h + 13].find(free) ?? (sel ? y : null); // no room below or above: the values show when pointed at
      if (at != null) parts.forEach((s, i) => text(s, x, at + i * 13, col, 'center'));
    }
    pipeLabels = []; texts = null;
  }
  function circle(x, y, r, fill, stroke, lw) {
    cx.beginPath(); cx.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { cx.fillStyle = fill; cx.fill(); }
    if (stroke) { cx.strokeStyle = stroke; cx.lineWidth = lw || 2; cx.stroke(); }
  }
  let BG = C.screen, PLATE = C.plate, icon = false; // icon: only the symbol of a part, without readings

  const CYL = 34; // half of the length of the cylinder symbol
  function bodyHalf(e) {
    switch (e.t) {
      case 'cyl': return CYL - 9;
      case 'valve4': return 20;
      case 'ejector': return 19;
      case 'valve': case 'needle': case 'valve3': return 11;
      case 'cvalve': return e.sw === false ? 7 : 11;
      case 'orifice': return 4;
      case 'check': return 8;
      case 'regulator': case 'relief': return 12;
      case 'rotary': case 'roots': case 'turbo': case 'diffusion': case 'lpump': case 'compressor': case 'fan': case 'hmotor': return 17;
      case 'txv': return 11;
      case 'lflow': return 11;
      case 'lpart': case 'condenser': case 'evaporator': case 'radiator': return 30;
      default: return 0;
    }
  }

  function drawPumpGlyph(e, x, y, r, ux, uy, col, rot) {
    // DIN-style pump: circle with converging lines pointing to the outlet
    circle(x, y, r, BG, col, 2);
    if (ux != null) {
      const nx = -uy, ny = ux;
      cx.strokeStyle = col; cx.lineWidth = 1.5; cx.beginPath();
      cx.moveTo(x + nx * r * 0.98 - ux * 2, y + ny * r * 0.98 - uy * 2);
      cx.lineTo(x + ux * r, y + uy * r);
      cx.lineTo(x - nx * r * 0.98 - ux * 2, y - ny * r * 0.98 - uy * 2);
      cx.stroke();
    }
    cx.save(); cx.translate(x, y); cx.rotate(rot || 0);
    cx.strokeStyle = col; cx.fillStyle = col; cx.lineWidth = 1.5;
    const g = r * 0.45;
    switch (e.t) {
      case 'compressor': // piston in its cylinder
        cx.beginPath(); cx.arc(0, 0, g * 0.75, 0, Math.PI * 2); cx.stroke(); circle(g * 0.35, 0, g * 0.25, col);
        break;
      case 'rotary':
        cx.beginPath(); cx.arc(g * 0.3, 0, g * 0.7, 0, Math.PI * 2); cx.stroke();
        cx.beginPath(); cx.moveTo(-g * 0.4, 0); cx.lineTo(g, 0); cx.stroke();
        break;
      case 'roots':
        for (const s of [-1, 1]) { cx.beginPath(); cx.ellipse(0, s * g * 0.45, g * 0.75, g * 0.35, 0, 0, Math.PI * 2); cx.stroke(); }
        break;
      case 'turbo':
        for (let k = 0; k < 5; k++) { cx.rotate(Math.PI * 2 / 5); cx.beginPath(); cx.moveTo(0, 0); cx.quadraticCurveTo(g * 0.6, -g * 0.3, g, 0); cx.stroke(); }
        break;
      case 'fan':
        for (let k = 0; k < 3; k++) { cx.rotate(Math.PI * 2 / 3); cx.beginPath(); cx.moveTo(0, 0); cx.quadraticCurveTo(g * 0.2, -g * 0.9, g, -g * 0.25); cx.quadraticCurveTo(g * 0.7, g * 0.15, 0, 0); cx.fill(); }
        break;
      case 'diffusion':
        for (const s of [-1, 0, 1]) { cx.beginPath(); cx.moveTo(-g * 0.6, s * g * 0.6 + g * 0.2); cx.lineTo(0, s * g * 0.6 - g * 0.2); cx.lineTo(g * 0.6, s * g * 0.6 + g * 0.2); cx.stroke(); }
        break;
      case 'cryo':
        for (let k = 0; k < 3; k++) { cx.rotate(Math.PI / 3); cx.beginPath(); cx.moveTo(-g, 0); cx.lineTo(g, 0); cx.stroke(); }
        break;
      case 'lpump':
        for (let k = 0; k < 4; k++) { cx.rotate(Math.PI / 2); cx.beginPath(); cx.moveTo(g * 0.2, 0); cx.quadraticCurveTo(g * 0.7, g * 0.1, g, g * 0.5); cx.stroke(); }
        circle(0, 0, g * 0.22, null, cx.strokeStyle, 1.5);
        break;
      case 'ion':
        cx.beginPath(); cx.rect(-g * 0.8, -g * 0.8, g * 1.6, g * 1.6); cx.stroke();
        cx.beginPath(); cx.moveTo(-g * 0.8, 0); cx.lineTo(g * 0.8, 0); cx.stroke();
        break;
    }
    cx.restore();
  }

  const isOn = e => (TYPES[e.t].toggle ? !!e[TYPES[e.t].toggle] : true);
  const canToggle = e => !!TYPES[e.t].toggle && e.sw !== false;

  function drawLCD(s, ax, ay, nx, ny, dim) {
    cx.font = '600 12px "IBM Plex Mono", monospace';
    const tw = cx.measureText(s).width + 10;
    let lx, ly;
    if (Math.abs(nx) > 0.5) { lx = nx > 0 ? ax : ax - tw; ly = ay - 9; } else { lx = ax - tw / 2; ly = ny > 0 ? ay : ay - 18; }
    if (icon) return { lx, ly, tw };
    cx.fillStyle = C.lcd; cx.fillRect(lx, ly, tw, 18);
    cx.strokeStyle = C.lcdLine; cx.lineWidth = 1; cx.strokeRect(lx, ly, tw, 18);
    text(s, lx + 5, ly + 9, dim ? C.lcdDim : C.lcdInk, 'left', '600 12px "IBM Plex Mono", monospace');
    return { lx, ly, tw };
  }
  function drawTimer(tm, tx, ty, done) {
    cx.font = '600 11px "IBM Plex Mono", monospace';
    const w2 = cx.measureText(tm).width + 10;
    cx.fillStyle = C.timer; cx.fillRect(tx, ty, w2, 16);
    cx.strokeStyle = C.timerLine; cx.lineWidth = 1; cx.strokeRect(tx, ty, w2, 16);
    text(tm, tx + 5, ty + 8, done ? C.timerInk : C.timerDim, 'left', '600 11px "IBM Plex Mono", monospace');
  }
  // dial at (x,y) with its lead along g: LCD continues the lead, name beside
  function drawMeter(e, g, x, y, s, dim, name, tm) {
    if (icon) return;
    const vert = Math.abs(g.uy) > Math.abs(g.ux);
    let r;
    if (vert) r = drawLCD(s, x, g.uy < 0 ? y - 15 : y + 15, 0, g.uy < 0 ? -1 : 1, dim);
    else r = drawLCD(s, g.ux > 0 ? x + 15 : x - 15, y, g.ux > 0 ? 1 : -1, 0, dim);
    if (opts.labels && name) { if (vert) text(name, x + 15, y - 2, C.label, 'left'); else text(name, x, y + 20, C.label, 'center'); }
    if (tm) drawTimer(tm, vert ? x + 15 : r.lx, vert ? y + 9 : r.ly + 20, e.tHit != null);
  }
  function drawElement(e, now) {
    const T0 = TYPES[e.t];
    if (!e._off) { drawPart(e, now); return; }
    cx.globalAlpha = 0.35; drawPart(e, now); cx.globalAlpha = 1; // kept in the circuit, not calculated
    const x = TYPES[e.t].n === 1 ? e.x2 : (e.x1 + e.x2) / 2, y = TYPES[e.t].n === 1 ? e.y2 : (e.y1 + e.y2) / 2;
    text(T0.only === 'phase' ? 'needs a refrigerant' : isLiq() ? 'only for gases' : 'only for liquids', x, y - (TYPES[e.t].n === 1 ? 46 : 30), C.note, 'center');
  }
  // 3/2 valve: a triangle for each port, filled while its path is closed; actuator opposite port 3
  function drawValve3(e, g, ca, cb, mark) {
    const l = VAC.postsOf(e), m = VAC.middle(e), [s12, s23] = VAC.shares(e), cc = ncol(e, 2);
    const dir = p => { const d = Math.hypot(p.x - m.x, p.y - m.y) || 1; return { x: (p.x - m.x) / d, y: (p.y - m.y) / d }; };
    if (mark) { cx.lineCap = 'round'; line(m.x, m.y, l[2].x, l[2].y, mark, 16); cx.lineCap = 'butt'; }
    l.forEach((p, i) => {
      const u = dir(p), open = [s12 > 0, true, s23 > 0][i], a = 11, b = 7;
      line(p.x, p.y, m.x + u.x * a, m.y + u.y * a, [ca, cb, cc][i], 3);
      cx.beginPath(); cx.moveTo(m.x, m.y); cx.lineTo(m.x + u.x * a - u.y * b, m.y + u.y * a + u.x * b); cx.lineTo(m.x + u.x * a + u.y * b, m.y + u.y * a - u.x * b); cx.closePath();
      cx.fillStyle = open ? BG : C.body; cx.fill(); cx.strokeStyle = open ? C.ink : C.body; cx.lineWidth = 1.6; cx.stroke();
      if (opts.labels) text(String(i + 1), m.x + u.x * 19 + (Math.abs(u.x) > 0.5 ? 0 : 7), m.y + u.y * 19 - (Math.abs(u.x) > 0.5 ? 8 : 0), C.label);
    });
    const v = dir(l[2]);
    line(m.x, m.y, m.x - v.x * 10, m.y - v.y * 10, C.ink, 1.5);
    cx.fillStyle = BG; cx.strokeStyle = C.ink; cx.lineWidth = 1.5;
    cx.fillRect(m.x - v.x * 15 - 5, m.y - v.y * 15 - 5, 10, 10); cx.strokeRect(m.x - v.x * 15 - 5, m.y - v.y * 15 - 5, 10, 10);
    if (!opts.labels) return;
    const rows = [e.name, `${e.no === 'no' ? 'NO' : 'NC'} · ${TYPES.valve3.label(e)}`].filter(Boolean), col = e.warn ? C.warn : C.label, side = Math.abs(v.x) > 0.5;
    rows.forEach((s, i) => (side ? text(s, m.x - v.x * 25, m.y + (i - (rows.length - 1) / 2) * 13, col, v.x > 0 ? 'right' : 'left')
      : text(s, m.x, m.y - v.y * 28 + (v.y > 0 ? i - rows.length + 1 : i) * 13, col)));
  }
  // ejector: nozzle and diffuser in a box, the vacuum port beside it
  function drawEjector(e, g, ca, cb, mark) {
    const l = VAC.postsOf(e), m = VAC.middle(e), d = Math.hypot(l[2].x - m.x, l[2].y - m.y) || 1, v = { x: (l[2].x - m.x) / d, y: (l[2].y - m.y) / d };
    const at = (a, b) => [m.x + g.ux * a + v.x * b, m.y + g.uy * a + v.y * b], w = 19, h = 11, ink = e.warn ? C.warn : C.ink;
    if (mark) { cx.lineCap = 'round'; line(m.x, m.y, l[2].x, l[2].y, mark, 16); cx.lineCap = 'butt'; }
    line(l[2].x, l[2].y, ...at(0, h), ncol(e, 2), 3); line(e.x1, e.y1, ...at(-w, 0), ca, 3); line(...at(w, 0), e.x2, e.y2, cb, 3);
    const shape = (p, fill) => { cx.beginPath(); for (const q of p) cx.lineTo(...at(...q)); cx.closePath(); cx.fillStyle = fill; cx.fill(); cx.strokeStyle = ink; cx.lineWidth = 1.8; cx.stroke(); };
    shape([[-w, -h], [w, -h], [w, h], [-w, h]], BG); shape([[-w, -7], [-2, -1.5], [-2, 1.5], [-w, 7]], ca); shape([[4, -3], [w, -7], [w, 7], [4, 3]], BG);
    if (!opts.labels) return;
    [['P', -w - 8, -9], ['R', w + 8, -9]].forEach(([n, a, b]) => text(n, ...at(a, b), C.label)); text('V', ...at(9, h + 9), C.label);
    const rows = [e.name, TYPES.ejector.label(e)].filter(Boolean), q = at(0, -h - 11), side = Math.abs(v.x) > 0.5;
    rows.forEach((r, i) => text(r, q[0], q[1] + (side ? (i - (rows.length - 1) / 2) : v.y < 0 ? i : i - rows.length + 1) * 13, e.warn ? C.warn : C.label, side ? (v.x > 0 ? 'right' : 'left') : 'center'));
  }
  // accumulator: gas above, liquid below, as high as it is filled; the bladder is the line between them
  function drawAccu(e, g, x, y) {
    const f = icon || !e._n ? 0.5 : clamp((e._vl || 0) / e.V, 0, 1), yl = y + 16 - 32 * f, side = Math.abs(g.uy) > 0.5;
    cx.beginPath(); cx.roundRect(x - 11, y - 18, 22, 36, 11); cx.fillStyle = BG; cx.fill();
    cx.save(); cx.clip(); cx.fillStyle = icon || !e._n ? C.body : ncol(e, 0); cx.globalAlpha *= 0.55; cx.fillRect(x - 11, yl, 22, 40); cx.restore();
    cx.beginPath(); cx.roundRect(x - 11, y - 18, 22, 36, 11); cx.strokeStyle = e.warn ? C.warn : C.ink; cx.lineWidth = 1.8; cx.stroke();
    if (f > 0.02) line(x - 10, Math.max(yl, y - 13), x + 10, Math.max(yl, y - 13), C.ink, 1.5);
    if (!opts.labels) return;
    const rows = [e.name, TYPES.accu.label(e)].filter(Boolean);
    rows.forEach((r, i) => (side ? text(r, x + 16, y + (i - (rows.length - 1) / 2) * 13, e.warn ? C.warn : C.label, 'left') : text(r, x, y + 27 + i * 13, e.warn ? C.warn : C.label)));
  }
  // suction cup, open away from its line; the workpiece lies in front of it
  function drawCup(e, g, x, y) {
    const at = (a, b) => [x + g.ux * a + g.nx * b, y + g.uy * a + g.ny * b], ink = e.warn ? C.warn : C.ink, held = !icon && e._n && VAC.holdingForce(e, pOf(e, 0));
    cx.beginPath(); for (const q of [[-5, -4], [0, -5], [9, -15], [9, 15], [0, 5], [-5, 4]]) cx.lineTo(...at(...q)); cx.closePath();
    cx.fillStyle = icon || !e._n ? BG : ncol(e, 0); cx.globalAlpha *= icon ? 1 : 0.45; cx.fill(); cx.globalAlpha = e._off ? 0.35 : 1; cx.strokeStyle = ink; cx.lineWidth = 1.8; cx.stroke();
    const k = e.on ? 12 : 22; // taken away: at a distance and dashed
    cx.lineWidth = e.on ? 5 : 1.5; cx.strokeStyle = e.on ? C.body : C.off; cx.setLineDash(e.on ? [] : [4, 3]); cx.beginPath(); cx.moveTo(...at(k, -24)); cx.lineTo(...at(k, 24)); cx.stroke(); cx.setLineDash([]);
    if (!opts.labels) return;
    const rows = [e.name, TYPES.cup.label(e), e.on && held ? fmtNum(held) + ' N' : ''].filter(Boolean), down = Math.abs(g.uy) > 0.5, col = e.warn ? C.warn : C.label;
    rows.forEach((r, i) => (down ? text(r, x + 30, y + (i - (rows.length - 1) / 2) * 13, col, 'left') : text(r, x, y + 36 + i * 13, col)));
  }
  // 4/2 valve: a box with the paths that are open now, port names, actuator
  function drawValve4(e, g, mark) {
    const l = VAC.postsOf(e), m = VAC.leadsOf(e), s = VAC.shares(e), cs = [0, 1, 2, 3].map(i => ncol(e, i));
    const c = { x: (m[0].x + m[2].x) / 2, y: (m[0].y + m[2].y) / 2 }, d = Math.hypot(m[3].x - m[0].x, m[3].y - m[0].y), v = { x: (m[0].x - m[3].x) / d, y: (m[0].y - m[3].y) / d };
    const at = (a, b) => [c.x + g.ux * a + v.x * b, c.y + g.uy * a + v.y * b], w = Math.hypot(m[1].x - m[0].x, m[1].y - m[0].y) / 2, h = d / 2 + 11;
    if (mark) { cx.lineCap = 'round'; line(m[2].x, m[2].y, l[2].x, l[2].y, mark, 16); line(m[3].x, m[3].y, l[3].x, l[3].y, mark, 16); cx.lineCap = 'butt'; }
    l.forEach((p, i) => line(p.x, p.y, m[i].x, m[i].y, cs[i], 3));
    const box = (a, b, a2, b2) => { cx.beginPath(); for (const q of [[a, b], [a2, b], [a2, b2], [a, b2]]) cx.lineTo(...at(...q)); cx.closePath(); cx.fillStyle = BG; cx.fill(); cx.strokeStyle = e.warn ? C.warn : C.ink; cx.lineWidth = 1.8; cx.stroke(); };
    line(...at(0, h), ...at(0, h + 5), C.ink, 1.5); box(-6, h + 5, 6, h + 15); box(-w, -h, w, h);
    VAC.PATHS.valve4.forEach(([i, j], k) => { if (s[k] > 0) { const a = m[i], b = m[j], x = b.x - a.x, y = b.y - a.y, n = Math.hypot(x, y); line(a.x + x / n * 3, a.y + y / n * 3, b.x - x / n * 3, b.y - y / n * 3, C.ink, 1.6); } });
    if (!opts.labels) return;
    ['P', 'A', 'B', 'R'].forEach((n, i) => { const o = i === 1 || i === 2 ? 1 : -1, a = at(o * (w + 8), (i > 1 ? -1 : 1) * (d / 2 + 9)); text(n, a[0], a[1], C.label); });
    const rows = [e.name, TYPES.valve4.label(e)].filter(Boolean), q = at(0, -h - 11), side = Math.abs(v.x) > 0.5;
    rows.forEach((r, i) => text(r, q[0], q[1] + (side ? (i - (rows.length - 1) / 2) : v.y < 0 ? i : i - rows.length + 1) * 13, e.warn ? C.warn : C.label, side ? (v.x > 0 ? 'right' : 'left') : 'center'));
  }
  // cylinder beside its line; the piston stands where it is
  function drawCyl(e, g, ca, cb) {
    const at = (a, b) => [g.mx + g.ux * a - g.nx * b, g.my + g.uy * a - g.ny * b], w = CYL, one = e.act === 'single', f = VAC.position(e) / Math.max(e.stroke / 1000, 1e-9);
    const quad = (a, b, a2, b2) => { cx.beginPath(); for (const q of [[a, b], [a2, b], [a2, b2], [a, b2]]) cx.lineTo(...at(...q)); cx.closePath(); };
    const xp = -w + 7 + f * (2 * w - 14), col = e.warn ? C.warn : C.ink;
    line(e.x1, e.y1, ...at(-w + 6, 0), ca, 3); line(...at(-w + 6, -1.5), ...at(-w + 6, 4), ca, 3);
    if (!one) { line(e.x2, e.y2, ...at(w - 6, 0), cb, 3); line(...at(w - 6, -1.5), ...at(w - 6, 4), cb, 3); }
    quad(-w, 4, w, 30); cx.fillStyle = BG; cx.fill();
    cx.globalAlpha = 0.3; quad(-w, 4, xp, 30); cx.fillStyle = ca; cx.fill(); if (!one) { quad(xp, 4, w, 30); cx.fillStyle = cb; cx.fill(); } cx.globalAlpha = 1;
    if (one) { cx.beginPath(); for (let k = 0; k <= 8; k++) cx.lineTo(...at(xp + 3 + (w - xp - 3) * k / 8, k % 2 ? 24 : 10)); cx.strokeStyle = col; cx.lineWidth = 1.2; cx.stroke(); }
    quad(-w, 4, w, 30); cx.strokeStyle = col; cx.lineWidth = 2; cx.stroke();
    line(...at(xp, 5), ...at(xp, 29), col, 5); line(...at(xp, 17), ...at(w + 8 + f * (2 * w - 14), 17), col, 4);
  }
  function drawPart(e, now) {
    const T = TYPES[e.t];
    const g = geom(e);
    const pa = pOf(e, 0), pb = T.n === 2 ? pOf(e, 1) : pa;
    const ca = ncol(e, 0), cb = T.n === 2 ? ncol(e, 1) : ca;
    const sel = selection.has(e), hov = hover === e;
    if (sel || hov) {
      cx.lineCap = 'round';
      line(e.x1, e.y1, e.x2, e.y2, sel ? C.sel : C.hov, 16);
      cx.lineCap = 'butt';
    }
    const grad = () => { const gr = cx.createLinearGradient(e.x1, e.y1, e.x2, e.y2); gr.addColorStop(0, ca); gr.addColorStop(1, cb); return gr; };
    const hb = bodyHalf(e);
    let labelOff = 12;

    if (e.t === 'wire') {
      line(e.x1, e.y1, e.x2, e.y2, ca, 3);
    } else if (e.t === 'pipe') {
      const dcm = (e.dmm || 10) / 10;
      const w = clamp(1.5 + 2.2 * Math.log2(dcm + 1), 2.5, 10);
      const gr = grad();
      cx.globalAlpha = 0.28; line(e.x1, e.y1, e.x2, e.y2, gr, 2 * w); cx.globalAlpha = 1;
      for (const s of [-1, 1]) line(e.x1 + g.nx * w * s, e.y1 + g.ny * w * s, e.x2 + g.nx * w * s, e.y2 + g.ny * w * s, gr, 1.5);
      line(e.x1 - g.nx * w, e.y1 - g.ny * w, e.x1 + g.nx * w, e.y1 + g.ny * w, ca, 1.5);
      line(e.x2 - g.nx * w, e.y2 - g.ny * w, e.x2 + g.nx * w, e.y2 + g.ny * w, cb, 1.5);
      labelOff = w + 9;
    } else if (e.t === 'valve4') {
      drawValve4(e, g, sel || hov ? (sel ? C.sel : C.hov) : null);
      return;
    } else if (e.t === 'cyl') {
      drawCyl(e, g, ca, cb);
    } else if (e.t === 'ejector') {
      drawEjector(e, g, ca, cb, sel || hov ? (sel ? C.sel : C.hov) : null);
      return;
    } else if (e.t === 'valve3') {
      drawValve3(e, g, ca, cb, sel || hov ? (sel ? C.sel : C.hov) : null);
      return;
    } else if (T.n === 2) {
      // leads
      line(e.x1, e.y1, g.mx - g.ux * hb, g.my - g.uy * hb, ca, 3);
      line(g.mx + g.ux * hb, g.my + g.uy * hb, e.x2, e.y2, cb, 3);
      const x = g.mx, y = g.my, live = () => icon || (!e._off && Math.abs(e._Q || 0) > 0); // self-acting valve that is open now
      if (e.t === 'valve' || e.t === 'needle') {
        const a = 10, b = 8;
        const open = e.t === 'needle' ? e.open > 0 : e.open;
        cx.beginPath();
        cx.moveTo(x - g.ux * a + g.nx * b, y - g.uy * a + g.ny * b);
        cx.lineTo(x - g.ux * a - g.nx * b, y - g.uy * a - g.ny * b);
        cx.lineTo(x + g.ux * a + g.nx * b, y + g.uy * a + g.ny * b);
        cx.lineTo(x + g.ux * a - g.nx * b, y + g.uy * a - g.ny * b);
        cx.closePath();
        cx.fillStyle = open ? BG : C.body; cx.fill();
        cx.strokeStyle = open ? C.ink : C.body; cx.lineWidth = 1.8; cx.stroke();
        if (e.t === 'valve' && e.angle) circle(x, y, 2.5, C.ink);
        if (e.t === 'needle' && e.back) { // check valve in the bypass
          const at = (a, b) => [x + g.ux * a - g.nx * b, y + g.uy * a - g.ny * b];
          cx.beginPath(); for (const q of [[-19, 0], [-19, 19], [19, 19], [19, 0]]) cx.lineTo(...at(...q)); cx.strokeStyle = C.ink; cx.lineWidth = 1.3; cx.stroke();
          circle(...at(1, 19), 3, BG, C.ink, 1.3); line(...at(-3, 19), ...at(2, 24), C.ink, 1.3); line(...at(-3, 19), ...at(2, 14), C.ink, 1.3);
        }
        if (e.t === 'needle') { line(x - g.nx * 13 - g.ux * 8, y - g.ny * 13 - g.uy * 8, x + g.nx * 13 + g.ux * 8, y + g.ny * 13 + g.uy * 8, C.ink, 1.5); }
        labelOff = 14;
      } else if (e.t === 'cvalve') {
        if (e.sw === false) { // connector: two coupling halves
          cx.fillStyle = BG; cx.strokeStyle = C.ink; cx.lineWidth = 1.8;
          for (const s of [-1, 1]) {
            cx.beginPath();
            const cxp = x + g.ux * 3.5 * s, cyp = y + g.uy * 3.5 * s;
            cx.moveTo(cxp - g.ux * 3 + g.nx * 6, cyp - g.uy * 3 + g.ny * 6); cx.lineTo(cxp + g.ux * 3 + g.nx * 6, cyp + g.uy * 3 + g.ny * 6);
            cx.lineTo(cxp + g.ux * 3 - g.nx * 6, cyp + g.uy * 3 - g.ny * 6); cx.lineTo(cxp - g.ux * 3 - g.nx * 6, cyp - g.uy * 3 - g.ny * 6);
            cx.closePath(); cx.fill(); cx.stroke();
          }
          labelOff = 11;
        } else {
          const a = 10, b = 8;
          cx.beginPath();
          cx.moveTo(x - g.ux * a + g.nx * b, y - g.uy * a + g.ny * b);
          cx.lineTo(x - g.ux * a - g.nx * b, y - g.uy * a - g.ny * b);
          cx.lineTo(x + g.ux * a + g.nx * b, y + g.uy * a + g.ny * b);
          cx.lineTo(x + g.ux * a - g.nx * b, y + g.uy * a - g.ny * b);
          cx.closePath();
          cx.fillStyle = e.open ? BG : C.body; cx.fill();
          cx.strokeStyle = e.open ? C.ink : C.body; cx.lineWidth = 1.8; cx.stroke();
          // solenoid actuator box
          cx.fillStyle = BG; cx.strokeStyle = C.ink; cx.lineWidth = 1.5;
          const bx = x - g.nx * 15, by = y - g.ny * 15;
          cx.fillRect(bx - 5, by - 5, 10, 10); cx.strokeRect(bx - 5, by - 5, 10, 10);
          line(x - g.nx * 8, y - g.ny * 8, x - g.nx * 10, y - g.ny * 10, C.ink, 1.5);
          labelOff = 14;
        }
      } else if (e.t === 'orifice') {
        for (const s of [-1, 1]) line(x + g.nx * 3.5 * s, y + g.ny * 3.5 * s, x + g.nx * 13 * s, y + g.ny * 13 * s, C.ink, 4);
        line(e.x1, e.y1, e.x2, e.y2, grad(), 1);
        labelOff = 18;
      } else if (T.pump) {
        const col = e.warn ? C.warn : isOn(e) ? C.ink : C.off;
        drawPumpGlyph(e, x, y, 16, g.ux, g.uy, col, e._rot || 0);
        labelOff = 22;
      } else if (e.t === 'hmotor') { // like a pump, but with the triangles pointing inwards; the line turns with the shaft
        const col = e.warn ? C.warn : C.ink, at = (u, v) => [x + g.ux * u + g.nx * v, y + g.uy * u + g.ny * v];
        circle(x, y, 16, BG, col, 2);
        for (const s of [-1, 1]) { cx.beginPath(); for (const q of [[16 * s, -4], [16 * s, 4], [8 * s, 0]]) cx.lineTo(...at(...q)); cx.closePath(); cx.fillStyle = col; cx.fill(); }
        const a = e._rot || 0; line(x - 6 * Math.cos(a), y - 6 * Math.sin(a), x + 6 * Math.cos(a), y + 6 * Math.sin(a), col, 2); circle(x, y, 2, col);
        if (live() && !e._off) drawLCD(fmtUnit(VAC.speed(e), 'rpm'), x - g.nx * 21, y - g.ny * 21, -g.nx, -g.ny);
        labelOff = 22;
      } else if (e.t === 'lflow') {
        circle(x, y, 11, BG, C.ink, 1.8);
        text('F', x, y + 0.5, C.ink, 'center', '600 11.5px "Sofia Sans Semi Condensed", sans-serif');
        drawLCD(flowText(e), x + g.nx * 16, y + g.ny * 16, g.nx, g.ny);
        if (opts.labels && e.name) text(e.name, x - g.nx * 18, y - g.ny * 18, C.label, Math.abs(g.nx) > 0.5 ? (g.nx > 0 ? 'right' : 'left') : 'center');
        return;
      } else if (e.t === 'txv') {
        const a = 10, b = 8;
        cx.beginPath();
        cx.moveTo(x - g.ux * a + g.nx * b, y - g.uy * a + g.ny * b); cx.lineTo(x - g.ux * a - g.nx * b, y - g.uy * a - g.ny * b);
        cx.lineTo(x + g.ux * a + g.nx * b, y + g.uy * a + g.ny * b); cx.lineTo(x + g.ux * a - g.nx * b, y + g.uy * a - g.ny * b); cx.closePath();
        cx.fillStyle = BG; cx.fill(); cx.strokeStyle = C.ink; cx.lineWidth = 1.8; cx.stroke();
        line(x, y, x - g.nx * 13, y - g.ny * 13, C.ink, 1.5); // diaphragm of the sensing bulb
        cx.beginPath(); cx.arc(x - g.nx * 13, y - g.ny * 13, 6, 0, Math.PI * 2); cx.fillStyle = BG; cx.fill(); cx.stroke();
        labelOff = 14;
      } else if (e.t === 'check') { // ball on a seat, opens in drawing direction
        const at = (u, v) => [x + g.ux * u + g.nx * v, y + g.uy * u + g.ny * v];
        line(...at(1, -9), ...at(-8, 0), C.ink, 1.8); line(...at(1, 9), ...at(-8, 0), C.ink, 1.8);
        circle(...at(1.5, 0), 5.5, live() ? BG : C.body, C.ink, 1.8);
        labelOff = 14;
      } else if (e.t === 'regulator' || e.t === 'relief') { // ISO 1219: square with an arrow, spring above, dashed control line from the side it reacts to
        const at = (u, v) => [x + g.ux * u + g.nx * v, y + g.uy * u + g.ny * v], w = 12, reg = e.t === 'regulator', off = live() ? 0 : 5;
        cx.beginPath(); for (const [u, v] of [[-w, -w], [w, -w], [w, w], [-w, w]]) cx.lineTo(...at(u, v)); cx.closePath();
        cx.fillStyle = BG; cx.fill(); cx.strokeStyle = C.ink; cx.lineWidth = 1.8; cx.stroke();
        line(...at(-w, off), ...at(w - 5, off), C.ink, 1.5); line(...at(w, off), ...at(w - 6, off - 3.5), C.ink, 1.5); line(...at(w, off), ...at(w - 6, off + 3.5), C.ink, 1.5);
        cx.beginPath(); [[-4, -w], [4, -w - 3], [-4, -w - 6], [4, -w - 9], [-4, -w - 12]].forEach(([u, v]) => cx.lineTo(...at(u, v))); cx.lineWidth = 1.5; cx.stroke();
        const s = reg ? 1 : -1;
        cx.setLineDash([3, 2.5]); cx.beginPath(); for (const [u, v] of [[s * (w + 6), 0], [s * (w + 6), w + 6], [0, w + 6], [0, w]]) cx.lineTo(...at(u, v)); cx.lineWidth = 1.2; cx.stroke(); cx.setLineDash([]);
        labelOff = 26;
      } else if (e.t === 'condenser' || e.t === 'evaporator' || e.t === 'radiator') {
        const w = 30, h = 20, tm = e.t === 'evaporator' ? T.T(e, sim) : e.Tm == null ? sim.Tamb : e.Tm, hot = !e._off && e.t === 'evaporator' && e.med !== 'fixed';
        cx.save(); cx.translate(x, y); cx.rotate(Math.atan2(g.uy, g.ux));
        cx.fillStyle = BG; cx.fillRect(-w, -h, 2 * w, 2 * h);
        if (hot) { cx.fillStyle = tcol(tm, 0.3); cx.fillRect(-w, -h, 2 * w, 2 * h); }
        cx.strokeStyle = hot ? tcol(tm) : C.body; cx.lineWidth = 2; cx.strokeRect(-w, -h, 2 * w, 2 * h);
        const zg = cx.createLinearGradient(-w, 0, w, 0); zg.addColorStop(0, ca); zg.addColorStop(1, cb);
        cx.strokeStyle = zg; cx.lineWidth = 2.5; cx.beginPath(); cx.moveTo(-w, 0);
        for (let k = 0; k < 6; k++) cx.lineTo(-w + 7 + k * 9.2, k % 2 ? 14 : -14);
        cx.lineTo(w, 0); cx.stroke(); cx.restore();
        if (hot) {
          cx.font = '600 12px "IBM Plex Mono", monospace';
          const tw = cx.measureText(fmtT(tm)).width + 8;
          cx.fillStyle = PLATE; cx.fillRect(x - tw / 2, y - 8, tw, 17);
          text(fmtT(tm), x, y + 1, C.ink, 'center', '600 12px "IBM Plex Mono", monospace');
        }
        labelOff = 32;
      } else if (e.t === 'lpart') {
        const w = 30, h = 20;
        cx.save(); cx.translate(x, y); cx.rotate(Math.atan2(g.uy, g.ux));
        cx.fillStyle = BG; cx.fillRect(-w, -h, 2 * w, 2 * h);
        cx.fillStyle = tcol(e.T == null ? 20 : e.T, 0.35); cx.fillRect(-w, -h, 2 * w, 2 * h);
        cx.strokeStyle = tcol(e.T == null ? 20 : e.T); cx.lineWidth = 2; cx.strokeRect(-w, -h, 2 * w, 2 * h);
        // cooling channel
        cx.strokeStyle = C.channel; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(-w, 0);
        for (let k = 0; k < 5; k++) { const xx = -w + 8 + k * 11; cx.lineTo(xx, k % 2 ? 12 : -12); }
        cx.lineTo(w, 0); cx.stroke();
        cx.restore();
        // temperature on a dark plate so the channel drawing does not run through the digits
        cx.font = '600 12px "IBM Plex Mono", monospace';
        const tw = cx.measureText(fmtT(e.T)).width + 8;
        cx.fillStyle = PLATE; cx.fillRect(x - tw / 2, y - 8, tw, 17);
        text(fmtT(e.T), x, y + 1, C.ink, 'center', '600 12px "IBM Plex Mono", monospace');
        labelOff = 30;
        const tm = T.timer(e, sim.ctx);
        if (tm) drawTimer(tm, x - 40, y - 40, e.tHit != null);
      }
    } else {
      // one-terminal: lead from post to body at (x2,y2)
      line(e.x1, e.y1, e.x2, e.y2, ca, 3);
      const x = e.x2, y = e.y2;
      if (e.t === 'chamber') {
        cx.fillStyle = BG; cx.fillRect(x - 40, y - 22, 80, 44);
        cx.fillStyle = pcol(pa, 0.22); cx.fillRect(x - 40, y - 22, 80, 44);
        cx.strokeStyle = ca; cx.lineWidth = 2; cx.strokeRect(x - 40, y - 22, 80, 44);
        text(fmtNum(e.V) + ' l', x, y - 8, C.ink, 'center', '600 13px "Sofia Sans Semi Condensed", sans-serif');
        text(fmtP(pa), x, y + 8, C.ink, 'center', '10px "IBM Plex Mono", monospace');
        if (opts.labels && e.name) text(e.name, x, g.uy > 0.5 ? y + 31 : y - 30, C.label, 'center'); // not across its lead
        return;
      }
      if (e.t === 'gauge') {
        const gk = GAUGES[e.kind] || GAUGES.pirani;
        circle(x, y, 11, BG, C.ink, 1.8);
        text(gk.sym, x, y + 0.5, C.ink, 'center', '600 11.5px "Sofia Sans Semi Condensed", sans-serif');
        const r = T.read(e, pa, sim.ctx);
        drawMeter(e, g, x, y, r.txt, r.under || r.over, e.name || (e.kind === 'mano' ? '' : gk.name), isLiq() ? '' : T.timer(e, sim.ctx));
        return;
      }
      if (e.t === 'receiver') {
        const st = sim.two && sim._st && e._n && !e._off ? sim._st[e._n[0]] : null, lv = st ? 1 - st.vol : 0;
        cx.save(); cx.beginPath(); cx.roundRect(x - 11, y - 20, 22, 40, 10); cx.fillStyle = BG; cx.fill(); cx.clip();
        cx.fillStyle = tcol(tOf(e), 0.6); cx.fillRect(x - 11, y + 20 - 40 * lv, 22, 40 * lv); cx.restore();
        cx.beginPath(); cx.roundRect(x - 11, y - 20, 22, 40, 10); cx.strokeStyle = C.body; cx.lineWidth = 2; cx.stroke();
        if (opts.labels) { text(e.name || 'Receiver', x + 17, y - 6, e.warn ? C.warn : C.label, 'left'); text(T.label(e), x + 17, y + 8, e.warn ? C.warn : C.label, 'left'); }
        return;
      }
      if (e.t === 'ltemp') {
        circle(x, y, 11, BG, C.ink, 1.8);
        text('T', x, y + 0.5, C.ink, 'center', '600 11.5px "Sofia Sans Semi Condensed", sans-serif');
        drawMeter(e, g, x, y, fmtT(tOf(e)), false, e.name || '', T.timer ? T.timer(e, sim.ctx) : '');
        return;
      }
      if (e.t === 'source' && isLiq()) { // tank / facility connection
        cx.fillStyle = BG; cx.strokeStyle = C.body; cx.lineWidth = 2;
        cx.beginPath(); cx.rect(x - 14, y - 10, 28, 20); cx.fill(); cx.stroke();
        const Ts = T.fixedT(e, sim.Tamb);
        cx.fillStyle = tcol(Ts, 0.6); cx.fillRect(x - 13, y - 2, 26, 11);
        if (opts.labels) {
          const lx = x + 20;
          text(e.name || 'Supply', lx, y - 6, C.label, 'left');
          text(labelOf(e) + ' · ' + fmtT(Ts), lx, y + 8, C.label, 'left');
        }
        return;
      }
      if (e.t === 'source') {
        const isAtm = Math.abs(e.p - VAC.PATM) < 1;
        if (isAtm) {
          for (let k = 0; k < 3; k++) {
            const w = 12 - k * 4, o = k * 4;
            line(x - g.nx * w + g.ux * o, y - g.ny * w + g.uy * o, x + g.nx * w + g.ux * o, y + g.ny * w + g.uy * o, C.body, 2);
          }
          if (opts.labels) text('atm', x + g.ux * 26, y + g.uy * 26, C.label);
        } else {
          cx.fillStyle = BG; cx.strokeStyle = C.body; cx.lineWidth = 2;
          cx.beginPath(); cx.roundRect(x - 9, y - 15, 18, 30, 7); cx.fill(); cx.stroke();
          text(fmtP(e.p), x + 14, y, C.label, 'left');
        }
        return;
      }
      if (e.t === 'cup') { drawCup(e, g, x, y); return; }
      if (e.t === 'accu') { drawAccu(e, g, x, y); return; }
      if (e.t === 'leak') {
        circle(x, y, 9, BG, C.leak, 1.5);
        cx.strokeStyle = C.leak; cx.lineWidth = 1.5; cx.beginPath();
        cx.moveTo(x - 5, y + 2); cx.quadraticCurveTo(x - 2, y - 5, x, y); cx.quadraticCurveTo(x + 2, y + 5, x + 5, y - 2); cx.stroke();
        if (opts.labels) text('leak ' + (gaugeUnit() ? fmtNum(VAC.slmOf(e.QL, sim.ctx) * 1000) + ' ml/min' : VAC.fmtQ(e.QL)), x, y + 18, C.label);
        return;
      }
      if (e.t === 'mfc') {
        cx.fillStyle = BG; cx.fillRect(x - 18, y - 10, 36, 20);
        cx.strokeStyle = e.on ? C.ink : C.off; cx.lineWidth = 1.8; cx.strokeRect(x - 18, y - 10, 36, 20);
        text('MFC', x, y + 0.5, e.on ? C.ink : C.off, 'center', '600 11.5px "Sofia Sans Semi Condensed", sans-serif');
        if (opts.labels) text(fmtNum(e.sccm) + ' sccm', x, y + 20, C.label);
        return;
      }
      if (T.pump) {
        const col = e.warn ? C.warn : isOn(e) ? C.ink : C.off;
        drawPumpGlyph(e, x, y, 16, null, null, col, e._rot || 0);
        if (opts.labels) text((e.name ? e.name + ' ' : '') + offText(e) + T.label(e), x, y + 26, e.warn ? C.warn : C.label);
        return;
      }
    }
    // label for two-terminal elements
    if (opts.labels && T.label && e.t !== 'wire' && T.label(e) !== '') {
      const side = Math.abs(g.nx) > 0.5;
      const lx = g.mx + g.nx * labelOff, ly = g.my + g.ny * labelOff;
      const parts = [];
      if (e.name) parts.push(e.name);
      else if (T.only === 'phase') parts.push(e.t === 'txv' ? 'Expansion valve' : T.name);
      else if (T.pump) parts.push({ rotary: 'Backing pump', roots: 'Roots', turbo: 'Turbo', diffusion: 'Diffusion', fan: 'Fan', lpump: e.kind === 'positive' ? 'Gear pump' : 'Pump' }[e.t]);
      parts.push(offText(e) + labelOf(e));
      const col = e.warn ? C.warn : C.label;
      if (side) parts.forEach((s, i) => text(s, lx, ly + (i - (parts.length - 1) / 2) * 13, col, 'left'));
      else if (texts && e.t === 'pipe') pipeLabels.push({ parts, x: lx, y: ly + 3, up: 2 * g.my - ly - 3, col, sel: selection.has(e) });
      else parts.forEach((s, i) => text(s, lx, ly + 3 + i * 13, col, 'center'));
    }
  }

  // Q: flow from end 1 to end 2, or into a part with one connection
  function drawDots(e, Q, realDt) {
    if (e._parts) { // 3/2 and 4/2 valve: each lead shows the flow of its port
      const m = VAC.leadsOf(e), f = VAC.portFlows(e, x => x._Q || 0);
      e._leads = e._leads || f.map(() => ({}));
      VAC.postsOf(e).forEach((p, i) => drawDots(Object.assign(e._leads[i], { t: e.t === 'valve4' ? 'wire' : 'source', x1: p.x, y1: p.y, x2: m[i].x, y2: m[i].y }), f[i], realDt));
      return;
    }
    const T = TYPES[e.t], a = Math.abs(Q);
    if (a < (isLiq() ? 1e-6 : gaugeUnit() ? 1e-5 : 1e-11)) return;
    const v = Math.sign(Q) * (isLiq() ? clamp((Math.log10(a * 60) + 3) * 22, 4, 150) : clamp((Math.log10(a) + 11) * 11, 4, 150));
    if (running) e._ph = (e._ph || 0) + v * realDt;
    const g = geom(e), L = g.L, h = bodyHalf(e);
    // visible pieces of the line
    const body = e.t === 'chamber' ? (Math.abs(g.ux) > Math.abs(g.uy) ? 42 : 24) : e.t === 'receiver' ? (Math.abs(g.ux) > Math.abs(g.uy) ? 13 : 22) : 14;
    const pieces = e.t === 'cyl' && e.act === 'single' ? [[0, L / 2 - h - 2]] : T.n === 1 ? [[0, L - body]] : h > 4 ? [[0, L / 2 - h - 2], [L / 2 + h + 2, L]] : [[0, L]];
    for (const [s0, s1] of pieces) {
      const d = Math.min(16, s1 - s0); // closer together on a short piece, so that it always shows one
      if (d < 2) continue;
      for (let s = s0 + ((((e._ph || 0) - s0) % d) + d) % d; s < s1; s += d) {
        const x = e.x1 + g.ux * s, y = e.y1 + g.uy * s;
        if (C === DARK) { cx.fillStyle = BG; cx.fillRect(x - 2.8, y - 2.8, 5.6, 5.6); } // yellow lines (1–100 mbar) have the colour of the dots
        cx.fillStyle = C.dot; cx.fillRect(x - 1.8, y - 1.8, 3.6, 3.6);
      }
    }
  }

  // schematic symbol of a part as an image, drawn by the same code as the circuit; used as a mask, so it takes the text colour
  function partIcon(p) {
    const S = 3, c = document.createElement('canvas'), keep = [cx, C, BG, PLATE, opts.labels, nextId];
    c.width = c.height = 120 * S;
    let url = '';
    try {
      cx = c.getContext('2d', { willReadFrequently: true }); C = DARK; BG = '#000'; PLATE = 'transparent'; icon = true; opts.labels = false;
      cx.setTransform(S, 0, 0, S, 60 * S, 60 * S); cx.lineJoin = 'round';
      const e = TYPES[p.t].n === 1 ? newElement(p, p.t === 'chamber' ? -52 : -26, 0, 0, 0) : (h => newElement(p, -h, 0, h, 0))(Math.max(20, bodyHalf(newElement(p, 0, 0, 0, 0)) + 9));
      e._n = null; drawPart(e);
      const im = cx.getImageData(0, 0, c.width, c.height), d = im.data;
      for (let i = 0; i < d.length; i += 4) d[i + 3] *= Math.min(1, Math.max(d[i], d[i + 1], d[i + 2]) / 200); // the black background becomes transparent
      cx.setTransform(1, 0, 0, 1, 0, 0); cx.putImageData(im, 0, 0);
      let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
      for (let i = 3, k = 0; i < d.length; i += 4, k++) if (d[i] > 20) { const x = k % c.width, y = (k - x) / c.width; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const o = document.createElement('canvas'), w = x1 - x0 + 1, h = y1 - y0 + 1, f = Math.min(90 / w, 60 / h, 0.75);
      o.width = 90; o.height = 60;
      o.getContext('2d').drawImage(c, x0, y0, w, h, (90 - w * f) / 2, (60 - h * f) / 2, w * f, h * f);
      url = o.toDataURL();
    } finally { [cx, C, BG, PLATE, opts.labels, nextId] = keep; icon = false; }
    return url;
  }

  function setColours(c) { C = c; BG = c.screen; PLATE = c.plate; }
  lightMode.addEventListener('change', () => {
    setColours(lightMode.matches ? LIGHT : DARK);
    updateLegend(true); updatePointers();
    for (const c of dlg.querySelectorAll('canvas')) if (c._redraw) c._redraw();
  });

  // Circuit or scope drawn onto a canvas of its own, without grid, dots and marks. Whatever happens, the screen gets back what it had.
  function picture(colours, w, h, dpr, draw) {
    const c = document.createElement('canvas'), keep = [cx, sx, W, H, SW, SH, DPR, C, selection, hover, hoverPost], v0 = { ...view }, o0 = { ...opts };
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    try {
      cx = sx = c.getContext('2d', { willReadFrequently: true }); // kept in main memory: read back faster, and possible without the graphics card
      W = SW = w; H = SH = h; DPR = dpr; selection = new Set(); hover = hoverPost = null; opts.grid = opts.dots = false;
      setColours(colours); draw();
      return c;
    } finally { [cx, sx, W, H, SW, SH, DPR, , selection, hover, hoverPost] = keep; setColours(keep[7]); Object.assign(view, v0); Object.assign(opts, o0); }
  }
  function render(realDt) {
    updateTRange();
    cx.setTransform(DPR, 0, 0, DPR, 0, 0);
    cx.fillStyle = BG; cx.fillRect(0, 0, W, H);
    // grid
    if (opts.grid) {
      const step = GRID * view.s;
      if (step > 6) {
        cx.fillStyle = C.grid;
        const x0 = ((view.ox % step) + step) % step, y0 = ((view.oy % step) + step) % step;
        for (let x = x0; x < W; x += step) for (let y = y0; y < H; y += step) cx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
      }
    }
    cx.setTransform(DPR * view.s, 0, 0, DPR * view.s, DPR * view.ox, DPR * view.oy);
    cx.lineCap = 'butt'; cx.lineJoin = 'round';
    const els = sim.elements;
    // rotation state
    for (const e of els) {
      const T = TYPES[e.t];
      if (!(T.pump || e.t === 'hmotor') || !running) continue;
      const sp = e.t === 'hmotor' ? clamp(VAC.speed(e) / 100, -14, 14) : e.t === 'compressor' ? (e.on ? 9 : 0) : e.t === 'lpump' ? (e.on ? 7 : 0) : e.t === 'turbo' ? 14 * e.f : e.t === 'roots' ? 5 * e.f : e.t === 'rotary' ? (e.on ? 5 : 0) : e.t === 'cryo' ? 0.4 * e.f : 0;
      e._rot = ((e._rot || 0) + sp * realDt) % (Math.PI * 2);
    }
    texts = []; // draw wires & pipes first, then bodies
    for (const e of els) if (e.t === 'wire' || e.t === 'pipe') drawElement(e);
    for (const e of els) if (e.t !== 'wire' && e.t !== 'pipe') drawElement(e);
    drawPipeLabels();
    if (opts.dots) { const lines = VAC.lineFlows(sim); for (const e of els) drawDots(e, (lines.has(e) ? lines.get(e) : e._Q) || 0, realDt); }
    // posts
    const cnt = new Map();
    for (const e of els) {
      for (const { x, y } of VAC.postsOf(e).slice(0, e.t === 'cyl' && e.act === 'single' ? 1 : 4)) { const k = x + ',' + y; cnt.set(k, (cnt.get(k) || 0) + 1); }
    }
    for (const [k, c] of cnt) {
      const [x, y] = k.split(',').map(Number);
      if (c >= 3) circle(x, y, 3.5, C.ink);
      else if (c === 1) circle(x, y, 3, BG, C.warn, 1.5);
    }
    if (hoverPost) circle(hoverPost.x, hoverPost.y, 6, null, C.acc, 1.5);
    if (kc && mode !== 'select' && document.activeElement === cv) {
      cx.strokeStyle = C.acc; cx.lineWidth = 2 / view.s;
      cx.beginPath(); cx.arc(kc.x, kc.y, 7, 0, Math.PI * 2); cx.moveTo(kc.x - 11, kc.y); cx.lineTo(kc.x + 11, kc.y); cx.moveTo(kc.x, kc.y - 11); cx.lineTo(kc.x, kc.y + 11); cx.stroke();
    }
    // drawing preview
    if (drag && drag.kind === 'draw' && presetById(mode) && presetById(mode).t) {
      const pr = presetById(mode);
      const e = newElement(pr, drag.x1, drag.y1, drag.x2, drag.y2);
      e._n = null;
      cx.globalAlpha = 0.7; drawElement(e); cx.globalAlpha = 1;
      nextId--;
    }
    if (drag && drag.kind === 'box') {
      cx.strokeStyle = C.acc; cx.lineWidth = 1 / view.s; cx.setLineDash([4 / view.s, 3 / view.s]);
      cx.strokeRect(drag.x0, drag.y0, drag.x - drag.x0, drag.y - drag.y0); cx.setLineDash([]);
    }
  }

  // ---- Scope ----------------------------------------------------------------------
  const COLORS = DARK.traces; // a curve keeps its colour from this list; traceCol() gives the one to draw with
  const traceCol = tr => C.traces[COLORS.indexOf(tr.color)] || tr.color;
  const scope = { traces: [], refs: [], logT: false, last: -1, hx: null };
  const byMass = () => VAC.phase.massFlow(sim); // two-phase circuits: flow in g/s
  const flowText = e => (byMass() ? VAC.fmtG(e._m || 0) : isLiq() ? fmtLmin(e._Q || 0) : gasFlow(VAC.slmOf(e._Q || 0, sim.ctx)));
  const gasFlow = v => (VAC.pressUnit() === 'Pa(g)' ? fmtNum(v * 0.06) + ' m³/h' : VAC.fmtSlm(gaugeUnit() && Math.abs(v) < 1e-6 ? 0 : v, sim.ctx.gas && sim.ctx.gas.T)); // standard volume; rounding is no flow
  function traceUnit(e) {
    if (e.t === 'cyl') return 'mm';
    if (e.t === 'hmotor') return 'rpm';
    if (sim.two && TYPES[e.t].only === 'phase') return e.t === 'evaporator' ? '°C' : e.t === 'receiver' ? 'bar' : 'g/s';
    if (!isLiq()) return e.t === 'lflow' ? 'sl/min' : e.t === 'lpart' || e.t === 'ltemp' || e.t === 'lpump' ? '' : 'mbar';
    return e.t === 'lpart' || e.t === 'ltemp' ? '°C' : e.t === 'lflow' || e.t === 'lpump' ? (byMass() ? 'g/s' : 'l/min') : 'bar';
  }
  function traceValue(e) {
    if (e._off) return NaN; // not calculated in the present state
    const p = pOf(e, 0);
    if (e.t === 'gauge') { const r = TYPES.gauge.read(e, p, sim.ctx); return r.under ? NaN : r.v; }
    if (e.t === 'cyl') return VAC.position(e) * 1000;
    if (e.t === 'hmotor') return VAC.speed(e);
    if (!isLiq()) return e.t === 'lflow' ? VAC.slmOf(e._Q || 0, sim.ctx) : p;
    if (e.t === 'lpart') return e.T;
    if (e.t === 'ltemp') return tOf(e);
    if (e.t === 'evaporator') return TYPES.evaporator.T(e, sim);
    if (traceUnit(e) === 'g/s') return (e._m || 0) * 1000;
    if (e.t === 'lflow' || e.t === 'lpump') return (e._Q || 0) * 60;
    return p;
  }
  const fmtUnit = (v, u) => (u === '' ? '—' : (!isFinite(v) ? '—' : u === 'mbar' ? fmtP(v) : u === 'bar' ? fmtBarG(v) : u === '°C' ? fmtT(v) : u === 'W' ? VAC.fmtW(v) : u === 'sl/min' ? gasFlow(v) : u === 'rpm' ? Math.round(v) + ' rpm' : (Math.abs(v) < 0.005 ? 0 : v).toFixed(Math.abs(v) >= 10 ? 1 : 2) + ' ' + u));
  function toggleTrace(e) {
    const i = scope.traces.findIndex(t => t.id === e.id);
    if (i >= 0) scope.traces.splice(i, 1);
    else {
      const used = new Set(scope.traces.map(t => t.color));
      scope.traces.push({ id: e.id, unit: traceUnit(e), color: COLORS.find(c => !used.has(c)) || COLORS[scope.traces.length % COLORS.length], t: [], v: [] });
    }
  }
  function dropRefs() { scope.refs = []; $('#s-ref').hidden = true; }
  function clearScope() { for (const tr of scope.traces) { tr.t = []; tr.v = []; } scope.last = -1; }
  function sampleScope(force) {
    const minDt = Math.max(sim.t / 1500, 1e-3);
    if (!force && sim.t - scope.last < minDt) return;
    scope.last = sim.t;
    for (const tr of scope.traces) {
      const e = sim.elements.find(x => x.id === tr.id);
      if (!e) continue;
      tr.t.push(sim.t); tr.v.push(traceValue(e));
      if (tr.t.length > 3000) { tr.t = tr.t.filter((_, i) => i % 2 === 0); tr.v = tr.v.filter((_, i) => i % 2 === 0); }
    }
  }
  function niceStep(range, n) {
    const raw = range / n, m = 10 ** Math.floor(Math.log10(raw));
    for (const k of [1, 2, 5, 10]) if (raw <= k * m) return k * m;
    return 10 * m;
  }
  function axisFor(unit, traces) {
    let lo = Infinity, hi = -Infinity;
    for (const tr of traces) for (const v of tr.v) if (isFinite(v) && (unit !== 'mbar' || v > 0)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const g = scaleOf(unit); // the axis is drawn in the unit shown
    if (unit === 'mbar' && !gaugeUnit()) {
      lo = g(lo); hi = g(hi);
      if (!isFinite(lo)) { lo = 1e-3; hi = 1e3; }
      let y0 = Math.floor(Math.log10(lo)), y1 = Math.ceil(Math.log10(hi));
      if (y1 - y0 < 2) { y0 -= 1; y1 += 1; }
      y0 = Math.max(y0, -14); y1 = Math.min(y1, 7);
      return { log: true, lo: y0, hi: y1, f: v => Math.log10(g(v)) };
    }
    if (isFinite(lo)) { lo = g(lo); hi = g(hi); } else { lo = 0; hi = 1; }
    const top = Math.max(Math.abs(lo), Math.abs(hi)), small = unit === 'sl/min' && top > 0; // gas flows may be tiny
    if (hi - lo < (small ? 1e-6 * top : 1e-6)) { const d = small ? top / 2 : 0.5; lo -= d; hi += d; }
    const st = niceStep(hi - lo, 4);
    return { log: false, lo: Math.floor(lo / st) * st, hi: Math.ceil(hi / st) * st, st, f: g };
  }
  // as many decimals as the step of the axis needs, so that neighbouring labels differ
  const tickText = (v, st) => (Math.abs(v) >= 1e5 || st < 1e-5 ? fmtNum(v) : v.toFixed(Math.max(0, -Math.floor(Math.log10(st) + 1e-9))));
  const quantity = u => ({ mbar: 'Pressure', bar: 'Pressure', '°C': 'Temperature', mm: 'Position', rpm: 'Speed', 'l/min': 'Flow', 'sl/min': 'Flow', 'g/s': 'Flow' })[u] || 'Sensor value';
  function drawScope() {
    const c = sx;
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    c.fillStyle = C.screen; c.fillRect(0, 0, SW, SH);
    const units = [...new Set(scope.traces.map(t => t.unit).filter(Boolean))].slice(0, 2);
    const title = 'Scope – ' + ([...new Set(scope.traces.filter(t => t.unit).map(t => quantity(t.unit).toLowerCase()))].join(', ') || (isLiq() ? 'temperature, flow, pressure' : 'pressure, flow')) + ' vs. time';
    if ($('#s-title').textContent !== title) $('#s-title').textContent = title;
    const L = 64, R = units.length > 1 ? 64 : 12, above = SH > 130 ? 18 * (scope.rows || 0) : 0, Tp = 8 + above, B = 20, /* the names stand above the curves if there is room */ pw = SW - L - R, ph = SH - Tp - B;
    if (pw < 40 || ph < 30) return;
    const tmax = Math.max(sim.t, crun && crun.done && !running ? 0.02 : 1, ...scope.refs.map(r => r.t[r.t.length - 1] || 0));
    const axes = units.map(u => axisFor(u, scope.traces.concat(scope.refs).filter(t => t.unit === u)));
    if (!axes.length) axes.push(axisFor(isLiq() ? '°C' : 'mbar', []));
    const tmin = scope.logT ? Math.max(Math.min(...scope.traces.map(t => t.t.find(x => x > 0) || 1), 1), 1e-2) : 0;
    const X = t => L + (scope.logT ? (Math.log10(Math.max(t, tmin)) - Math.log10(tmin)) / (Math.log10(tmax) - Math.log10(tmin) || 1) : t / tmax) * pw;
    const Yf = ax => v => Tp + (1 - (ax.f(v) - ax.lo) / (ax.hi - ax.lo)) * ph;
    c.font = '10px "IBM Plex Mono", monospace'; c.textBaseline = 'middle';
    axes.forEach((ax, k) => {
      const right = k === 1, Y = u => Tp + (1 - (u - ax.lo) / (ax.hi - ax.lo)) * ph; // u: value on the axis
      c.textAlign = right ? 'left' : 'right';
      const lab = v => (ax.log ? '10' + sup(v) : fmtNum(v) + (k === 0 && v === ax.lo ? '' : ''));
      if (ax.log) {
        const dstep = ph / (ax.hi - ax.lo) < 16 ? 2 : 1;
        for (let d = ax.lo; d <= ax.hi; d += dstep) {
          const y = Y(d);
          if (!right) { c.strokeStyle = C.rule; c.lineWidth = 1; c.beginPath(); c.moveTo(L, y); c.lineTo(L + pw, y); c.stroke(); }
          c.fillStyle = C.axis; c.fillText(lab(d), right ? L + pw + 6 : L - 6, y);
        }
      } else {
        for (let v = ax.lo; v <= ax.hi + ax.st * 1e-6; v += ax.st) {
          const y = Y(v);
          if (!right) { c.strokeStyle = C.rule; c.lineWidth = 1; c.beginPath(); c.moveTo(L, y); c.lineTo(L + pw, y); c.stroke(); }
          c.fillStyle = C.axis; c.fillText(tickText(+v.toPrecision(6), ax.st), right ? L + pw + 6 : L - 6, y);
        }
      }
      c.save(); c.fillStyle = C.axis; c.translate(right ? SW - 8 : 10, Tp + ph / 2); c.rotate(-Math.PI / 2); c.textAlign = 'center';
      c.fillText(shownUnit(units[k]) || (isLiq() ? '°C' : shownUnit('mbar')), 0, 0); c.restore();
    });
    // time axis
    c.textAlign = 'center'; c.textBaseline = 'top';
    const unit = tmax < 180 ? [1, 's'] : tmax < 3 * 3600 ? [60, 'min'] : [3600, 'h'];
    if (scope.logT) {
      for (let d = Math.ceil(Math.log10(tmin)); d <= Math.log10(tmax); d++) {
        const x = X(10 ** d);
        c.strokeStyle = C.rule; c.beginPath(); c.moveTo(x, Tp); c.lineTo(x, Tp + ph); c.stroke();
        c.fillStyle = C.axis; c.fillText(fmtTime(10 ** d).replace(' 0 s', ''), x, Tp + ph + 4);
      }
    } else {
      const st = niceStep(tmax / unit[0], 6) * unit[0];
      for (let t = 0; t <= tmax + 1e-9; t += st) {
        const x = X(t);
        c.strokeStyle = C.rule; c.beginPath(); c.moveTo(x, Tp); c.lineTo(x, Tp + ph); c.stroke();
        c.fillStyle = C.axis; c.fillText(fmtNum(t / unit[0]) + ' ' + unit[1], x, Tp + ph + 4);
      }
    }
    c.strokeStyle = C.frame; c.strokeRect(L, Tp, pw, ph);
    c.save(); c.beginPath(); c.rect(L, Tp, pw, ph); c.clip();
    for (const tr of scope.traces) {
      const k = units.indexOf(tr.unit || 'mbar');
      if (k < 0) continue;
      const ax = axes[k], Y = Yf(ax);
      c.strokeStyle = traceCol(tr); c.lineWidth = 1.8; c.setLineDash(k === 1 ? [6, 3] : []); c.beginPath();
      let pen = false;
      for (let i = 0; i < tr.t.length; i++) {
        const v = tr.v[i];
        if (!isFinite(v) || (ax.log && !(v > 0))) { pen = false; continue; }
        const x = X(tr.t[i]), y = Y(v);
        if (pen) c.lineTo(x, y); else c.moveTo(x, y);
        pen = true;
      }
      c.stroke();
    }
    // kept reference run: same colours, dashed and faded
    c.globalAlpha = 0.55; c.lineWidth = 1.4; c.setLineDash([5, 4]);
    for (const tr of scope.refs) {
      const k = units.indexOf(tr.unit || 'mbar');
      if (k < 0) continue;
      const ax = axes[k], Y = Yf(ax);
      c.strokeStyle = traceCol(tr); c.beginPath();
      let pen = false;
      for (let i = 0; i < tr.t.length; i++) {
        const v = tr.v[i];
        if (!isFinite(v) || (ax.log && !(v > 0))) { pen = false; continue; }
        const x = X(tr.t[i]), y = Y(v);
        if (pen) c.lineTo(x, y); else c.moveTo(x, y);
        pen = true;
      }
      c.stroke();
    }
    c.globalAlpha = 1;
    c.setLineDash([]);
    if (scope.hx != null && scope.hx > L && scope.hx < L + pw) {
      c.strokeStyle = C.cross; c.beginPath(); c.moveTo(scope.hx, Tp); c.lineTo(scope.hx, Tp + ph); c.stroke();
    }
    c.restore();
    // legend
    c.textAlign = 'left'; c.textBaseline = 'middle'; c.font = '600 13px "Sofia Sans Semi Condensed", sans-serif';
    let lx = L + 8, ly = above ? 3 : Tp + 4, rows = scope.traces.length ? 1 : 0;
    for (const tr of scope.traces) {
      const e = sim.elements.find(x => x.id === tr.id);
      if (!e) continue;
      let v = tr.v[tr.v.length - 1], tt = sim.t;
      if (scope.hx != null && tr.t.length) {
        let i = 0, bd = Infinity;
        for (let k = 0; k < tr.t.length; k++) { const d = Math.abs(X(tr.t[k]) - scope.hx); if (d < bd) { bd = d; i = k; } }
        v = tr.v[i]; tt = tr.t[i];
      }
      const str = `${elName(e)}: ${fmtUnit(v, tr.unit || 'mbar')}`;
      const w = c.measureText(str).width;
      if (lx + w + 22 > L + pw && lx > L + 8) { lx = L + 8; ly += 18; rows++; }
      c.fillStyle = C.screen + 'cc'; c.fillRect(lx - 4, ly, w + 22, 16);
      c.fillStyle = traceCol(tr); c.fillRect(lx, ly + 5, 10, 6);
      c.fillText(str, lx + 14, ly + 8);
      lx += w + 30;
      if (scope.hx != null) { c.fillStyle = C.label; c.textAlign = 'right'; c.fillText('t = ' + fmtTime(tt), L + pw - 6, Tp + ph - 10); c.textAlign = 'left'; }
    }
    scope.rows = Math.min(rows, 3); // for the next picture
    if (scope.refs.length) {
      c.font = '12px "Sofia Sans Semi Condensed", sans-serif'; c.textAlign = 'right'; c.fillStyle = C.axis;
      c.fillText('dashed: ' + scope.refLabel, L + pw - 6, Tp + ph - 10);
    }
    if (!scope.traces.length) {
      c.fillStyle = C.axis; c.textAlign = 'center'; c.font = '13.5px "Sofia Sans Semi Condensed", sans-serif';
      c.fillText(isLiq() ? 'Right-click a part, sensor or meter → “Show in scope”' : 'Right-click a gauge or chamber → “Show in scope”', L + pw / 2, Tp + ph / 2);
    }
  }
  sc.addEventListener('pointermove', ev => { scope.hx = ev.offsetX; });
  sc.addEventListener('pointerleave', () => { scope.hx = null; });

  // ---- State of the substance ----------------------------------------------------------
  // e.g. “liquid, boils at 120.2 °C” at a node; '' for substances without vapour pressure curve
  function stateText(i) {
    const u = SUBSTANCES[sim.sub], n = sim.net && sim.net.nodes[i];
    if (!u.sat || !n) return '';
    const p = isLiq() ? n.p + PATM / 1000 : n.p / 1000, T = isLiq() ? n.T : sim.Tamb;
    if (sim.two && sim._st) {
      const s = sim._st[i], d = T - s.s.T;
      return VAC.phase.share(s) + (s.phase === 'mix' ? '' : ` (${Math.abs(d).toFixed(1)} K ${d > 0 ? 'superheated' : 'subcooled'})`) + `, boils at ${fmtT(s.s.T)}`;
    }
    if (T >= u.d.Tc) return 'gas (above the critical temperature)';
    const st = VAC.stateAt(sim.sub, p, T), tb = VAC.tsat(sim.sub, p);
    return (st === 'gas' ? 'vapour' : st) + (isFinite(tb) ? `, boils at ${fmtT(tb)}` : '');
  }

  // ---- Info panel ---------------------------------------------------------------------
  let infoTimer = 0;
  // compressed air: standard litres as on a flow meter, vacuum: throughput
  const gasFlowRow = (name, q) => (gaugeUnit() ? ['Flow', gasFlow(VAC.slmOf(q, sim.ctx))] : [name, fmtQ(q)]);
  const netFlow = VAC.netFlow;
  function infoRows(e) {
    const T = TYPES[e.t];
    const pa = pOf(e, 0), pb = T.n === 2 ? pOf(e, 1) : null;
    const Q = e._Q || 0;
    const rows = [];
    if (e._off) return rows;
    if (e.t === 'valve4') {
      const f = VAC.portFlows(e, x => (byMass() ? x._m : x._Q) || 0), s = VAC.shares(e);
      rows.push(['State', s[0] === 1 && !s[1] ? 'P → A, B → R' : s[1] === 1 && !s[0] ? 'P → B, A → R' : 'switching'], ['Coil', e.on ? 'on' : 'off']);
      ['P', 'A', 'B', 'R'].forEach((n, i) => rows.push([`Port ${n}`, `${isLiq() ? fmtBarG(pOf(e, i)) : fmtP(pOf(e, i))} · ${byMass() ? VAC.fmtG(Math.abs(f[i])) : isLiq() ? fmtLmin(Math.abs(f[i])) : gasFlow(VAC.slmOf(Math.abs(f[i]), sim.ctx))}`]));
      return rows;
    }
    if (e.t === 'ejector') {
      const f = VAC.portFlows(e, x => x._Q || 0), pr = pOf(e, 1), pv = pOf(e, 2);
      rows.push(['State', pa - pr < 100 ? 'no compressed air' : 'running'], ['Vacuum at V', `${Math.round(Math.max(0, 1 - pv / VAC.PATM) * 100)} %`]);
      [['P', 'consumed', f[0]], ['V', 'drawn in', f[2]], ['R', 'blown out', -f[1]]].forEach(([n, w, q]) => rows.push([`Port ${n}, ${w}`, `${fmtP(pOf(e, n === 'P' ? 0 : n === 'R' ? 1 : 2))} · ${gasFlow(VAC.slmOf(q, sim.ctx))}`]));
      return rows;
    }
    if (e._parts) {
      const s = VAC.shares(e), fl = q => (byMass() ? VAC.fmtG(q._m || 0) : isLiq() ? fmtLmin(q._Q || 0) : gasFlow(VAC.slmOf(q._Q || 0, sim.ctx)));
      rows.push(['State', s[0] === 1 && !s[1] ? '1 ↔ 2 open, 3 closed' : s[1] === 1 && !s[0] ? '2 ↔ 3 open, 1 closed' : 'switching'], ['Coil', e.on ? 'on' : 'off']);
      e._n.forEach((_, i) => rows.push([`p port ${i + 1}`, isLiq() ? fmtBarG(pOf(e, i)) : fmtP(pOf(e, i))]));
      e._parts.forEach((q, i) => rows.push([`Flow ${i + 1} → ${i + 2}`, fl(q)]));
      const st = stateText(e._n[0]); if (st) rows.push(['State of substance at 1', st]);
      return rows;
    }
    if (isLiq()) {
      if (T.n === 2) {
        rows.push([T.pump ? 'p inlet' : 'p₁', fmtBarG(pa)], [T.pump ? 'p outlet' : 'p₂', fmtBarG(pb)]);
        if (sim.two && T.two) rows.push(['Mass flow', VAC.fmtG(e._m || 0)]); else if (T.flow) rows.push(['Flow', fmtLmin(Q)]);
      } else {
        rows.push(['Pressure', fmtBarG(pa)], ['Temperature', fmtT(tOf(e))]);
        if (e.t === 'gauge' && T.read(e, pa, sim.ctx).txt !== fmtBarG(pa)) rows.push(['Reading', T.read(e, pa, sim.ctx).txt]);
        if (e.t === 'source' && sim.net) {
          const net = netFlow(sim, e);
          rows.push([net >= 0 ? 'Supplied flow' : 'Returned flow', sim.two ? VAC.fmtG(Math.abs(net)) : fmtLmin(Math.abs(net))]);
        }
        const tm = T.timer && sim.hasTimer(e) ? T.timer(e, sim.ctx) : '';
        if (tm) rows.push(['Timer', tm.slice(2)]);
      }
      if (T.n === 2 && T.timer) { const tm = T.timer(e, sim.ctx); if (tm) rows.push(['Timer', tm.slice(2)]); }
    } else if (T.n === 2) {
      const pump = T.pump;
      rows.push([pump ? 'p inlet' : 'p₁', fmtP(pa)], [pump ? 'p outlet' : 'p₂', fmtP(pb)]);
      if (T.flow) rows.push(gasFlowRow('Throughput', Math.abs(Q) < 1e-13 * Math.max(pa, pb) ? 0 : Q)) /* rounding */;
    } else {
      rows.push(['Pressure', fmtP(pa)]);
      if (e.t === 'source' && sim.net) { const net = netFlow(sim, e); rows.push(gasFlowRow(net >= 0 ? 'Supplied flow' : 'Returned flow', Math.abs(net))); if (gaugeUnit()) rows[rows.length - 1][0] = net >= 0 ? 'Supplied flow' : 'Returned flow'; }
      if (e.t === 'gauge') { const txt = T.read(e, pa, sim.ctx).txt; if (txt !== fmtP(pa)) rows.push(['Reading', txt]); const tm = T.timer(e, sim.ctx); if (tm) rows.push(['Cycle timer', tm.slice(2)]); }
      else if (T.flow && e.t !== 'chamber') rows.push(gasFlowRow(T.pump ? 'Pumped' : 'Gas flow', Math.abs(Q)));
    }
    if (sim.two && sim._st) { if (T.n === 2 && T.two) rows.push(...VAC.phase.infoTwo(e, pa, pb, sim)); else if (T.info1) rows.push(...T.info1(e, sim._st[e._n[0]])); } else if (T.info && !(isLiq() && T.n === 1 && !T.store)) { const c = sim.ctx, M = VAC.modelOf(T, c); rows.push(...M.info(e, pa, pb, Q, c)); }
    if (gaugeUnit() && !isLiq() && T.n === 2 && T.flow && !T.pump && !['wire', 'lflow'].includes(e.t)) rows.push(['Δp', VAC.fmtGasDp(Math.abs(pa - pb))]);
    if (gaugeUnit() && !isLiq()) { const i = rows.findIndex(r => r[0] === 'Flow'), j = rows.findLastIndex(r => r[0] === 'Flow'); if (j > i) rows.splice(j, 1); } // pipes and valves list it themselves too
    if (e.t !== 'wire') { const st = stateText(e._n ? e._n[0] : 0); if (st) rows.push(['State of substance', st]); }
    if (e.t === 'lpart') { const i = rows.findIndex(r => r[0] === 'Part temperature'); if (i > 0) rows.unshift(...rows.splice(i, 1)); } // what one looks for first
    return rows;
  }
  // values that a first design rarely needs are folded away in the side panel, unless one of them was changed
  const RARE = { pipe: ['K', 'ends', 'bend', 'rough'], lpart: ['K', 'eps', 'Rc', 'hamb', 'T0', 'target', 'tdir'], gauge: ['target', 'tdir'], orifice: ['cd'], turbo: ['K0', 'pcrit', 'tup', 'dmm'], diffusion: ['K0', 'pcrit', 'tup', 'dmm'],
    roots: ['K0', 'pon'], cryo: ['cap', 'pult', 'tup'], valve3: ['tsw', 'cross', 'mirror'], valve4: ['no', 'tsw', 'cross', 'mirror'], cyl: ['mass', 'fric', 'start'], ejector: ['mirror'], cup: ['vcup', 'dopen'], radiator: ['K'], compressor: ['c', 'eta'] };
  let rareOpen = false;
  const isRare = (e, p) => (RARE[e.t] || []).includes(p.k);
  const changedFrom = (e, p) => (e[p.k] ?? null) !== (p.def ?? null) && !['tdir', 'ends', 'T0'].includes(p.k);
  // values of the selected element, editable in the side panel (applied on Enter / leaving the field)
  let editFor = null;
  const numeric = p => !p.type || p.type === 'optnum';
  function buildPanelEdit(e) {
    const box = $('#info-edit');
    if (box.contains(document.activeElement) && e === editFor) return;
    editFor = e;
    if (!e || !sim.elements.includes(e)) { box.innerHTML = ''; editFor = null; return; }
    const F = fieldsOf(e), rare = F.filter(p => isRare(e, p)), html = l => l.map(p => fieldHtml(e, p, 'i_')).join('');
    box.innerHTML = `<h5>Values</h5>` + html(F.filter(p => !rare.includes(p))) +
      (rare.length ? `<details class="rare"${rareOpen || rare.some(p => usedParam(e, p) && changedFrom(e, p)) ? ' open' : ''}><summary>More values</summary>${html(rare)}</details>` : '') +
      `<div class="acts">${e.t !== 'wire' ? '<button type="button" id="i-trace"></button>' : ''}<button type="button" id="i-del">Delete</button></div>` +
      '<button type="button" id="i-more" class="wide-btn">Part library and all options…</button>';
    for (const p of fieldsOf(e)) bindField(e, p, box, 'i_', true);
    syncSpec(e, box, 'i_');
    const more = box.querySelector('.rare > summary');
    if (more) more.addEventListener('click', () => { rareOpen = !more.parentNode.open; });
    box.querySelector('#i-more').onclick = () => openEdit(e);
    const tr = box.querySelector('#i-trace');
    if (tr) { const lbl = () => { tr.textContent = scope.traces.some(t => t.id === e.id) ? 'Remove from scope' : 'Show in scope'; }; lbl(); tr.onclick = () => { toggleTrace(e); lbl(); if (scope.traces.some(t => t.id === e.id)) panels.open('scope'); }; }
    box.querySelector('#i-del').onclick = () => deleteEls([e]);
  }
  // datasheet parts carry all alternative flow values; only the chosen one is used
  const SPEC_KEYS = { valve3: { iso: ['C', 'C2', 'b', 'b2'], kv: ['Kv', 'Kv2'], cv: ['Cv', 'Cv2'], dia: ['deq', 'deq2'] }, cvalve: { iso: ['C', 'b'], kv: ['Kv'], cv: ['Cv'], K: ['K', 'd'], dia: ['deq', 'inlet', 'shape'], dp: ['dpn', 'qdp', 'pdp'] } };
  for (const t of ['check', 'regulator', 'relief', 'valve4']) SPEC_KEYS[t] = { iso: ['C', 'b'], kv: ['Kv'], cv: ['Cv'], dia: ['deq'] };
  // a pump curve replaces the single values; otherwise only those of the chosen type count
  const PUMP_KEYS = { H0: 'centrifugal', Qmax: 'centrifugal', Qset: 'positive', prelief: 'positive' };
  const CHANNEL = ['dch', 'Lch', 'K', 'eps', 'Rc'], SHEET = ['Rth', 'qdp', 'dpn'];
  const usedParam = (e, p) => {
    if (e.t === 'lpart' && (CHANNEL.includes(p.k) || SHEET.includes(p.k))) return (e.cool === 'sheet' && !sim.two) === SHEET.includes(p.k);
    if (p.k === 'cool' && sim.two) return false; // evaporation needs the size of the channel
    if (p.k === 'pdp' && isLiq()) return false;
    if (p.k === 'Vt') return isLiq() && !sim.two;
    if (e.t === 'cyl' && p.k === 'spring') return e.act === 'single';
    if (e.t === 'lpump' && PUMP_KEYS[p.k]) return !e.curve && PUMP_KEYS[p.k] === e.kind;
    if (e.t === 'rotary' && p.k === 'S') return !e.curve;
    if (e.t === 'evaporator' && ['T0', 'C', 'UAi', 'load'].includes(p.k)) return e.med !== 'fixed';
    if (e.t === 'evaporator' && p.k === 'Tm') return e.med === 'fixed';
    if (e.sw === false && (p.k === 'pos' || (p.k === 'open' && e.open))) return false;
    if (e.t === 'chamber' && p.k === 'A') return e.mat !== 'none';
    if (e.t === 'chamber' && p.k === 'mat') return e.mat !== 'none' || !gaugeUnit();
    if (e.t === 'gauge' && p.k === 'fs') return e.kind === 'cdg';
    if (e.t === 'gauge' && isLiq() && (p.k === 'target' || p.k === 'tdir')) return false;
    if (isLiq() && ((e.t === 'orifice' && p.k === 'cd') || (e.t === 'pipe' && p.k === 'bend'))) return false;
    if (e.t === 'pipe' && p.k === 'bend' && !e.bend) return false;
    if (e.t === 'pipe' && p.k === 'dz') return isLiq();
    const m = SPEC_KEYS[e.t];
    if (!m || !m[e.spec]) return true; const all = [].concat(...Object.values(m)); return !all.includes(p.k) || m[e.spec].includes(p.k);
  };
  // valves and fittings: whether it can be switched and the kind of flow data come first. The bore is one more kind of flow
  // data here, although it is a part type of its own in files (js/valve.js); only switchable parts have it
  const BORE = { bore: { name: 'Bore and body', desc: 'Nominal bore, body length and loss coefficient K. Valid from high vacuum to several bar; the usual choice for vacuum valves.' } };
  function fieldsOf(e) {
    if (!VAC.isValve(e)) return TYPES[e.t].params;
    const [spec, sw] = ['spec', 'sw'].map(k => TYPES.cvalve.params.find(p => p.k === k)), more = e.sw === false ? {} : BORE;
    return [sw, Object.assign({}, spec, { opts: Object.assign({}, more, spec.opts), optsL: Object.assign({}, more, spec.optsL) }), ...TYPES[e.t].params.filter(p => p.k !== 'spec' && p.k !== 'sw')];
  }
  const valueOf = (e, p) => (e.t === 'valve' && p.k === 'spec' ? 'bore' : e.t === 'valve' && p.k === 'sw' ? true : e[p.k]);
  // show only the fields of the datasheet value in use (edit dialog and inspector)
  function syncSpec(e, root, pre) {
    for (const p of TYPES[e.t].params) { const f = root.querySelector('#' + pre + p.k); if (!f) continue; f.closest('.f').hidden = !usedParam(e, p); if (p.need && !f.value && e[p.k] != null) f.value = toUi(p, e[p.k]); } // first values, filled in with the choice
  }
  // Pressures marked press are stored in mbar absolute; with liquids they are shown and entered in bar gauge
  const mlMin = p => p.k === 'QL' && gaugeUnit() && !isLiq(); // leaks of compressed air in ml/min, of vacuum in mbar·l/s
  const m3h = p => p.k === 'qdp' && !isLiq() && VAC.pressUnit() === 'Pa(g)'; // air flow in ventilation
  const unitOf = p => (mlMin(p) ? 'ml/min' : m3h(p) ? 'm³/h' : p.press && isLiq() ? 'bar(g)' : p.press ? (u => (gaugeUnit() ? u : u + ' abs.'))(VAC.pressUnit()) : p.unit);
  const toUi = (p, v) => (m3h(p) && v != null ? +(v * 0.06).toPrecision(6) : mlMin(p) && v != null ? +(v * 60000 / PATM).toPrecision(6) : !p.press || v == null ? v : isLiq() ? +((v - PATM) / 1000).toFixed(9) : +VAC.toPress(v).toPrecision(8));
  const fromUi = (p, v) => (m3h(p) && v != null ? +(v / 0.06).toPrecision(8) : mlMin(p) && v != null ? +(v * PATM / 60000).toPrecision(8) : !p.press || v == null ? v : isLiq() ? +(v * 1000 + PATM).toFixed(6) : +VAC.fromPress(v).toPrecision(8));
  const optsOf = p => (isLiq() && p.optsL) || p.opts;
  function fieldHtml(e, p, pre) {
    const id = pre + p.k;
    let inp;
    if (p.type === 'curve') return curveHtml(e, p, id);
    if (p.type === 'bool') inp = `<input type="checkbox" id="${id}" ${valueOf(e, p) ? 'checked' : ''}>`;
    else if (p.type === 'enum') inp = `<select id="${id}">${Object.entries(optsOf(p)).map(([k, o]) => `<option value="${k}" ${valueOf(e, p) === k ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>`;
    else if (p.type === 'bends') inp = `<div class="bends" id="${id}" role="group" aria-label="Bends"></div>`;
    else inp = `<input type="text" inputmode="decimal" id="${id}" value="${esc(toUi(p, e[p.k]) ?? '')}"${p.type === 'optnum' && !p.need ? ` placeholder="${p.k === 'dz' ? 'level' : 'as the circuit'}"` : ''}>`;
    const hint = hintText(e, p);
    return `<div class="f"><label for="${id}">${esc(p.label)}${unitOf(p) ? ` <span class="u">${esc(unitOf(p))}</span>` : ''}</label>${inp}<small class="err" id="${id}-err" role="alert" hidden></small>` +
      (hint != null ? `<small class="hint" id="${id}-hint">${esc(hint)}</small>` : '') + '</div>';
  }
  // explanation under a field: the description of the chosen option, or the field's own hint
  function hintText(e, p) {
    if (p.type === 'enum') { const O = optsOf(p), o = O[valueOf(e, p)]; return Object.values(O).some(x => x.desc) ? (o && o.desc) || '' : null; }
    if (p.press && !isLiq()) return gaugeUnit() ? 'Above the atmosphere (gauge): 0 = atmosphere.' : `Absolute: vacuum = 0, atmosphere = ${fmtP(PATM)}.` + (e[p.k] > PATM * 1.02 ? ` This is ${fmtNum((e[p.k] - PATM) / 1000)} bar above the atmosphere (gauge); you can also type e.g. “6 bar(g)”.` : '');
    return isLiq() && p.hintL ? p.hintL : p.hint != null ? p.hint : null;
  }
  function numError(p, v) {
    if (p.unit === '%' && v > 100) return 'Not more than 100 %';
    if (p.press && v != null && fromUi(p, v) < 0) return isLiq() || gaugeUnit() ? `Below vacuum (${VAC.pressUnit() === 'psi(g)' && !isLiq() ? '−14.7 psi' : '−1.013 bar'} gauge)` : 'Must not be negative';
    if (p.k === 'T' && v != null && v < -273.15) return 'Below absolute zero';
    return v == null ? 'Enter a number, e.g. 4.5 or 1e-3' : v <= 0 && !ZERO_OK.includes(p.k) && !NEG_OK.includes(p.k) ? 'Must be greater than 0'
      : v < 0 && !NEG_OK.includes(p.k) ? 'Must not be negative' : '';
  }
  // commit: true = applied when the field is left (side panel), false = with every key (dialog)
  // list of bends: number, angle and radius of each kind of bend
  function bindBends(e, p, root, pre) {
    const box = root.querySelector('#' + pre + p.k), er = root.querySelector('#' + pre + p.k + '-err');
    const F = [['n', 'Number', ''], ['a', 'Angle', '°'], ['r', 'Radius', 'mm']];
    const draw = () => {
      const l = VAC.parseBends(e.bends) || [];
      box.innerHTML = l.map((b, i) => `<div class="bd">${F.map(([k, name, u]) => `<label><span>${name}${u ? ` <span class="u">${u}</span>` : ''}</span><input type="text" inputmode="decimal" data-i="${i}" data-k="${k}" value="${b[k]}"></label>`).join('')}<button type="button" data-del="${i}" aria-label="Remove bend ${i + 1}" title="Remove">×</button></div>`).join('') +
        '<button type="button" data-add>+ Add bend</button>' +
        '<small class="hint"></small>';
      sums();
    };
    const sums = () => { // changes with the length and bore of the pipe as well
      const s = VAC.bendsOf(e);
      box.lastElementChild.textContent = s.a ? `Together ${fmtNum(s.a)}°, K ${s.K.toFixed(2)}, ${fmtNum(s.l * 1000)} mm of the length.${s.l > e.lm ? ' ⚠ Longer than the pipe.' : ''} Radius of the centre line.` : '';
    };
    const apply = l => {
      if (e.part && !e.part.endsWith('(modified)')) e.part += ' (modified)';
      e.bends = l.map(b => `${b.n}x${b.a}R${b.r}`).join(';') || undefined;
      changed();
    };
    const fail = (inp, msg) => { inp.setAttribute('aria-invalid', msg ? 'true' : 'false'); er.textContent = msg; er.hidden = !msg; };
    box._sums = sums;
    box.addEventListener('change', ev => {
      const inp = ev.target, i = +inp.dataset.i, k = inp.dataset.k, { v, err } = parseField(inp.value, F.find(x => x[0] === k)[2]), l = VAC.parseBends(e.bends) || [];
      if (!l[i] || l[i][k] === v) { if (l[i]) fail(inp, ''); return; }
      const msg = v == null ? err || 'Enter a number' : k === 'n' ? (Number.isInteger(v) && v >= 1 && v <= 999 ? '' : 'Whole number from 1 to 999')
        : k === 'a' ? (v > 0 && v <= 180 ? '' : 'More than 0 and at most 180°; enter a coil as several bends') : v >= e.dmm / 2 && v <= 1e6 ? '' : `At least half the diameter (${fmtNum(e.dmm / 2)} mm)`;
      fail(inp, msg);
      if (msg) return;
      if (/[a-z°]/i.test(inp.value)) inp.value = v; // typed with a unit
      l[i][k] = v; apply(l);
      sums();
    });
    box.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.dataset.k) { ev.preventDefault(); ev.target.dispatchEvent(new Event('change', { bubbles: true })); } });
    box.addEventListener('click', ev => {
      const b = ev.target.closest('button'), l = VAC.parseBends(e.bends) || [];
      if (!b) return;
      if (b.dataset.del != null) l.splice(+b.dataset.del, 1); else l.push({ n: 1, a: 90, r: +(1.5 * e.dmm).toPrecision(3) });
      er.hidden = true; apply(l); draw();
      const f = box.querySelector(b.dataset.del != null ? '[data-add]' : `[data-i="${l.length - 1}"][data-k="n"]`);
      f.focus(); if (f.select) f.select();
    });
    draw();
  }
  function bindField(e, p, root, pre, commit) {
    if (p.type === 'bends') { bindBends(e, p, root, pre); return; }
    if (p.type === 'curve') { bindCurve(e, p, root, pre, commit); return; }
    const inp = root.querySelector('#' + pre + p.k), er = root.querySelector('#' + pre + p.k + '-err');
    const ev = (p.type && p.type !== 'optnum') || commit || p.press ? 'change' : 'input';
    // the field shows the number that is used, not the typed unit
    const tidy = () => { const v = parseField(inp.value, unitOf(p), p.k).v; if (v != null && /[^\d.,\s]/.test(inp.value) && parseField(inp.value).v == null) inp.value = v; };
    if (ev === 'input' && numeric(p)) inp.addEventListener('change', tidy);
    const unitNow = () => sim.domain + VAC.pressUnit(), bound = unitNow(); // state for whose unit the field was drawn
    inp.addEventListener(ev, () => {
      if (p.press && unitNow() !== bound) return; // Enter fires twice; after gas ↔ liquid the text is still in the old unit
      let v, typedText = '';
      if (p.type === 'bool') v = inp.checked;
      else if (p.type === 'enum') v = inp.value;
      else {
        const empty = p.type === 'optnum' && !p.need && !inp.value.trim();
        const typed = parseField(inp.value, unitOf(p), p.k);
        typedText = inp.value.trim();
        v = typed.v;
        const msg = empty ? '' : typed.err || numError(p, v);
        inp.setAttribute('aria-invalid', msg ? 'true' : 'false');
        if (msg) inp.setAttribute('aria-describedby', er.id); else inp.removeAttribute('aria-describedby');
        er.textContent = msg; er.hidden = !msg;
        if (msg) return;
        if (ev === 'change') tidy();
        v = empty ? null : fromUi(p, v);
      }
      if (commit) inp.defaultValue = inp.value; // applied: Ctrl+Z now undoes the change, not the typing
      if (valueOf(e, p) === v) return;
      if (e.part && !e.part.endsWith('(modified)') && p.k !== 'open' && p.k !== 'on') e.part += ' (modified)';
      const ph = unitNow(), t = e.t;
      if (e.t === 'lpart' && p.k === 'cool' && v === 'sheet' && e.Rth == null) Object.assign(e, { Rth: 0.02, qdp: 8, dpn: 200 }); // usual values to start with
      if (VAC.isValve(e) && p.k === 'spec') VAC.setFlowData(e, v, isLiq());
      else if (VAC.isValve(e) && p.k === 'sw') VAC.setSwitchable(e, v, isLiq());
      else e[p.k] = v;
      if (p.press && !isLiq() && !gaugeUnit() && v > 1500 && /^[\d.,]+\s*(bar|psi|kpa|mpa)$/i.test(typedText)) { // after the message about another unit
        setTimeout(() => toast(`${typedText} is taken as absolute (vacuum = 0): ${fmtNum((v - VAC.PATM) / 1000)} bar above the atmosphere`, [`Use ${typedText}(g)`, () => { e[p.k] = v + VAC.PATM; editFor = null; changed(); updateInfo(); }]), 60);
      }
      if (e.t !== t || p.k === 'sw') { // other fields
        changed();
        if (commit) { editFor = null; inp.blur(); buildPanelEdit(e); } else openEdit(e);
        const f = document.getElementById(pre + p.k);
        if (f) f.focus();
        if (e.t !== t) toast('Values converted to about the same flow – enter the real ones');
        return;
      }
      if (['spec', 'med', 'kind', 'mat', 'cool'].includes(p.k)) syncSpec(e, root, pre);
      const bd = e.t === 'pipe' && root.querySelector('#' + pre + 'bends');
      if (bd) bd._sums();
      const h = root.querySelector('#' + pre + p.k + '-hint');
      if (h) h.textContent = hintText(e, p);
      changed();
      if (!commit && unitNow() !== ph && dlg.open) openEdit(e); // gas ↔ liquid: other units and choices
    });
    if (commit && numeric(p)) inp.addEventListener('keydown', k => { if (k.key === 'Enter') inp.dispatchEvent(new Event('change')); });
  }

  // ---- Points of a pump curve: a table in the dialog, a button to it in the inspector ----
  const readCurve = (e, p) => { try { return VAC.readCurve(e[p.k], p.curve); } catch (_) { return null; } };
  const curveRow = ([a, b], i, K) => `<tr>${[[a, K.xName], [b, K.yName]].map(([v, l]) => `<td><input type="text" inputmode="decimal" value="${esc(v)}" aria-label="${l}, point ${i + 1}"></td>`).join('')}</tr>`;
  function curveHtml(e, p, id) {
    const c = readCurve(e, p), K = VAC.CURVES[p.curve];
    if (id[0] === 'i') return `<div class="f"><span>${esc(p.label.replace(' (optional)', ''))}</span><button type="button" id="${id}">${c ? `Edit ${c.pts.length} points…` : 'Enter…'}</button></div>`;
    const sel = (ax, cur, l) => `<select data-ax="${ax}" aria-label="Unit: ${l}">${Object.entries(K[ax]).map(([k, x]) => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>${esc(x.name || k)}</option>`).join('')}</select>`;
    const pts = c ? c.pts.concat([['', '']]) : Array.from({ length: 4 }, () => ['', '']);
    return `<div class="f cvf"><div class="cvh"><span>${esc(p.label)}</span><button type="button" id="${id}-clear"${c ? '' : ' hidden'}>Remove curve</button></div>
      <table id="${id}" class="cvt"><thead><tr><th>${K.xName} ${sel('x', c ? c.xu : K.def[0], K.xName)}</th><th>${K.yName} ${sel('y', c ? c.yu : K.def[1], K.yName)}</th></tr></thead><tbody>${pts.map((q, i) => curveRow(q, i, K)).join('')}</tbody></table>
      <small class="err" id="${id}-err" role="alert" hidden></small><small class="hint">Read a few points off the datasheet chart, or paste two columns from a spreadsheet. ${p.curve === 'flow' ? 'Pressure is the rise from inlet to outlet, measured with water.' : 'Replaces the constant pumping speed.'}</small></div>`;
  }
  function bindCurve(e, p, root, pre, commit) {
    const id = pre + p.k, box = root.querySelector('#' + id);
    if (commit) { box.onclick = () => { openEdit(e); const i = dlg.querySelector('#f_' + p.k + ' input'); if (i) i.focus(); }; return; }
    const K = VAC.CURVES[p.curve], er = root.querySelector('#' + id + '-err'), clear = root.querySelector('#' + id + '-clear'), body = box.tBodies[0];
    const cells = () => [...body.rows].map(r => [...r.querySelectorAll('input')]);
    const addRow = () => body.insertAdjacentHTML('beforeend', curveRow(['', ''], body.rows.length, K));
    // applies the points as soon as they are complete; an unfinished table is only reported when a field is left (final)
    const apply = final => {
      const rows = cells(), last = rows[rows.length - 1], unit = ax => box.querySelector(`[data-ax=${ax}]`).value;
      if (last.some(i => i.value.trim())) addRow();
      const bad = [], pts = [];
      let half = 0;
      for (const [r, inp] of rows.entries()) {
        const t = inp.map(i => i.value.trim());
        if (!t[0] && !t[1]) continue;
        const v = inp.map((i, k) => { const x = t[k] ? num(t[k]) : null; if (t[k] && !(x >= 0)) bad.push(i); return x; });
        if (!t[0] || !t[1]) half = half || r + 1;
        pts.push(v);
      }
      let msg = bad.length ? 'Enter numbers that are not negative, e.g. 4.5' : half ? `Point ${half} needs both values` : '', v = '';
      if (!msg && pts.length) { v = VAC.curveText(unit('x'), unit('y'), pts); try { VAC.parseCurve(v, p.curve); } catch (ex) { msg = ex.message; } }
      if (final || !msg) {
        for (const i of rows.flat()) i.setAttribute('aria-invalid', bad.includes(i) ? 'true' : 'false');
        er.textContent = msg; er.hidden = !msg;
      }
      if (msg || (e[p.k] || '') === v) return;
      if (e.part && !e.part.endsWith('(modified)')) e.part += ' (modified)';
      e[p.k] = v;
      clear.hidden = !v;
      syncSpec(e, root, pre);
      changed();
    };
    const num = s => (/^\+?(\d+([.,]\d*)?|[.,]\d+)(e[-+]?\d+)?$/i.test(s) ? parseNum(s) ?? NaN : NaN);
    box.addEventListener('input', () => apply(false));
    // the table is finished once the focus leaves it; a wrong number is reported at its own field
    box.addEventListener('focusout', ev => { if (!box.contains(ev.relatedTarget)) apply(true); });
    box.addEventListener('keydown', ev => { // Enter goes to the next point instead of closing the dialog
      if (ev.key !== 'Enter' || ev.target.tagName !== 'INPUT') return;
      ev.preventDefault();
      const all = cells().flat(), n = all[all.indexOf(ev.target) + 1];
      if (n) n.focus();
    });
    box.addEventListener('paste', ev => {
      const lines = ev.clipboardData.getData('text').trim().split(/\r?\n/).map(l => l.trim().split(/\t|;|\s+/).filter(Boolean));
      if (ev.target.tagName !== 'INPUT' || !lines.some(l => l.length > 1) && lines.length < 2) return; // a single value
      ev.preventDefault();
      const r0 = ev.target.closest('tr').rowIndex - 1, c0 = ev.target.closest('td').cellIndex;
      lines.forEach((l, k) => { while (body.rows.length <= r0 + k) addRow(); l.slice(0, 2 - c0).forEach((x, j) => { cells()[r0 + k][c0 + j].value = x; }); });
      box.dispatchEvent(new Event('input', { bubbles: true }));
      apply(true);
    });
    clear.onclick = () => { for (const i of cells().flat()) i.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); cells()[0][0].focus(); };
  }

  // what to do about a design warning
  const REMEDIES = [
    [/outlet is not connected/, 'Connect the outlet to Atmosphere, or to the next pump.'],
    [/^the (piston|rod) end is not connected/, 'A double-acting cylinder needs both ends connected, e.g. to the ports A and B of a 4/2 valve. If a spring brings it back, set Type to “Single-acting”.'],
    [/flow meter belongs/, 'Draw the flow meter between two parts so that the flow passes through it, or drop it on a tube or connection. Pressure and temperature are measured beside the line.'],
    [/^not connected at/, 'Draw the circuit on from here. It also needs a supply or a tank, which sets the pressure.'],
    [/^no tank or supply/, 'Connect “Return / open tank” to one point, best at the pump inlet: like an expansion tank it sets the pressure of the loop.'],
    [/^no flow through this part/, 'Open the valves and switch the pump on. Both ends must lead on: from a supply or pump, and back to a return, tank or the pump.'],
    [/would boil/, 'Raise the pressure (supply/return), reduce losses upstream of this point, or keep the liquid colder.'],
    [/would condense/, 'Lower the pressure or raise the temperature of the circuit; if the substance is meant to be liquid, set State to Automatic.'],
    [/^not calculated/, 'Choose another substance or replace this part; it works again as soon as the state fits.'],
    [/reaches the compressor/, 'Use less filling, a larger evaporator or an expansion valve with more superheat.'],
    [/critical pressure/, 'Reduce the filling, improve the condenser (U·A, cooler air) or use a smaller compressor.'],
    [/ice is not/, 'Raise the pressure or the temperature at this point.'],
    [/vapour in the pump/, 'Raise the suction pressure or keep the liquid colder.'],
    [/last point of the pump curve/, 'Add points at higher pressure from the datasheet, or reduce the resistance of the circuit.'],
    [/flows back through the running/, 'Choose a pump with a larger shut-off head (height in metres plus friction), and put a check valve behind it.'],
    [/shorter .* than its difference/, 'Enter the length along the pipe; it is at least the difference in height.'],
    [/slows the flow/, 'Leave the pump out, feed it from an open tank instead of a supply under pressure, or choose one with a larger max. flow.'],
    [/NPSH/, 'Place the pump lower or closer to the tank, use a wider / shorter suction line, or raise the suction pressure.'],
    [/velocity/, 'Use a larger inner diameter or less flow; aim for 1–3 m/s in hoses.'],
    [/fore-vacuum too high|backing pressure above critical/, 'Use a larger backing pump or a wider / shorter foreline, or wait until the backing pump has pumped down.'],
    [/inlet pressure too high/, 'Rough the chamber further before opening the high-vacuum pump (crossover pressure).'],
    [/saturated/, 'Regenerate the cryo pump (warm up and pump out the condensed gas).'],
  ];
  const remedies = w => REMEDIES.filter(([re]) => re.test(w)).map(r => r[1]);
  let tipAt = null; // last pointer position on the canvas, for the hover tooltip
  // readings for experts, folded away under the others
  const EXPERT = new Set(['Reynolds', 'Heat transfer coefficient h', 'Heat transfer U·A', 'Time constant', 'State of substance', 'Mean free path', 'Head', 'Suction head available (NPSH)']);
  const VACUUM = new Set(['Regime', 'Conductance', 'Conductance Q/Δp']); // of interest in vacuum circuits only
  const expert = ([k]) => (EXPERT.has(k) || (VACUUM.has(k) && gaugeUnit())) && !(k === 'State of substance' && sim.two);
  const rowsHtml = rows => '<table>' + rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('') + '</table>';
  function liveHtml(e, rows) {
    return `<h4>${esc(elName(e))}</h4>` + (e.name && e.name !== typeName(e) ? `<p class="d">${esc(typeName(e))}</p>` : '') + (e.part ? `<p class="d">Part: ${esc(e.part)}</p>` : '') +
      (warnOf(e) ? `<p class="w">⚠ ${esc(warnOf(e))}</p>` + remedies(warnOf(e)).map(r => `<p class="d fix">→ ${esc(r)}</p>`).join('') : '') +
      rowsHtml(rows.filter(r => !expert(r)));
  }
  function updateTip() {
    const tip = $('#tip');
    let html = '';
    if (!drag && tipAt && mode === 'select') { // not in the way while drawing
      if (hover && !selection.has(hover)) {
        const rows = infoRows(hover).filter(r => !expert(r)).slice(0, 5);
        html = `<h4>${esc(elName(hover))}</h4>` + (warnOf(hover) ? `<p class="w">⚠ ${esc(warnOf(hover))}</p>` : '') + '<table>' + rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('') + '</table>';
      } else if (!hover && hoverPost && sim.net) {
        const n = sim.net.nodes[sim.net.idx.get(hoverPost.x + ',' + hoverPost.y)];
        if (n) html = '<h4>Node</h4><table>' + (isLiq() ? `<tr><td>Pressure</td><td>${fmtBarG(n.p)}</td></tr><tr><td>Temperature</td><td>${fmtT(n.T)}</td></tr>` : `<tr><td>Pressure</td><td>${fmtP(n.p)}</td></tr><tr><td>Volume</td><td>${fmtNum(n.V)} l</td></tr>`) + (st => (st ? `<tr><td>State</td><td>${esc(st)}</td></tr>` : ''))(stateText(sim.net.nodes.indexOf(n))) + '</table>';
      }
    }
    if (!html) { tip.hidden = true; return; }
    tip.innerHTML = html; tip.hidden = false;
    const W0 = cv.clientWidth, H0 = cv.clientHeight, w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(4, Math.min(tipAt.x + 16, W0 - w - 6)) + 'px';
    tip.style.top = Math.max(4, tipAt.y + 18 + h > H0 ? tipAt.y - h - 10 : tipAt.y + 18) + 'px';
  }
  function updateInfo() {
    updateTip();
    const el = $('#info-live');
    const e = selection.size === 1 ? [...selection][0] : null; // the inspector follows the selection, not the mouse
    if (editFor && editFor !== e) buildPanelEdit(null);
    $('#circ').hidden = !!e;
    const more = $('#info-more');
    if (!e) {
      more.hidden = true;
      if ($('#info-edit').firstChild) $('#info-edit').innerHTML = ''; // fields of a part that is gone
      const nP = sim.elements.filter(x => TYPES[x.t].pump).length;
      el.innerHTML = selection.size > 1
        ? `<h4>${selection.size} parts selected</h4><p class="d">Move them together, or press Delete. Select a single part to see and change its values.</p>`
        : `<h4>Circuit</h4><p class="d">${sim.elements.length} parts, ${sim.net ? sim.net.nodes.length : 0} nodes, ${nP} pump${nP === 1 ? '' : 's'}. Select a part to see and change its values here; hover over a part for its live values.</p>`;
      return;
    }
    if (e !== editFor) buildPanelEdit(e);
    const on = document.getElementById('i_' + TYPES[e.t].toggle); // switched in the circuit or by a cycle
    if (on) on.checked = !!e[TYPES[e.t].toggle];
    const rows = infoRows(e), rest = rows.filter(expert);
    el.innerHTML = liveHtml(e, rows);
    more.hidden = !rest.length;
    if (rest.length) more.lastElementChild.innerHTML = rowsHtml(rest);
  }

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
    if (!kc) { const w = toWorld(W / 2, H / 2); kc = { x: snap(w.x), y: snap(w.y) }; }
    say(mode === 'select' ? 'Circuit editor. Arrow keys select elements, Enter edits, O switches valves and pumps, Shift+arrows move, Delete removes.'
      : `Placing ${presetById(mode).label}. Arrow keys move the cursor, Enter sets the start point, Enter again places it, Escape stops.`);
  });
  cv.addEventListener('keydown', ev => {
    const k = ev.key, arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    let done = true;
    if (mode !== 'select') {
      if (!kc) { const w = toWorld(W / 2, H / 2); kc = { x: snap(w.x), y: snap(w.y) }; }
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
  cv.addEventListener('pointerleave', () => { tipAt = null; hover = null; hoverPost = null; updateTip(); });
  cv.addEventListener('pointermove', ev => {
    tipAt = { x: ev.offsetX, y: ev.offsetY };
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
    const left = els.some(e => ['gauge', 'ltemp'].includes(e.t) && e.x2 < e.x1 && e.x2 < x0 + 40) ? 130 : 100; // the reading stands beside it
    x0 -= left; y0 -= 60; x1 += 140; y1 += 50;
    const top = 40, Hf = H - top - 24, Wf = W - 60; // keep clear of the zoom buttons (top), the hint line (bottom) and the colour scale (right)
    view.s = clamp(Math.min(Wf / (x1 - x0), Hf / (y1 - y0)), 0.3, 1.8);
    view.ox = (Wf - (x1 - x0) * view.s) / 2 - x0 * view.s;
    view.oy = top + (Hf - (y1 - y0) * view.s) / 2 - y0 * view.s;
  }

  let timerByReset = false; // timers run since Reset, for circuits without a valve; the first switching starts them again
  function toggle(e) {
    const k = TYPES[e.t].toggle;
    if (!k) return;
    if (!sim.timerRunning() || timerByReset) { sim.startTimer(); timerByReset = false; }
    if (e.t === 'needle') e.open = e.open > 0 ? 0 : 10; else e[k] = !e[k];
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
  function flip(e) { [e.x1, e.y1, e.x2, e.y2] = [e.x2, e.y2, e.x1, e.y1]; if (e.t === 'valve3' || e.t === 'ejector') e.mirror = !e.mirror; changed(); }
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
    if (editFor) { const e = editFor; editFor = null; buildPanelEdit(e); } // the dialog may have changed values shown in the inspector
    setTimeout(() => { if (dlg.open) return; (o && o.isConnected && o.offsetParent !== null ? o : cv).focus({ preventScroll: true }); });
  });
  // Typed number, with or without a unit, in the unit of the field: "7 bar" in a field in mbar is 7000.
  // Returns { v } or { v: null, err }: a unit that does not fit is never ignored.
  const UNITS = { pa: ['p', 0.01], hpa: ['p', 1], mbar: ['p', 1], torr: ['p', 1.333224], mmhg: ['p', 1.333224], psi: ['p', 68.94757], kpa: ['p', 10], bar: ['p', 1000], mpa: ['p', 1e4], mm: ['l', 1], cm: ['l', 10], m: ['l', 1000],
    mm2: ['A', 0.01], cm2: ['A', 1], m2: ['A', 1e4], ml: ['V', 0.001], l: ['V', 1], m3: ['V', 1000], s: ['t', 1], min: ['t', 60], h: ['t', 3600], 'l/min': ['S', 1 / 60], 'l/s': ['S', 1], 'm3/h': ['S', 1 / 3.6],
    'mbar·l/s': ['Q', 1], 'mbarl/s': ['Q', 1], 'mbar*l/s': ['Q', 1], 'pa·m3/s': ['Q', 10], 'pam3/s': ['Q', 10], sccm: ['Q', PATM / 60000], 'ml/min': ['Q', PATM / 60000], 'cm3/min': ['Q', PATM / 60000], 'sl/min': ['Q', PATM / 60],
    in: ['l', 25.4], ft: ['l', 304.8], in2: ['A', 6.4516], cm3: ['V', 0.001], gal: ['V', 3.785412], gpm: ['S', 0.06309020], cfm: ['S', 0.4719474], inh2o: ['p', 2.490889], mmh2o: ['p', 0.0980665], mh2o: ['p', 98.0665],
    nm: ['T', 1], ncm: ['T', 0.01], knm: ['T', 1000], n: ['F', 1], kn: ['F', 1000], kgf: ['F', 9.80665], lbf: ['F', 4.448222], g: ['M', 0.001], kg: ['M', 1], t: ['M', 1000], lb: ['M', 0.4535924], w: ['W', 1], kw: ['W', 1000], hp: ['W', 745.7] };
  const ALIAS = { '"': 'in', '”': 'in', "''": 'in', inch: 'in', zoll: 'in', ccm: 'cm3', cc: 'cm3', dm3: 'l', liter: 'l', litre: 'l', litres: 'l', cbm: 'm3', lpm: 'l/min', 'n·m': 'nm', 'n*m': 'nm', 'n·cm': 'ncm', 'kn·m': 'knm', wh2o: 'mh2o', mws: 'mh2o' };
  function unitParts(u) { // 'bar(g)' → bar, g
    const n = u.toLowerCase().replace(/\s/g, '').replace('²', '2').replace('³', '3'), m = n.match(/^(m?bar|[hkm]?pa|torr|mmhg|psi)\(?(g|a)?(?:auge|bs\.?)?\)?$/);
    return m ? { name: m[1], ref: m[2] } : { name: Object.hasOwn(ALIAS, n) ? ALIAS[n] : n };
  }
  function parseField(s, unit, k) {
    if (k === 'H0') { const h = parseField(s, 'mh2o'); if (h.v != null) return h; } // head typed as a pressure: datasheet values hold for water
    const fr = String(s).trim().match(/^(?:(\d+)[\s-]+)?(\d+)\/(\d+)\s*(in|inch|zoll|"|”|'')$/i), dn = unit === 'mm' && String(s).trim().match(/^(?:dn|⌀|ø)\s*(\d+(?:[.,]\d+)?)(?:\s*mm)?$/i);
    if (fr && +fr[3]) s = (+(fr[1] || 0) + fr[2] / fr[3]) + ' in'; // 1/4", 1 1/2 in
    if (dn) s = dn[1]; // DN25
    const m = String(s).trim().match(/^([-+−]?(?:\d+[.,]?\d*|[.,]\d+))((?:e|·?10\^)[-+−]?\d+)?\s*(.*)$/i);
    if (!m) return { v: null };
    if (/^[-+−]?[1-9]\d{0,2},\d{3}$/.test(m[1]) && !m[2]) return { v: null, err: `Write ${m[1].replace(',', '')} or ${m[1].replace(',', '.')} – the comma can mean both` };
    const v = parseFloat((m[1].replace(',', '.') + (m[2] || '').replace(/·?10\^/, 'e')).replace(/−/g, '-'));
    if (!isFinite(v)) return { v: null };
    if (!m[3]) return { v };
    const a = unitParts(m[3]), b = unitParts(unit || ''), B = UNITS[b.name], A = B && B[0] === 'F' && a.name === 'kg' ? UNITS.kgf : UNITS[B && B[0] === 'S' ? a.name.replace(/^[sn]l\/min$/, 'l/min') : a.name]; // standard litres
    if (a.name === b.name && (a.ref || b.ref) === b.ref) return { v };
    const [ta, tb] = [a, b].map(u => u.name.replace('°c', 'k')); // thermal resistance and its reciprocal, as datasheets give either
    if (/^(w\/k|k\/w)$/.test(tb) && v > 0) { if (ta === tb) return { v }; if (ta === tb.split('/').reverse().join('/')) return { v: +(1 / v).toPrecision(7) }; }
    if (!A || !B || A[0] !== B[0] || (a.ref === 'g' && !b.ref)) return { v: null, err: unit ? `Enter the value in ${unit}` : 'Enter a number without a unit' };
    const zero = ref => (ref === 'g' ? PATM : 0); // gauge pressures count from the atmosphere
    return { v: +((v * A[1] + zero(a.ref || b.ref) - zero(b.ref)) / B[1]).toPrecision(7) };
  }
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
      ${e.t === 'chamber' ? '<p class="desc">Initial pressure applies on Reset.</p>' : ''}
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
  function newEmpty() {
    if (!sim.elements.length) { fit(); setMode('select'); return; }
    replaceCircuit({ ...medium(), Tamb: 20, elements: [] }); showPressUnit();
    exampleSpeed(); setMode('select'); // the examples by field show again
    toast('Circuit cleared', ['Undo', undo]);
  }

  // ---- Parts library ------------------------------------------------------------------------
  const PARTS_KEY = 'vacsim.parts';
  let myParts = [];
  // checked like a file; parts saved by the two-mode version are turned into the shared part types
  // read again before every change, because another tab may have changed the list
  const readParts = () => { try { return VAC.cleanParts(JSON.parse(localStorage.getItem(PARTS_KEY) || '[]')).parts; } catch (_) { return myParts; } };
  myParts = readParts();
  const changeParts = fn => { myParts = fn(readParts()); try { localStorage.setItem(PARTS_KEY, JSON.stringify(myParts)); } catch (_) { /* storage unavailable */ } };
  // parts that work with the present state (for an element: parts of its type)
  const sameBlock = (a, b) => a === b || (VAC.isValve({ t: a }) && VAC.isValve({ t: b }));
  const libFor = t => myParts.map(p => Object.assign({ mine: true, cat: 'My parts' }, p)).concat(VAC_CATALOG).filter(p => ((!t || sameBlock(p.t, t)) && fits(p.t, p.p)) && (!p.ph || p.ph === sim.domain));
  const libPresets = new Map();
  function partPreset(part) {
    const id = 'lib:' + part.id;
    const pr = { id, t: part.t, label: part.name, p: Object.assign({}, part.p, { part: part.name }) };
    libPresets.set(id, pr);
    return pr;
  }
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
  function partParams(e) {
    const p = {};
    for (const q of TYPES[e.t].params) p[q.k] = e[q.k];
    if (e.name) p.name = e.name;
    return p;
  }
  function saveAsPart(e, nm) {
    const name = String(nm || '').trim();
    if (!name) return false;
    changeParts(l => [{ id: 'my' + Date.now(), t: e.t, name, p: partParams(e), note: 'Saved by you.' }, ...l.filter(p => !(p.name === name && p.t === e.t))]);
    e.part = name; dirty = true;
    toast(`Saved “${name}” to My parts`);
    return true;
  }
  // for searching: KF25 is found as DN25 too, spaces do not matter
  const searchText = x => x.toLowerCase().replace(/×/g, 'x').replace(/\bkf(\d+)/g, '$& dn$1').replace(/\s+/g, '');
  // the words of a search in any order: “water cooling” finds “cooling water”
  const matches = (text, q) => { const t = searchText(text); return t.includes(searchText(q)) || (/\s/.test(q.trim()) && q.trim().split(/[\s-]+/).every(w => t.includes(searchText(w)))); };
  const findOf = p => (ALL_PRESETS.find(x => x.t === p.t && x.find) || {}).find || ''; // other names of the part type
  const partType = p => typeName({ t: p.t, sw: p.p.sw });
  // forEl: apply the chosen part to this element; otherwise arm placement
  function openLibrary(forEl) {
    dlg.className = 'wide';
    const tFilter = forEl ? forEl.t : null;
    dlg.innerHTML = `<form method="dialog"><h3>Parts library${forEl ? ' – ' + esc(typeName(forEl)) : ''}</h3>
      <p class="desc">Built-in parts carry <b>typical</b> values – replace them with datasheet values and save them under “My parts” (stored in this browser; export to share).</p>
      <input type="search" id="lib-q" placeholder="Search…" aria-label="Search parts">
      <div id="lib-list" class="lib"></div>
      <menu><button type="button" id="lib-exp">Export my parts</button><label class="btn">Import<input type="file" id="lib-imp" accept=".json,application/json" hidden></label><button value="ok" class="primary">Close</button></menu></form>`;
    const list = dlg.querySelector('#lib-list');
    const draw = () => {
      const q = dlg.querySelector('#lib-q').value.trim();
      const parts = libFor(tFilter).filter(p => !q || matches(p.name + ' ' + p.cat + ' ' + partType(p), q) || matches(findOf(p), q));
      const cats = [...new Set(parts.map(p => p.cat))];
      list.innerHTML = cats.map(c => `<h4>${esc(c)}</h4>` + parts.filter(p => p.cat === c).map(p =>
        `<div class="it"><button type="button" data-id="${esc(p.id)}" title="${esc(p.note || '')}"><span>${esc(p.name)}</span><small>${esc(partType(p))}${p.note ? ' · ' + esc(p.note) : ''}</small></button>${p.mine ? `<button type="button" class="del" data-del="${esc(p.id)}" title="Delete this part" aria-label="Delete ${esc(p.name)}">×</button>` : ''}</div>`).join('')).join('') ||
        '<p class="desc">No matching parts.</p>';
    };
    draw();
    dlg.querySelector('#lib-q').addEventListener('input', draw);
    list.addEventListener('click', ev => {
      const del = ev.target.closest('[data-del]');
      if (del) {
        const i = myParts.findIndex(p => p.id === del.dataset.del), gone = myParts[i];
        changeParts(l => l.filter(p => p.id !== gone.id)); draw();
        toast(`Deleted “${gone.name}”`, ['Undo', () => { changeParts(l => l.toSpliced(i, 0, gone)); if (dlg.open && dlg.querySelector('#lib-list')) draw(); }]);
        return;
      }
      const b = ev.target.closest('[data-id]');
      if (!b) return;
      const part = libFor(tFilter).find(p => p.id === b.dataset.id);
      if (!part) return;
      dlg.close();
      if (forEl) { VAC.applyPart(forEl, part); changed(); openEdit(forEl); }
      else setMode(partPreset(part).id);
    });
    dlg.querySelector('#lib-exp').onclick = () => download('my-parts.json', JSON.stringify(myParts, null, 1));
    dlg.querySelector('#lib-imp').onchange = ev => {
      const f = ev.target.files[0];
      if (f) f.text().then(t => {
        try {
          const { parts, fixed } = VAC.cleanParts(JSON.parse(t));
          for (const p of parts) p.id = p.id || 'my' + Math.random().toString(36).slice(2);
          changeParts(l => [...l, ...parts.filter(p => !l.some(x => x.id === p.id))]); draw();
          if (fixed.length) list.insertAdjacentHTML('afterbegin', fixedHtml(fixed));
        } catch (err) { list.insertAdjacentHTML('afterbegin', `<p class="w">Could not read the file: ${esc(err.message)}</p>`); }
      });
    };
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('#lib-q').focus();
  }

  function showText(title, html, wide) {
    dlg.className = wide ? 'wide' : '';
    dlg.innerHTML = `<form method="dialog"><h3>${esc(title)}</h3>${html}<menu><button value="ok" class="primary">Close</button></menu></form>`;
    dlg.showModal();
  }
  // substance, state, own values and temperature of a saved circuit (any version)
  // substance and temperature of a saved circuit of any version
  function mediumOf(o) {
    if ((o.fluid || o.fluidKey) === 'water40' && !o.sub && (o.domain || 'liquid') === 'liquid') toast('The properties of water now follow the temperatures in the circuit instead of the fixed choice “40 °C”');
    const m = VAC.docSubstance(o, o.elements);
    return { sub: m.sub, sel: m.sel, custom: m.custom, Tamb: o.Tamb ?? 20 };
  }
  // the current circuit as a self-contained file (also embedded in the PDF report)
  const circuitFile = () => ({ v: 3, app: 'vacsim', project: curProject || undefined, ...medium(),
    notes, cycle: sim.cycle || null, traces: scope.traces.map(t => t.id), elements: JSON.parse(serialize(sim.elements)) });
  // list of values of a file that could not be used
  function fixedHtml(fixed) {
    const max = 12;
    return `<div class="fixed"><p class="w">⚠ Some content could not be used. Invalid values were replaced by default values – please check:</p><ul>${fixed.slice(0, max).map(x => `<li>${esc(x)}</li>`).join('')}${fixed.length > max ? `<li>and ${fixed.length - max} more</li>` : ''}</ul></div>`;
  }
  // load a circuit file (text export, JSON file or the attachment of a PDF report); throws if it is not one
  // returns what had to be replaced or left out
  function importCircuit(file) {
    const { doc, fixed } = VAC.cleanCircuit(file);
    replaceCircuit({ ...doc, ...mediumOf(doc) });
    if (!doc.traces) for (const e of sim.elements) if ((isLiq() ? ['lpart', 'ltemp'] : ['gauge']).includes(e.t)) toggleTrace(e);
    return fixed;
  }
  const showFixed = fixed => { if (fixed.length) showText('Circuit opened with changes', fixedHtml(fixed)); };
  // a .json/.txt file or a PDF report made by this tool
  async function readCircuitFile(f) {
    const buf = await f.arrayBuffer(), head = new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(8, buf.byteLength)));
    if (head.startsWith('%PDF')) {
      const o = await VACPDF.readEmbedded(buf);
      if (!o) throw new Error('this PDF holds no circuit – only reports made with this tool (File › Download PDF report) can be opened');
      return o;
    }
    return JSON.parse(new TextDecoder().decode(buf));
  }
  function openFile() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.pdf,.json,.txt,application/pdf,application/json';
    inp.hidden = true; document.body.appendChild(inp); // outside the page Safari may drop it while the file is being chosen
    inp.onchange = () => { const f = inp.files[0]; inp.remove(); if (f) loadFile(f); };
    inp.oncancel = () => inp.remove();
    inp.click();
  }
  function loadFile(f) {
    return readCircuitFile(f).then(o => { const fixed = importCircuit(o); toast(`Opened “${f.name}”`); showFixed(fixed); }).catch(err => showText('Could not open the file', `<p class="desc">${esc(f.name)}: ${esc(err.message)}</p>`));
  }
  function openExport() {
    dlg.className = 'wide';
    const data = JSON.stringify(circuitFile());
    dlg.innerHTML = `<form method="dialog"><h3>Circuit as text</h3><p class="desc">Copy this text to save the circuit, or paste a saved circuit and press Load.</p>
      <textarea id="x-t" spellcheck="false" aria-label="Circuit JSON"></textarea>
      <p class="desc"><label>Or open a file (JSON, or a PDF report made with this tool): <input type="file" id="x-f" accept=".json,.txt,.pdf,application/json,application/pdf"></label></p>
      <p class="desc" id="x-m"></p>
      <menu><button type="button" id="x-copy">Copy</button><button type="button" id="x-load">Load</button><button value="ok" class="primary">Close</button></menu></form>`;
    const ta = dlg.querySelector('#x-t');
    ta.value = data;
    const msg = dlg.querySelector('#x-m');
    dlg.querySelector('#x-copy').onclick = () => navigator.clipboard.writeText(ta.value).then(() => { msg.textContent = 'Copied.'; }, () => { ta.select(); msg.textContent = 'Copy blocked – the text is selected, press Ctrl+C.'; });
    const doLoad = o => {
      try { const fixed = importCircuit(o); dlg.close(); showFixed(fixed); } catch (err) { msg.textContent = 'Could not read this circuit: ' + err.message; }
    };
    dlg.querySelector('#x-load').onclick = () => { let o; try { o = JSON.parse(ta.value); } catch (err) { msg.textContent = 'Could not read this circuit: ' + err.message; return; } doLoad(o); };
    dlg.querySelector('#x-f').onchange = ev => {
      const f = ev.target.files[0];
      if (f) readCircuitFile(f).then(o => { ta.value = JSON.stringify(o); doLoad(o); }, err => { msg.textContent = 'Could not read this file: ' + err.message; });
    };
    dlg.showModal();
  }

  // ---- Sharing by link: the circuit is packed into the part of the address after "#" (js/share-link.js) -----
  const LINK = /^#\d/;
  function openShare() {
    if (window.claude || !/^https?:$/.test(location.protocol)) {
      showText('Share link', '<p class="desc">Links work only where FluidCircuit runs on its own web address. From here, send the circuit as a file: File › Download PDF report or File › Save / load as text.</p>');
      return;
    }
    const { project, ...file } = circuitFile(), base = location.href.split('#')[0] + '#'; // the project name stays private
    const make = withNotes => base + VAC.packCircuit(withNotes ? file : { ...file, notes: '' });
    let url, full;
    try { url = make(false); } catch (err) { showText('Share link', `<p class="desc">No link possible: ${esc(err.message)}. Send it as a file instead: File › Download PDF report or File › Save / load as text.</p>`); return; }
    if (notes) try { full = make(true); } catch (_) { /* the notes are too long: offered without them */ }
    showText('Share link', `<p class="desc">The link contains the circuit as it is now, with its values and names. Nothing is stored online, so later changes need a new link. Anyone with the link can open it.</p>
      <textarea id="ln-t" readonly spellcheck="false" aria-label="Link to this circuit"></textarea>
      ${full ? `<p class="desc"><label><input type="checkbox" id="ln-n"> Include the notes (${full.length - url.length} characters longer)</label></p>` : ''}
      <p class="desc" id="ln-m" role="status"></p>`, true);
    const ta = dlg.querySelector('#ln-t'), msg = dlg.querySelector('#ln-m'), box = dlg.querySelector('#ln-n'), b = document.createElement('button');
    const show = () => { ta.value = box && box.checked ? full : url; msg.textContent = `${ta.value.length} characters`; };
    if (box) box.onchange = show;
    show();
    b.type = 'button'; b.id = 'ln-copy'; b.textContent = 'Copy link';
    b.onclick = () => navigator.clipboard.writeText(ta.value).then(() => { msg.textContent = 'Copied.'; }, () => { ta.select(); msg.textContent = 'Copy blocked – the link is selected, press Ctrl+C.'; });
    dlg.querySelector('menu').prepend(b); b.focus();
  }
  // Opens the circuit of a share link. The circuit on screen is kept as a project first, unless it is stored already.
  function openLink() {
    if (!LINK.test(location.hash)) return;
    if (dlg.open) dlg.close();
    let o;
    try { o = VAC.unpackCircuit(location.hash.slice(1)); }
    catch (err) { showText('Could not open the link', `<p class="desc">${esc(err.message)}. If this happens again, ask the sender for a new link or for the circuit as a file.</p>`); return; }
    try { VAC.cleanCircuit(o); } catch (err) { showText('Could not open the link', `<p class="desc">${esc(err.message)}</p>`); return; }
    const own = sim.elements.length && !isStored(), name = own ? keepAsProject(`${curProject || 'My circuit'} (before opening a link)`, fullState()) : '';
    if (own && !name) {
      showText('Link not opened', '<p class="desc">Your current circuit could not be kept because the browser storage is full or blocked. Save it with File › Save / load as text, clear the circuit with File › New, then open the link again.</p>');
      return;
    }
    const fixed = importCircuit(o);
    curProject = ''; // saving must not overwrite a project of the receiver
    history.replaceState(null, '', location.href.split('#')[0]); // a reload continues with the circuit as edited since
    if (own) toast(`Opened the shared circuit. Yours is kept as project “${name}”`, ['Go back', goBack()]);
    else toast('Opened the shared circuit');
    showFixed(fixed);
  }

  const HELP = `<div class="help">
<p><b>Substance</b> (top bar): choose what flows through the circuit – one substance per circuit. Pressure and temperature of the supplies and chambers decide whether it is calculated as a <b>gas</b> or a <b>liquid</b>; the state is shown next to the substance and the reason in the inspector. Vacuum is shown in mbar absolute; compressed air and liquids in bar(g), i.e. above the atmosphere (another unit for gases: Options). Parts that do not fit the state, e.g. a turbo pump with water, stay in the circuit greyed out and are left out of the calculation. If a liquid reaches its boiling point, <b>evaporation and condensation</b> are calculated; hover over a point to see the vapour share. Water–glycol, Galden and own liquids have no phase change: there a warning appears instead.</p>
<p><b>Pneumatics and hydraulics</b>: a double-acting <b>cylinder</b> is switched by a <b>4/2 or 5/2 valve</b> (P supply, A and B to the cylinder, R exhaust or tank), one with spring return by a 3/2 valve. A <b>vacuum ejector</b> makes a vacuum from compressed air for <b>suction cups</b>, which show their holding force. Enter bore, stroke and load; select the cylinder to read force, speed and the time of the last stroke. A <b>speed controller</b> throttles the flow in one direction only. A hydraulic motor turns flow into speed and pressure into torque. An accumulator stores oil or water under pressure, also as an expansion vessel of a heating or cooling loop. The examples show both kinds.</p>
<p><b>Ventilation</b>: a <b>fan</b> needs two values from its datasheet, free flow and highest pressure. Pressures are then shown in Pa against the surroundings, flows in m³/h.</p>
<p><b>Refrigerator</b>: choose a refrigerant (R134a, propane, CO₂) and connect compressor, condenser, receiver, expansion valve and evaporator to a closed circuit. The receiver holds the filling; Reset starts with the whole circuit at the temperature of the surroundings. The <b>p–h diagram</b> shows the cycle.</p>
<p>Build a circuit like an electric one: <b>pressure</b> plays the role of voltage, <b>throughput</b> (pV flow, mbar·l/s) that of current, and <b>conductance</b> (l/s) that of electrical conductance – “Ohm's law of vacuum technology”, q = C·Δp. In other words: tubes, valves and orifices are resistors, a chamber or an accumulator is a capacitor, a check valve a diode, a valve a switch, the atmosphere or an open tank the ground, a supply a voltage source, a gear pump a current source, a pressure gauge a voltmeter and a flow meter an ammeter. These words also work in “Find a part…”. Two differences: resistance mostly grows with the flow, and pressure has a zero (vacuum).</p>
<p><b>Layout</b> – left to right as you work: <b>parts</b> (left) · <b>circuit</b> (centre) · <b>inspector</b> with the values of the selected part (right). Simulation controls sit in the top bar, the scope is below the circuit, and the cycle &amp; analysis tools are at the bottom right (click their title to fold them).</p>
<p><b>More room</b>: the buttons at the top right of the circuit, or the keys <b>1</b> parts, <b>2</b> scope and <b>3</b> properties, hide and show the panels; <b>0</b> shows the drawing only. Drag the borders between the panels to resize them (keyboard: Tab to a border, arrow keys), double-click a border to reset it. In narrow windows panels fold away by themselves.</p>
<ul>
<li><b>Place</b>: pick a part in the list on the left (type in “Find a part…” to filter, or use the Parts library for datasheet parts) – or press its key, then drag on the grid. Pumps are drawn from inlet to outlet. One-terminal parts (chamber, gauge, atmosphere…) start at their connection point.</li>
<li><b>Connect</b>: ends that meet on the same grid point are joined, and so is an end put on a line (a dot shows the junction). Lines that only cross are not connected. Red rings mark unconnected (blanked-off) ends. A part moved with the mouse or Shift+arrows takes its lines along; Ctrl-drag moves it without them, and dragging one end detaches only that end. A valve, pump or fitting dropped on a tube or connection is inserted into it; the total tube length stays the same.</li>
<li><b>Operate</b>: click a valve to open/close it, click a pump to switch it (Shift-click selects without switching; every switch can be undone). Double-click to edit values. Right-click for more (show in scope, reverse pump…).</li>
<li><b>Colours</b>: red = atmosphere, through yellow and green, to blue/violet = ultra-high vacuum; compressed air from blue = lowest to red = highest pressure; liquids by temperature, or by pressure if everything is equally warm. The scale beside the circuit shows the values. Moving dots show the flow; their speed grows with its logarithm.</li>
<li><b>Keyboard only</b>: Tab to the circuit, arrow keys select elements, Enter edits, O switches a valve or pump, Shift+arrows move, Delete removes. With a component picked (or its key pressed): arrows move a cursor, Enter sets the start, Enter again places it.</li>
<li><b>Values</b>: select a part to see its live values and change its parameters in the inspector on the right (applied with Enter); hover a part for a quick look; double-click for the full dialog with the parts library and, for pumps, the pump curve with the operating point.</li>
<li><b>Steady state…</b> computes final pressures, flows and temperatures and the pump operating points with everything switched as now. <b>Keep as reference</b> (scope) keeps the curves dashed to compare the next run. <b>File › Projects</b> stores named versions of the circuit.</li>
<li>Save as project Ctrl+S, undo Ctrl+Z, redo Ctrl+Y, copy/paste Ctrl+C/V, delete Del, pause/run Space, reset Home, simulation speed − and +, pan with Alt- or middle-drag, zoom with the wheel.</li>
<li><b>Cycle and variants</b>: Edit cycle… scripts valve and pump switching with wait conditions; Run cycle measures the step times and the compressed air used. Compare variants… repeats the cycle (or the steady state) for a list of tube diameters, pump speeds, Kv values …; File › Results table exports the live values as CSV.</li>
<li><b>Design report</b>: File › Download PDF report writes circuit, cycle times with a pressure curve, steady state, warnings and all input values to a PDF. The circuit is embedded in the PDF: File › Open file… (Ctrl+O) or dropping the PDF on the circuit continues from it.</li>
<li><b>Share</b>: File › Share link… puts the whole circuit into a link. Opening a link keeps your own circuit under File › Projects.</li>
</ul>
<p><b>Physics</b> (Leybold, <i>Fundamentals of Vacuum Technology</i>): tubes: molecular/transition flow with the Clausing transmission probability and the Knudsen factor of eq. 1.26; viscous flow as compressible isothermal pipe flow (Crane TP-410) with exact Colebrook friction, loss coefficients and choking; elbows add effective length (1.32); orifices use 11.6·A l/s (molecular) and Prandtl's choked-flow formulas (1.29); valves and fittings use their datasheet C, b, Kv or Cv – without a datasheet, enter the <b>smallest diameter</b> of the flow path and choose the edge there (rounded Cd 1.0 / sharp-edged 0.85) and the flow path (straight / 90° elbow × 0.85); the inspector explains each choice, accuracy about ±10–15 %; conversion factors for other gases from Table 1.1; ionization-gauge correction factors from Table 3.2. Pumps follow Q = S(p_in − p_out/K) with a pressure-dependent compression K, so ultimate pressure, backing requirements and turbo/diffusion breakdown emerge naturally. The network is solved implicitly (backward Euler, Newton), so stiff systems spanning 13 decades of pressure stay stable at any simulation speed.</p>
<p><b>Liquids</b>: pressure in bar (gauge), flow in l/min, colours show temperature. Tubes use Darcy–Weisbach (laminar 64/Re, turbulent exact Colebrook–White with roughness) plus K·ρv²/2; fittings and valves use their datasheet Kv – for a fitting without a datasheet, enter the <b>smallest diameter</b> and choose the edge there (rounded K 1.05 / sharp-edged 1.5) and the flow path (straight / 90° elbow + 0.9), a rough textbook estimate; centrifugal pumps follow a head curve. A cooled part is a thermal mass with heat load and a cooling channel (VDI Heat Atlas G1: Gnielinski, laminar entrance; ε-NTU); the coolant temperature is carried with the flow and mixed at junctions. The properties follow the mean temperature of the circuit. Red labels flag design checks (velocity &gt; 3 m/s, boiling, NPSH). The models are validated against Crane TP-410, VDI Heat Atlas, IEC 60534 and Clausing; comparisons with measurements: Help › How accurate is it?</p>
<p class="desc">Built-in parts and pump curves carry typical values. For dimensioning, enter the datasheet values of your components (and save them under My parts). For pumps enter points of the datasheet curve (double-click the pump), in the units of the datasheet. This matters most for backing pumps: dry pumps reach their nominal speed only around 1–10 mbar, and with the nominal value alone pump-down times come out 20–30 % short. Help › Quick tour shows the main controls again.</p></div>`;

  const ACCURACY = `<div class="help">
<p>FluidCircuit was compared with published measurements, with datasheets and with other calculation tools. Each part was entered with its datasheet values, as you would do it. The comparisons run again as a test with every change of the program. Sources, conditions and all single values: <a href="https://github.com/janicsc/FluidCircuit/blob/main/docs/VALIDATION.md" target="_blank" rel="noopener">validation document on GitHub</a>.</p>
<p><b>Compared with measurements and datasheets</b>: how close the results are to reality</p>
<table class="acc"><thead><tr><th scope="col">What was calculated</th><th scope="col">Compared with</th><th scope="col">Difference</th></tr></thead><tbody>
<tr><td>Friction in smooth pipes, turbulent flow</td><td>measurements in two laboratories</td><td>0 to −4 %</td></tr>
<tr><td>Water in very thin tubes, ⌀0.5 to 1 mm</td><td>published measurements</td><td>pressure drop −30 to +5 %; losses at the ends of the test tubes are not known</td></tr>
<tr><td>Filling and emptying a tank with air</td><td>measured pressure curves</td><td>within 4 % of the full pressure</td></tr>
<tr><td>Pumping a 100 l chamber down to 0.1 mbar</td><td>catalogue of 4 vacuum pumps</td><td>time −2 to −15 %</td></tr>
<tr><td>Cylinder with speed controller</td><td>1 measured cycle time</td><td>time +14 %</td></tr>
<tr><td>Compressed air per cycle of a cylinder</td><td>1 measured value</td><td>+5 %</td></tr>
<tr><td>Suction cup, holding force</td><td>measurements with 7 cups ⌀32 mm</td><td>real cups tear off at 36 to 75 % of the calculated force</td></tr>
<tr><td>Vacuum ejector, 0.3 to 0.6 bar vacuum</td><td>6 datasheets</td><td>time −21 to +11 %, the largest one +21 to +53&nbsp;%</td></tr>
<tr><td>Fan, from two datasheet values</td><td>2 datasheets, measured curves</td><td>flow ±4 %, one point +14 %</td></tr>
<tr><td>Centrifugal pump, from head and flow</td><td>1 datasheet</td><td>head −1 to +4 %; with a pump curve it follows your points</td></tr>
<tr><td>Hydraulic motor</td><td>performance tables of 2 orbital motors</td><td>speed ±14 %, pressure drop −20 to +1 %</td></tr>
<tr><td>Accumulator</td><td>sizing charts of a catalogue</td><td>volume +4 %</td></tr>
<tr><td>Heat transfer in a cooling channel, turbulent</td><td>fit to 1180 measured points</td><td>+7 to +20 %</td></tr>
<tr><td>Small refrigeration compressor, adjusted to one datasheet point</td><td>datasheets of 2 compressors, evaporating at −25 to −10 °C</td><td>cooling −10 to +24 %, power −14 to +52 %</td></tr></tbody></table>
<p><b>Compared with other tools and textbooks</b>: they use the same formulas, so this only shows that the formulas are applied correctly</p>
<table class="acc"><thead><tr><th scope="col">What was calculated</th><th scope="col">Compared with</th><th scope="col">Difference</th></tr></thead><tbody>
<tr><td>Compressed air in 100 m of steel pipe</td><td>Pipe Flow Expert, 5 sizes</td><td>pressure drop ±1 %</td></tr>
<tr><td>Oil pipeline</td><td>Pipe Flow Expert</td><td>pressure drop −0.3 %</td></tr>
<tr><td>Water in plastic pipes</td><td>table of Engineering ToolBox</td><td>pressure drop −3 to −14 %; the table rounds up</td></tr>
<tr><td>Pumping a 50 l chamber down to 0.1 mbar</td><td>calculator of cdfoley.com</td><td>time +2 %</td></tr>
<tr><td>Compressed air per cycle, 2 cylinders</td><td>cyclogram.app</td><td>+4 %</td></tr>
<tr><td>Hydraulic cylinder, speed and pressure</td><td>mechsimulator.com</td><td>within 0.2 %</td></tr>
<tr><td>Refrigeration cycle (R134a)</td><td>3 textbook cycles</td><td>cooling and power within 3 %</td></tr></tbody></table>
<p><b>Plan a margin here</b></p>
<ul>
<li><b>Suction cup</b>: plan a holding force of at least three times the weight, more for fast or sideways movement.</li>
<li><b>Refrigeration compressor</b>: adjust dead volume and efficiency until one datasheet point close to yours agrees. At much lower evaporating temperatures the calculated cooling is too low.</li>
<li><b>Ejector close to its highest vacuum</b>: the last 0.1 to 0.2 bar take up to twice as long as calculated.</li>
<li><b>Cooled part with turbulent flow</b>: the part can be up to 20 % further above the coolant temperature than calculated.</li>
<li><b>Reynolds number between 2300 and 5000</b> (shown in the inspector): the flow there is unstable. The calculated pressure drop and part temperature are usually on the high, safe side.</li>
<li><b>Backing pump without a speed curve</b>: pump-down times come out 20 to 30 % too short. Enter the curve from the datasheet.</li>
<li><b>Fittings without a datasheet</b>: with gases ±10 to 15 %. With liquids it is a rough estimate from textbook values.</li>
</ul>
<p>Not compared with measurements so far: check valves, pressure regulators and relief valves, radiators, and a complete refrigerator. Their results follow from the values you enter and from the usual formulas.</p>
<p class="desc">Check results against datasheets and measurements before you build or order something, especially where pressure is a hazard.</p></div>`;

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
  const DD_NAME = { 'Lines & valves': 'Valves & fittings', 'Lines & fittings': 'Fittings' };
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
  panels = window.initPanels(() => { if (panels) { optMenu(); if (tourI >= 0) placeTour(); } });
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
  function setRunning(r) { running = r; if (r) lastError = ''; cyclePause = false;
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
    editFor = null; const a = document.activeElement; if (a && a.closest('#info-edit')) a.blur();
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
    const n = sim.elements.filter(e => /would (boil|condense|freeze)|critical temperature|freezing point|critical pressure|ice is not/.test(e.warn || '')).length, off = sim.elements.filter(e => e._off).length;
    const txt = sim.two ? 'liquid + vapour' : isLiq() ? 'liquid' : 'gas', why = stateReason();
    const key = [txt, n, off, why].join('|');
    if (key === stateKey) return;
    stateKey = key;
    const el = $('#state');
    el.textContent = txt + (n ? ` ⚠ ${sim.elements.some(e => /would boil/.test(e.warn || '')) ? 'boils' : sim.elements.some(e => /would condense/.test(e.warn || '')) ? 'condenses' : sim.two ? 'limit' : 'changes state'}` : ''); el.className = n ? 'warn' : '';
    el.title = why;
    $('#state-why').textContent = why + (n ? ` ${n} part${n > 1 ? 's' : ''} ${sim.two ? 'reach the limit of the tables' : 'would change the state'} (marked red); that is not calculated here.` : '') +
      (off ? ` ${off} part${off > 1 ? 's do' : ' does'} not fit and ${off > 1 ? 'are' : 'is'} left out.` : '');
  }
  // rebuild palette, units and scope when the substance changed between gas and liquid
  function syncPhase() {
    $('#c-ph').hidden = !sim.two;
    if (byMass() !== shownMass) { shownMass = byMass(); for (const t of scope.traces) { const e = sim.elements.find(x => x.id === t.id), u = e && traceUnit(e); if (e && u !== t.unit) { t.unit = u; t.t = []; t.v = []; } } }
    const evap = VAC.canPhase(sim.sub, sim.sel), other = sim.domain !== shownPhase;
    if (!other && evap === shownEvap) return false;
    shownPhase = sim.domain; shownEvap = evap;
    PRESETS = presetsNow();
    for (const t of scope.traces) { const e = sim.elements.find(x => x.id === t.id); if (e) t.unit = traceUnit(e); }
    dropRefs(); clearScope(); dropCycle();
    buildDrawUI(); syncMedium(); renderCycle();
    const e = editFor;
    if (e) { editFor = null; const box = $('#info-edit'); if (box.contains(document.activeElement)) document.activeElement.blur(); box.innerHTML = ''; updateInfo(); } // fields change their units
    return other;
  }
  let legendKey = '';
  function updateLegend(force) {
    const liq = isLiq();
    const lin = !liq && gaugeUnit(), key = liq && byP ? 'p' + fmtBarG(prange.lo) + fmtBarG(prange.hi) : liq ? trange.lo.toFixed(1) + '/' + trange.hi.toFixed(1) : VAC.pressUnit() + (lin ? fmtP(prange.lo) + fmtP(prange.hi) : '');
    if (!force && key === legendKey) return;
    legendKey = key;
    const top = liq ? 235 : 270, stops = Array.from({ length: 13 }, (_, i) => shade(top * i / 12, top));
    $('#legend .bar').style.background = `linear-gradient(${stops})`;
    $('#legend .unit').textContent = liq ? (byP ? 'bar(g)' : 'Temperature') : VAC.pressUnit();
    // highest value on top; the pressure marks sit where hueOf() puts their colour
    $('#legend .ticks').innerHTML = (liq && byP ? [[0, fmtNum(prange.hi)], [1, fmtNum(prange.lo)]] : liq ? [[0, fmtT(trange.hi)], [1, fmtT(trange.lo)]] : lin ? [[0, fmtNum(shown(prange.hi, 'mbar'))], [1, fmtNum(shown(prange.lo, 'mbar'))]] : (VAC.pressUnit() === 'Pa' ? [5, 2, -1, -4, -8] : [VAC.pressUnit() === 'Torr' ? 2 : 3, 0, -3, -6, -10]).map(d => [(3 - Math.log10(VAC.fromPress(10 ** d))) / 13, d ? '10' + sup(d) : '1']))
      .map(([y, x]) => `<span style="top:${(y * 100).toFixed(1)}%">${esc(x)}</span>`).join(' ');
  }
  // pointers on the colour scale: present value of every scope curve with that unit, in the colour of the curve
  function updatePointers() {
    const liq = isLiq(), box = $('#legend .ptr'), l = [];
    for (const tr of scope.traces) {
      const v = tr.v[tr.v.length - 1];
      if (tr.unit !== (liq ? (byP ? 'bar' : '°C') : 'mbar') || !isFinite(v)) continue;
      l.push([traceCol(tr), clamp(liq && !byP ? (trange.hi - v) / (trange.hi - trange.lo) : liq || gaugeUnit() ? (prange.hi - v) / (prange.hi - prange.lo) : (3 - Math.log10(Math.max(v, 1e-14))) / 13, 0, 1)]);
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
  $('#z-in').addEventListener('click', () => zoomAt(W / 2, H / 2, 1.25));
  $('#z-out').addEventListener('click', () => zoomAt(W / 2, H / 2, 0.8));
  $('#z-fit').addEventListener('click', fit);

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
    record(); sim.reset(); clearScope();
    crun = new VAC.CycleRun(sim, sim.cycle);
    crun.start(); crun.ends = []; recorded = stateNow(); sampleScope(true);
    setRunning(true); renderCycle();
  }
  // values of the scope at the end of a step, e.g. the pressures before and after the waiting time of a leak test
  const scopeNow = () => scope.traces.map(t => [sim.elements.find(x => x.id === t.id), t]).filter(([e]) => e).map(([e, t]) => [elName(e), fmtUnit(traceValue(e), t.unit || 'mbar')]);
  function tickCycle() { crun.tick(); sampleScope(); if (crun.res.length > crun.ends.length) { crun.ends.push(scopeNow()); recorded = stateNow(); } } // what the cycle switched is no undo step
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
      rank = e => (e.t === 'cyl' ? 0 : e.t === 'gauge' || TYPES[e.t].cat === 'gauge' || e.t === 'ltemp' || e.t === 'lflow' ? 1 : 2),
      sens = sim.elements.filter(e => VAC.sensorOf(e, sim) && (e.t !== 'source' || inUse.has(e.id))).sort((a, b) => rank(a) - rank(b));
    // useful start for a condition: end of the stroke, 1 mbar when evacuating, otherwise the present value
    const start = (u, e) => {
      u.id = e.id; u.unit = sensorUnit(e);
      const v = VAC.sensorOf(e, sim).get(sim);
      if (e.t === 'cyl') { u.op = v > e.stroke / 2 ? '<' : '>'; u.v = +(e.stroke * (u.op === '<' ? 0.01 : 0.99)).toPrecision(4); }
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
      dlg.innerHTML = `<form method="dialog"><h3>Cycle</h3><p class="desc">Each step switches valves/pumps, then waits for a time or for a sensor (pressure, temperature, flow, cylinder position) to reach a value. “Run cycle” resets the circuit and measures every step – also used by “Compare variants”.</p>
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
      else if (ev.type === 'change' && t.classList.contains('u-el')) { const was = u.unit, e = sens.find(e => e.id === +t.value); if (sensorUnit(e) !== was || e.t === 'cyl') start(u, e); else u.id = e.id; draw(); }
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
          sim.cycle = cyc; crun = null; dirty = true; dlg.close(); renderCycle(); return;
        default: return;
      }
      draw();
    };
    dlg.showModal();
  }
  $('#c-run').addEventListener('click', () => (crun && !crun.done ? stopCycle() : startCycle()));
  $('#c-edit').addEventListener('click', openCycle);
  $('#c-cmp').addEventListener('click', openSweep);
  $('#c-ss').addEventListener('click', () => openSteady());
  $('#c-ph').addEventListener('click', openPh);

  // ---- Compare variants (parameter sweep) ------------------------------------------------------
  const docNow = () => ({ ...medium(), elements: JSON.parse(serialize(sim.elements)), cycle: sim.cycle });
  // "4, 6, 8", "4,6,8", "4 6 8", "4,5; 6" or "2:1:8", each value with or without a unit; [] if a value is not understood
  function parseValues(str, unit) {
    const m = str.trim().match(/^(\S+)\s*:\s*(\S+)\s*:\s*(\S+)$/);
    if (m) {
      const a = parseNum(m[1], unit), st = parseNum(m[2], unit), b = parseNum(m[3], unit);
      if (a == null || !st || b == null || (b - a) / st < 0) return [];
      const out = [];
      for (let i = 0; i <= Math.min(50, Math.floor((b - a) / st + 1e-9)); i++) out.push(+(a + i * st).toPrecision(10));
      return out;
    }
    const parts = str.trim().replace(/(\d)\s+(?=[^\d\s.,;:+−-])/g, '$1').split(/[;\s]+|,\s+/).filter(Boolean)
      .flatMap(x => (/,.*,|\..*,/.test(x) ? x.split(',') : [x])).filter(Boolean); // one comma alone is a decimal comma
    const vals = parts.map(x => (/^0\d/.test(x) ? null : parseNum(x, unit)));
    return vals.includes(null) ? [] : vals;
  }
  function drawChart(c, xs, ys, xl, yl) {
    c._redraw = () => drawChart(c, xs, ys, xl, yl); // when the light or dark setting changes
    const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    c.width = w * dpr; c.height = h * dpr;
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const pts = xs.map((x, i) => [x, ys[i]]).filter(p => isFinite(p[1]));
    if (!pts.length) return;
    const L = 64, R = 14, T = 12, B = 36;
    let x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
    if (x1 === x0) { x0 -= 1; x1 += 1; }
    const pad = (y1 - y0) * 0.1 || Math.abs(y0) * 0.1 || 1; y0 -= pad; y1 += pad;
    const X = x => L + (x - x0) / (x1 - x0) * (w - L - R), Y = y => h - B - (y - y0) / (y1 - y0) * (h - T - B);
    g.font = '11px "IBM Plex Mono", monospace'; g.fillStyle = C.axis; g.strokeStyle = C.rule; g.lineWidth = 1;
    const sy = niceStep(y1 - y0, 5), sx = niceStep(x1 - x0, 6);
    for (let v = Math.ceil(y0 / sy) * sy; v <= y1; v += sy) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - R, Y(v)); g.stroke(); g.textAlign = 'right'; g.fillText(+v.toPrecision(6) + '', L - 6, Y(v) + 4); }
    for (let v = Math.ceil(x0 / sx) * sx; v <= x1 + 1e-9; v += sx) { g.textAlign = 'center'; g.fillText(+v.toPrecision(6) + '', X(v), h - B + 16); }
    g.fillText(xl, (L + w - R) / 2, h - 4);
    g.save(); g.translate(12, (T + h - B) / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillText(yl, 0, 0); g.restore();
    g.strokeStyle = C.acc; g.lineWidth = 2; g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.stroke();
    g.fillStyle = C.dot; for (const [x, y] of pts) { g.beginPath(); g.arc(X(x), Y(y), 3.5, 0, 7); g.fill(); }
  }
  // ---- Pump curves ------------------------------------------------------------------------------
  const hasCurve = e => !e._off && TYPES[e.t].pump && e.t !== 'fan' && TYPES[e.t].n === 2 && !!TYPES[e.t].flow;
  function pumpCurve(c, e) {
    if (!c) return;
    const T = TYPES[e.t], ctx = sim.ctx, pts = [];
    const cp = T.params.find(p => p.type === 'curve'), cv = cp && readCurve(e, cp), K = cv && VAC.CURVES[cp.curve];
    let op = null, xl, yl, logx = false, logy = false, dots = [];
    if (isLiq()) {
      // axes in the units of the datasheet; a centrifugal pump reaches the same head with every liquid (points: water)
      const fl = sim.fluid, k = e.kind === 'positive' ? 1 : fl.rho / 1000, xu = cv ? cv.xu : 'bar', yu = cv ? cv.yu : 'l/min';
      const X = dp => (cv ? dp / K.x[xu].f / (xu === 'm' ? k : 1) : dp), Y = q => (cv ? q / K.y[yu].f : q), fc = cv && VAC.flowCurve(e);
      const on = Object.assign({}, e, { on: true });
      const dpMax = fc ? fc.end * k : e.kind === 'positive' ? 1.15 * e.prelief : fl.rho * 9.81 * e.H0 / 1e5;
      for (let i = 0; i <= 60; i++) { const dp = dpMax * i / 60, q = T.flow(on, 0, dp, ctx) * 60; if (q > -1e-3) pts.push([X(dp), Y(Math.max(q, 0))]); }
      if (e.on && e._n) { const pa = pOf(e, 0), pb = pOf(e, 1); op = [X(pb - pa), Y((e._Q || 0) * 60)]; }
      if (cv) dots = cv.pts.map(([p, q]) => [xu === 'm' ? p : p * k, q]);
      xl = `pressure rise [${xu}]`; yl = `flow [${yu}]`;
    } else {
      const pout = e._n ? pOf(e, 1) : 1013, nom = Object.assign({}, e, { on: true, f: 1 }); // curve: running at full speed
      for (let k = -110; k <= 30; k++) { const pin = 10 ** (k / 10); const S = T.flow(nom, pin, pout, ctx) / pin; if (S > 1e-6) pts.push([pin, S]); }
      if (e._n) { const pa = pOf(e, 0); const S = (e._Q || 0) / pa; if (S > 1e-6) op = [pa, S]; }
      if (cv) dots = VAC.parseCurve(e[cp.k], cp.curve);
      xl = 'inlet pressure [mbar]'; yl = 'effective speed [l/s]'; logx = true; logy = true;
    }
    plotXY(c, pts, op, xl, yl, logx, logy, dots);
  }
  // line plot with optional log axes and a marked point
  function plotXY(c, pts, mark, xl, yl, logx, logy, dots = []) {
    c._redraw = () => plotXY(c, pts, mark, xl, yl, logx, logy, dots);
    const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    c.width = w * dpr; c.height = h * dpr;
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const fx = v => (logx ? Math.log10(v) : v), fy = v => (logy ? Math.log10(v) : v);
    const P = pts.filter(([x, y]) => isFinite(fx(x)) && isFinite(fy(y)));
    g.font = '11px "IBM Plex Mono", monospace'; g.fillStyle = C.axis;
    if (P.length < 2) { g.textAlign = 'center'; g.fillText('No curve – check the values', w / 2, h / 2); return; }
    const all = mark && isFinite(fx(mark[0])) && isFinite(fy(mark[1])) ? P.concat([mark]) : P;
    let x0 = Math.min(...all.map(p => fx(p[0]))), x1 = Math.max(...all.map(p => fx(p[0])));
    let y0 = Math.min(...all.map(p => fy(p[1]))), y1 = Math.max(...all.map(p => fy(p[1])));
    if (!logy) y0 = Math.min(0, y0);
    if (logy) { y0 = Math.floor(y0); y1 = Math.ceil(y1); } else y1 += (y1 - y0) * 0.08 || 1;
    if (logx) { x0 = Math.floor(x0); x1 = Math.ceil(x1); }
    if (x1 === x0) x1 = x0 + 1; if (y1 === y0) y1 = y0 + 1;
    const L = 58, R = 12, Tp = 10, B = 34;
    const X = v => L + (fx(v) - x0) / (x1 - x0) * (w - L - R), Y = v => h - B - (fy(v) - y0) / (y1 - y0) * (h - Tp - B);
    g.strokeStyle = C.rule; g.lineWidth = 1;
    const ticks = (a, b, log) => { if (log) { const t = []; const st = Math.max(1, Math.ceil((b - a) / 7)); for (let d = a; d <= b; d += st) t.push(10 ** d); return t; } const st = niceStep(b - a, 5), t = []; for (let v = Math.ceil(a / st) * st; v <= b + 1e-9; v += st) t.push(+v.toPrecision(6)); return t; };
    const lab = (v, log) => (log ? '10' + sup(Math.round(Math.log10(v))) : fmtNum(v));
    for (const v of ticks(y0, y1, logy)) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - R, Y(v)); g.stroke(); g.textAlign = 'right'; g.fillText(lab(v, logy), L - 6, Y(v) + 4); }
    for (const v of ticks(x0, x1, logx)) { g.beginPath(); g.moveTo(X(v), Tp); g.lineTo(X(v), h - B); g.stroke(); g.textAlign = 'center'; g.fillText(lab(v, logx), X(v), h - B + 15); }
    g.fillText(xl, (L + w - R) / 2, h - 4);
    g.save(); g.translate(12, (Tp + h - B) / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillText(yl, 0, 0); g.restore();
    g.strokeStyle = C.acc; g.lineWidth = 2; g.beginPath();
    P.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.stroke();
    for (const [x, y] of dots) if (isFinite(fx(x)) && isFinite(fy(y)) && fy(y) >= y0 && fx(x) >= x0 && fx(x) <= x1) { g.fillStyle = C.screen; g.lineWidth = 1.5; g.beginPath(); g.arc(X(x), Y(y), 3.5, 0, 7); g.fill(); g.stroke(); }
    if (mark && all.length > P.length) { g.fillStyle = C.dot; g.beginPath(); g.arc(X(mark[0]), Y(mark[1]), 5, 0, 7); g.fill(); }
  }

  // ---- p–h diagram ------------------------------------------------------------------------------
  function drawPh(c) {
    const g = c.getContext('2d'), w = c.clientWidth, h = c.clientHeight, L = 58, R = 14, T = 12, B = 40, key = sim.sub, q = SUBSTANCES[key].d.ph, dpr = window.devicePixelRatio || 1;
    if (!sim.two || !sim._st || !w) return;
    c.width = w * dpr; c.height = h * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const seg = sim.elements.filter(e => e._r && Math.abs(e._m) > 1e-9).map(e => {
      const [a, b] = e._m > 0 ? e._n : [e._n[1], e._n[0]], s = sim._st;
      return { e, p1: s[a].p, h1: e._r.hin, p2: s[b].p, h2: e._r.h };
    });
    const hs = seg.flatMap(s => [s.h1, s.h2]).concat(sim._st.map(s => s.h)), ps = sim._st.map(s => s.p);
    const p0 = Math.max(Math.min(...ps) / 2, q.p0), p1 = Math.min(Math.max(...ps) * 2, q.p1);
    const st = Array.from({ length: 81 }, (_, i) => { const p = p0 * (p1 / p0) ** (i / 80), s = VAC.satPh(key, p); return [p, s.hl, s.hv]; });
    let h0 = Math.min(...hs, ...st.map(s => s[1])), h1 = Math.max(...hs, ...st.map(s => s[2])); const m = (h1 - h0) * 0.05; h0 -= m; h1 += m;
    const X = v => L + (v - h0) / (h1 - h0) * (w - L - R), Y = p => T + Math.log(p1 / p) / Math.log(p1 / p0) * (h - T - B);
    g.font = '13.5px "Sofia Sans Semi Condensed", sans-serif'; g.lineWidth = 1; g.strokeStyle = C.rule; g.fillStyle = C.label;
    const step = niceStep(h1 - h0, 7); g.textAlign = 'center';
    for (let v = Math.ceil(h0 / step) * step; v < h1; v += step) { g.beginPath(); g.moveTo(X(v), T); g.lineTo(X(v), h - B); g.stroke(); g.fillText(String(Math.round(v)), X(v), h - B + 15); }
    g.textAlign = 'right';
    for (let d = Math.floor(Math.log10(p0)); d <= Math.log10(p1); d++) for (const k of [1, 2, 5]) { const p = k * 10 ** d; if (p < p0 || p > p1) continue; g.beginPath(); g.moveTo(L, Y(p)); g.lineTo(w - R, Y(p)); g.stroke(); g.fillText(String(+p.toPrecision(1)), L - 6, Y(p) + 4); }
    g.textAlign = 'center'; g.fillText('enthalpy h [kJ/kg]', (L + w - R) / 2, h - 7);
    g.save(); g.translate(14, (h - B) / 2); g.rotate(-Math.PI / 2); g.fillText('pressure p [bar abs]', 0, 0); g.restore();
    g.save(); g.beginPath(); g.rect(L, T, w - L - R, h - T - B); g.clip();
    g.fillStyle = C.area; g.strokeStyle = C.acc; g.lineWidth = 1.8; g.beginPath();
    st.forEach((s, i) => (i ? g.lineTo(X(s[1]), Y(s[0])) : g.moveTo(X(s[1]), Y(s[0])))); st.slice().reverse().forEach(s => g.lineTo(X(s[2]), Y(s[0]))); g.fill();
    for (const k of [1, 2]) { g.beginPath(); st.forEach((s, i) => (i ? g.lineTo(X(s[k]), Y(s[0])) : g.moveTo(X(s[k]), Y(s[0])))); g.stroke(); }
    g.strokeStyle = C.dot; g.fillStyle = C.dot; g.lineWidth = 2.2;
    for (const s of seg) { g.beginPath(); g.moveTo(X(s.h1), Y(s.p1)); g.lineTo(X(s.h2), Y(s.p2)); g.stroke(); for (const [a, b] of [[s.h1, s.p1], [s.h2, s.p2]]) { g.beginPath(); g.arc(X(a), Y(b), 3.5, 0, 7); g.fill(); } }
    g.fillStyle = C.ink;
    for (const s of seg) if (TYPES[s.e.t].only === 'phase' && (Math.abs(X(s.h1) - X(s.h2)) > 30 || Math.abs(Y(s.p1) - Y(s.p2)) > 30)) {
      const flat = Math.abs(Y(s.p1) - Y(s.p2)) < 20;
      g.textAlign = flat ? 'center' : s.e.t === 'compressor' ? 'right' : 'left';
      g.fillText(s.e.name || ({ txv: 'Expansion valve' }[s.e.t] || TYPES[s.e.t].name), (X(s.h1) + X(s.h2)) / 2 + (flat ? 0 : s.e.t === 'compressor' ? -8 : 8), (Y(s.p1) + Y(s.p2)) / 2 + (flat ? (s.e.t === 'evaporator' ? 18 : -9) : 0));
    }
    g.restore();
  }
  function openPh() {
    showText('Pressure–enthalpy diagram', `<p class="desc">${esc(subName())}. Thick lines: what happens to the substance in the parts, live. Inside the tinted area it is a mixture of liquid (left edge) and vapour (right edge).</p><canvas id="ph" class="phd" role="img" aria-label="Pressure over enthalpy with the saturation lines and the present cycle"></canvas>`, true);
    const c = dlg.querySelector('#ph'), draw = () => { if (!dlg.open || !c.isConnected) return; drawPh(c); setTimeout(draw, 400); };
    draw();
  }

  // ---- Steady state ------------------------------------------------------------------------------
  // rows of a steady-state result: sensors [label, value], pumps [label, p in, p out, flow], warnings [label, text, remedies]
  function steadyTables(r) {
    const S = r.sim, liq = S.domain === 'liquid', fp = liq ? fmtBarG : fmtP, pN = (e, i) => S.net.nodes[e._n[i]].p;
    const orig = e => sim.elements.find(x => x.id === e.id) || e;
    return {
      sens: r.vals.filter(v => v.e.t !== 'source' && v.e.t !== 'lpump').map(v => [elLabel(orig(v.e)) + (v.e.t === 'cyl' ? ', position' : v.e.t === 'hmotor' ? ', speed' : ''), fmtUnit(v.v, v.unit)])
        .concat(S.elements.filter(e => e.t === 'cyl' && !e._off).map(e => [elLabel(orig(e)) + ', force on the rod', fmtNum(VAC.pistonForce(e, pN(e, 0), pN(e, 1), liq)) + ' N'])).concat(S.elements.filter(e => e.t === 'cup' && e.on && !e._off).map(e => [elLabel(orig(e)) + ', holding force', fmtNum(VAC.holdingForce(e, pN(e, 0))) + ' N'])).concat(!S.two ? [] : S.elements.flatMap(e => VAC.phase.results(e, S).map(([l, v, u]) => [elLabel(orig(e)) + ', ' + l, u ? fmtUnit(v, u) : v])))
        .concat(S.elements.filter(e => e.t === 'accu' && e._n && !e._off).map(e => [elLabel(orig(e)) + ', liquid in it', `${fmtNum(e._vl || 0)} l`]))
        .concat(!liq || S.two ? [] : S.elements.filter(e => e.t === 'radiator' && e._n && !e._off).map(e => [elLabel(orig(e)) + ', heat given off', fmtW(e._Qh || 0)]))
        .concat(!liq || S.two ? [] : S.elements.filter((e, i, l) => e.t === 'lpart' && e._n && l.filter(x => x.t === 'lpart').length > 1).map(e => [elLabel(orig(e)) + ', flow', fmtLmin(Math.abs(e._Q || 0))]))
        .concat(S.two ? [] : S.elements.filter(e => e.t === 'source' && e._n && netFlow(S, e) > 0 && (liq || gaugeUnit())).map(e => [elLabel(orig(e)) + ', supplied flow', liq ? fmtLmin(netFlow(S, e)) : gasFlow(VAC.slmOf(netFlow(S, e), S.ctx))])),
      pumps: S.elements.filter(e => TYPES[e.t].pump && TYPES[e.t].n === 2 && e._n && !e._off).map(e => [elLabel(orig(e)), fp(pN(e, 0)), fp(pN(e, 1)), VAC.phase.massFlow(S) ? VAC.fmtG(e._m || 0) : liq ? fmtLmin(e._Q || 0) : gaugeUnit() ? gasFlow(VAC.slmOf(e._Q || 0, S.ctx)) : fmtQ(e._Q || 0)]),
      warns: S.elements.filter(e => warnOf(e)).map(e => [elLabel(orig(e)), warnOf(e), remedies(warnOf(e))]),
    };
  }
  // the steady state leaves out the heat stored in the liquid, so its time would be too short for cooled parts
  const warmsUp = r => r.sim.domain === 'liquid' && r.sim.elements.some(e => e.t === 'lpart' && !e._off);
  function openSteady(outgasT) {
    const refocus = !!outgasT;
    outgasT = outgasT || 3600;
    if (!dlg.open || !dlg.querySelector('#ss-og')) showText('Steady state', '<p class="desc">Calculating…</p>', true);
    setTimeout(() => {
      if (!dlg.open) return;
      let r;
      try { r = VAC.steadyState(docNow(), { outgasT }); } catch (ex) { dlg.querySelector('.desc').textContent = 'Calculation failed: ' + ex.message; return; }
      const S = r.sim, liq = isLiq(), t = steadyTables(r);
      const og = S.elements.some(e => e.t === 'chamber' && MATERIALS[e.mat] && MATERIALS[e.mat].q1h > 0 && e.A > 0);
      const sens = t.sens.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('');
      const pumps = t.pumps.map(([a, b, c, d]) => `<tr><td>${esc(a)}</td><td>${esc(b)} → ${esc(c)}</td><td>${esc(d)}</td></tr>`).join('');
      const warns = t.warns.map(([a, b, rem]) => `<li>${esc(a)}: ${esc(b)}${rem.map(x => ' → ' + esc(x)).join('')}</li>`).join('');
      dlg.querySelector('form').innerHTML = `<h3>Steady state</h3>
        <p class="desc">${r.settled && warmsUp(r) ? 'Final state with the valves and pumps as they are switched now. How long it takes to warm up shows the running simulation.' : r.settled ? 'The circuit settles after about ' + esc(fmtTime(r.t)) + ' with the valves and pumps as they are switched now.' : '⚠ Not settled after ' + esc(fmtTime(r.t)) + ' – values are those at that time.'} Calculated separately; the live simulation is not changed.</p>
        ${og ? `<label class="lab ogl" for="ss-og">Wall outgassing as after <select id="ss-og">${[1, 10, 100].map(h => `<option value="${h * 3600}" ${h * 3600 === outgasT ? 'selected' : ''}>${h} h of pumping</option>`).join('')}</select></label>` : ''}
        ${sens ? `<h4>Sensors</h4><div class="vt"><table class="rt"><tr><th>Sensor</th><th>Value</th></tr>${sens}</table></div>` : '<p class="desc">No gauges or sensors in the circuit.</p>'}
        ${pumps ? `<h4>Pump operating points</h4><div class="vt"><table class="rt"><tr><th>Pump</th><th>Inlet → outlet</th><th>${liq ? 'Flow' : 'Throughput'}</th></tr>${pumps}</table></div>` : ''}
        ${warns ? `<h4 class="w">Design warnings</h4><ul class="wl">${warns}</ul>` : ''}
        <menu><button value="ok" class="primary">Close</button></menu>`;
      const sel = dlg.querySelector('#ss-og');
      (refocus && sel ? sel : dlg.querySelector('menu button')).focus(); // the rebuild removed the focused element
      if (sel) sel.onchange = () => { dlg.querySelector('.desc').textContent = 'Calculating…'; openSteady(+sel.value); };
    }, 30);
  }

  let lastSweep = null; // choices of the last run, offered again
  function openSweep() {
    const nparams = e => TYPES[e.t].params.filter(p => numeric(p) && usedParam(e, p) && p.k !== 'target'); // a timer changes no result
    const cand = sim.elements.filter(e => !e._off && e.t !== 'gauge' && nparams(e).length);
    if (!cand.length) { showText('Compare variants', '<p class="desc">Add elements to the circuit first.</p>'); return; }
    const hasCycle = !!(sim.cycle && sim.cycle.steps && sim.cycle.steps.length);
    const one = selection.size === 1 && [...selection][0], ends = e => e.t === 'source'; // a supply or tank is rarely what is designed
    const st = { id: (cand.includes(one) && !(ends(one) && one.p === PATM) ? one : cand.find(e => !ends(e) && (hasCycle || e.t !== 'chamber')) || cand[0]).id, key: null, vals: '', same: true, mode: hasCycle ? 'cycle' : 'steady', rows: [], cols: [], col: 0 };
    const last = lastSweep, le = last && last.domain === sim.domain && cand.find(e => e.id === last.id && e.t === last.t);
    if (le && (selection.size !== 1 || selection.has(le))) Object.assign(st, { id: last.id, key: last.key, vals: last.vals, same: last.same, mode: hasCycle ? last.mode : 'steady' });
    let running = false;
    dlg.className = 'wide';
    const el = () => sim.elements.find(e => e.id === st.id);
    const paramOf = () => TYPES[el().t].params.find(q => q.k === st.key);
    const draw = () => {
      const e = el(), ps = nparams(e);
      if (!ps.some(p => p.k === st.key)) { st.key = ps[0].k; st.vals = ''; }
      const p = ps.find(q => q.k === st.key);
      if (!st.vals) { const v = toUi(p, e[p.k]) ?? sim.Tamb; st.vals = (Math.abs(v) < 1e-9 ? [0, 1, 2, 3, 5] : [0.5, 0.75, 1, 1.5, 2].map(f => +(v * f).toPrecision(3))).join(', '); }
      const same = sim.elements.filter(x => x !== e && x.t === e.t && x[p.k] === e[p.k]).length;
      dlg.innerHTML = `<form method="dialog"><h3>Compare variants</h3>
        <p class="desc">Changes one value, recalculates the circuit for every variant and compares the results. Your circuit is not changed until you press “Use” on a row.</p>
        <div class="sw">
          <label>Element <select id="v-el">${cand.map(x => `<option value="${esc(x.id)}" ${x.id === st.id ? 'selected' : ''}>${esc(elLabel(x))}</option>`).join('')}</select></label>
          <label>Value <select id="v-k">${ps.map(q => `<option value="${q.k}" ${q.k === st.key ? 'selected' : ''}>${esc(q.label)}${unitOf(q) ? ' [' + esc(unitOf(q)) + ']' : ''}</option>`).join('')}</select></label>
          <label>Variants <input type="text" id="v-vals" value="${esc(st.vals)}" placeholder="4, 6, 8   or   2:1:8 (start:step:end)" aria-describedby="v-err"></label>
          <small class="err" id="v-err" role="alert" hidden>Enter values separated by commas, or start:step:end.</small>
          ${same ? `<label class="chk"><input type="checkbox" id="v-same" ${st.same ? 'checked' : ''}> also change the ${same} other ${esc(typeName(e))} element(s) with the same value (e.g. all sections of a line)</label>` : ''}
          ${e.on === false ? `<small class="w">⚠ ${esc(elLabel(e))} is switched off in the circuit${st.mode === 'cycle' ? ' unless the cycle switches it on' : ', so its values have no effect'}.</small>` : ''}
          <label>Result <select id="v-mode">${hasCycle ? `<option value="cycle" ${st.mode === 'cycle' ? 'selected' : ''}>Cycle: step times, scope values at the end</option>` : ''}<option value="steady" ${st.mode === 'steady' ? 'selected' : ''}>Steady state: all sensors (gauges, flow, temperature)</option></select></label>
        </div>
        <div id="v-out">${table()}</div>
        <menu><button type="button" id="v-csv" ${st.rows.length ? '' : 'disabled'}>Download CSV</button><button type="button" id="v-run" class="primary" ${running ? 'disabled' : ''}>${running ? 'Running…' : 'Run'}</button><button value="ok">Close</button></menu></form>`;
      bind();
      chart();
    };
    const table = () => {
      if (!st.rows.length) return hasCycle || st.mode === 'steady' ? '' : '';
      const p = nparams(el()).find(q => q.k === st.key);
      return `<canvas id="v-ch" aria-label="Result chart"></canvas>
        <label class="d">Chart: <select id="v-col">${st.cols.map((c, i) => `<option value="${i}" ${i === st.col ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        ${st.same0 ? `<p class="d" id="v-none">This value makes no difference to ${st.mode === 'cycle' ? 'the cycle' : 'the steady state'}${st.mode === 'steady' && el().t === 'chamber' ? '. A volume only decides how long it takes: define a cycle to compare times' : ''}.</p>` : ''}
        ${st.cols.length > 3 ? `<p class="d">${st.cols.length} results – scroll the table sideways, or pick one for the chart.</p>` : ''}
        <div class="vt use"><table><tr><th>${esc(p.label)}${unitOf(p) ? ' [' + esc(unitOf(p)) + ']' : ''}</th>${st.cols.map(c => `<th>${esc(c)}</th>`).join('')}<th></th></tr>
        ${st.rows.map((r, i) => `<tr><td>${r.x}</td>${st.cols.map(c => `<td>${r.err && r.m[c] == null ? '' : fmtCell(r.m[c])}</td>`).join('')}<td>${r.err ? `<span class="w">⚠ ${esc(r.err)}</span>` : ''}<button type="button" data-use="${i}" class="sm">Use</button></td></tr>`).join('')}</table></div>`;
    };
    const fmtCell = v => (v == null || !isFinite(v) ? '—' : Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-2 && v !== 0) ? v.toExponential(3) : +v.toPrecision(4) + '');
    const chart = () => { const c = dlg.querySelector('#v-ch'); if (c) { const col = st.cols[st.col]; drawChart(c, st.rows.map(r => r.x), st.rows.map(r => r.m[col]), dlg.querySelector('#v-k').selectedOptions[0].text, col); } };
    const bind = () => {
      dlg.querySelector('#v-el').onchange = ev => { st.id = +ev.target.value; st.key = null; st.vals = ''; st.rows = []; draw(); };
      dlg.querySelector('#v-k').onchange = ev => { st.key = ev.target.value; st.vals = ''; st.rows = []; draw(); };
      dlg.querySelector('#v-vals').oninput = ev => { st.vals = ev.target.value; };
      const sm = dlg.querySelector('#v-same'); if (sm) sm.onchange = ev => { st.same = ev.target.checked; };
      dlg.querySelector('#v-mode').onchange = ev => { st.mode = ev.target.value; st.rows = []; draw(); };
      const vc = dlg.querySelector('#v-col'); if (vc) vc.onchange = ev => { st.col = +ev.target.value; chart(); };
      dlg.querySelector('#v-run').onclick = run;
      dlg.querySelector('#v-csv').onclick = () => {
        const p = nparams(el()).find(q => q.k === st.key);
        const lines = [[`${elLabel(el())} – ${p.label}${unitOf(p) ? ' [' + unitOf(p) + ']' : ''}`, ...st.cols, 'note'].map(csvq).join(',')]
          .concat(st.rows.map(r => [r.x, ...st.cols.map(c => r.m[c] ?? ''), r.err || ''].map(csvq).join(',')));
        download('variants.csv', lines.join('\n'), 'text/csv');
      };
      dlg.querySelectorAll('[data-use]').forEach(b => { b.onclick = () => {
        const r = st.rows[+b.dataset.use];
        for (const x of targets(sim.elements)) x[st.key] = fromUi(paramOf(), r.x);
        changed(); sim.reset(); clearScope(); dlg.close();
        toast(`${elLabel(el())}: ${paramOf().label} = ${r.x} ${unitOf(paramOf())} applied`);
      }; });
    };
    // elements to change (in a given element list, matched by id / same type+value)
    const targets = list => {
      const e0 = el(), v0 = e0[st.key];
      return list.filter(x => x.id === st.id || (st.same && x.t === e0.t && x[st.key] === v0));
    };
    const run = () => {
      if (running) return;
      const xs = parseValues(st.vals, unitOf(paramOf()));
      if (!xs.length) { dlg.querySelector('#v-vals').setAttribute('aria-invalid', 'true'); dlg.querySelector('#v-err').hidden = false; dlg.querySelector('#v-vals').focus(); return; }
      running = true; st.rows = []; st.cols = [];
      lastSweep = { id: st.id, t: el().t, domain: sim.domain, key: st.key, vals: st.vals, same: st.same, mode: st.mode };
      const base = docNow();
      let i = 0;
      const one = () => {
        if (!dlg.open) { running = false; return; }
        const doc = JSON.parse(JSON.stringify(base)), x = xs[i];
        for (const t of targets(doc.elements)) t[st.key] = fromUi(paramOf(), x);
        const m = {}; let err = '';
        try {
          if (st.mode === 'cycle') {
            const r = VAC.runCycle(doc);
            r.res.forEach((s, j) => { const u = sim.cycle.steps[j].until; if (!s.fail && u && u.kind === 'value') m[`${j + 1}. ${s.name || 'Step'} [s]`] = s.dur; });
            if (!r.failed) m['Cycle time [s]'] = r.total; else { const f = r.res.at(-1); err = (f ? `${r.res.length}. ${f.name || 'Step'}: ` : '') + (f && f.fail ? failText(f) : r.failed); }
            if (!r.failed) for (const t of scope.traces.slice(0, 4)) { // sensors in the scope: their value at the end
              const e = r.sim.elements.find(q => q.id === t.id), se = e && VAC.sensorOf(e, r.sim), v = se ? se.get(r.sim) : null;
              if (v != null) m[`${elLabel(sim.elements.find(q => q.id === t.id))} at the end [${shownUnit(se.unit)}]`] = shown(v, se.unit);
            }
            if (!r.failed && gaugeUnit() && r.used > 1e-3) m['Gas used [sl]'] = r.used;
          } else {
            const r = VAC.steadyState(doc);
            const S = r.sim, by = x => sim.elements.find(q => q.id === x.id) || x;
            for (const v of r.vals) if (v.e.t !== 'source') m[`${elLabel(by(v.e))} [${shownUnit(v.unit)}]`] = shown(v.v, v.unit);
            if (!S.two && (S.domain === 'liquid' || gaugeUnit())) for (const e of S.elements) if (e.t === 'source' && e._n) { // consumption
              const q = netFlow(S, e); if (q > 0) m[`${elLabel(by(e))}, supplied flow [${S.domain === 'liquid' ? 'l/min' : shownUnit('sl/min')}]`] = S.domain === 'liquid' ? q * 60 : shown(VAC.slmOf(q, S.ctx), 'sl/min');
            }
            if (!r.settled) err = 'not settled after ' + fmtTime(r.t);
          }
        } catch (ex) { err = ex.message; }
        for (const k of Object.keys(m)) if (!st.cols.includes(k)) st.cols.push(k);
        if (st.mode === 'cycle' && st.cols.includes('Cycle time [s]')) { st.cols = ['Cycle time [s]', ...st.cols.filter(c => c !== 'Cycle time [s]')]; }
        const timed = (sim.cycle.steps || []).every(s => !s.until || s.until.kind === 'time'); // the times are given: compare the values reached
        st.col = st.mode === 'cycle' ? Math.max(0, timed ? st.cols.findIndex(c => / at the end \[/.test(c)) : 0) : Math.max(0, st.cols.length - 1); // cycle: the total time
        if (st.mode === 'steady') { const pref = st.cols.findIndex(c => /°C|l\/min/.test(c)); if (pref >= 0) st.col = pref; }
        st.rows.push({ x, m, err });
        i++;
        st.same0 = i === xs.length && i > 1 && !st.rows.some(r => r.err) && st.cols.every(c => st.rows.every(r => Math.abs(r.m[c] - st.rows[0].m[c]) <= 1e-6 * Math.abs(r.m[c])));
        if (i < xs.length) { const b = dlg.querySelector('#v-run'); if (b) b.textContent = `Running ${i + 1}/${xs.length}…`; setTimeout(one, 0); }
        else { running = false; draw(); }
        if (i < xs.length && i === 1) draw();
      };
      draw(); setTimeout(one, 30);
    };
    draw();
    dlg.showModal();
  }
  const csvq = v => (typeof v === 'number' ? String(v) : /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));

  // ---- Results table / report ---------------------------------------------------------------
  const subName = () => SUBSTANCES[sim.sub].name.replace(/…$/, '');
  function resultData() {
    return sim.elements.filter(e => e.t !== 'wire').map(e => ({ e, name: elLabel(e), type: typeName(e) + (e.part ? ' – ' + e.part : ''), rows: infoRows(e), warn: warnOf(e) }));
  }
  function openResults() {
    const data = resultData(), when = new Date();
    const cyc = crun && crun.res.length ? crun.res : null;
    const img = picture(C, W, H, DPR, () => { fit(); render(0); }).toDataURL('image/png');
    dlg.className = 'wide report';
    dlg.innerHTML = `<form method="dialog"><h3>Results</h3>
      <p class="desc">${esc(subName())}, calculated as a ${isLiq() ? 'liquid' : 'gas'} · simulated time ${esc(fmtTime(sim.t))} · ${esc(when.toLocaleString())}</p>
      <img src="${img}" alt="Circuit diagram" class="rimg">
      ${cyc ? `<h4>Cycle</h4><table class="rt"><tr><th>Step</th><th>Duration</th></tr>${cyc.map((r, i) => `<tr><td>${i + 1}. ${esc(r.name || 'Step')}${r.fail ? ' ⚠ ' + esc(failText(r)) : ''}</td><td>${fmtDur(r.dur)}${crun.ends[i] && crun.ends[i].length ? `<div class="d">${crun.ends[i].map(([n, x]) => `${esc(n)} ${esc(x)}`).join(' · ')}</div>` : ''}</td></tr>`).join('')}<tr><td><b>Total</b></td><td><b>${fmtDur(crun.total)}</b></td></tr></table>` : ''}
      <h4>Elements</h4>
      <div class="vt"><table class="rt"><tr><th>Element</th><th>Type</th><th>Values</th></tr>
      ${data.map(d => `<tr${d.warn ? ' class="warn"' : ''}><td>${esc(d.name)}</td><td>${esc(d.type)}</td><td>${d.rows.map(([k, v]) => `<span>${esc(k)}: <b>${esc(v)}</b></span>`).join(' ')}${d.warn ? `<div class="w">⚠ ${esc(d.warn)}</div>` : ''}</td></tr>`).join('')}</table></div>
      <menu><button type="button" id="r-csv">Download CSV</button><button type="button" id="r-pdf">PDF report</button><button value="ok" class="primary">Close</button></menu></form>`;
    dlg.querySelector('#r-csv').onclick = () => {
      const lines = [['element', 'type', 'quantity', 'value'].join(',')];
      if (cyc) cyc.forEach((r, i) => lines.push(['Cycle', 'step', `${i + 1}. ${r.name || 'Step'} [s]`, r.dur.toFixed(3)].map(csvq).join(',')));
      if (cyc) cyc.forEach((r, i) => (crun.ends[i] || []).forEach(([n, v]) => lines.push(['Cycle', 'end of step', `${i + 1}. ${r.name || 'Step'}: ${n}`, v].map(csvq).join(','))));
      for (const d of data) {
        for (const [k, v] of d.rows) lines.push([d.name, d.type, k, v].map(csvq).join(','));
        if (d.warn) lines.push([d.name, d.type, 'warning', d.warn].map(csvq).join(','));
      }
      download('results.csv', lines.join('\n'), 'text/csv');
      toast('CSV downloaded');
    };
    dlg.querySelector('#r-pdf').onclick = () => { dlg.close(); pdfReport(); };
    dlg.showModal();
  }

  // drop a JSON file or a PDF report on the circuit to open it
  $('#stage').addEventListener('dragover', ev => { if ([...ev.dataTransfer.types].includes('Files')) { ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; } });
  $('#stage').addEventListener('drop', ev => { const f = ev.dataTransfer.files[0]; if (!f) return; ev.preventDefault(); loadFile(f); });

  // ---- PDF design report (with the circuit embedded for re-import) -------------------------------
  function paramText(e, p) {
    const v = e[p.k];
    if (p.type === 'bool') return p.label + ': ' + (v ? 'yes' : 'no');
    if (p.type === 'enum') return p.label + ': ' + ((optsOf(p)[v] || {}).name || v);
    if (p.type === 'curve') { const c = readCurve(e, p); return c ? `${p.label.replace(' (optional)', '')} [${c.xu} : ${c.yu}]: ` + c.pts.map(q => q.join(' : ')).join('; ') : ''; }
    if (p.type === 'bends') { const s = VAC.bendsOf(e); return v ? `${p.label}: ${VAC.parseBends(v).map(b => `${b.n} × ${b.a}° R ${b.r} mm`).join(', ')} (K ${s.K.toFixed(2)})` : ''; }
    if (v == null) return ''; // supply at the temperature of the circuit
    return p.label + ' = ' + toUi(p, v) + (unitOf(p) ? ' ' + unitOf(p) : '');
  }
  function stepText(st) {
    const byId = id => sim.elements.find(x => x.id === id);
    const sw = (st.set || []).map(a => { const e = byId(a.id); return e ? elLabel(e) + ' ' + swWord(e, a.on) : ''; }).filter(Boolean).join('; ');
    const u = st.until || { kind: 'time', s: 0 };
    let w;
    if (u.kind === 'value') { const e = byId(u.id); w = (e ? elLabel(e) : '?') + (u.op === '<' ? ' ≤ ' : ' ≥ ') + (e ? shown(stepTarget(u, e), sensorUnit(e)) : u.v) + ' ' + (e ? shownUnit(sensorUnit(e)) : ''); }
    else w = (u.s || 0) + ' s';
    return [sw || '–', w + (u.kind === 'value' ? ' (timeout ' + (st.max || 600) + ' s)' : '')];
  }
  // image of a canvas for the report, on request cut to the drawing
  function reportImage(c, crop) {
    if (!crop) return { url: c.toDataURL('image/jpeg', 0.92), w: c.width, h: c.height };
    // cut to the drawing plus a margin
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      const i = (y * c.width + x) * 4;
      if (d[i] < 235 || d[i + 1] < 235 || d[i + 2] < 235) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return { url: c.toDataURL('image/jpeg', 0.92), w: c.width, h: c.height };
    const pad = Math.round(12 * DPR);
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(c.width - 1, x1 + pad); y1 = Math.min(c.height - 1, y1 + pad);
    const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
    o.getContext('2d').drawImage(c, -x0, -y0);
    return { url: o.toDataURL('image/jpeg', 0.92), w: o.width, h: o.height };
  }
  // print-friendly chart of the sensor values over a calculated cycle, step boundaries marked
  function cycleCharts(rec, res) { // one for each unit: of the curves in the scope, otherwise of the pressures or temperatures
    const chosen = rec.s.filter(x => scope.traces.some(t => t.id === x.id)), units = [...new Set((chosen.length ? chosen : rec.s).map(x => x.s.unit))];
    const list = chosen.length ? units.slice(0, 3) : [units.includes('mbar') ? 'mbar' : units.includes('°C') ? '°C' : units[0]];
    return list.map(u => cycleChart(rec, res, u, (chosen.length ? chosen : rec.s).filter(x => x.s.unit === u).slice(0, 8))).filter(Boolean);
  }
  function cycleChart(rec, res, unit, ser) {
    const log = unit === 'mbar' && !gaugeUnit();
    const N = rec.t.length, step = Math.max(1, Math.ceil(N / 900)), idx = [];
    for (let i = 0; i < N; i += step) idx.push(i);
    if (idx[idx.length - 1] !== N - 1) idx.push(N - 1);
    const W = 1600, H = 760, L = 120, Rm = 30, T = 70, B = 80;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    const d = scaleOf(unit), fd = v => (log ? Math.log10(Math.max(v, 1e-12)) : v), f = v => fd(d(v));
    let y0 = Infinity, y1 = -Infinity;
    for (const x of ser) for (const i of idx) { const v = f(x.v[i]); if (isFinite(v)) { y0 = Math.min(y0, v); y1 = Math.max(y1, v); } }
    if (!isFinite(y0)) return null;
    if (log) { y0 = Math.floor(y0); y1 = Math.ceil(y1); } else { const pad = (y1 - y0) * 0.08 || 1; y0 -= pad; y1 += pad; }
    if (y1 === y0) y1 = y0 + 1;
    const t0 = rec.t[0], t1 = rec.t[N - 1];
    const X = t => L + (t - t0) / (t1 - t0 || 1) * (W - L - Rm), Yd = v => H - B - (fd(v) - y0) / (y1 - y0) * (H - T - B), Y = v => Yd(d(v)); // Yd: value in the unit shown
    g.font = '22px Helvetica, Arial, sans-serif'; g.lineWidth = 1.5; g.strokeStyle = '#dfe3e8'; g.fillStyle = '#444';
    let yst = 1; const yt = []; if (log) { const st = Math.max(1, Math.ceil((y1 - y0) / 8)); for (let d = y0; d <= y1; d += st) yt.push(10 ** d); } else { const st = yst = niceStep(y1 - y0, 6); for (let v = Math.ceil(y0 / st) * st; v <= y1 + 1e-9; v += st) yt.push(+v.toPrecision(6)); }
    g.textAlign = 'right';
    for (const v of yt) { g.beginPath(); g.moveTo(L, Yd(v)); g.lineTo(W - Rm, Yd(v)); g.stroke(); g.fillText(log ? '10' + sup(Math.round(Math.log10(v))) : tickText(v, yst), L - 10, Yd(v) + 8); }
    const xs = niceStep(t1 - t0, 8); g.textAlign = 'center';
    for (let t = Math.ceil(t0 / xs) * xs; t <= t1 + 1e-9; t += xs) { g.beginPath(); g.moveTo(X(t), T); g.lineTo(X(t), H - B); g.stroke(); g.fillText(fmtNum(+t.toPrecision(6)), X(t), H - B + 30); }
    g.fillText('time [s]', (L + W - Rm) / 2, H - 14);
    g.save(); g.translate(30, (T + H - B) / 2); g.rotate(-Math.PI / 2); g.fillText(shownUnit(unit), 0, 0); g.restore();
    // step boundaries
    g.strokeStyle = '#9aa4b1'; g.setLineDash([8, 6]); g.fillStyle = '#5b6573'; g.textAlign = 'left';
    res.forEach((r, i) => { const x = X(r.start); g.beginPath(); g.moveTo(x, T); g.lineTo(x, H - B); g.stroke(); g.fillText(String(i + 1), x + 6, T + 24); });
    g.setLineDash([]);
    const COL = ['#1f6fd1', '#d1491f', '#2b9b45', '#8a3ec2', '#c79a00', '#0e8f8f', '#c2185b', '#555'];
    g.lineWidth = 3.5;
    ser.forEach((x, k) => { g.strokeStyle = COL[k]; g.beginPath(); idx.forEach((i, j) => (j ? g.lineTo(X(rec.t[i]), Y(x.v[i])) : g.moveTo(X(rec.t[i]), Y(x.v[i])))); g.stroke(); });
    // legend
    let lx = L; g.font = 'bold 22px Helvetica, Arial, sans-serif'; g.textAlign = 'left';
    ser.forEach((x, k) => { const e = sim.elements.find(y => y.id === x.id), nm = e ? elLabel(e) : '#' + x.id; g.fillStyle = COL[k]; g.fillRect(lx, 26, 28, 6); g.fillStyle = '#222'; g.fillText(nm, lx + 36, 36); lx += 36 + g.measureText(nm).width + 34; });
    return { url: c.toDataURL('image/jpeg', 0.92), w: W, h: H, title: quantity(unit) + ' over the cycle (step numbers at the dashed lines)' };
  }
  function buildReport() {
    const R = new VACPDF.Report(), when = new Date(), liq = isLiq();
    const title = 'Design report' + (curProject ? ' – ' + curProject : '');
    R.pdf.info = { Title: title, Subject: 'Circuit with ' + subName(), Creator: 'FluidCircuit', Producer: 'FluidCircuit' };
    R.title(title, `Substance: ${subName()}, calculated ${sim.two ? 'with change of state' : `as a ${liq ? 'liquid' : 'gas'}`} · ${sim.Tamb} °C · ${sim.elements.filter(e => e.t !== 'wire').length} parts · created ${when.toLocaleString()}`);
    if (notes.trim()) R.para(notes.trim());
    // circuit diagram, framed like "Fit", in the light colours to save ink
    const shot = reportImage(picture(LIGHT, W, H, DPR, () => { fit(); render(0); }), true);
    R.h2('Circuit');
    R.image(shot.url, shot.w, shot.h, 330);
    R.h2('Results');
    const doc = docNow();
    if (sim.cycle && sim.cycle.steps && sim.cycle.steps.length) {
      let rec = { t: [], s: null, last: -1, gap: 0 };
      let ends = [];
      const onStep = (S, run) => {
        if (S.t < rec.last) { rec = { t: [], s: null, last: -1, gap: 0 }; ends = []; } // calculated again with finer steps
        if (!rec.s) rec.s = S.elements.filter(e => e.t !== 'source').map(e => ({ id: e.id, s: VAC.sensorOf(e, S), v: [] })).filter(x => x.s);
        if (run.res.length > ends.length) ends.push(rec.s.filter(x => scope.traces.some(t => t.id === x.id)).slice(0, 4).map(x => [elName(sim.elements.find(e => e.id === x.id)), fmtUnit(x.s.get(S), x.s.unit)]));
        if (S.t - rec.last < rec.gap) return;
        rec.last = S.t; rec.t.push(S.t);
        for (const x of rec.s) x.v.push(x.s.get(S));
        if (rec.t.length > 3000) { rec.gap = 2 * (rec.t[2999] - rec.t[0]) / 2999; const half = (_, i) => i % 2 === 0; rec.t = rec.t.filter(half); for (const x of rec.s) x.v = x.v.filter(half); }
      };
      let r = null; try { r = VAC.runCycle(doc, { onStep }); } catch (ex) { R.para('Cycle could not be calculated: ' + ex.message, { color: '#b3261e' }); }
      R.h3('Cycle');
      R.para('Calculated from the reset circuit (start values of all parts), independent of the live simulation.', { size: 8.5, color: '#5b6573' });
      if (r) {
        const rows = sim.cycle.steps.map((st, i) => { const res = r.res[i], [sw, w] = stepText(st);
          return { cells: [`${i + 1}. ${st.name || 'Step'}`, sw, w, res ? (res.fail ? '(!) ' + failText(res) + ' after ' : '') + fmtDur(res.dur) : 'not reached'], color: res && res.fail ? '#b3261e' : undefined }; });
        rows.push({ cells: [r.failed ? 'Stopped' : 'Cycle time', '', '', fmtDur(r.total)], bold: true, color: r.failed ? '#b3261e' : undefined });
        R.table([{ label: 'Step', w: 0.2 }, { label: 'Switches', w: 0.33 }, { label: 'Waits for', w: 0.31 }, { label: 'Duration', w: 0.16, align: 'right' }], rows);
        if (airUsed(r)) R.para(airUsed(r) + '.');
        if (ends.length && ends[0].length) R.table([{ label: 'At the end of step', w: 0.28 }, ...ends[0].map(([n]) => ({ label: n, w: 0.72 / ends[0].length, align: 'right' }))], ends.map((l, i) => [`${i + 1}. ${sim.cycle.steps[i].name || 'Step'}`, ...l.map(x => x[1])]));
        if (rec.s && rec.s.length && rec.t.length > 1) for (const img of cycleCharts(rec, r.res)) { R.need(230); R.h3(img.title); R.image(img.url, img.w, img.h, 200); }
      }
    }
    let ss = null; try { ss = VAC.steadyState(doc); } catch (ex) { R.para('Steady state could not be calculated: ' + ex.message, { color: '#b3261e' }); }
    if (ss) {
      const t = steadyTables(ss);
      R.h3('Steady state');
      R.para((ss.settled && warmsUp(ss) ? 'Final state, reached once everything has warmed up' : ss.settled ? 'Settles after about ' + fmtTime(ss.t) : '(!) Not settled after ' + fmtTime(ss.t) + ' – values at that time') + ', with the valves and pumps switched as in the circuit above.', { size: 8.5, color: '#5b6573' });
      if (t.sens.length) R.table([{ label: 'Sensor', w: 0.6 }, { label: 'Value', w: 0.4, align: 'right' }], t.sens);
      if (t.pumps.length) R.table([{ label: 'Pump', w: 0.4 }, { label: 'Inlet', w: 0.2, align: 'right' }, { label: 'Outlet', w: 0.2, align: 'right' }, { label: liq ? 'Flow' : 'Throughput', w: 0.2, align: 'right' }], t.pumps);
      if (t.warns.length) { R.h3('Design warnings'); for (const [a, b, rem] of t.warns) R.para(`(!) ${a}: ${b}${rem.length ? ' → ' + rem.join('; ') : ''}`, { color: '#b3261e' }); }
    }
    if (!(sim.cycle && sim.cycle.steps && sim.cycle.steps.length) && scope.traces.length) {
      R.h3(`Scope (live simulation, t = ${fmtTime(sim.t)})`);
      const im = reportImage(panels.shown('scope') ? picture(LIGHT, SW, SH, DPR, drawScope) : picture(LIGHT, 900, 260, 2, drawScope));
      R.image(im.url, im.w, im.h, 200);
    }
    R.h2('Input data');
    R.table([{ label: 'Element', w: 0.22 }, { label: 'Type / part', w: 0.24 }, { label: 'Values', w: 0.54 }],
      sim.elements.filter(e => e.t !== 'wire').map(e => [elLabel(e), typeName(e) + (e.part ? ' – ' + e.part : ''), TYPES[e.t].params.filter(p => usedParam(e, p)).map(p => paramText(e, p)).filter(Boolean).join(' · ') || '–']));
    R.h2('Basis of calculation');
    R.para(liq
      ? 'Tubes: Darcy–Weisbach with exact Colebrook–White friction (laminar 64/Re) plus loss coefficients K·ρv²/2; fittings and valves by their Kv value; pumps by their head curve. Cooled parts: thermal mass with heat load; channel heat transfer after Gnielinski (VDI Heat Atlas G1) with ε-NTU. Checks: velocity > 3 m/s, vapour pressure / NPSH.'
      : 'Leybold, Fundamentals of Vacuum Technology: molecular and transition flow with Clausing transmission probability and Knudsen factor; viscous flow as compressible isothermal pipe flow (Crane TP-410) with Colebrook friction, loss coefficients and choking; datasheet valves and fittings after ISO 6358 (C, b) or Kv; pumps as Q = S(p_in − p_out/K) with pressure-dependent pumping speed.', { size: 8.5 });
    if (SUBSTANCES[sim.sub].sat) R.para(stateReason() + ' Vapour pressure and liquid properties: CoolProp tables. ' + (sim.two ? 'Evaporation and condensation are calculated from pressure–enthalpy tables: mass and energy balance of every node, vapour and liquid in equilibrium, homogeneous flow.' : 'No evaporation or condensation in this circuit.'), { size: 8.5 });
    R.para('Network solved implicitly (backward Euler, Newton). Built-in parts carry typical values – the result is only as good as the datasheet values entered for each part. Validation cases: VALIDATION.md in the repository.', { size: 8.5 });
    const file = circuitFile();
    R.pdf.attach('circuit.json', JSON.stringify(file, null, 1), 'FluidCircuit circuit – open this PDF in FluidCircuit (File › Open file) to continue');
    const stamp = when.toISOString().slice(0, 10);
    return R.finish((i, n) => [`FluidCircuit design report · ${stamp} · circuit attached (circuit.json): open this PDF in FluidCircuit to continue`, `Page ${i} / ${n}`]);
  }
  function pdfReport() {
    toast('Creating the PDF report…');
    setTimeout(() => {
      let bytes;
      try { bytes = buildReport(); } catch (ex) { showText('PDF report', '<p class="desc">The report could not be created: ' + esc(ex.message) + '</p>'); return; }
      // plain ASCII file name: some browsers drop a name with other characters
      const base = (curProject || 'circuit').replace(/[äöüÄÖÜ]/g, c => ({ ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue' }[c])).replace(/ß/g, 'ss')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ._()-]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'circuit';
      download(`${base} - report ${new Date().toISOString().slice(0, 10)}.pdf`, bytes, 'application/pdf');
      toast('PDF report created – it contains the circuit: File › Open file continues from it');
    }, 30);
  }

  function loadExample(ex) {
    const own = sim.elements.length && !isStored();
    toastEl.classList.remove('show'); // e.g. “Undo” of the circuit that is replaced now
    if (own) toast('Example opened instead of your circuit', ['Undo', undo]);
    const elements = JSON.parse(JSON.stringify(ex.els)).map((e, i) => ({ ...e, id: i + 1 }));
    exampleSpeed(ex.speed);
    replaceCircuit({ sub: ex.sub || 'air', sel: 'auto', custom: null, Tamb: ex.Tamb ?? 20, elements, notes: ex.name + ' — ' + ex.notes,
      cycle: ex.cycle && VAC.cycleFromNames(ex.cycle, elements), traces: (ex.scope || []).map(nm => (elements.find(e => e.name === nm) || {}).id) });
    setMode('select');
  }

  // ---- Persistence -------------------------------------------------------------------------------
  const KEY = 'vacsim.v3';
  // {v: 3, speed, doc}: one circuit. Up to v2 there were two, {active, gas, liquid}; that entry is left untouched in the browser.
  // The browser keeps two copies: one for this tab, so that several tabs do not disturb each other, and the last one of all tabs for a new tab.
  const fullState = () => ({ v: 3, speed: speedI / 2 - 1, ...(ownSpeed ? {} : { exSpeed: true }), doc: { ...medium(), cycle: sim.cycle || null, notes, elements: JSON.parse(serialize(sim.elements)), traces: scope.traces.map(t => t.id) } });
  function save() {
    try { const s = JSON.stringify(fullState()); localStorage.setItem(KEY, s); sessionStorage.setItem(KEY, s); $('#saved').textContent = '✓ Saved'; $('#saved').title = 'Saved in this browser'; }
    catch (_) { $('#saved').textContent = 'Not saved – browser storage unavailable'; }
  }
  function openState(o, project) {
    const { doc, fixed } = VAC.cleanCircuit(o.doc); // may have been saved before files were checked
    if (Number.isFinite(o.speed)) { speedI = speedStep(o.speed); ownSpeed = !o.exSpeed; showSpeed(); }
    replaceCircuit({ ...doc, ...mediumOf(doc), project });
    dropStale(); // saved before they were removed with the parts
    recorded = stateNow();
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
      dirty = false; // only opened: the circuit of another tab stays the last one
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

  // ---- Quick tour (skippable, can be replayed from Help) ---------------------------------------------
  const TOUR_KEY = 'vacsim.tour';
  let tourOpened = false; // “Cycle & analysis” unfolded by the tour
  const TOUR = [
    ['#medium', 'Substance', 'Choose what flows through the circuit, such as air, water or R134a. Pressure and temperature decide whether it is calculated as a gas or a liquid; parts and units follow.'],
    ['#menus', 'Examples and files', 'Examples has ready-made circuits sorted by field: compressed air, hydraulics, cooling, vacuum, refrigeration. File has the results report (CSV, PDF) and save / load.'],
    ['#tools', '1 · Build', 'Pick a part (or type its key), then drag on the grid to place it. Parts connect where their ends meet.'],
    ['#side', '2 · Set values', 'Select a part to see its live values and change its parameters here. Nothing selected: temperature, state of the substance and notes of the circuit.'],
    ['#run', '3 · Simulate', 'Pause and Run (Space), Reset (Home) and the simulation speed: − and + change it in steps, a click on the number lists all speeds. Hover a part to see its pressures and flow; click a valve or pump to switch it.'],
    ['#cycle', '4 · Analyse', 'Edit cycle… scripts the valve and pump switching, Run cycle measures each step. Steady state and Compare variants answer “what if”.'],
    ['#scope', 'Scope', 'Gauges and sensors are plotted over time. Right-click an element to add it to or remove it from the scope.'],
  ];
  let tourI = -1;
  const PANEL_OF = { '#tools': 'tools', '#side': 'side', '#cycle': 'side', '#scope': 'scope' }; // hidden panels are shown for their step
  function placeTour() {
    const cyc = $('#cycle');
    panels.peek(PANEL_OF[TOUR[tourI][0]] || null);
    if (TOUR[tourI][0] === '#cycle' && !cyc.open) cyc.open = tourOpened = true;
    const [sel, title, text] = TOUR[tourI], el = $(sel);
    const r = el.getBoundingClientRect(), hl = $('#tour-hl'), card = $('#tour-card');
    Object.assign(hl.style, { left: r.left - 4 + 'px', top: r.top - 4 + 'px', width: r.width + 8 + 'px', height: r.height + 8 + 'px' });
    $('#tour-n').textContent = `Step ${tourI + 1} of ${TOUR.length}`;
    $('#tour-t').textContent = title; $('#tour-x').textContent = text;
    $('#tour-back').disabled = tourI === 0;
    $('#tour-next').textContent = tourI === TOUR.length - 1 ? 'Done' : 'Next';
    const cw = card.offsetWidth, ch = card.offsetHeight, vw = innerWidth, vh = innerHeight;
    let x = r.left, y = r.bottom + 12;
    if (y + ch > vh - 8) y = r.top - ch - 12;
    if (y < 8) { y = Math.max(8, Math.min(vh - ch - 8, r.top)); x = r.left - cw - 16 > 8 ? r.left - cw - 16 : r.right + 16; }
    card.style.left = Math.max(8, Math.min(vw - cw - 8, x)) + 'px'; card.style.top = Math.max(8, Math.min(vh - ch - 8, y)) + 'px';
  }
  function startTour() { if (dlg.open) dlg.close(); closeMenus(); tourI = 0; $('#tour').hidden = false; placeTour(); $('#tour-next').focus(); }
  function endTour() { tourI = -1; $('#tour').hidden = true; panels.peek(null); if (tourOpened) $('#cycle').open = tourOpened = false; try { localStorage.setItem(TOUR_KEY, '1'); } catch (_) { /* storage unavailable */ } }
  $('#tour-next').addEventListener('click', () => { if (tourI >= TOUR.length - 1) endTour(); else { tourI++; placeTour(); } });
  $('#tour-back').addEventListener('click', () => { if (tourI > 0) { tourI--; placeTour(); } });
  $('#tour-skip').addEventListener('click', endTour);
  document.addEventListener('keydown', ev => { if (tourI >= 0 && ev.key === 'Escape') { ev.stopPropagation(); endTour(); } }, true);
  addEventListener('resize', () => { if (tourI >= 0) placeTour(); });

  // ---- Main loop ---------------------------------------------------------------------------------
  let last = performance.now(), saveT = 0;
  // The simulation chooses its own steps (Sim.next), so the result does not depend on the speed. If the computer is too slow, the
  // clock runs slower. While a cycle is measured, its conditions are checked at least this often.
  const BUDGET = 25; // ms of calculation per picture
  function advance(simDt) {
    const end = performance.now() + BUDGET, most = sim.two ? 2 : crun && !crun.done ? (isLiq() ? 0.2 : 0.05) : Infinity;
    for (let left = simDt; left > 1e-9 * simDt && performance.now() < end;) {
      left -= sim.next(Math.min(left, most));
      if (crun && !crun.done) { tickCycle(); if (crun.done) break; } else sampleScope();
    }
    if (crun && crun.done && !crun.shown) cycleEnd();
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
      infoTimer += realDt;
      if (infoTimer > 0.15) { infoTimer = 0; updateInfo(); updateLegend(); updatePointers(); updateState(); updateEmpty(); if (crun) renderCycle(); }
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
