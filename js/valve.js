/* Valve / fitting is one building block for the user: a flow resistance that can be switched or not, described by its
 * bore or by a datasheet value. Files and links keep two part types: valve (bore and body) and cvalve (all other data).
 * The functions here change a part between them.
 */
(function (G) {
  'use strict';
  const { TYPES, GASES, isoQ, kvQ, liqKv, opening } = G.VAC;
  const AIR = GASES.air, r3 = x => +x.toPrecision(3);
  const isValve = e => e.t === 'valve' || e.t === 'cvalve';

  // turns a part into another type; id, position, label and part name stay
  function retype(e, t, params) {
    const keep = TYPES[t].params.map(p => p.k);
    for (const p of TYPES[e.t].params) if (!keep.includes(p.k)) delete e[p.k];
    for (const k of Object.keys(e)) if (k[0] === '_') delete e[k]; // caches of the old type
    e.t = t;
    for (const p of TYPES[t].params) e[p.k] = p.def;
    return Object.assign(e, params);
  }
  // flow into vacuum from 1 bar (gas) or Kv (liquid) as a measure of size; both grow with the square of the bore
  const size = (e, liq) => (liq ? liqKv(e.t === 'valve' ? { spec: 'K', d: e.dmm, K: Math.max(e.K + (e.angle ? 1.5 : 0), 0.05) } : e)
    : e.t === 'valve' ? TYPES.valve.flow(Object.assign({}, e, { open: true }), 1000, 0, { gas: AIR }) : TYPES.cvalve.viscous(e, 1000, 0, AIR));

  // first values for "Pressure drop at a flow": what the part lets pass at present
  function dropPoint(e, Kv, liq) {
    if (e.dpn != null && e.qdp != null) return;
    const u = G.VAC.pressUnit(), low = !liq && u !== 'bar(g)';
    e.pdp = low ? 1013 : 7013; e.dpn = u === 'Pa(g)' && !liq ? 0.5 : low ? 50 : 200;
    e.qdp = +(liq ? Kv * Math.sqrt(e.dpn / 1000) / 0.06 : kvQ(Kv, e.pdp, e.pdp - e.dpn, AIR) * 60 / 1013).toPrecision(2);
  }

  /* Chooses the flow data of a valve or fitting. 'bore' makes it a part of type valve. When the type changes, the
   * new values pass about the same flow as the old ones, as a start until the real value is entered. */
  function setFlowData(e, spec, liq) {
    if ((e.t === 'valve') === (spec === 'bore')) { if (e.t === 'cvalve') { const q = size(e, liq); e.spec = spec; if (spec === 'dp') dropPoint(e, liq ? q : q / kvQ(1, 1000, 0, AIR), liq); } return e; }
    if (spec !== 'bore') {
      const q = size(e, liq), Kv = liq ? q : q / kvQ(1, 1000, 0, AIR);
      const v = retype(e, 'cvalve', { spec, open: e.open, d: e.dmm, deq: e.dmm, K: e.K + (e.angle ? 1.5 : 0),
        Kv: r3(Kv), Cv: r3(Kv / 0.865), C: r3(Kv * kvQ(1, 1000, 0, AIR) / isoQ(1, 0.3, 1000, 0, AIR)) });
      if (spec === 'dp') dropPoint(v, Kv, liq);
      return v;
    }
    let d = e.spec === 'K' ? e.d : e.spec === 'dia' ? e.deq : 0, K = e.spec === 'K' ? e.K : 0.5;
    if (!d) {
      const q = size(e, liq);
      d = 10;
      for (let i = 0; i < 6; i++) d *= Math.sqrt(q / size({ t: 'valve', dmm: d, lmm: 2 * d, K }, liq));
    }
    d = Math.max(r3(d * Math.sqrt(opening(e))), 1e-3);
    return retype(e, 'valve', { open: e.open, dmm: d, lmm: 2 * d, K });
  }
  // a part that cannot be switched is always open
  function setSwitchable(e, on, liq) {
    if (e.t === 'valve') { if (on) return e; setFlowData(e, 'K', liq); }
    e.sw = on;
    if (!on) e.open = true;
    return e;
  }
  // takes over a part of the library, which may have the other type
  function applyPart(e, part) {
    if (e.t !== part.t) retype(e, part.t, {});
    return Object.assign(e, part.p, { part: part.name });
  }

  Object.assign(G.VAC, { isValve, setFlowData, setSwitchable, applyPart });
})(typeof window !== 'undefined' ? window : globalThis);
