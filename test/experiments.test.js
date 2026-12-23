// Published measurements reproduced with the simulator; see docs/VALIDATION.md, "Experiments reproduced".
global.window = global;
for (const f of ['substance-data', 'core']) require('../js/' + f + '.js');
const V = globalThis.VAC, { Sim } = V;
let fail = 0;
const rel = (name, val, ref, tolPct) => {
  const dev = (val - ref) / ref * 100, ok = Math.abs(dev) <= tolPct;
  if (!ok) fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${val.toPrecision(4)} vs ${ref} (${dev >= 0 ? '+' : ''}${dev.toFixed(1)} %, tol ${tolPct} %)`);
};
const abs = (name, val, ref, tol) => {
  const ok = Math.abs(val - ref) <= tol;
  if (!ok) fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${val.toFixed(3)} vs ${ref} (tol ±${tol})`);
};
const is = (name, cond) => { if (!cond) fail++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`); };
const E = (id, t, x1, y1, x2, y2, p) => Object.assign({ id, t, x1, y1, x2, y2 }, p);

// 1 Fujimoto & Usami (1984), orifice into vacuum, air; reduced flow G = Q/(11.6·A·p₁), fit valid δ < 11
// (Sharipov & Seleznev, J. Phys. Chem. Ref. Data 27 (1998) eq. 4.14)
{
  const air = V.GASES.air, ctx = { gas: air, gasKey: 'air' }, dia = 1, A = Math.PI * (dia / 10) ** 2 / 4;
  const p1For = delta => { let lo = 1e-6, hi = 1e4; for (let i = 0; i < 80; i++) { const m = Math.sqrt(lo * hi); V.rarefaction(dia / 10, m, air) < delta ? lo = m : hi = m; } return lo; };
  for (const delta of [0.05, 0.2, 0.5, 1, 2, 5, 8, 11]) {
    const p1 = p1For(delta), Q = V.TYPES.orifice.flow({ t: 'orifice', dia, cd: 0.86 }, p1, p1 * 1e-6, ctx);
    rel(`Fujimoto–Usami orifice G at δ = ${delta}`, Q / (11.6 * A * p1), V.gFU(delta), 2.5);
  }
}

// 2 Leybold VARODRY pump-down of a 100 l chamber, DN40 + angle valve (Full Line Catalog 2022, Dry Pumps, p. 60).
//   Speed curves and times read from the catalogue figures; the catalogue gives ±10 %, pipe length not stated (1 m assumed).
{
  const SP = { // m³/h
    'VD 65': [56, 38, 38, 43, 54, 63, 69, 67, 63, 60, 50, 40, 31], 'VD 100': [82, 59, 58, 65, 78, 92, 104, 103, 96, 89, 68, 52, 38],
    'VD 160': [116, 100, 99, 114, 127, 138, 144, 143, 138, 128, 92, 64, 44], 'VD 200': [163, 154, 150, 155, 173, 182, 189, 176, 161, 144, 107, 68, 48] };
  const P = [1000, 500, 300, 100, 30, 10, 3, 1, 0.5, 0.3, 0.1, 0.05, 0.03];
  const MEAS = { 'VD 65': [21.3, 38.0, 51.6, 71.0], 'VD 100': [14.1, 25.9, 35.5, 50.0], 'VD 160': [8.3, 15.8, 22.4, 33], 'VD 200': [6.6, 12.6, 18.5, 29] };
  const NOM = { 'VD 65': 65, 'VD 100': 100, 'VD 160': 160, 'VD 200': 200 };
  const run = (pump) => {
    const sim = new Sim('air');
    sim.elements = [E(1, 'chamber', 0, 0, 0, -32, { V: 100, A: 0, p0: 1013 }),
      E(2, 'valve', 0, 0, 0, 32, { dmm: 40, lmm: 80, angle: true, open: true }), E(3, 'pipe', 0, 32, 0, 64, { dmm: 40, lm: 1 }),
      E(4, 'rotary', 0, 64, 32, 64, Object.assign({ pult: 1e-4, on: true }, pump)), E(5, 'source', 32, 64, 32, 96, { p: 1013 })];
    sim.reset();
    const ch = sim.elements[0], targets = [100, 10, 1, 0.1], hit = {};
    while (sim.t < 300 && Object.keys(hit).length < 4) { sim.step(0.005); const p = sim.nodeP(ch); for (const t of targets) if (!hit[t] && p <= t) hit[t] = sim.t; }
    return targets.map(t => hit[t] || Infinity);
  };
  for (const n of Object.keys(SP)) {
    const curve = P.map((p, i) => `${p}:${(SP[n][i] / 3.6).toFixed(2)}`).join(', ') + ', 0.01:0';
    const t = run({ S: NOM[n] / 3.6, curve }), tol = n === 'VD 200' ? 18 : 12; // VD 200: −11 … −15 %, see docs/VALIDATION.md
    ['100', '10', '1', '0.1'].forEach((p, i) => rel(`Leybold ${n} with speed curve, 100 l → ${p} mbar [s]`, t[i], MEAS[n][i], tol));
    if (n === 'VD 65') {
      const t0 = run({ S: NOM[n] / 3.6, curve: '' });
      is(`Leybold ${n} with constant nominal S is too optimistic: ${t0[3].toFixed(0)} s vs measured ${MEAS[n][3]} s to 0.1 mbar`, t0[3] < 0.85 * MEAS[n][3]);
    }
  }
}

// 3 Dutton & Coverdill, Int. J. Eng. Educ. 13 (1997): 29.1 l tank, converging nozzle Dt 1.63 mm (QN1.1), t_char = V/(A·c₀) = 40.5 s.
//   Filling from 0.028·p_s (Fig. 6b) and discharge from p_atm/0.093 (Fig. 4b); data read from the figures (±0.02);
//   the measurements follow the isothermal model, as the simulator assumes. Nozzle discharge coefficient 0.97.
{
  const tank = (p0, ps, tp) => {
    const sim = new Sim('air');
    sim.elements = [E(1, 'chamber', 0, 0, 0, -32, { V: 29.1, A: 0, p0 }), E(2, 'orifice', 0, 0, 0, 32, { dia: 1.63, cd: 0.97 }), E(3, 'source', 0, 32, 32, 32, { p: ps })];
    sim.reset();
    const out = []; let k = 0;
    while (k < tp.length) { sim.step(0.01); if (sim.t >= tp[k] * 40.5 - 1e-9) { out.push(sim.nodeP(sim.elements[0])); k++; } }
    return out;
  };
  const tch = 29.1e-3 / (Math.PI / 4 * 1.63e-3 ** 2 * Math.sqrt(1.4 * 287.05 * 295));
  rel('Dutton t_char = V/(A·c₀) [s]', tch, 40.5, 1);
  const fill = [[0.5, 0.33], [1.0, 0.57], [1.5, 0.845], [2.0, 0.99]], dis = [[1, 0.535], [2, 0.365], [3, 0.205], [4, 0.12]];
  const f = tank(0.028 * 1013, 1013, fill.map(x => x[0]));
  fill.forEach(([tp, P], i) => abs(`Dutton filling QN1.1 large tank, P⁺ at t⁺ = ${tp}`, f[i] / 1013, P, 0.05));
  const d = tank(1013 / 0.093, 1013, dis.map(x => x[0]));
  dis.forEach(([tp, P], i) => abs(`Dutton discharge QN1.1 large tank, P⁺ at t⁺ = ${tp}`, d[i] * 0.093 / 1013, P, 0.05));
}

// 4 Water in small tubes: Erdoğan, Taşkaya, Akbaba, Sci. Rep. 16 (2026) 21845, Tables 2 and 3 (⌀ 0.5–1 mm, 10–50 ml/min, ~23 °C).
//   Test-section length 20 cm (stated in the validation section); taps and inlet/outlet losses are not described,
//   so the straight-tube Δp is a lower bound: measured/simulated 0.95–1.45 (transitional point excluded).
{
  const fl = { rho: 997.5, mu: 0.93e-3 }, flows = [10, 20, 30, 40, 50];
  const DP = { 500: [0.196, 0.407, 0.669, 0.911, 1.257], 750: [0.038, 0.090, 0.148, 0.198, 0.255], 1000: [0.017, 0.033, 0.054, 0.066, 0.089] };
  const RE = { 500: [459, 922, 1390, 1868, 2353], 750: [295, 608, 931, 1234, 1551], 1000: [228, 466, 706, 936, 1177] };
  for (const dum of [500, 750, 1000]) flows.forEach((q, i) => {
    const D = dum * 1e-6, Q = q * 1e-6 / 60, Re = fl.rho * Q / (Math.PI / 4 * D * D) * D / fl.mu;
    if (i === 4) rel(`Erdoğan ⌀${dum} µm, ${q} ml/min Reynolds`, Re, RE[dum][i], 4);
    const dp = V.tubeDp(Q, D, 0.2, 0, 0, fl) / 1e5;
    if (Re > 2000) return; // transitional: simulator is conservative (Colebrook) – 1.66 vs 1.26 bar measured
    const r = DP[dum][i] / dp;
    is(`Erdoğan ⌀${dum} µm, ${q} ml/min: Δp measured ${DP[dum][i]} bar / straight tube ${dp.toFixed(3)} bar = ${r.toFixed(2)} (0.9 … 1.5)`, r >= 0.9 && r <= 1.5);
  });
}

console.log(fail ? `${fail} experiment comparison(s) out of tolerance` : 'all experiments reproduced within tolerance');
process.exit(fail ? 1 : 0);
