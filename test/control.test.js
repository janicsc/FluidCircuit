/* Check valve, pressure regulator, relief valve, radiator, closed cooling loops, warnings about open ends.
   Run: node test/control.test.js */
require('../js/substance-data.js'); require('../js/core.js');
const { Sim, TYPES, PATM, factor, steadyState } = globalThis.VAC;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
const near = (a, b, r) => Math.abs(a - b) <= r * Math.abs(b);
let id = 0;
const E = (t, a, b, p) => Object.assign({ t, id: ++id, x1: a, y1: 0, x2: b, y2: b === a ? 1 : 0 }, p);
const sim = (sub, els, steps = [], sel) => { const s = new Sim(sub, sel); s.elements = els; s.reset(); for (const [n, dt] of steps) for (let i = 0; i < n; i++) s.step(dt); return s; };
const get = (s, t) => s.elements.find(e => e.t === t);
const run = [[200, 0.05], [100, 1]];
const src = (at, p, T) => E('source', at, at, Object.assign({ p }, T == null ? {} : { T }));

// ---- Check valve
for (const [sub, unit] of [['air', 1], ['water', 1000]]) {
  const line = (p1, p2) => { const s = sim(sub, [src(0, p1), E('check', 0, 4, { pcr: 50 }), E('pipe', 4, 8, { dmm: 8, lm: 1 }), src(8, p2)], run, sub === 'water' ? 'liquid' : 'auto'); return s; };
  ok(get(line(3000, 2000), 'check')._Q > 0 && get(line(2000, 3000), 'check')._Q === 0, `${sub}: the check valve lets pass in one direction only`);
  ok(get(line(2040, 2000), 'check')._Q === 0, `${sub}: closed below the opening pressure`);
  // fully open it is a valve with its Kv
  const a = sim(sub, [src(0, 5000), E('check', 0, 4, { Kv: 1 }), src(4, 4000)], run, unit > 1 ? 'liquid' : 'auto'), b = sim(sub, [src(0, 5000), E('cvalve', 0, 4, { spec: 'kv', Kv: 1 }), src(4, 4000)], run, unit > 1 ? 'liquid' : 'auto');
  ok(near(get(a, 'check')._Q, get(b, 'cvalve')._Q, 1e-9), `${sub}: fully open it passes the flow of its Kv (${get(a, 'check')._Q.toPrecision(4)})`);
}
{ // a vessel behind a check valve keeps its pressure
  const s = sim('air', [E('chamber', 0, 0, { V: 5, p0: 1013 }), E('check', 0, 4, { pcr: 20 }), E('chamber', 4, 4, { V: 5, p0: 6000 })], run);
  ok(near(s.nodeP(s.elements[2]), 6000, 1e-6), 'a vessel behind a check valve keeps its pressure');
}
// ---- Pressure regulator
for (const sub of ['air', 'water']) {
  const at = Kv => { const s = sim(sub, [src(0, 9000), E('regulator', 0, 4, { pset: 4000, droop: 200, Kv: 3 }), E('gauge', 4, 4, { kind: 'mano' }), E('cvalve', 4, 8, { spec: 'kv', Kv }), src(8, PATM)], run); const p = s.nodeP(s.elements[2]); return sub === 'water' ? p * 1000 + PATM : p; };
  const [p0, p1, p2] = [at(1e-6), at(0.3), at(30)];
  ok(near(p0, 4000, 1e-3) && p1 < p0 && p1 > 3800 && p2 < 3800, `${sub}: outlet pressure ${p0.toFixed(0)} mbar without flow, ${p1.toFixed(0)} with a small consumer, ${p2.toFixed(0)} with one that is too large`);
}
{ const s = sim('air', [src(0, 3000), E('regulator', 0, 4, { pset: 4000 }), E('chamber', 4, 4, { V: 2, p0: 1013 })], run); ok(near(s.nodeP(s.elements[2]), 3000, 1e-3), 'supply below the set pressure: the regulator stays open'); }
{ // a pump behind a supply under pressure only slows the flow
  const warn = p => get(sim('water', [src(0, p), E('lpump', 0, 4, { H0: 10, Qmax: 20 }), E('pipe', 4, 8, { dmm: 10, lm: 1 }), src(8, PATM)], run), 'lpump').warn;
  ok(/slows the flow/.test(warn(5013)) && !/slows/.test(warn(PATM)), 'a centrifugal pump behind a supply of 4 bar(g) warns that it slows the flow, at an open tank it does not');
}
// ---- Relief valve
{
  const at = q => { const s = sim('water', [src(0, PATM), E('lpump', 0, 4, { kind: 'positive', Qset: q, prelief: 50 }), E('relief', 4, 8, { pset: 6013.25, Kv: 2 }), src(8, PATM)], run); return [s.nodeP(s.elements[1], 1), get(s, 'relief')._Q * 60]; };
  const [p, q] = at(10);
  ok(p > 5 && p < 5.5 && near(q, 10, 1e-3), `the relief valve holds a gear pump at ${p.toFixed(2)} bar (set 5) and takes its ${q.toFixed(1)} l/min`);
  const s = sim('air', [E('chamber', 0, 0, { V: 10, p0: 8000 }), E('relief', 0, 4, { pset: 6013 }), src(4, PATM)], [[400, 0.05], [200, 5]]);
  ok(near(s.nodeP(s.elements[0]), 6013, 5e-3), `a vessel at 8 bar abs vents down to the set pressure (${s.nodeP(s.elements[0]).toFixed(0)} mbar)`);
}
// ---- Radiator
{
  const s = sim('water', [src(0, 3013, 60), E('radiator', 0, 4, { UA: 200, Tm: 20 }), E('cvalve', 4, 8, { spec: 'kv', Kv: 0.3 }), src(8, PATM)], run), e = get(s, 'radiator'), f = s.fluid;
  const mc = e._Q * 1e-3 * f.rho * f.cp;
  ok(near(e._Tout, 20 + 40 * Math.exp(-200 / mc), 1e-9) && near(e._Qh, mc * (60 - e._Tout), 1e-9), `radiator: 60 °C in, ${e._Tout.toFixed(2)} °C out, ${e._Qh.toFixed(0)} W`);
}
const loop = (P, UA, extra = {}) => [src(0, 1500), E('lpump', 0, 4, { H0: 10, Qmax: 20 }), E('lpart', 4, 8, Object.assign({ P, m: 5, dch: 8, Lch: 1, hamb: 0 }, extra)), E('radiator', 8, 0, { UA, Tm: null, dmm: 10, lm: 4 })];
{
  const s = sim('eg30', loop(1500, 50)), r = steadyState({ sub: 'eg30', Tamb: 25, elements: loop(1500, 50) }), S = r.sim, e = S.elements[3], p = S.elements[2];
  ok(!s.elements.some(x => x._ends) && r.settled && near(e._Qh, 1500, 1e-3), `closed loop: the radiator gives off the heat load (${e._Qh.toFixed(1)} W)`);
  const NTU = 50 / (e._md * S.fluid.cp);
  ok(near(e._Tin - 25, 1500 / (e._md * S.fluid.cp) / (1 - Math.exp(-NTU)), 1e-3), `closed loop: liquid ${e._Tin.toFixed(1)} °C into the radiator, part ${p.T.toFixed(1)} °C, at 25 °C air`);
}
const VOL = Math.PI / 4 * (0.8 ** 2 * 10 + 1 ** 2 * 40) / 100; // l in the channel and the radiator
{ // energy balance and independence of the step: 1000 W for 300 s without cooling, and with it
  const T = n => {
    const s = sim('water', loop(1000, 1e-9)), [, , p, w] = s.elements, vol = e => Math.PI / 4 * (e.dch || e.dmm) ** 2 * (e.Lch || e.lm) / 1000;
    for (let i = 0; i < n; i++) s.step(300 / n);
    const heat = [p, w].reduce((a, e) => a + vol(e) * ((e === p ? p.T : s.nodeT(e, 1)) - 20), 0) * s.fluid.rho * s.fluid.cp / 1000;
    return [p.T, 5 * 900 * (p.T - 20) + heat];
  };
  const [[a, qa], [b, qb]] = [T(3), T(300)];
  ok(near(qa, 3e5, 0.01) && near(qb, 3e5, 0.01) && near(a, b, 5e-3) && b < 20 + 3e5 / 4500 - 10, `closed loop without cooling: ${(qb / 1000).toFixed(1)} of 300 kJ are in the part and the ${VOL.toFixed(2)} l of water, part ${a.toFixed(2)} °C with steps of 100 s, ${b.toFixed(2)} °C with 1 s`);
  const U = n => { const s = sim('water', loop(1000, 20)); for (let i = 0; i < n; i++) s.step(300 / n); return s.elements[2].T; };
  ok(near(U(5), U(600), 5e-3), `closed loop with a radiator: ${U(5).toFixed(2)} °C after 300 s in 5 steps, ${U(600).toFixed(2)} °C in 600`);
}
{
  const s = sim('water', loop(3000, 5), [[600, 1]]);
  ok(!s.two && s.elements[2].T > 110 && /would boil here/.test(s.elements[2].warn), `closed loop with too small a radiator: keeps heating up and says that it would boil (${s.elements[2].T.toFixed(0)} °C)`);
}
{ // a tank in the loop: it warms up with the liquid, P = (C + V·ρ·cp)·dT/dt once the differences have settled
  const l = V => { const e = loop(2000, 1e-9); e[0].Vt = V; return sim('water', e, [[600, 1]]); };
  const rate = V => { const s = l(V), T = s.nodeT(s.elements[0]); for (let i = 0; i < 60; i++) s.step(1); return [(s.nodeT(s.elements[0]) - T) / 60, s.fluid.rho * s.fluid.cp / 1000]; };
  const [[a, w], [b]] = [rate(10), rate(null)], C = 5 * 900 + (10 + VOL) * w;
  ok(near(a, 2000 / C, 5e-3) && b > 5 * a, `10 l in the tank: ${(a * 60).toFixed(2)} K/min (by hand ${(2000 / C * 60).toFixed(2)}), without them ${(b * 60).toFixed(1)}`);
  const st = V => { const e = loop(1500, 50); e[0].Vt = V; return steadyState({ sub: 'water', Tamb: 25, elements: e }); }, [x, y] = [st(500), st(null)];
  ok(x.settled && near(x.sim.elements[2].T, y.sim.elements[2].T, 1e-6), 'the liquid in the tank does not change the steady state');
}
{ const X = factor([Float64Array.of(0, 2, 1), Float64Array.of(1, 1, 0), Float64Array.of(4, 0, 1)]), x = X([7, 3, 7]); ok([1, 2, 3].every((v, i) => near(x[i], v, 1e-12)) && near(X([2, 1, 0])[1], 1, 1e-12), 'linear equations with several right-hand sides, with exchange of rows'); }
// ---- Open ends
const warn = (sub, els) => { const s = sim(sub, els, [[50, 1]]); return s.elements.map(e => e.warn || '').filter(Boolean).join(' | ') + (s.two ? ' two' : ''); };
ok(/^not connected at the outlet$/.test(warn('water', [E('lpump', 0, 4, {})])), 'a pump alone: not connected, no boiling');
ok(/^no tank or supply/.test(warn('water', [E('lpump', 0, 4, {}), E('pipe', 4, 0, { dmm: 8, lm: 2 })])), 'a closed loop without a tank says so, once');
ok(/outlet is not connected/.test(warn('air', [E('chamber', 0, 0, { V: 20 }), E('rotary', 0, 4, { S: 4 }), E('wire', 4, 6, {})])), 'backing pump with an open outlet');
ok(warn('air', [E('chamber', 0, 0, { V: 20 }), E('rotary', 0, 4, { S: 4 }), src(4, PATM)]) === '', 'backing pump with Atmosphere: no warning');
{
  const s = sim('air', [E('chamber', 0, 0, { V: 20 }), E('rotary', 0, 4, { S: 4 })], [[5, 1]]); s.elements.push(src(4, PATM)); s.rebuild(true);
  ok(!s.elements[1].warn, 'the warning goes away as soon as the outlet is connected');
}
// ---- Turbo pump above its limit
{
  const at = pb => { const s = sim('N2', [src(0, 1e-3), E('turbo', 0, 4, { S: 250, pcrit: 5, tup: 100, f: 1 }), src(4, pb)], [[600, 1]]); return s.elements[1]; };
  const a = at(4), b = at(7.5), c = at(12);
  ok(a.f === 1 && !a.warn && near(b.f, 0.5, 1e-6) && /fore-vacuum too high/.test(b.warn) && c.f === 0, 'turbo pump: normal up to its limit, slowed above it, stopped at twice the limit');
}
// ---- Hydraulic oil: laminar flow, Hagen–Poiseuille with 46 mm²/s · 860 kg/m³
{
  const s = sim('oil46', [src(0, 11013), E('pipe', 0, 4, { dmm: 10, lm: 10, ends: false }), src(4, PATM)], run), q = Math.PI * 0.01 ** 4 * 1e6 / (128 * 46e-6 * 860 * 10) * 1000;
  ok(near(s.elements[1]._Q, q, 2e-3), `hydraulic oil VG 46 at 40 °C: ${(s.elements[1]._Q * 60).toFixed(2)} l/min through 10 m of 10 mm at 10 bar (Hagen–Poiseuille ${(q * 60).toFixed(2)})`);
}
// ---- Units of gas pressures
{
  const { fmtP, setPressUnit, toPress, fromPress, PRESS_UNITS } = globalThis.VAC, at = (u, p) => { setPressUnit(u); const t = fmtP(p); setPressUnit('mbar'); return t; };
  ok([['mbar', 1013, '1013 mbar'], ['mbar', 2e-6, '2.0·10⁻⁶ mbar'], ['bar(g)', 7013, '6.00 bar(g)'], ['bar(g)', 1013, '0 bar(g)'], ['Pa', 1013, '101300 Pa'], ['Pa(g)', 1013.5, '50 Pa(g)'], ['Pa(g)', 1012.96, '-4.0 Pa(g)'], ['Pa', 1e-3, '0.10 Pa'], ['Torr', 1013, '760 Torr'], ['psi(g)', 1013 + 68.94757 * 90, '90.0 psi(g)']].every(([u, p, t]) => at(u, p) === t), 'pressures of gases in mbar, bar(g), Pa(g), Pa, Torr and psi(g)');
  ok(Object.keys(PRESS_UNITS).every(u => { setPressUnit(u); const r = near(fromPress(toPress(345.6)), 345.6, 1e-12); setPressUnit('mbar'); return r; }), 'and back');
}
{ // each warning brings its own advice, also if a part has several
  const s = sim('water', [src(0, 6013), E('pipe', 0, 8, { dmm: 10, lm: 1, dz: 3 }), src(8, PATM)], run), w = s.elements[1]._warns;
  ok(w.length === 2 && /shorter/.test(w[0].text) && /length along the pipe/.test(w[0].fix) && /velocity/.test(w[1].text) && /larger inner diameter/.test(w[1].fix), 'two warnings at one pipe, each with its advice');
  ok(s.elements[1].warn === w.map(x => x.text).join('; '), 'the text shown at the part is made of them');
}
console.log(fails ? `${fails} test(s) FAILED` : 'All tests passed'); process.exit(fails ? 1 : 0);
