/* Readings of a part and the fields for its values, in the side panel, the edit dialog and the tooltip.
 * app: what the files of the interface share, see js/app.js */
VAC.inspector = function (app) {
  'use strict';
  const { TYPES, fmtP, fmtQ, fmtNum, SUBSTANCES, PATM, fmtBarG, fmtLmin, fmtT } = VAC;
  const { $, esc, sim, isLiq, gaugeUnit, tOf, cv, typeName, elName, pOf, warnOf, changed, VIEW, scope, gasFlow, toggleTrace, deleteEls, openEdit, toast } = app;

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
    const T = TYPES[e.t], V = VIEW[e.t];
    const pa = pOf(e, 0), pb = T.n === 2 ? pOf(e, 1) : null;
    const Q = e._Q || 0;
    const rows = [];
    if (e._off) return rows;
    if (V.rows) return V.rows(e);
    if (isLiq()) {
      if (T.n === 2) {
        rows.push([T.pump ? 'p inlet' : 'p₁', fmtBarG(pa)], [T.pump ? 'p outlet' : 'p₂', fmtBarG(pb)]);
        if (sim.two && T.two) rows.push(['Mass flow', VAC.fmtG(e._m || 0)]); else if (T.flow) rows.push(['Flow', fmtLmin(Q)]);
      } else {
        rows.push(['Pressure', fmtBarG(pa)], ['Temperature', fmtT(tOf(e))]);
        if (V.more) rows.push(...V.more(e, pa));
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
      if (V.more) rows.push(...V.more(e, pa));
      if (T.flow && !V.noFlow) rows.push(gasFlowRow(T.pump ? 'Pumped' : 'Gas flow', Math.abs(Q)));
    }
    if (sim.two && sim._st) { if (T.n === 2 && T.two) rows.push(...VAC.phase.infoTwo(e, pa, pb, sim)); else if (T.info1) rows.push(...T.info1(e, sim._st[e._n[0]])); } else if (T.info && !(isLiq() && T.n === 1 && !T.store)) { const c = sim.ctx, M = VAC.modelOf(T, c); rows.push(...M.info(e, pa, pb, Q, c)); }
    if (gaugeUnit() && !isLiq() && T.n === 2 && T.flow && !T.pump && !V.noDp) rows.push(['Δp', VAC.fmtGasDp(Math.abs(pa - pb))]);
    if (gaugeUnit() && !isLiq()) { const i = rows.findIndex(r => r[0] === 'Flow'), j = rows.findLastIndex(r => r[0] === 'Flow'); if (j > i) rows.splice(j, 1); } // pipes and valves list it themselves too
    if (e.t !== 'wire') { const st = stateText(e._n ? e._n[0] : 0); if (st) rows.push(['State of substance', st]); }
    if (V.first) { const i = rows.findIndex(r => r[0] === V.first); if (i > 0) rows.unshift(...rows.splice(i, 1)); } // what one looks for first
    return rows;
  }
  // values that a first design rarely needs are folded away in the side panel, unless one of them was changed
  let rareOpen = false;
  const isRare = (e, p) => (VIEW[e.t].rare || []).includes(p.k);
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
    if (tr) { const lbl = () => { tr.textContent = scope.traces.some(t => t.id === e.id) ? 'Remove from scope' : 'Show in scope'; }; lbl(); tr.onclick = () => { toggleTrace(e); lbl(); if (scope.traces.some(t => t.id === e.id)) app.panels.open('scope'); }; }
    box.querySelector('#i-del').onclick = () => deleteEls([e]);
  }
  // values without a role now are not shown; datasheet parts carry all alternative flow values, only those of the chosen kind are used
  function usedParam(e, p) {
    const V = VIEW[e.t], u = V.used && V.used(e, p.k);
    if (u != null) return u;
    return !V.spec || !V.spec[e.spec] || V.spec[e.spec].includes(p.k) || !Object.values(V.spec).flat().includes(p.k);
  }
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
    return v == null ? 'Enter a number, e.g. 4.5 or 1e-3' : v <= 0 && !app.ZERO_OK.includes(p.k) && !app.NEG_OK.includes(p.k) ? 'Must be greater than 0'
      : v < 0 && !app.NEG_OK.includes(p.k) ? 'Must not be negative' : '';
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
      const inp = ev.target, i = +inp.dataset.i, k = inp.dataset.k, { v, err } = app.parseField(inp.value, F.find(x => x[0] === k)[2]), l = VAC.parseBends(e.bends) || [];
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
    const tidy = () => { const v = app.parseField(inp.value, unitOf(p), p.k).v; if (v != null && /[^\d.,\s]/.test(inp.value) && app.parseField(inp.value).v == null) inp.value = v; };
    if (ev === 'input' && numeric(p)) inp.addEventListener('change', tidy);
    const unitNow = () => sim.domain + VAC.pressUnit(), bound = unitNow(); // state for whose unit the field was drawn
    inp.addEventListener(ev, () => {
      if (p.press && unitNow() !== bound) return; // Enter fires twice; after gas ↔ liquid the text is still in the old unit
      let v, typedText = '';
      if (p.type === 'bool') v = inp.checked;
      else if (p.type === 'enum') v = inp.value;
      else {
        const empty = p.type === 'optnum' && !p.need && !inp.value.trim();
        const typed = app.parseField(inp.value, unitOf(p), p.k);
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
      if (!commit && unitNow() !== ph && app.dlg.open) openEdit(e); // gas ↔ liquid: other units and choices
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
    if (commit) { box.onclick = () => { openEdit(e); const i = app.dlg.querySelector('#f_' + p.k + ' input'); if (i) i.focus(); }; return; }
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
    const num = s => (/^\+?(\d+([.,]\d*)?|[.,]\d+)(e[-+]?\d+)?$/i.test(s) ? app.parseNum(s) ?? NaN : NaN);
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

  // what to do about the warnings of a part; the advice comes with each warning (src/core/warnings.ts)
  const remedies = e => (e._off ? ['Choose another substance or replace this part; it works again as soon as the state fits.'] : e.warn ? [...new Set((e._warns || []).map(w => w.fix).filter(Boolean))] : []);
  let tipAt = null; // last pointer position on the canvas, for the hover tooltip
  // readings for experts, folded away under the others
  const EXPERT = new Set(['Reynolds', 'Heat transfer coefficient h', 'Heat transfer U·A', 'Time constant', 'State of substance', 'Mean free path', 'Head', 'Suction head available (NPSH)']);
  const VACUUM = new Set(['Regime', 'Conductance', 'Conductance Q/Δp']); // of interest in vacuum circuits only
  const expert = ([k]) => (EXPERT.has(k) || (VACUUM.has(k) && gaugeUnit())) && !(k === 'State of substance' && sim.two);
  const rowsHtml = rows => '<table>' + rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('') + '</table>';
  function liveHtml(e, rows) {
    return `<h4>${esc(elName(e))}</h4>` + (e.name && e.name !== typeName(e) ? `<p class="d">${esc(typeName(e))}</p>` : '') + (e.part ? `<p class="d">Part: ${esc(e.part)}</p>` : '') +
      (warnOf(e) ? `<p class="w">⚠ ${esc(warnOf(e))}</p>` + remedies(e).map(r => `<p class="d fix">→ ${esc(r)}</p>`).join('') : '') +
      rowsHtml(rows.filter(r => !expert(r)));
  }
  function updateTip() {
    const tip = $('#tip');
    let html = '';
    if (!app.drag && tipAt && app.mode === 'select') { // not in the way while drawing
      if (app.hover && !app.selection.has(app.hover)) {
        const rows = infoRows(app.hover).filter(r => !expert(r)).slice(0, 5);
        html = `<h4>${esc(elName(app.hover))}</h4>` + (warnOf(app.hover) ? `<p class="w">⚠ ${esc(warnOf(app.hover))}</p>` : '') + '<table>' + rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('') + '</table>';
      } else if (!app.hover && app.hoverPost && sim.net) {
        const n = sim.net.nodes[sim.net.idx.get(app.hoverPost.x + ',' + app.hoverPost.y)];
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
    const e = app.selection.size === 1 ? [...app.selection][0] : null; // the inspector follows the selection, not the mouse
    if (editFor && editFor !== e) buildPanelEdit(null);
    $('#circ').hidden = !!e;
    const more = $('#info-more');
    if (!e) {
      more.hidden = true;
      if ($('#info-edit').firstChild) $('#info-edit').innerHTML = ''; // fields of a part that is gone
      const nP = sim.elements.filter(x => TYPES[x.t].pump).length;
      el.innerHTML = app.selection.size > 1
        ? `<h4>${app.selection.size} parts selected</h4><p class="d">Move them together, or press Delete. Select a single part to see and change its values.</p>`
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

  return {
    stateText, get infoTimer() { return infoTimer; }, set infoTimer(v) { infoTimer = v; }, gasFlowRow, netFlow, infoRows,
    get editFor() { return editFor; }, set editFor(v) { editFor = v; }, numeric, buildPanelEdit, usedParam, fieldsOf, syncSpec, unitOf, toUi, fromUi,
    optsOf, fieldHtml, bindField, readCurve, remedies, get tipAt() { return tipAt; }, set tipAt(v) { tipAt = v; }, updateTip, updateInfo,
  };
};
