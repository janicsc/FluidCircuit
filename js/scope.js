/* Scope: curves over time of the parts chosen for it, and how values are written.
 * app: what the files of the interface share, see js/app.js */
VAC.scopePanel = function (app) {
  'use strict';
  const { fmtP, fmtNum, fmtTime, fmtBarG, fmtLmin, fmtT } = VAC;
  const { $, sim, isLiq, DARK, gaugeUnit, shownUnit, scaleOf, sc, sup, elName, pOf, VIEW } = app;

  // ---- Scope ----------------------------------------------------------------------
  const COLORS = DARK.traces; // a curve keeps its colour from this list; traceCol() gives the one to draw with
  const traceCol = tr => app.C.traces[COLORS.indexOf(tr.color)] || tr.color;
  const scope = { traces: [], refs: [], logT: false, last: -1, hx: null };
  const byMass = () => VAC.phase.massFlow(sim); // two-phase circuits: flow in g/s
  const flowText = e => (byMass() ? VAC.fmtG(e._m || 0) : isLiq() ? fmtLmin(e._Q || 0) : gasFlow(VAC.slmOf(e._Q || 0, sim.ctx)));
  const gasFlow = v => (VAC.pressUnit() === 'Pa(g)' ? fmtNum(v * 0.06) + ' m³/h' : VAC.fmtSlm(gaugeUnit() && Math.abs(v) < 1e-6 ? 0 : v, sim.ctx.gas && sim.ctx.gas.T)); // standard volume; rounding is no flow
  // [unit, value] of a part in the scope: its sensor, the pressure at its first end if it has none
  function traceOf(e) {
    if (e._off) return ['', NaN]; // not calculated in the present state
    if (VIEW[e.t].trace) return VIEW[e.t].trace(e);
    const s = VAC.sensorOf(e, sim);
    return s ? [s.unit, s.get(sim)] : [isLiq() ? 'bar' : 'mbar', pOf(e, 0)];
  }
  const fmtUnit = (v, u) => (u === '' ? '—' : (!isFinite(v) ? '—' : u === 'mbar' ? fmtP(v) : u === 'bar' ? fmtBarG(v) : u === '°C' ? fmtT(v) : u === 'W' ? VAC.fmtW(v) : u === 'sl/min' ? gasFlow(v) : u === 'rpm' ? Math.round(v) + ' rpm' : (Math.abs(v) < 0.005 ? 0 : v).toFixed(Math.abs(v) >= 10 ? 1 : 2) + ' ' + u));
  function toggleTrace(e) {
    const i = scope.traces.findIndex(t => t.id === e.id);
    if (i >= 0) scope.traces.splice(i, 1);
    else {
      const used = new Set(scope.traces.map(t => t.color));
      scope.traces.push({ id: e.id, unit: traceOf(e)[0], color: COLORS.find(c => !used.has(c)) || COLORS[scope.traces.length % COLORS.length], t: [], v: [] });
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
      tr.t.push(sim.t); tr.v.push(traceOf(e)[1]);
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
    const c = app.sx;
    c.setTransform(app.DPR, 0, 0, app.DPR, 0, 0);
    c.fillStyle = app.C.screen; c.fillRect(0, 0, app.SW, app.SH);
    const units = [...new Set(scope.traces.map(t => t.unit).filter(Boolean))].slice(0, 2);
    const title = 'Scope – ' + ([...new Set(scope.traces.filter(t => t.unit).map(t => quantity(t.unit).toLowerCase()))].join(', ') || (isLiq() ? 'temperature, flow, pressure' : 'pressure, flow')) + ' vs. time';
    if ($('#s-title').textContent !== title) $('#s-title').textContent = title;
    const L = 64, R = units.length > 1 ? 64 : 12, above = app.SH > 130 ? 18 * (scope.rows || 0) : 0, Tp = 8 + above, B = 20, /* the names stand above the curves if there is room */ pw = app.SW - L - R, ph = app.SH - Tp - B;
    if (pw < 40 || ph < 30) return;
    const tmax = Math.max(sim.t, app.crun && app.crun.done && !app.running ? 0.02 : 1, ...scope.refs.map(r => r.t[r.t.length - 1] || 0));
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
          if (!right) { c.strokeStyle = app.C.rule; c.lineWidth = 1; c.beginPath(); c.moveTo(L, y); c.lineTo(L + pw, y); c.stroke(); }
          c.fillStyle = app.C.axis; c.fillText(lab(d), right ? L + pw + 6 : L - 6, y);
        }
      } else {
        for (let v = ax.lo; v <= ax.hi + ax.st * 1e-6; v += ax.st) {
          const y = Y(v);
          if (!right) { c.strokeStyle = app.C.rule; c.lineWidth = 1; c.beginPath(); c.moveTo(L, y); c.lineTo(L + pw, y); c.stroke(); }
          c.fillStyle = app.C.axis; c.fillText(tickText(+v.toPrecision(6), ax.st), right ? L + pw + 6 : L - 6, y);
        }
      }
      c.save(); c.fillStyle = app.C.axis; c.translate(right ? app.SW - 8 : 10, Tp + ph / 2); c.rotate(-Math.PI / 2); c.textAlign = 'center';
      c.fillText(shownUnit(units[k]) || (isLiq() ? '°C' : shownUnit('mbar')), 0, 0); c.restore();
    });
    // time axis
    c.textAlign = 'center'; c.textBaseline = 'top';
    const unit = tmax < 180 ? [1, 's'] : tmax < 3 * 3600 ? [60, 'min'] : [3600, 'h'];
    if (scope.logT) {
      for (let d = Math.ceil(Math.log10(tmin)); d <= Math.log10(tmax); d++) {
        const x = X(10 ** d);
        c.strokeStyle = app.C.rule; c.beginPath(); c.moveTo(x, Tp); c.lineTo(x, Tp + ph); c.stroke();
        c.fillStyle = app.C.axis; c.fillText(fmtTime(10 ** d).replace(' 0 s', ''), x, Tp + ph + 4);
      }
    } else {
      const st = niceStep(tmax / unit[0], 6) * unit[0];
      for (let t = 0; t <= tmax + 1e-9; t += st) {
        const x = X(t);
        c.strokeStyle = app.C.rule; c.beginPath(); c.moveTo(x, Tp); c.lineTo(x, Tp + ph); c.stroke();
        c.fillStyle = app.C.axis; c.fillText(fmtNum(t / unit[0]) + ' ' + unit[1], x, Tp + ph + 4);
      }
    }
    c.strokeStyle = app.C.frame; c.strokeRect(L, Tp, pw, ph);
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
      c.strokeStyle = app.C.cross; c.beginPath(); c.moveTo(scope.hx, Tp); c.lineTo(scope.hx, Tp + ph); c.stroke();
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
      c.fillStyle = app.C.screen + 'cc'; c.fillRect(lx - 4, ly, w + 22, 16);
      c.fillStyle = traceCol(tr); c.fillRect(lx, ly + 5, 10, 6);
      c.fillText(str, lx + 14, ly + 8);
      lx += w + 30;
      if (scope.hx != null) { c.fillStyle = app.C.label; c.textAlign = 'right'; c.fillText('t = ' + fmtTime(tt), L + pw - 6, Tp + ph - 10); c.textAlign = 'left'; }
    }
    scope.rows = Math.min(rows, 3); // for the next picture
    if (scope.refs.length) {
      c.font = '12px "Sofia Sans Semi Condensed", sans-serif'; c.textAlign = 'right'; c.fillStyle = app.C.axis;
      c.fillText('dashed: ' + scope.refLabel, L + pw - 6, Tp + ph - 10);
    }
    if (!scope.traces.length) {
      c.fillStyle = app.C.axis; c.textAlign = 'center'; c.font = '13.5px "Sofia Sans Semi Condensed", sans-serif';
      c.fillText(isLiq() ? 'Right-click a part, sensor or meter → “Show in scope”' : 'Right-click a gauge or chamber → “Show in scope”', L + pw / 2, Tp + ph / 2);
    }
  }
  sc.addEventListener('pointermove', ev => { scope.hx = ev.offsetX; });
  sc.addEventListener('pointerleave', () => { scope.hx = null; });

  return {
    traceCol, scope, byMass, flowText, gasFlow, traceOf, fmtUnit, toggleTrace, dropRefs, clearScope, sampleScope, niceStep, tickText, quantity,
    drawScope,
  };
};
