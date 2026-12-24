/* Checks circuits and parts that come from outside (file, pasted text, PDF report, browser storage).
 * A file can be made by anyone: only known fields of the expected type and a workable size are taken over,
 * everything else is dropped or replaced by the default value and named in `fixed`.
 */
(function (G) {
  'use strict';
  const { TYPES, SUBSTANCES, migrateEl, parseCurve, parseBends } = G.VAC;
  const own = (o, k) => (typeof k === 'string' || typeof k === 'number') && Object.prototype.hasOwnProperty.call(o, k);
  const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
  const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : undefined);
  const LEGACY_T = ['lpipe', 'lfit', 'lvalve', 'lsrc', 'lgauge']; // part types of the two-mode version, see migrateEl
  const MAX_PARTS = 2000, MAX_STEPS = 500, MAX_POS = 1e6;
  const MAX_ID = 1e9, UNITS = ['mbar', 'bar', '°C', 'l/min', 'g/s', 'sl/min', 'mm', 'rpm'];

  // Sizes the solver can work with [min, max]; 0 is allowed unless the parameter is in NOT_ZERO.
  // Wide on purpose: they only keep out values that stall the calculation, not unusual designs.
  const LENGTH = [1e-4, 1e4], TEMP = [-273.15, 5000];
  const RANGE = {
    dmm: LENGTH, dia: [1e-4, 1e3], deq: LENGTH, deq2: LENGTH, d: LENGTH, dch: LENGTH, lmm: [1e-3, 1e6], lm: [1e-3, 1e5], Lch: [1e-3, 1e5], rough: [0, 100], eps: [0, 100],
    T: TEMP, T0: TEMP, Tm: TEMP, target: [-273.15, 1e6], P: [0, 1e5], V: [1e-6, 1e9], Vt: [0, 1e6], p: [0, 1e7], p0: [0, 1e7], ppre: [1, 1e7], S: [1e-9, 1e7], K0: [1, 1e15], cd: [1e-3, 10],
    Rth: [1e-7, 1e5], dpn: [1e-5, 1e6], qdp: [1e-9, 1e9], pdp: [1e-3, 1e7], H0: [1e-3, 1e5], dz: [-1e4, 1e4], disp: [1e-3, 1e5], rpm: [1, 1e5], c: [0, 99], eta: [1, 100], UA: [1e-6, 1e5], UAi: [0, 1e5], load: [0, 1e6],
  };
  const NOT_ZERO = ['Rth', 'dpn', 'pdp', 'ppre', 'K0', 'H0', 'disp', 'rpm', 'eta', 'dmm', 'dch'];
  const CUSTOM_RANGE = { rho: [0.01, 1e5], mu: [1e-7, 1e4], cp: [1, 1e6], k: [1e-4, 1e4], pv: [0, 1e4] };

  const inRange = (v, [lo, hi]) => typeof v === 'number' && v >= lo && v <= hi;
  function numOk(k, v) {
    if (v === 0) return !NOT_ZERO.includes(k);
    return inRange(v, RANGE[k] || [1e-15, 1e12]);
  }
  function curveOk(v, kind) {
    if (typeof v !== 'string' || v.length > 5000) return false;
    try { return (parseCurve(v, kind) || []).every(([p, S]) => p <= 1e7 && S <= 1e7); } catch (_) { return false; }
  }
  function paramOk(p, v) {
    switch (p.type) {
      case 'bool': return typeof v === 'boolean';
      case 'enum': return own(p.opts, v) || (!!p.optsL && own(p.optsL, v));
      case 'curve': return curveOk(v, p.curve);
      case 'bends': return typeof v === 'string' && v.length <= 1000 && !!parseBends(v);
      case 'optnum': return v === null || numOk(p.k, v);
      default: return numOk(p.k, v);
    }
  }
  const known = t => own(TYPES, t) || LEGACY_T.includes(t);

  // the known parameters of a part in the present format; bad(label) is called for each one that is replaced
  function cleanParams(src, bad) {
    const e = migrateEl(Object.assign({}, src)), T = TYPES[e.t];
    if (T.migrate) T.migrate(e);
    const out = { t: e.t };
    for (const p of T.params) {
      if (!own(e, p.k) || e[p.k] === undefined) continue;
      let v = e[p.k];
      if (p.type === 'bool' && (v === 0 || v === 1)) v = !!v;
      if (paramOk(p, v)) out[p.k] = v;
      else { out[p.k] = p.def; bad(p.label); }
    }
    return out;
  }

  function cleanElements(els, fixed) {
    if (els.length > MAX_PARTS) throw new Error(`the circuit has ${els.length} parts, at most ${MAX_PARTS} can be opened`);
    const ids = new Set(), out = [];
    let top = 0;
    for (const src of els) {
      if (!isObj(src) || !known(src.t)) { fixed.push('unknown part left out'); continue; }
      if (!['x1', 'y1', 'x2', 'y2'].every(k => inRange(src[k], [-MAX_POS, MAX_POS]))) { fixed.push(`${TYPES[src.t] ? TYPES[src.t].name : 'part'} without a valid position left out`); continue; }
      const name = text(src.name, 200), bad = [];
      const e = cleanParams(src, l => bad.push(l));
      for (const k of ['x1', 'y1', 'x2', 'y2']) e[k] = src[k];
      if (name) e.name = name;
      if (text(src.part, 300)) e.part = text(src.part, 300);
      if (Number.isInteger(src.id) && src.id > 0 && src.id <= MAX_ID && !ids.has(src.id)) { e.id = src.id; ids.add(e.id); top = Math.max(top, e.id); }
      for (const l of bad) fixed.push(`${name || TYPES[e.t].name}: ${l}`);
      out.push(e);
    }
    for (const e of out) if (!e.id) { e.id = ++top; ids.add(e.id); }
    return { els: out, ids };
  }

  function cleanCycle(c, ids, fixed) {
    if (!isObj(c) || !Array.isArray(c.steps)) return { steps: [] };
    if (c.steps.length > MAX_STEPS) fixed.push(`cycle shortened to ${MAX_STEPS} steps`);
    const id = v => (ids.has(v) ? v : null);
    return { steps: c.steps.slice(0, MAX_STEPS).filter(isObj).map((s, i) => {
      const bad = () => fixed.push(`Cycle step ${i + 1}`), u = isObj(s.until) ? s.until : { kind: 'time', s: 0 };
      const num = (v, lo, hi, def) => { if (inRange(v, [lo, hi])) return v; if (v != null) bad(); return def; };
      const st = { name: text(s.name, 200) || '' };
      if (s.max != null) st.max = num(s.max, 1e-3, 1e9, 600);
      st.set = (Array.isArray(s.set) ? s.set : []).filter(a => isObj(a) && id(a.id) != null).map(a => ({ id: a.id, on: !!a.on }));
      if (u.kind === 'value') {
        st.until = { kind: 'value', id: id(u.id), op: u.op === '>' ? '>' : '<', v: num(u.v, -1e9, 1e12, 0) };
        if (UNITS.includes(u.unit)) st.until.unit = u.unit;
      } else st.until = { kind: 'time', s: num(u.s, 0, 1e9, 0) };
      return st;
    }) };
  }

  /* o: parsed file of any version, or a plain list of parts. Returns {doc, fixed}: a new object with only checked
   * content, and a text for everything that was replaced or left out. Throws if o holds no circuit. */
  function cleanCircuit(o) {
    const src = Array.isArray(o) ? { elements: o } : o;
    if (!isObj(src) || !Array.isArray(src.elements)) throw new Error('no circuit found');
    const fixed = [], doc = {}, { els, ids } = cleanElements(src.elements, fixed);
    // the substance of old files follows from the old part types, so it is worked out before they are converted
    const head = {};
    if (own(SUBSTANCES, src.sub)) head.sub = src.sub; else if (src.sub != null) fixed.push('Substance');
    for (const k of ['sel', 'domain', 'gas', 'gasKey', 'fluid', 'fluidKey']) if (typeof src[k] === 'string' && /^\w{1,20}$/.test(src[k]) && !(src[k] in Object.prototype)) head[k] = src[k];
    if (src.Tamb != null) { if (inRange(src.Tamb, TEMP)) doc.Tamb = src.Tamb; else fixed.push('Temperature of circuit and surroundings'); }
    const oldLiquid = src.elements.some(e => isObj(e) && LEGACY_T.includes(e.t));
    if (!head.sub && !head.domain && oldLiquid) head.domain = 'liquid';
    Object.assign(doc, head, { elements: els });
    if (isObj(src.custom)) {
      const c = {};
      for (const k in CUSTOM_RANGE) if (own(src.custom, k)) { if (inRange(src.custom[k], CUSTOM_RANGE[k])) c[k] = src.custom[k]; else fixed.push(`Own liquid: ${k}`); }
      doc.custom = c;
    }
    doc.cycle = cleanCycle(src.cycle, ids, fixed);
    doc.notes = text(src.notes, 20000) || '';
    if (text(src.project, 200)) doc.project = text(src.project, 200);
    if (Array.isArray(src.traces)) doc.traces = [...new Set(src.traces)].filter(x => ids.has(x));
    return { doc, fixed };
  }

  // parts of an exported parts list: [{id, t, name, note, p}]
  function cleanParts(list) {
    if (!Array.isArray(list)) throw new Error('no parts list found');
    const out = [], fixed = [];
    for (const q of list) {
      if (!isObj(q) || !known(q.t) || !isObj(q.p) || !text(q.name, 300)) continue;
      const { t, ...p } = cleanParams(Object.assign({}, q.p, { t: q.t }), l => fixed.push(`${text(q.name, 300)}: ${l}`));
      if (text(q.p.name, 200)) p.name = text(q.p.name, 200);
      const part = { t, name: text(q.name, 300), p };
      for (const k of ['id', 'note', 'cat']) if (text(q[k], 1000)) part[k] = text(q[k], 1000);
      out.push(part);
    }
    return { parts: out, fixed };
  }

  Object.assign(G.VAC, { cleanCircuit, cleanParts });
})(typeof window !== 'undefined' ? window : globalThis);
