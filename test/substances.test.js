// Substances: vapour pressure curves and the state the simulator derives, checked against published values.
// Run: node test/substances.test.js
// References: water – engineeringtoolbox.com “Saturated steam” table; R134a – TEGA vapour pressure table (Refprop);
// N2, O2 – NIST “Cryogenics” table 1 (normal boiling points); CO2 – CRC Handbook 44th ed.; propane – HEATiS table (checked against NIST WebBook).
for (const f of ['substance-data', 'core', 'examples']) require('../js/' + f + '.js');
const V = globalThis.VAC, { Sim, psat, tsat, stateAt } = V;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const E = (t, x1, x2, p) => Object.assign({ t, x1, y1: 0, x2, y2: t === 'source' || t === 'chamber' || t === 'gauge' ? 1 : 0 }, p);
const make = (sub, els, Tamb, sel) => { const s = new Sim(sub, sel); if (Tamb != null) s.Tamb = Tamb; s.elements = els; s.reset(); return s; };

// 1. Boiling points and vapour pressures -------------------------------------------------------------
const WATER = [[0.02, 17.51, 2460.19], [0.05, 32.90, 2423.82], [0.1, 45.83, 2392.94], [0.5, 81.35, 2305.42], [1, 99.63, 2257.92], [2, 120.23, 2201.59], [5, 151.85, 2107.42], [10, 179.88, 2013.56]];
for (const [p, T, r] of WATER) {
  const t = tsat('water', p), h = V.hvap('water', t);
  ok(Math.abs(t - T) < 0.05 && Math.abs(h / r - 1) < 0.002, `water boils at ${t.toFixed(2)} °C at ${p} bar abs (steam table ${T}), heat of evaporation ${h.toFixed(0)} kJ/kg (${r})`);
}
const PT = { R134a: [[-30, 0.844], [-20, 1.327], [-10, 2.006], [0, 2.928], [10, 4.146], [20, 5.717], [30, 7.702], [40, 10.17], [50, 13.18], [60, 16.82]],
  propane: [[-40, 1.11], [-20, 2.45], [0, 4.74], [20, 8.37], [40, 13.7], [60, 21.2]], CO2: [[9.44, 44.20], [19.44, 56.28], [30, 71.64]] };
for (const k in PT) {
  const tol = { R134a: 0.001, propane: 0.006, CO2: 0.01 }[k], dev = PT[k].map(([T, p]) => psat(k, T) / p - 1), mx = Math.max(...dev.map(Math.abs));
  ok(mx < tol, `${k}: vapour pressure at ${PT[k].length} temperatures within ${(mx * 100).toFixed(2)} % of the published table (tolerance ${tol * 100} %)`);
}
for (const [k, T] of [['N2', -195.8], ['O2', -183.0], ['H2', -252.9], ['He', -269.0]]) ok(Math.abs(tsat(k, 1.01325) - T) < 0.15, `${k}: normal boiling point ${tsat(k, 1.01325).toFixed(1)} °C (NIST ${T})`);

// 2. State from pressure and temperature --------------------------------------------------------------
for (const [k, p, T, want, why] of [['water', 1.013, 20, 'liquid', 'tap water'], ['water', 1.013, 99, 'liquid', 'just below boiling'], ['water', 1.013, 101, 'gas', 'steam'],
  ['water', 0.03, 20, 'liquid', 'above 23.4 mbar'], ['water', 0.02, 20, 'gas', 'water boils in vacuum'], ['water', 1.013, -5, 'solid', 'ice'], ['air', 7, 20, 'gas', 'compressed air'],
  ['N2', 1.013, 20, 'gas', 'nitrogen bottle'], ['N2', 1.013, -196, 'liquid', 'liquid nitrogen'], ['R134a', 10, 30, 'liquid', 'behind the condenser'], ['R134a', 2, 0, 'gas', 'evaporator outlet'],
  ['CO2', 57, 19, 'liquid', 'CO2 bottle'], ['CO2', 100, 35, 'gas', 'above the critical temperature'], ['eg30', 1, 20, 'liquid', 'glycol mixture']])
  ok(stateAt(k, p, T) === want, `${k} at ${p} bar abs, ${T} °C is ${stateAt(k, p, T)} (${why})`);

// 3. The whole circuit follows the state ----------------------------------------------------------------
const line = (p1, p2, T) => [E('source', 0, -1, { p: p1, T }), E('pipe', 0, 5, { dmm: 6, lm: 3, ends: false }), E('cvalve', 5, 9, { spec: 'kv', Kv: 0.5 }), E('source', 9, 10, { p: p2, T })];
{
  const a = make('air', line(3000, 1013)), w = make('water', line(3000, 1013, 20));
  for (let i = 0; i < 200; i++) { a.step(0.05); w.step(0.05); }
  ok(a.domain === 'gas' && w.domain === 'liquid', 'the same circuit is calculated as a gas with air and as a liquid with water');
  const Q = w.elements[1]._Q * 60, dp = V.tubeDp(Q / 6e4, 0.006, 3, 0, 1.5e-6, w.fluid) / 1e5 + w.fluid.rho / 1000 * (Q * 0.06 / 0.5) ** 2;
  ok(Math.abs(dp / 1.987 - 1) < 0.005, `water ${Q.toFixed(2)} l/min: tube + valve pressure drop adds up to ${dp.toFixed(3)} bar of 1.987 bar`);
  ok(a.elements[1]._Q * 60 / 1013 > 200, `air ${(a.elements[1]._Q * 60 / 1013).toFixed(0)} sl/min through the same parts`);
  a.sub = 'water'; a.rebuild(true); a.step(0.1);
  ok(a.domain === 'liquid' && Math.abs(a.nodeP(a.elements[0]) - 1.987) < 1e-9, 'changing the substance changes the state and the pressure scale (bar gauge)');
}
// boiling in vacuum: outlet pumped below / above the vapour pressure of 23.4 mbar at 20 °C
for (const [p, boils] of [[20, true], [27, false]]) {
  const s = make('water', line(1013, p, 20)); for (let i = 0; i < 50; i++) s.step(0.1);
  const v = s.elements[2];
  ok(s.two === boils && (!boils || (/boiling/.test(v._r.out) && /liquid/.test(v._r.inn))), `water at 20 °C drawn into ${p} mbar: ${boils ? 'boils at the outlet' : 'stays liquid'} (vapour pressure 23.4 mbar)`);
}
// heated water: evaporation starts exactly when the outlet passes the boiling point of the steam table
for (const [p, Tb] of [[2000, 120.23], [5000, 151.85]]) {
  const s = make('water', [E('source', 0, -1, { p: p + 5, T: 60 }), E('lpart', 0, 4, { P: 3000, m: 1, mat: 'cu', dch: 8, Lch: 2, K: 4, T0: 60 }), E('cvalve', 4, 8, { spec: 'kv', Kv: 0.2 }), E('source', 8, 9, { p, T: 60 })]);
  let hit = null, before = 0;
  for (let i = 0; i < 40000 && hit == null; i++) { before = s.nodeT(s.elements[2]); s.step(0.05); if (s.two) hit = s.nodeT(s.elements[2]); }
  ok(hit != null && before < Tb + 0.1 && Math.abs(hit - Tb) < 0.4, `heated water at ${p / 1000} bar abs: boiling starts when the outlet reaches ${hit && hit.toFixed(1)} °C (steam table ${Tb} °C)`);
}
// filling the empty lines at the start is not boiling, however short the first steps are
for (const dt of [1e-4, 2e-3, 0.02]) { const s = make('R134a', line(10000, 7800, 30)); for (let i = 0; i < 20; i++) s.step(dt); ok(!s.two, `R134a stays liquid at the start with steps of ${dt * 1000} ms`); }
// expansion valve: flashing starts where the pressure falls below 7.702 bar at 30 °C
for (const [p, flash] of [[7600, true], [7800, false]]) {
  const s = make('R134a', line(10000, p, 30)); for (let i = 0; i < 50; i++) s.step(0.1);
  ok(s.two === flash && (!flash || (/liquid/.test(s.elements[1]._r.out) && /boiling/.test(s.elements[2]._r.out))), `R134a 30 °C throttled from 10 to ${p / 1000} bar: ${flash ? 'evaporates behind the valve' : 'stays liquid'}`);
}
// condensation: steam at 150 °C and refrigerant vapour
for (const [k, T, p, cond] of [['water', 150, 4600, false], ['water', 150, 4900, true], ['R134a', 20, 5600, false], ['R134a', 20, 5800, true]]) {
  const s = make(k, [E('source', 0, -1, { p }), E('pipe', 0, 5, { dmm: 10, lm: 1 }), E('source', 5, 6, { p: 1013 })], T, 'gas');
  s.step(0.01);
  ok(/would condense/.test(s.elements[0].warn) === cond, `${k} vapour at ${T} °C and ${p / 1000} bar: ${cond ? 'would condense' : 'stays gaseous'}`);
}
// parts that do not fit the state are kept but not calculated
{
  const s = make('water', [E('chamber', 0, -1, { V: 10 }), E('pipe', 0, 5, {}), E('rotary', 5, 9, {}), E('source', 9, 10, {})]);
  s.step(1);
  ok(/works only with a gas/.test(s.elements[0]._off) && /works only with a gas/.test(s.elements[2]._off) && !s.elements[1]._off && s.elements[2]._Q === 0, 'chamber and vacuum pump are switched out with water and the reason is given');
  s.sub = 'air'; s.rebuild(true); s.step(1);
  ok(!s.elements[0]._off && s.elements[2]._Q > 0, 'they work again with air');
}
// gas temperature: choked and molecular volume flow ∝ √T, laminar conductance ∝ 1/viscosity
{
  const g = T => V.gasAt('N2', T), r = Math.sqrt(393.15 / 293.15), near = (a, b, t) => Math.abs(a / b - 1) < t;
  ok(near(V.isoQ(1, 0.3, 3000, 0, g(120)) / V.isoQ(1, 0.3, 3000, 0, g(20)), r, 1e-3) && near(V.kvQ(1, 3000, 0, g(120)) / V.kvQ(1, 3000, 0, g(20)), r, 1e-3), 'choked volume flow of nitrogen rises with √T (ISO 6358 and Kv)');
  ok(near(V.gasTube(1, 100, 0, 2e-6, 1e-6, g(120)).Q / V.gasTube(1, 100, 0, 2e-6, 1e-6, g(20)).Q, r, 1e-3), 'molecular conductance rises with √T');
  // published viscosity of nitrogen (NIST): 17.6 µPa·s at 20 °C, 21.8 µPa·s at 120 °C
  ok(near(g(120).mu, 21.8e-6, 0.02), `nitrogen viscosity at 120 °C ${(g(120).mu * 1e6).toFixed(1)} µPa·s`);
  ok(V.gasAt('N2', 20) === V.GASES.N2, 'at 20 °C the factors of Leybold Table 1.1 are used unchanged');
}

// 4. Files of the two-mode version --------------------------------------------------------------------
{
  const old = { v: 2, domain: 'liquid', fluid: 'water20', elements: [
    { id: 1, t: 'lsrc', x1: 0, y1: 0, x2: 0, y2: -1, p: 2.5, T: 18 }, { id: 2, t: 'lpipe', x1: 0, y1: 0, x2: 1, y2: 0, d: 8, L: 2, K: 1, eps: 0.0015 },
    { id: 3, t: 'lfit', x1: 1, y1: 0, x2: 2, y2: 0, spec: 'kv', Kv: 1.2 }, { id: 4, t: 'lvalve', x1: 2, y1: 0, x2: 3, y2: 0, Kv: 1.5, pos: 60, open: true },
    { id: 5, t: 'lgauge', x1: 1, y1: 0, x2: 1, y2: 1 }, { id: 6, t: 'lsrc', x1: 3, y1: 0, x2: 3, y2: 1, p: 0.5, T: 18 }] };
  const s = V.simOf(old); for (let i = 0; i < 50; i++) s.step(0.1);
  const Q = s.elements[1]._Q, fl = s.fluid, sum = V.tubeDp(Q / 1000, 0.008, 2, 1, 1.5e-6, fl) / 1e5 + fl.rho / 1000 * (Q * 3.6) ** 2 * (1 / 1.2 ** 2 + 1 / 0.9 ** 2);
  ok(s.sub === 'water' && s.domain === 'liquid' && Math.abs(sum - 2) < 0.01 && !s.elements.some(e => /^l/.test(e.t)), `old liquid circuit opens with shared parts, pressure drops add up to ${sum.toFixed(3)} of 2 bar`);
  ok(V.docSubstance({ domain: 'gas', gas: 'H2O', elements: [] }).sel === 'gas', 'old water vapour circuits stay gaseous');
  ok(V.docSubstance({ gasKey: 'He', elements: [] }).sub === 'He' && V.docSubstance({ domain: 'liquid', fluid: 'pg30', elements: [] }).sub === 'pg30', 'old gas and coolant choices are kept');
  ok(V.docSubstance(null, [E('lpipe', 0, 4, {})]).sub === 'water', 'a plain list of old liquid parts opens as water');
}
// 5. Liquids without tables: only a warning
{
  const s = make('eg30', [E('source', 0, -1, { p: 1013, T: 20 }), E('cvalve', 0, 4, { spec: 'kv', Kv: 0.2 }), E('source', 4, 5, { p: 15, T: 20 })]);
  s.step(0.1); ok(!s.two && /would boil here/.test(s.elements[1].warn), 'water–glycol below its vapour pressure: warning, no calculation');
}
console.log(fails ? `${fails} FAILED` : 'all substance checks passed');
process.exit(fails ? 1 : 0);
