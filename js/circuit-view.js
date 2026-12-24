/* Drawing of the circuit: colours of the values, canvas, symbols, moving dots, and what lies under the pointer.
 * app: what the files of the interface share, see js/app.js */
VAC.circuitView = function (app) {
  'use strict';
  const { TYPES, clamp, PATM } = VAC;
  const { GRID, $, sim, isLiq, view, opts, presetById, newElement, geom, pOf, labelOf, offText, fit, updateLegend, updatePointers } = app;

  // ---- Colours of circuit, scope and charts -----------------------------------
  const { DARK, LIGHT } = VAC.COLOURS;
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
    for (const e of sim.elements) { const t = app.VIEW[e.t].temp && app.VIEW[e.t].temp(e); if (t != null) { lo = Math.min(lo, t); hi = Math.max(hi, t); } }
    if (!isFinite(lo)) { lo = 18; hi = 22; }
    const same = hi - lo < 0.5;
    if (hi - lo < 2) { const m = (hi + lo) / 2; lo = m - 1; hi = m + 1; }
    trange.lo = lo; trange.hi = hi;
    byP = !sim.two && same && !sim.elements.some(e => app.VIEW[e.t].byTemp);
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
  const ro = new ResizeObserver(() => { resize(); render(0); app.drawScope(); }); // a new size empties the canvases: draw before they are shown
  ro.observe(cv); ro.observe(sc);

  const toWorld = (mx, my) => ({ x: (mx - view.ox) / view.s, y: (my - view.oy) / view.s });
  const snap = v => Math.round(v / GRID) * GRID;
  const sup = n => String(n).replace(/./g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'['0123456789'.indexOf(c)] || (c === '-' ? '⁻' : c));

  // ---- Hit testing -----------------------------------------------------------
  function distSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
    const t = l2 ? clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1) : 0;
    return Math.hypot(px - x1 - t * dx, py - y1 - t * dy);
  }
  // distance of a point from the symbol, for parts whose symbol is not on their line
  const bodyDist = (e, w) => (app.VIEW[e.t].dist ? app.VIEW[e.t].dist(e, w, geom(e)) : TYPES[e.t].n === 1 ? Math.max(0, Math.hypot(w.x - e.x2, w.y - e.y2) - 16) : Infinity);
  function hitElement(w) {
    let best = null, bd = 9 / view.s + 2;
    for (let i = sim.elements.length - 1; i >= 0; i--) {
      const e = sim.elements[i];
      const d = Math.min(distSeg(w.x, w.y, e.x1, e.y1, e.x2, e.y2), bodyDist(e, w), ...VAC.postsOf(e).map((p, i) => { const m = VAC.leadsOf(e)[i] || p; return distSeg(w.x, w.y, m.x, m.y, p.x, p.y); }).slice(2));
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

  const halfOf = e => { const h = app.VIEW[e.t].half; return typeof h === 'function' ? h(e) : h || 0; }; // half length of the symbol along the line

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
  function drawElement(e) {
    const T0 = TYPES[e.t];
    if (!e._off) { drawPart(e); return; }
    cx.globalAlpha = 0.35; drawPart(e); cx.globalAlpha = 1; // kept in the circuit, not calculated
    const x = TYPES[e.t].n === 1 ? e.x2 : (e.x1 + e.x2) / 2, y = TYPES[e.t].n === 1 ? e.y2 : (e.y1 + e.y2) / 2;
    text(T0.only === 'phase' ? 'needs a refrigerant' : isLiq() ? 'only for gases' : 'only for liquids', x, y - (TYPES[e.t].n === 1 ? 46 : 30), C.note, 'center');
  }
  // what the symbols are drawn with, see js/parts.js
  const D = { line, text, circle, lcd: drawLCD, timer: drawTimer, meter: drawMeter, get cx() { return cx; }, get C() { return C; }, get BG() { return BG; }, get PLATE() { return PLATE; }, get icon() { return icon; }, get labels() { return opts.labels; } };
  function drawPart(e) {
    const T = TYPES[e.t], V = app.VIEW[e.t], g = geom(e), h = halfOf(e);
    const ca = ncol(e, 0), cb = T.n === 2 ? ncol(e, 1) : ca, mark = app.selection.has(e) ? C.sel : app.hover === e ? C.hov : null;
    if (mark) { cx.lineCap = 'round'; line(e.x1, e.y1, e.x2, e.y2, mark, 16); cx.lineCap = 'butt'; }
    if (T.n === 1) line(e.x1, e.y1, e.x2, e.y2, ca, 3);
    else if (!V.ownLine) { line(e.x1, e.y1, g.mx - g.ux * h, g.my - g.uy * h, ca, 3); line(g.mx + g.ux * h, g.my + g.uy * h, e.x2, e.y2, cb, 3); }
    const labelOff = V.draw(D, e, g, {
      ca, cb, mark, pa: pOf(e, 0), off: offText(e), live: icon || (!e._off && Math.abs(e._Q || 0) > 0), // live: a self-acting valve is open now
      grad: () => { const gr = cx.createLinearGradient(e.x1, e.y1, e.x2, e.y2); gr.addColorStop(0, ca); gr.addColorStop(1, cb); return gr; },
    });
    if (labelOff == null || !opts.labels || !T.label || e.t === 'wire' || T.label(e) === '') return;
    const lx = g.mx + g.nx * labelOff, ly = g.my + g.ny * labelOff, col = e.warn ? C.warn : C.label;
    const rows = [e.name || (T.pump || T.only === 'phase' ? shortName(e) : ''), offText(e) + labelOf(e)].filter((r, i) => i || r);
    if (Math.abs(g.nx) > 0.5) rows.forEach((r, i) => text(r, lx, ly + (i - (rows.length - 1) / 2) * 13, col, 'left'));
    else if (texts && e.t === 'pipe') pipeLabels.push({ parts: rows, x: lx, y: ly + 3, up: 2 * g.my - ly - 3, col, sel: app.selection.has(e) });
    else rows.forEach((r, i) => text(r, lx, ly + 3 + i * 13, col, 'center'));
  }
  const shortName = e => (app.VIEW[e.t].short ? app.VIEW[e.t].short(e) : TYPES[e.t].name);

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
    if (app.running) e._ph = (e._ph || 0) + v * realDt;
    const g = geom(e), L = g.L, h = halfOf(e);
    // visible pieces of the line
    const V = app.VIEW[e.t], pieces = V.posts && V.posts(e) === 1 ? [[0, L / 2 - h - 2]] : T.n === 1 ? [[0, L - (V.gap ? V.gap(g) : 14)]] : h > 4 ? [[0, L / 2 - h - 2], [L / 2 + h + 2, L]] : [[0, L]];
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
    const S = 3, c = document.createElement('canvas'), keep = [cx, C, BG, PLATE, opts.labels, app.nextId];
    c.width = c.height = 120 * S;
    let url = '';
    try {
      cx = c.getContext('2d', { willReadFrequently: true }); C = DARK; BG = '#000'; PLATE = 'transparent'; icon = true; opts.labels = false;
      cx.setTransform(S, 0, 0, S, 60 * S, 60 * S); cx.lineJoin = 'round';
      const e = TYPES[p.t].n === 1 ? newElement(p, p.t === 'chamber' ? -52 : -26, 0, 0, 0) : (h => newElement(p, -h, 0, h, 0))(Math.max(20, halfOf(newElement(p, 0, 0, 0, 0)) + 9));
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
    } finally { [cx, C, BG, PLATE, opts.labels, app.nextId] = keep; icon = false; }
    return url;
  }

  function setColours(c) { C = c; BG = c.screen; PLATE = c.plate; }
  lightMode.addEventListener('change', () => {
    setColours(lightMode.matches ? LIGHT : DARK);
    updateLegend(true); updatePointers();
    for (const c of app.dlg.querySelectorAll('canvas')) if (c._redraw) c._redraw();
  });

  // Circuit or scope drawn onto a canvas of its own, without grid, dots and marks. Whatever happens, the screen gets back what it had.
  function picture(colours, w, h, dpr, draw) {
    const c = document.createElement('canvas'), keep = [cx, sx, W, H, SW, SH, DPR, C, app.selection, app.hover, app.hoverPost], v0 = { ...view }, o0 = { ...opts };
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    try {
      cx = sx = c.getContext('2d', { willReadFrequently: true }); // kept in main memory: read back faster, and possible without the graphics card
      W = SW = w; H = SH = h; DPR = dpr; app.selection = new Set(); app.hover = app.hoverPost = null; opts.grid = opts.dots = false;
      setColours(colours); draw();
      return c;
    } finally { [cx, sx, W, H, SW, SH, DPR, , app.selection, app.hover, app.hoverPost] = keep; setColours(keep[7]); Object.assign(view, v0); Object.assign(opts, o0); }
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
      const spin = app.running && app.VIEW[e.t].spin;
      if (!spin) continue;
      e._rot = ((e._rot || 0) + spin(e) * realDt) % (Math.PI * 2);
    }
    texts = []; // draw wires & pipes first, then bodies
    for (const e of els) if (app.VIEW[e.t].isLine) drawElement(e);
    for (const e of els) if (!app.VIEW[e.t].isLine) drawElement(e);
    drawPipeLabels();
    if (opts.dots) { const lines = VAC.lineFlows(sim); for (const e of els) drawDots(e, (lines.has(e) ? lines.get(e) : e._Q) || 0, realDt); }
    // posts
    const cnt = new Map();
    for (const e of els) {
      for (const { x, y } of VAC.postsOf(e).slice(0, app.VIEW[e.t].posts ? app.VIEW[e.t].posts(e) : 4)) { const k = x + ',' + y; cnt.set(k, (cnt.get(k) || 0) + 1); }
    }
    for (const [k, c] of cnt) {
      const [x, y] = k.split(',').map(Number);
      if (c >= 3) circle(x, y, 3.5, C.ink);
      else if (c === 1) circle(x, y, 3, BG, C.warn, 1.5);
    }
    if (app.hoverPost) circle(app.hoverPost.x, app.hoverPost.y, 6, null, C.acc, 1.5);
    if (app.kc && app.mode !== 'select' && document.activeElement === cv) {
      cx.strokeStyle = C.acc; cx.lineWidth = 2 / view.s;
      cx.beginPath(); cx.arc(app.kc.x, app.kc.y, 7, 0, Math.PI * 2); cx.moveTo(app.kc.x - 11, app.kc.y); cx.lineTo(app.kc.x + 11, app.kc.y); cx.moveTo(app.kc.x, app.kc.y - 11); cx.lineTo(app.kc.x, app.kc.y + 11); cx.stroke();
    }
    // drawing preview
    if (app.drag && app.drag.kind === 'draw' && presetById(app.mode) && presetById(app.mode).t) {
      const pr = presetById(app.mode);
      const e = newElement(pr, app.drag.x1, app.drag.y1, app.drag.x2, app.drag.y2);
      e._n = null;
      cx.globalAlpha = 0.7; drawElement(e); cx.globalAlpha = 1;
      app.nextId--;
    }
    if (app.drag && app.drag.kind === 'box') {
      cx.strokeStyle = C.acc; cx.lineWidth = 1 / view.s; cx.setLineDash([4 / view.s, 3 / view.s]);
      cx.strokeRect(app.drag.x0, app.drag.y0, app.drag.x - app.drag.x0, app.drag.y - app.drag.y0); cx.setLineDash([]);
    }
  }

  return {
    DARK, LIGHT, get C() { return C; }, gaugeUnit, autoUnit, syncPressUnit, shownUnit, scaleOf, shown, unshown, prange, shade, pcol, trange, tcol, tOf,
    get byP() { return byP; }, ncol, cv, sc, get sx() { return sx; }, get W() { return W; }, get H() { return H; }, get SW() { return SW; },
    get SH() { return SH; }, get DPR() { return DPR; }, resize, toWorld, snap, sup, bodyDist, hitElement, hitPost, postAt, get icon() { return icon; },
    isOn, canToggle, shortName, partIcon, picture, render,
  };
};
