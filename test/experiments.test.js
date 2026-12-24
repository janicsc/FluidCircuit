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

// 5 Smooth pipe, measured friction factors: McKeon et al., J. Fluid Mech. 511 (2004) 41 (Oregon and Princeton facilities, error 1–4 %).
//   Only Re above 3200: below, the flow in these very quiet facilities stays laminar longer than in real tubing (see docs/VALIDATION.md).
{
  const DATA = [[3264, 0.0426], [3980, 0.03995], [4835, 0.03797], [5959, 0.0361], [10900, 0.03088], [18990, 0.0267], [31310, 0.02364], [73970, 0.01929], [145600, 0.01666],
    [467800, 0.01365], [1024000, 0.01183], [2352000, 0.01028], [10310000, 0.00825], [35540000, 0.00708]];
  for (const [Re, f] of DATA) rel(`Smooth pipe, friction factor at Re ${Re}`, V.fricF(Re, 0), f, Re > 2e7 ? 5 : 3);
}

// 6 Heat transfer to water in smooth tubes: Meyer et al., Int. Commun. Heat Mass Transfer 105 (2019) 84, eq. 31 and 32, a fit to 1180
//   measured points (95 % of them within ±10 %). The simulator uses Gnielinski (VDI): above the fit when turbulent, far below at Re 2300 … 7000.
{
  const fit = (Re, Pr, dL) => 0.018 * Re ** -0.25 * (Re - 500) ** 1.07 * Pr ** 0.42 * (1 + dL ** (2 / 3)), dL = 1 / 400;
  for (const Pr of [4, 6.5]) {
    for (const Re of [1e4, 2e4, 5e4, 1e5, 2e5]) { const r = V.nuTube(Re, Pr, dL) / fit(Re, Pr, dL); is(`Heat transfer at Re ${Re}, Pr ${Pr}: ${r.toFixed(2)} × the measured fit (1.0 … 1.2)`, r > 1 && r < 1.2); }
    for (const Re of [3000, 4000, 5000]) { const r = V.nuTube(Re, Pr, dL) / fit(Re, Pr, dL); is(`Heat transfer at Re ${Re}, Pr ${Pr}: ${r.toFixed(2)} × the measured fit, on the safe side`, r > 0.4 && r < 0.9); }
  }
}

// 7 Vacuum ejectors: evacuation times of 1 l from the product family datasheets "Inline Ejectors VR" and "Basic Ejectors SEG" (Schmalz).
//   Each ejector is entered with three values of the same datasheet: air consumption, suction flow without vacuum, highest vacuum.
{
  const VAC_LEVELS = [300, 400, 500, 600, 700, 800]; // mbar below the atmosphere
  const EJ = { 'VR 07': [14, 90, 21, [1.41, 2.17, 3.17, 4.77, 7.79, 15.65]], 'VR 09': [24, 89, 36, [0.81, 1.25, 1.83, 2.75, 4.45, 8.62]],
    'SEG 10 HS': [34, 85, 49, [0.59, 0.96, 1.42, 2.03, 3.3, 7.36]], 'SEG 15 HS': [69, 85, 102, [0.31, 0.48, 0.72, 1.12, 1.7, 3.6]],
    'SEG 20 HS': [124, 85, 186, [0.16, 0.24, 0.35, 0.5, 1.08, 1.65]], 'SEG 30 HS': [240, 85, 392, [0.06, 0.1, 0.15, 0.21, 0.42, 0.8]] };
  for (const [name, [qs, vac, cons, meas]] of Object.entries(EJ)) {
    const sim = new Sim('air'), ej = E(1, 'ejector', 0, 0, 64, 0, { pnom: 6013, qs, vac, cons }), v = V.postsOf(ej)[2], ch = E(2, 'chamber', v.x, v.y, v.x, v.y + 32, { V: 1, A: 0, p0: 1013 });
    sim.elements = [E(3, 'source', 0, 0, 0, -32, { p: 6013 }), ej, E(4, 'source', 64, 0, 96, 0, { p: 1013 }), ch];
    sim.reset();
    const t = [];
    while (t.length < 6 && sim.t < 30) { sim.step(5e-4); while (t.length < 6 && 1013 - sim.nodeP(ch) >= VAC_LEVELS[t.length]) t.push(sim.t); }
    const r = t.map((x, i) => x / meas[i]), txt = r.map((x, i) => `${VAC_LEVELS[i]}: ${x.toFixed(2)}`).join(', ');
    // the largest one is faster in the datasheet; close to the highest vacuum all of them take longer than calculated
    const [lo, hi] = name === 'SEG 30 HS' ? [1.1, 1.6] : [0.75, 1.15];
    is(`Ejector ${name}, time calculated/datasheet at mbar vacuum ${txt}`, r.length === 6 && r.slice(0, 4).every(x => x > lo && x < hi) && r[5] > 0.45 && r[5] < 0.75);
  }
}

// 8 Pneumatic cylinder ⌀45/15 × 450 mm with a meter-out speed control valve (C = 13.2 l/min/bar) and a 5/2 valve (490 l/min/bar), b = 0.3, 4 bar abs:
//   measured cycle time 2.62 s, Int. J. Fluid Power 4 (2003) No. 3, 47, fig. 3. The return stroke is quick there, so only extending is throttled.
//   Friction and moving mass are not stated: 5 % of the force and 2 kg assumed.
{
  const cyl = E(1, 'cyl', 288, 0, 480, 0, { dbore: 45, drod: 15, stroke: 450, load: 0, fric: 24, mass: 2 });
  const valve = E(2, 'valve4', 0, 0, 128, 0, { on: false, tsw: 0.02, spec: 'iso', C: 490 / 60, b: 0.3 }), rod = V.postsOf(valve)[2];
  const sim = new Sim('air'); sim.Tamb = 19;
  sim.elements = [cyl, valve, E(3, 'source', 0, 0, 0, -48, { p: 4000 }), E(4, 'source', V.postsOf(valve)[3].x, V.postsOf(valve)[3].y, -48, V.postsOf(valve)[3].y, { p: 980 }), E(5, 'wire', 128, 0, 288, 0),
    E(6, 'wire', rod.x, rod.y, 128, 320), E(7, 'cvalve', 128, 320, 480, 320, { spec: 'iso', C: 13.2 / 60, b: 0.3 }), E(8, 'wire', 480, 320, 480, 0),
    E(9, 'wire', 128, 320, 128, 416), E(10, 'check', 128, 416, 480, 416, { spec: 'iso', C: 20, b: 0.3, pcr: 20 }), E(11, 'wire', 480, 416, 480, 320)];
  sim.reset();
  while (sim.t < 10) sim.step(0.05);
  const t0 = sim.t;
  valve.on = true; sim.rebuild(); while (V.position(cyl) < 0.45 - 1e-9 && sim.t < t0 + 20) sim.step(0.002);
  const out = sim.t - t0;
  valve.on = false; sim.rebuild(); while (V.position(cyl) > 1e-9 && sim.t < t0 + 20) sim.step(0.002);
  rel(`Cylinder ⌀45 × 450 mm, cycle time [s] (out ${out.toFixed(2)} s)`, sim.t - t0, 2.62, 18);
}

// 9 Orbital hydraulic motors BMP 100 (96.2 cm³) and BMP 200 (194.5 cm³), performance tables of the Anfield catalogue (2023), 30–60 l/min, 80–175 bar.
//   Torque and flow are given; pressure drop and speed are compared, with one efficiency of 70 % for the whole table.
{
  const p = [80, 100, 125, 140, 160, 175];
  const T = { 96.2: { 30: '103/298 125/290 160/280 177/268 203/255 225/231', 45: '95/451 118/443 155/433 174/419 200/402 220/383', 60: '91/601 114/589 149/580 167/570 194/558 213/540' },
    194.5: { 30: '200/147 245/145 315/142 350/139 398/131 417/120', 45: '190/224 230/221 294/218 340/215 383/210 410/198', 60: '164/300 212/297 270/294 325/291 356/286 395/272' } };
  for (const disp of Object.keys(T)) {
    const dn = [], dp = [];
    for (const Q of Object.keys(T[disp])) T[disp][Q].split(' ').forEach((c, i) => {
      const [torq, n] = c.split('/').map(Number), sim = new Sim('oil32'), m = E(1, 'hmotor', 0, 0, 64, 0, { disp: +disp, torq, eta: 70 });
      sim.elements = [m, E(2, 'lpump', 0, 64, 0, 0, { kind: 'positive', Qset: +Q, prelief: 400 }), E(3, 'source', 0, 64, 0, 96, { p: 1013 }), E(4, 'source', 64, 0, 96, 0, { p: 1013 })];
      sim.reset(); for (let k = 0; k < 20; k++) sim.step(0.05);
      dn.push(V.speed(m) / n * 100 - 100); dp.push((sim.nodeP(m, 0) - sim.nodeP(m, 1)) / p[i] * 100 - 100);
    });
    const span = a => `${Math.min(...a).toFixed(0)} … ${Math.max(...a).toFixed(0)} %`;
    is(`Hydraulic motor ${disp} cm³, 18 points: speed ${span(dn)}, pressure drop ${span(dp)}`, [...dn, ...dp].every(x => Math.abs(x) < 22));
  }
}

// 10 Accumulators: volume between two pressures from the sizing charts of a bladder accumulator catalogue (EPOLL, sections 3.12 and 3.13); bar gauge
for (const [V0, p2, p1, p0, gasn, ref] of [[15, 8.5, 3.8, 3.5, 'slow', 6.7], [1.5, 190, 100, 90, 'slow', 0.615], [15, 8.5, 3.8, 3.5, 'fast', 5.3], [1.5, 190, 100, 90, 'fast', 0.49]]) {
  const e = { V: V0, ppre: p0 * 1000 + 1013, gasn };
  rel(`Accumulator ${V0} l, ${p1} … ${p2} bar, ${gasn} [l]`, V0 * (V.fillShare(e, p2) - V.fillShare(e, p1)), ref, 6);
}

// 11 Curves drawn through the ends of the datasheet curve. Fans (ebm-papst, measured to ISO 5801): highest pressure from the last point given,
//   flow compared at the points between. Pump (Pedrollo CP 200, ISO 9906 3B): largest flow from the last point given, head compared between.
{
  const ctx = { gas: V.GASES.air };
  for (const [name, pts, tol] of [['K2E190, 50 Hz', [[540, 0], [445, 100], [305, 180], [180, 240]], 5], ['K2E190, 60 Hz', [[590, 0], [470, 120], [295, 220], [170, 300]], 16], ['K3G560, 1700 rpm', [[19300, 0], [15415, 500], [11525, 900], [8255, 1150]], 3]]) {
    const Vmax = pts[0][0], last = pts[3], pmax = last[1] / (1 - (last[0] / Vmax) ** 2);
    for (const [q, dp] of pts.slice(1, 3)) rel(`Fan ${name} at ${dp} Pa [m³/h]`, V.TYPES.fan.flow({ t: 'fan', on: true, Vmax, pmax }, 1013, 1013 + dp / 100, ctx) / 1013 * 3.6, q, tol);
  }
  const H0 = 45, Qmax = 270 / Math.sqrt(1 - 18 / H0);
  for (const [q, H] of [[40, 43], [90, 40.2], [120, 38], [160, 34.5], [200, 29.8], [230, 25.5], [250, 22]]) {
    const pump = { t: 'lpump', on: true, kind: 'centrifugal', H0, Qmax, curve: '' }, fluid = { rho: 998, mu: 1e-3 }, flow = h => V.TYPES.lpump.flow(pump, 0, 998 * 9.81 * h / 1e5, { fluid }) * 60;
    let lo = 0, hi = H0; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (flow(m) > q) lo = m; else hi = m; }
    rel(`Centrifugal pump CP 200, head at ${q} l/min [m]`, lo, H, 5);
  }
}

// 12 Suction cups ⌀32 mm of 7 types on ground steel (Ra 0.8 µm), pulled off at 20 mm/min: Sandor et al., Materiale Plastice 60 (2023) No. 1.
//   The simulator gives the ideal force, pressure difference × area. The hint "at least three times the weight" has to cover every measured point.
{
  const cup = { on: true, dcup: 32, cups: 1 }, levels = [300, 500, 700, 900], all = [];
  const F = { BS: [13.6, 20.53, 24.6, 31.13], BU: [15.27, 26.67, 33, 35.6], BN: [16.47, 30.2, 36.4, 39.67], CN: [16.8, 28.33, 38.2, 47.07], CS: [15, 23.67, 25.87, 25.93], UN: [16.07, 26.07, 34.73, 37.93], US: [15.27, 24.73, 29.87, 30.67] };
  levels.forEach((v, i) => {
    const r = Object.values(F).map(f => f[i] / V.holdingForce(cup, 1013 - v)); all.push(...r);
    is(`Suction cups at ${v} mbar vacuum: they tear off at ${(Math.min(...r) * 100).toFixed(0)} … ${(Math.max(...r) * 100).toFixed(0)} % of the calculated force`, r.every(x => x > 1 / 3 && x < 0.8));
  });
  is(`28 points, mean ${(all.reduce((a, b) => a + b) / all.length * 100).toFixed(0)} %`, all.length === 28);
  // sideways force at 600 mbar vacuum on a dry, smooth surface, measured by the manufacturer (Schmalz SAF 30 … 125)
  const side = Object.entries({ 30: 30, 40: 52, 50: 80, 60: 105, 80: 205, 100: 310, 125: 475 }).map(([d, f]) => f / V.holdingForce({ on: true, dcup: +d, cups: 1 }, 413));
  is(`Suction cups pushed sideways: ${(Math.min(...side) * 100).toFixed(0)} … ${(Math.max(...side) * 100).toFixed(0)} % of the calculated force`, side.every(x => x > 0.55 && x < 0.75));
}

// 13 Small hermetic compressors, R134a, calorimeter tables of the datasheets: Huayi L30HL (3.10 cm³) and Danfoss GD24AA (2.44 cm³).
//   Suction gas and liquid at 32 °C, 2900 rpm assumed. Dead volume 5 %, efficiency from the COP at the rated point (−23.3 / 55 °C).
{
  const K = 'R134a', TE = [-35, -30, -25, -23.3, -20, -15, -10], st = (p, h) => ({ ...V.statePh(K, p, h), p, h });
  const TABLES = { L30HL: [3.1, 33.5, { 40: '33/61 46/64 63/69 69/71 83/76 106/85 133/95', 45: '30/60 43/64 59/70 65/72 79/77 102/87 128/98', 50: '27/59 40/64 55/71 62/73 75/79 97/89 123/101', 55: '24/59 36/64 52/72 58/74 71/81 93/92 118/105' }],
    GD24AA: [2.44, 25, { 55: '13/52 23/59 36/67 41/70 51/76 69/85 90/94' }] };
  for (const [name, [disp, eta, rows]] of Object.entries(TABLES)) {
    const at = (te, tc, c, e) => {
      const p1 = V.psat(K, te), p2 = V.psat(K, tc), a = st(p1, V.hPT(K, p1, 32)), r = V.TYPES.compressor.two({ on: true, disp, rpm: 2900, c, eta: e }, a, st(p2, V.hPT(K, p2, tc + 20)), { key: K });
      return [r.m * (a.h - V.hPT(K, p2, 32)) * 1000, r.m * (r.h - a.h) * 1000]; // cooling and power in W
    };
    const dev = (c, e, from) => Object.entries(rows).flatMap(([tc, row]) => row.split(' ').map((x, i) => { const [q, w] = x.split('/').map(Number), [Q, W] = at(TE[i], +tc, c, e); return [TE[i], Q / (q * 1.163) * 100 - 100, W / w * 100 - 100]; })).filter(x => x[0] >= from);
    const span = (d, k) => `${Math.min(...d.map(x => x[k])).toFixed(0)} … ${Math.max(...d.map(x => x[k])).toFixed(0)} %`;
    const d = dev(5, eta, -25), rated = d.find(x => x[0] === -23.3), old = dev(3, 60, -25);
    console.log(`     ${name} with 3 % and 60 %: cooling ${span(old, 1)}, power ${span(old, 2)}`);
    is(`Compressor ${name}, evaporating −25 … −10 °C: cooling ${span(d, 1)}, power ${span(d, 2)}`, d.every(x => x[1] > -16 && x[1] < 35 && x[2] > -20 && x[2] < 55));
  }
}

// 14 Compressed air per cycle of a cylinder ⌀32/12 × 200 mm at 7 bar abs, hose ⌀5.5 mm × 0.5 m to each end: 2.20 standard litres measured
//   (TU Dresden, Actuators 13 (2024) 44, table 3). Assumed: spool valve that closes both paths while it switches, friction 25 N.
{
  const valve = E(1, 'valve4', 0, 0, 128, 0, { on: false, cross: 'closed', spec: 'iso', C: 3, b: 0.3 }), [, , B, R] = V.postsOf(valve), cyl = E(9, 'cyl', 480, 0, 800, 0, { dbore: 32, drod: 12, stroke: 200, mass: 3, fric: 25 });
  const els = [valve, E(2, 'source', 0, 0, 0, -48, { p: 7000 }), E(3, 'source', R.x, R.y, -48, R.y, { p: 1013 }), E(4, 'pipe', 128, 0, 480, 0, { dmm: 5.5, lm: 0.5 }), E(5, 'wire', B.x, B.y, 320, 480), E(6, 'pipe', 320, 480, 800, 480, { dmm: 5.5, lm: 0.5 }), E(7, 'wire', 800, 480, 800, 0), cyl];
  const move = on => [{ name: 'move', set: [{ id: 1, on }], until: { kind: 'time', s: 2 } }], used = steps => V.runCycle({ sub: 'air', elements: structuredClone(els), cycle: { steps } }).used;
  const one = [...move(true), ...move(false)];
  rel('Compressed air per cycle, cylinder ⌀32 × 200 mm [sl]', used([...one, ...one]) - used(one), 2.2, 8);
}

console.log(fail ? `${fail} experiment comparison(s) out of tolerance` : 'all experiments reproduced within tolerance');
process.exit(fail ? 1 : 0);
