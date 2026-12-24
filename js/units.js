/* Numbers typed by the user. */
(function (G) {
  'use strict';
  const { PATM } = G.VAC;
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
  G.VAC.parseField = parseField;
})(window);
