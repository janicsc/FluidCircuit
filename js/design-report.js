/* Table of results and design report. The PDF file itself is written by js/report.js.
 * app: what the files of the interface share, see js/app.js */
VAC.designReport = function (app) {
  'use strict';
  const { TYPES, fmtNum, fmtTime, SUBSTANCES } = VAC;
  const {
    $, esc, sim, isLiq, LIGHT, gaugeUnit, shownUnit, scaleOf, shown, sup, typeName, elName, warnOf, picture, render, scope, fmtUnit, niceStep, tickText,
    quantity, drawScope, infoRows, usedParam, unitOf, toUi, optsOf, readCurve, fit, dlg, toast, download, showText, circuitFile, loadFile, stateReason,
    sensorUnit, stepTarget, elLabel, failText, fmtDur, swWord, airUsed, docNow, steadyTables, warmsUp, csvq,
  } = app;

  // ---- Results table / report ---------------------------------------------------------------
  const subName = () => SUBSTANCES[sim.sub].name.replace(/…$/, '');
  function resultData() {
    return sim.elements.filter(e => e.t !== 'wire').map(e => ({ e, name: elLabel(e), type: typeName(e) + (e.part ? ' – ' + e.part : ''), rows: infoRows(e), warn: warnOf(e) }));
  }
  function openResults() {
    const data = resultData(), when = new Date();
    const cyc = app.crun && app.crun.res.length ? app.crun.res : null;
    const img = picture(app.C, app.W, app.H, app.DPR, () => { fit(); render(0); }).toDataURL('image/png');
    dlg.className = 'wide report';
    dlg.innerHTML = `<form method="dialog"><h3>Results</h3>
      <p class="desc">${esc(subName())}, calculated as a ${isLiq() ? 'liquid' : 'gas'} · simulated time ${esc(fmtTime(sim.t))} · ${esc(when.toLocaleString())}</p>
      <img src="${img}" alt="Circuit diagram" class="rimg">
      ${cyc ? `<h4>Cycle</h4><table class="rt"><tr><th>Step</th><th>Duration</th></tr>${cyc.map((r, i) => `<tr><td>${i + 1}. ${esc(r.name || 'Step')}${r.fail ? ' ⚠ ' + esc(failText(r)) : ''}</td><td>${fmtDur(r.dur)}${app.crun.ends[i] && app.crun.ends[i].length ? `<div class="d">${app.crun.ends[i].map(([n, x]) => `${esc(n)} ${esc(x)}`).join(' · ')}</div>` : ''}</td></tr>`).join('')}<tr><td><b>Total</b></td><td><b>${fmtDur(app.crun.total)}</b></td></tr></table>` : ''}
      <h4>Elements</h4>
      <div class="vt"><table class="rt"><tr><th>Element</th><th>Type</th><th>Values</th></tr>
      ${data.map(d => `<tr${d.warn ? ' class="warn"' : ''}><td>${esc(d.name)}</td><td>${esc(d.type)}</td><td>${d.rows.map(([k, v]) => `<span>${esc(k)}: <b>${esc(v)}</b></span>`).join(' ')}${d.warn ? `<div class="w">⚠ ${esc(d.warn)}</div>` : ''}</td></tr>`).join('')}</table></div>
      <menu><button type="button" id="r-csv">Download CSV</button><button type="button" id="r-pdf">PDF report</button><button value="ok" class="primary">Close</button></menu></form>`;
    dlg.querySelector('#r-csv').onclick = () => {
      const lines = [['element', 'type', 'quantity', 'value'].join(',')];
      if (cyc) cyc.forEach((r, i) => lines.push(['Cycle', 'step', `${i + 1}. ${r.name || 'Step'} [s]`, r.dur.toFixed(3)].map(csvq).join(',')));
      if (cyc) cyc.forEach((r, i) => (app.crun.ends[i] || []).forEach(([n, v]) => lines.push(['Cycle', 'end of step', `${i + 1}. ${r.name || 'Step'}: ${n}`, v].map(csvq).join(','))));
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
    const pad = Math.round(12 * app.DPR);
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
    const title = 'Design report' + (app.curProject ? ' – ' + app.curProject : '');
    R.pdf.info = { Title: title, Subject: 'Circuit with ' + subName(), Creator: 'FluidCircuit', Producer: 'FluidCircuit' };
    R.title(title, `Substance: ${subName()}, calculated ${sim.two ? 'with change of state' : `as a ${liq ? 'liquid' : 'gas'}`} · ${sim.Tamb} °C · ${sim.elements.filter(e => e.t !== 'wire').length} parts · created ${when.toLocaleString()}`);
    if (app.notes.trim()) R.para(app.notes.trim());
    // circuit diagram, framed like "Fit", in the light colours to save ink
    const shot = reportImage(picture(LIGHT, app.W, app.H, app.DPR, () => { fit(); render(0); }), true);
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
      const im = reportImage(app.panels.shown('scope') ? picture(LIGHT, app.SW, app.SH, app.DPR, drawScope) : picture(LIGHT, 900, 260, 2, drawScope));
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
      const base = (app.curProject || 'circuit').replace(/[äöüÄÖÜ]/g, c => ({ ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue' }[c])).replace(/ß/g, 'ss')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ._()-]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'circuit';
      download(`${base} - report ${new Date().toISOString().slice(0, 10)}.pdf`, bytes, 'application/pdf');
      toast('PDF report created – it contains the circuit: File › Open file continues from it');
    }, 30);
  }

  return { subName, openResults, pdfReport };
};
