// Calculated evaporation and condensation: published states and refrigeration cycles, energy and mass balances.
// Run: node test/refrigeration.test.js
for (const f of ['substance-data', 'core', 'examples']) require('../js/' + f + '.js');
const V = globalThis.VAC, { Sim } = V;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b, tol) => Math.abs(a / b - 1) <= tol;
const pc = (a, b) => ((a / b - 1) * 100).toFixed(1) + ' %';
const E = (t, x1, x2, p) => Object.assign({ t, x1, y1: 0, x2, y2: V.TYPES[t].n === 1 ? 1 : 0 }, p);
const make = (sub, els, T) => { const s = new Sim(sub, 'auto'); if (T != null) s.Tamb = T; s.elements = els; s.reset(); return s; };
const get = (s, t) => s.elements.find(e => e.t === t);
const run = (s, plan) => { for (const [t, dt] of plan) while (s.t < t - 1e-9) s.step(dt); return s; };
const finite = s => s.net.nodes.every(n => isFinite(n.p) && isFinite(n.T) && isFinite(n.h));

// 1. Property tables ------------------------------------------------------------------------------------
{
  // CoolProp 8.1.0, points between those of the tables: p bar, T °C, h kJ/kg, density kg/m³, s kJ/(kg K)
  const REF = [['water', 1, 20, 84.0061, 998.207, 0.296463], ['water', 50, 200, 853.678, 867.26, 2.3251], ['water', 1, 150, 2776.6, 0.516355, 7.61475], ['water', 10, 300, 3051.63, 3.87615, 7.12462],
    ['R134a', 1.4, -10, 394.502, 6.84668, 1.76798], ['R134a', 8, 50, 434.84, 35.0302, 1.77583], ['R134a', 8, 26, 235.975, 1203.62, 1.12433], ['CO2', 20, 20, 481.323, 40.7727, 2.10946], ['propane', 2, 10, 602.255, 3.89575, 2.62289]];
  for (const [k, p, T, h, r, s] of REF) {
    const hc = V.hPT(k, p, T), a = V.statePh(k, p, hc), sc = V.entropyPh(k, p, hc);
    ok(Math.abs(hc - h) < 0.1 && near(a.rho, r, 0.001) && Math.abs(sc - s) < 0.006, `${k} at ${p} bar, ${T} °C: h ${hc.toFixed(1)} (${h.toFixed(1)}), density ${a.rho.toPrecision(5)} (${r}), s ${sc.toFixed(4)} (${s.toFixed(4)})`);
  }
  const a = V.statePh('water', 1.01325, 1500); // steam table: hf 419.1, hfg 2256.5 at 100 °C
  ok(Math.abs(a.x - (1500 - 419.1) / 2256.5) < 0.001 && Math.abs(a.T - 100) < 0.05, `water with 1500 kJ/kg at 1 atm: ${a.T.toFixed(2)} °C, ${(a.x * 100).toFixed(1)} % vapour`);
}

// 2. Published refrigeration cycles ------------------------------------------------------------------------
// The circuits are built from the parts; the temperatures of air / water are set so that the published pressures result.
function cycle(o) {
  const s = make('R134a', [E('compressor', 0, 1, { disp: o.m * o.v1 / 25 * 1e6, rpm: 1500, c: 0, eta: o.eta }), E('condenser', 1, 2, { UA: o.UAc, Tm: o.Tc, dmm: 25, lm: 3 }), E('receiver', 2, 2, { V: 1.5, fill: 1500 }),
    o.sub ? E('condenser', 2, 3, { UA: o.sub[0], Tm: o.sub[1], dmm: 15, lm: 5 }) : E('pipe', 2, 3, { dmm: 20, lm: 1, ends: false }),
    E('txv', 3, 4, { dia: 5, sh: o.sh - 0.5, band: 1 }), E('evaporator', 4, 0, { UA: o.UAe, med: 'fixed', Tm: o.Te, dmm: 40, lm: 3 })]);
  run(s, [[30, 0.5], [300, 2], [3000, 20]]);
  const c = get(s, 'compressor'), Q = get(s, 'evaporator')._r.q, W = c._r.w;
  return { s, p1: s._st[0].p, p2: s._st[1].p, T1: s._st[0].T, T2: c._r.Tout, T3: get(s, 'txv')._r.Tin, m: c._m, Q, W, cop: Q / W, x4: s._st[get(s, 'txv')._n[1]].x };
}
{
  const a = cycle({ m: 0.05, v1: 0.14, eta: 100, UAe: 4000, Te: -17, sh: 1, UAc: 4000, Tc: 29.1 });
  ok(near(a.p1, 1.4, 0.01) && near(a.p2, 8, 0.01) && near(a.Q, 7.18, 0.015) && near(a.W, 1.81, 0.015) && near(a.cop, 3.97, 0.015),
    `Çengel & Boles, ideal cycle (example 11-1, R134a 0.14/0.8 MPa, 0.05 kg/s): cooling ${a.Q.toFixed(2)} kW (7.18), power ${a.W.toFixed(2)} kW (1.81), COP ${a.cop.toFixed(2)} (3.97)`);
  const b = cycle({ m: 0.05, v1: 0.14605, eta: 93.9, UAe: 1200, Te: -10.35, sh: 8.6, UAc: 2500, Tc: 27.8, sub: [3000, 26] });
  ok(near(b.p1, 1.4, 0.015) && near(b.p2, 8, 0.01) && Math.abs(b.T1 + 10) < 0.6 && Math.abs(b.T3 - 26) < 0.2 && Math.abs(b.T2 - 50) < 1 && near(b.Q, 7.93, 0.015) && near(b.W, 2.02, 0.015) && near(b.cop, 3.93, 0.015),
    `Çengel & Boles, actual cycle (example 11-2, −10 °C / 50 °C / 26 °C, efficiency 93.9 %): cooling ${b.Q.toFixed(2)} kW (7.93), power ${b.W.toFixed(2)} kW (2.02), COP ${b.cop.toFixed(2)} (3.93), discharge ${b.T2.toFixed(1)} °C (50)`);
  const c = cycle({ m: 0.1, v1: 0.1436, eta: 100, UAe: 2000, Te: -11.25, sh: 5.2, UAc: 4000, Tc: 31.1 });
  ok(near(c.p1, 1.4, 0.015) && near(c.p2, 9, 0.01) && near(c.Q, 14.2, 0.02) && near(c.W, 3.89, 0.03) && near(c.cop, 3.64, 0.02) && Math.abs(c.x4 - 0.351) < 0.005,
    `Purdue ME 200 (R134a 1.4/9 bar, 6 kg/min): cooling ${c.Q.toFixed(1)} kW (14.2), power ${c.W.toFixed(2)} kW (3.89), COP ${c.cop.toFixed(2)} (3.64), vapour behind the valve ${(c.x4 * 100).toFixed(1)} % (35.1)`);
  for (const [n, r] of [['11-1', a], ['11-2', b]]) {
    const out = r.s.elements.filter(e => e.t === 'condenser').reduce((q, e) => q - e._r.q, 0);
    ok(near(out, r.Q + r.W, 0.002) && near(V.phase.charge(r.s), 1.5, 1e-6), `${n}: heat given off ${out.toFixed(3)} kW = cooling + power ${(r.Q + r.W).toFixed(3)} kW; the filling stays ${(V.phase.charge(r.s) * 1000).toFixed(3)} g`);
  }
}

// 3. Boiling, flashing, condensing in open circuits ----------------------------------------------------------
{
  const ex = id => { const x = globalThis.VAC_EXAMPLES.find(e => e.id === id); return V.simOf({ sub: x.sub, elements: x.els, Tamb: x.Tamb }); };
  const b = ex('boiling');
  ok(b.domain === 'liquid' && !b.two, 'heated water starts as a plain liquid');
  run(b, [[60, 0.1], [300, 2]]);
  const h = get(b, 'lpart'), m = h._m, x = (3000 / (m * 1000) - (504.7 - 251.2)) / 2201.6; // steam table: hf 120.2 °C, hf 60 °C, hfg
  const o = b._st[h._n[1]];
  ok(b.two && Math.abs(o.T - 120.2) < 0.1 && Math.abs(o.x - x) < 0.002, `3 kW into ${(m * 1000).toFixed(2)} g/s water of 60 °C at 2 bar: ${o.T.toFixed(1)} °C (120.2) and ${(o.x * 100).toFixed(1)} % vapour (energy balance with the steam table ${(x * 100).toFixed(1)} %)`);
  b.reset(); ok(!b.two, 'Reset starts again as a liquid');
  const f = run(ex('flash'), [[60, 0.5]]), v = get(f, 'cvalve'), q = f._st[v._n[1]];
  ok(Math.abs(q.T - 0.7) < 0.3 && Math.abs(q.x - (241.72 - 200.90) / 198.09) < 0.005, `R134a throttled from 30 °C, 10 bar to 3 bar: ${q.T.toFixed(1)} °C (0.7) and ${(q.x * 100).toFixed(1)} % vapour (${((241.72 - 200.90) / 198.09 * 100).toFixed(1)} % from the tables)`);
  const c = run(make('water', [E('source', 0, 0, { p: 2000, T: 130 }), E('condenser', 0, 1, { UA: 50, Tm: 20, dmm: 10, lm: 3 }), E('cvalve', 1, 2, { spec: 'kv', Kv: 0.05, sw: false }), E('source', 2, 2, { p: 1100, T: 20 })]), [[60, 0.5]]);
  const k = get(c, 'condenser');
  ok(Math.abs(k._r.Tout - 120) < 1 && near(-k._r.q, 0.05 * 100, 0.01), `steam condenses at ${k._r.Tout.toFixed(1)} °C against 20 °C water: ${(-k._r.q).toFixed(2)} kW = U·A·ΔT ${(0.05 * 100).toFixed(2)} kW`);
  const n = run(make('N2', [E('source', 0, 0, { p: 2000, T: -196 }), E('pipe', 0, 1, { dmm: 4, lm: 1, ends: false }), E('lpart', 1, 2, { P: 200, m: 1, T0: 20, dch: 4 }), E('pipe', 2, 3, { dmm: 8, lm: 1, ends: false }), E('source', 3, 3, { p: 1013, T: 20 })]), [[30, 0.2], [600, 5]]);
  ok(n.two && get(n, 'lpart').T < -185 && finite(n), `liquid nitrogen cools a part with 200 W from 20 °C to ${get(n, 'lpart').T.toFixed(0)} °C`);
  // subcooled liquid: same flow as the liquid model
  const liq = sel => { const s = new Sim('water', sel); s.elements = [E('source', 0, 0, { p: 3013 }), E('pipe', 0, 1, { dmm: 8, lm: 2, ends: false }), E('cvalve', 1, 2, { spec: 'kv', Kv: 0.8 }), E('source', 2, 2, { p: 1013 })]; s.reset(); return s; };
  const l1 = run(liq('auto'), [[5, 0.1]]), l2 = liq('auto'); l2.boiled = true; l2.rebuild(false); run(l2, [[5, 0.1]]);
  ok(l2.two && near(l2.elements[1]._Q, l1.elements[1]._Q, 0.003), `cold water: ${(l2.elements[1]._Q * 60).toFixed(3)} l/min with and ${(l1.elements[1]._Q * 60).toFixed(3)} l/min without the change of state in the calculation`);
}

// 4. Refrigerator ---------------------------------------------------------------------------------------------
{
  const x = globalThis.VAC_EXAMPLES.find(e => e.id === 'fridge');
  const s = run(V.simOf({ sub: x.sub, elements: x.els, Tamb: x.Tamb }), [[60, 1], [3600, 10], [100000, 200]]);
  const e = get(s, 'evaporator'), c = get(s, 'compressor'), k = get(s, 'condenser');
  ok(near(e._r.q * 1000, 1.5 * (25 - e.T), 0.01), `refrigerator, steady state: ${e.T.toFixed(1)} °C, cooling ${(e._r.q * 1000).toFixed(1)} W = heat gain through the insulation ${(1.5 * (25 - e.T)).toFixed(1)} W`);
  ok(near(-k._r.q, e._r.q + c._r.w, 0.005) && near(V.phase.charge(s), 0.12, 1e-5), `heat given off ${(-k._r.q * 1000).toFixed(1)} W = cooling + compressor ${((e._r.q + c._r.w) * 1000).toFixed(1)} W; the filling stays 120 g`);
  const carnot = (s._st[e._n[0]].T + 273.15) / (s._st[k._n[1]].T - s._st[e._n[0]].T);
  ok(e._r.q / c._r.w < 0.55 * carnot && e._r.q / c._r.w > 0.3 * carnot, `COP ${(e._r.q / c._r.w).toFixed(2)} is ${(e._r.q / c._r.w / carnot * 100).toFixed(0)} % of the Carnot value (compressor efficiency 55 %)`);
  const fine = run(V.simOf({ sub: x.sub, elements: x.els, Tamb: x.Tamb }), [[600, 0.5]]), coarse = run(V.simOf({ sub: x.sub, elements: x.els, Tamb: x.Tamb }), [[600, 10]]);
  ok(Math.abs(get(fine, 'evaporator').T - get(coarse, 'evaporator').T) < 0.4, `time steps of 0.5 s and 10 s agree after 10 min: ${get(fine, 'evaporator').T.toFixed(2)} and ${get(coarse, 'evaporator').T.toFixed(2)} °C`);
  let id = 1; const els = JSON.parse(JSON.stringify(x.els)); els.forEach(q => { q.id = id++; });
  const r = V.runCycle({ sub: x.sub, Tamb: x.Tamb, elements: els, cycle: V.cycleFromNames(x.cycle, els) }, { dt: 5 });
  ok(!r.failed && r.res.length === 3 && r.res[2].dur < r.res[0].dur, `thermostat cycle: cooling to 5 °C ${(r.res[0].dur / 60).toFixed(1)} min, pause ${(r.res[1].dur / 60).toFixed(1)} min, cooling again ${(r.res[2].dur / 60).toFixed(1)} min`);
  const st = V.steadyState({ sub: x.sub, Tamb: x.Tamb, elements: els });
  ok(st.settled && Math.abs(get(st.sim, 'evaporator').T - e.T) < 0.3, `steady-state function finds ${get(st.sim, 'evaporator').T.toFixed(1)} °C`);
}

// 5. Hard cases: nothing breaks, mass is kept ------------------------------------------------------------------
const fridge = (sub, o, T) => make(sub, [E('compressor', 0, 1, { disp: o.d || 5 }), E('condenser', 1, 2, {}), E('receiver', 2, 2, { fill: o.fill }), E('pipe', 2, 3, { dmm: 4, lm: 2, ends: false }),
  o.cap ? E('pipe', 3, 4, { dmm: 0.7, lm: 2 }) : E('txv', 3, 4, {}), E('evaporator', 4, 0, {})], T);
for (const [name, sub, o, T] of [['propane', 'propane', { fill: 60 }], ['CO₂ below its critical point', 'CO2', { fill: 200, d: 0.8 }, 10], ['capillary tube', 'R134a', { fill: 150, cap: true }], ['too little filling', 'R134a', { fill: 15 }], ['too much filling', 'R134a', { fill: 700 }]]) {
  const s = run(fridge(sub, o, T == null ? 25 : T), [[30, 0.5], [300, 5]]), e = get(s, 'evaporator'), M0 = V.phase.charge(fridge(sub, o, T == null ? 25 : T));
  ok(finite(s) && near(V.phase.charge(s), M0, 1e-5) && e.T < s.Tamb, `${name}: compartment ${e.T.toFixed(1)} °C after 5 min, ${(V.phase.charge(s) * 1000).toFixed(2)} g kept` + (get(s, 'compressor').warn ? ` (${get(s, 'compressor').warn})` : ''));
}
{
  const s = run(fridge('R134a', { fill: 150 }, 25), [[120, 1]]), c = get(s, 'compressor');
  c.on = false; s.rebuild(true); run(s, [[1500, 5]]);
  const st = s._st; ok(c._m === 0 && finite(s) && near(V.phase.charge(s), 0.15, 1e-5), `compressor off for 23 min: no flow through it, high side ${st[1].T.toFixed(1)} °C (surroundings 25)`);
  c.on = true; s.rebuild(true); run(s, [[1800, 5]]);
  ok(c._m > 0 && s._st[1].p > 1.5 * s._st[0].p, `it starts again: ${s._st[0].p.toFixed(1)} → ${s._st[1].p.toFixed(1)} bar`);
  const V0 = get(s, 'receiver'); V0.fill = 200; s.rebuild(true);
  ok(near(V.phase.charge(s), 0.2, 1e-5), 'a changed filling is taken over at once');
}
{
  const s = make('air', [E('compressor', 0, 1, {})]);
  ok(/needs a substance that can evaporate/.test(s.elements[0]._off), 'air: refrigeration parts are left out and the reason is given');
  s.sub = 'R134a'; s.rebuild(true); ok(!s.elements[0]._off && s.two, 'they work again with R134a');
  s.sub = 'propane'; s.rebuild(true); ok(s.two && finite(s), 'changing the refrigerant starts the circuit again');
}

// circuits as they look while being drawn: closed compressor outlet, nothing connected, above the critical temperature
{
  const s = run(make('R134a', [E('compressor', 0, 1, {}), E('receiver', 0, 0, {})], 20), [[60, 0.1]]), c = get(s, 'compressor');
  ok(finite(s) && !s._groups.some(g => g.stuck) && s._st[1].p < 0.96 * 38.6 && /high-pressure limit/.test(c.warn), `compressor with a closed outlet stops at ${s._st[1].p.toFixed(1)} bar and says why`);
  const n = run(make('N2', [E('receiver', 0, 0, {}), E('pipe', 0, 1, { dmm: 4, lm: 1 })], 20), [[1, 0.1]]);
  ok(n._st[0].phase === 'gas' && Math.abs(n._st[0].T - 20) < 0.1, `nitrogen filled at 20 °C is a gas, not ${n._st[0].T.toFixed(0) === '20' ? 'a liquid' : n._st[0].T}`);
  // meaningless circuit: every step stays short because the work is limited
  const w = make('CO2', [E('lpart', 0, 1, {}), E('lpart', 1, 2, {}), E('lpart', 2, 0, {}), E('compressor', 0, 1, {}), E('compressor', 1, 2, {}), E('compressor', 2, 0, {}), E('txv', 1, 3, {}), E('evaporator', 3, 0, {}), E('source', 3, 3, { p: 20, T: -20 })]);
  let most = 0; for (let i = 0; i < 40; i++) { const a = V.phCount.n; w.step(0.1); most = Math.max(most, V.phCount.n - a); }
  ok(finite(w) && most < 5.5e5, `senseless circuit: finite, at most ${Math.round(most / 1000)} thousand looked-up states per step`);
}

console.log(fails ? `\n${fails} FAILED` : '\nall refrigeration checks passed');
process.exit(fails ? 1 : 0);
