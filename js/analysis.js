/* Analysis dialogs: steady state, comparison of variants, pump curves and p–h diagram.
 * app: what the files of the interface share, see js/app.js */
VAC.analysis = function (app) {
  'use strict';
  const { TYPES, MATERIALS, fmtP, fmtQ, fmtNum, fmtTime, SUBSTANCES, PATM, fmtBarG, fmtLmin } = VAC;
  const {
    esc, sim, isLiq, gaugeUnit, shownUnit, shown, sup, typeName, pOf, warnOf, serialize, medium, changed, shortName, VIEW, scope, gasFlow, fmtUnit,
    clearScope, niceStep, netFlow, numeric, usedParam, unitOf, toUi, fromUi, readCurve, remedies, dlg, parseNum, toast, download, showText, elLabel,
    failText,
  } = app;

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
    g.font = '11px "IBM Plex Mono", monospace'; g.fillStyle = app.C.axis; g.strokeStyle = app.C.rule; g.lineWidth = 1;
    const sy = niceStep(y1 - y0, 5), sx = niceStep(x1 - x0, 6);
    for (let v = Math.ceil(y0 / sy) * sy; v <= y1; v += sy) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - R, Y(v)); g.stroke(); g.textAlign = 'right'; g.fillText(+v.toPrecision(6) + '', L - 6, Y(v) + 4); }
    for (let v = Math.ceil(x0 / sx) * sx; v <= x1 + 1e-9; v += sx) { g.textAlign = 'center'; g.fillText(+v.toPrecision(6) + '', X(v), h - B + 16); }
    g.fillText(xl, (L + w - R) / 2, h - 4);
    g.save(); g.translate(12, (T + h - B) / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillText(yl, 0, 0); g.restore();
    g.strokeStyle = app.C.acc; g.lineWidth = 2; g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.stroke();
    g.fillStyle = app.C.dot; for (const [x, y] of pts) { g.beginPath(); g.arc(X(x), Y(y), 3.5, 0, 7); g.fill(); }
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
    g.font = '11px "IBM Plex Mono", monospace'; g.fillStyle = app.C.axis;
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
    g.strokeStyle = app.C.rule; g.lineWidth = 1;
    const ticks = (a, b, log) => { if (log) { const t = []; const st = Math.max(1, Math.ceil((b - a) / 7)); for (let d = a; d <= b; d += st) t.push(10 ** d); return t; } const st = niceStep(b - a, 5), t = []; for (let v = Math.ceil(a / st) * st; v <= b + 1e-9; v += st) t.push(+v.toPrecision(6)); return t; };
    const lab = (v, log) => (log ? '10' + sup(Math.round(Math.log10(v))) : fmtNum(v));
    for (const v of ticks(y0, y1, logy)) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - R, Y(v)); g.stroke(); g.textAlign = 'right'; g.fillText(lab(v, logy), L - 6, Y(v) + 4); }
    for (const v of ticks(x0, x1, logx)) { g.beginPath(); g.moveTo(X(v), Tp); g.lineTo(X(v), h - B); g.stroke(); g.textAlign = 'center'; g.fillText(lab(v, logx), X(v), h - B + 15); }
    g.fillText(xl, (L + w - R) / 2, h - 4);
    g.save(); g.translate(12, (Tp + h - B) / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillText(yl, 0, 0); g.restore();
    g.strokeStyle = app.C.acc; g.lineWidth = 2; g.beginPath();
    P.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.stroke();
    for (const [x, y] of dots) if (isFinite(fx(x)) && isFinite(fy(y)) && fy(y) >= y0 && fx(x) >= x0 && fx(x) <= x1) { g.fillStyle = app.C.screen; g.lineWidth = 1.5; g.beginPath(); g.arc(X(x), Y(y), 3.5, 0, 7); g.fill(); g.stroke(); }
    if (mark && all.length > P.length) { g.fillStyle = app.C.dot; g.beginPath(); g.arc(X(mark[0]), Y(mark[1]), 5, 0, 7); g.fill(); }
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
    g.font = '13.5px "Sofia Sans Semi Condensed", sans-serif'; g.lineWidth = 1; g.strokeStyle = app.C.rule; g.fillStyle = app.C.label;
    const step = niceStep(h1 - h0, 7); g.textAlign = 'center';
    for (let v = Math.ceil(h0 / step) * step; v < h1; v += step) { g.beginPath(); g.moveTo(X(v), T); g.lineTo(X(v), h - B); g.stroke(); g.fillText(String(Math.round(v)), X(v), h - B + 15); }
    g.textAlign = 'right';
    for (let d = Math.floor(Math.log10(p0)); d <= Math.log10(p1); d++) for (const k of [1, 2, 5]) { const p = k * 10 ** d; if (p < p0 || p > p1) continue; g.beginPath(); g.moveTo(L, Y(p)); g.lineTo(w - R, Y(p)); g.stroke(); g.fillText(String(+p.toPrecision(1)), L - 6, Y(p) + 4); }
    g.textAlign = 'center'; g.fillText('enthalpy h [kJ/kg]', (L + w - R) / 2, h - 7);
    g.save(); g.translate(14, (h - B) / 2); g.rotate(-Math.PI / 2); g.fillText('pressure p [bar abs]', 0, 0); g.restore();
    g.save(); g.beginPath(); g.rect(L, T, w - L - R, h - T - B); g.clip();
    g.fillStyle = app.C.area; g.strokeStyle = app.C.acc; g.lineWidth = 1.8; g.beginPath();
    st.forEach((s, i) => (i ? g.lineTo(X(s[1]), Y(s[0])) : g.moveTo(X(s[1]), Y(s[0])))); st.slice().reverse().forEach(s => g.lineTo(X(s[2]), Y(s[0]))); g.fill();
    for (const k of [1, 2]) { g.beginPath(); st.forEach((s, i) => (i ? g.lineTo(X(s[k]), Y(s[0])) : g.moveTo(X(s[k]), Y(s[0])))); g.stroke(); }
    g.strokeStyle = app.C.dot; g.fillStyle = app.C.dot; g.lineWidth = 2.2;
    for (const s of seg) { g.beginPath(); g.moveTo(X(s.h1), Y(s.p1)); g.lineTo(X(s.h2), Y(s.p2)); g.stroke(); for (const [a, b] of [[s.h1, s.p1], [s.h2, s.p2]]) { g.beginPath(); g.arc(X(a), Y(b), 3.5, 0, 7); g.fill(); } }
    g.fillStyle = app.C.ink;
    for (const s of seg) if (TYPES[s.e.t].only === 'phase' && (Math.abs(X(s.h1) - X(s.h2)) > 30 || Math.abs(Y(s.p1) - Y(s.p2)) > 30)) {
      const flat = Math.abs(Y(s.p1) - Y(s.p2)) < 20;
      g.textAlign = flat ? 'center' : s.e.t === 'compressor' ? 'right' : 'left';
      g.fillText(s.e.name || shortName(s.e), (X(s.h1) + X(s.h2)) / 2 + (flat ? 0 : s.e.t === 'compressor' ? -8 : 8), (Y(s.p1) + Y(s.p2)) / 2 + (flat ? (s.e.t === 'evaporator' ? 18 : -9) : 0));
    }
    g.restore();
  }
  function openPh() {
    showText('Pressure–enthalpy diagram', `<p class="desc">${esc(app.subName())}. Thick lines: what happens to the substance in the parts, live. Inside the tinted area it is a mixture of liquid (left edge) and vapour (right edge).</p><canvas id="ph" class="phd" role="img" aria-label="Pressure over enthalpy with the saturation lines and the present cycle"></canvas>`, true);
    const c = dlg.querySelector('#ph'), draw = () => { if (!dlg.open || !c.isConnected) return; drawPh(c); setTimeout(draw, 400); };
    draw();
  }

  // ---- Steady state ------------------------------------------------------------------------------
  // rows of a steady-state result: sensors [label, value], pumps [label, p in, p out, flow], warnings [label, text, remedies]
  function steadyTables(r) {
    const S = r.sim, liq = S.domain === 'liquid', fp = liq ? fmtBarG : fmtP, pN = (e, i) => S.net.nodes[e._n[i]].p;
    const orig = e => sim.elements.find(x => x.id === e.id) || e;
    return {
      sens: r.vals.filter(v => v.e.t !== 'source' && v.e.t !== 'lpump').map(v => [elLabel(orig(v.e)) + (VIEW[v.e.t].quantity || ''), fmtUnit(v.v, v.unit)])
        .concat(S.elements.filter(e => e._n && !e._off).flatMap(e => [
          ...(VIEW[e.t].results ? VIEW[e.t].results(e, S, e._n.map((_, i) => pN(e, i))) : []),
          ...(S.two ? VAC.phase.results(e, S).map(([l, v, u]) => [l, u ? fmtUnit(v, u) : v]) : []),
        ].map(([l, v]) => [elLabel(orig(e)) + ', ' + l, v]))),
      pumps: S.elements.filter(e => TYPES[e.t].pump && TYPES[e.t].n === 2 && e._n && !e._off).map(e => [elLabel(orig(e)), fp(pN(e, 0)), fp(pN(e, 1)), VAC.phase.massFlow(S) ? VAC.fmtG(e._m || 0) : liq ? fmtLmin(e._Q || 0) : gaugeUnit() ? gasFlow(VAC.slmOf(e._Q || 0, S.ctx)) : fmtQ(e._Q || 0)]),
      warns: S.elements.filter(e => warnOf(e)).map(e => [elLabel(orig(e)), warnOf(e), remedies(e)]),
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
    const one = app.selection.size === 1 && [...app.selection][0], ends = e => e.t === 'source'; // a supply or tank is rarely what is designed
    const st = { id: (cand.includes(one) && !(ends(one) && one.p === PATM) ? one : cand.find(e => !ends(e) && (hasCycle || e.t !== 'chamber')) || cand[0]).id, key: null, vals: '', same: true, mode: hasCycle ? 'cycle' : 'steady', rows: [], cols: [], col: 0 };
    const last = lastSweep, le = last && last.domain === sim.domain && cand.find(e => e.id === last.id && e.t === last.t);
    if (le && (app.selection.size !== 1 || app.selection.has(le))) Object.assign(st, { id: last.id, key: last.key, vals: last.vals, same: last.same, mode: hasCycle ? last.mode : 'steady' });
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

  return { docNow, hasCurve, pumpCurve, openPh, steadyTables, warmsUp, openSteady, openSweep, csvq };
};
