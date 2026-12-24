// Reference cases (published values and independent tools); see docs/VALIDATION.md.
// Regenerate the full comparison with: python validation/compare.py
for (const f of ['substance-data', 'core']) require('../js/' + f + '.js');
const V = globalThis.VAC, air = V.GASES.air;
let fail = 0;
const chk = (name, val, ref, tolPct) => {
  const dev = (val - ref) / ref * 100, ok = Math.abs(dev) <= tolPct;
  if (!ok) fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${val.toPrecision(5)} vs ${ref} (${dev >= 0 ? '+' : ''}${dev.toFixed(2)} %, tol ${tolPct} %)`);
};
const in2m = 0.0254, ft = 0.3048, psi = 6894.757, R = 8314.46 / 28.96;

// Colebrook (exact) – values from fluids.Colebrook
chk('Colebrook Re 1e5, ε/D 1e-4', V.fricF(1e5, 1e-4), 0.0185138660774, 1e-6);
chk('Colebrook Re 1e4, smooth', V.fricF(1e4, 0), 0.03088295035348769, 1e-6);
// Crane TP-410 ex. 7.1: water 30 °C (ρ 995.6, μ 0.7972 mPa·s), DN50 plastic Di 52.5 mm, 200 l/min → f 0.0179
{ const D = 0.0525, v = 0.2 / 60 / (Math.PI / 4 * D * D), Re = 995.6 * v * D / 0.7972e-3;
  chk('Crane 7.1 friction factor', V.fricF(Re, 1.5e-6 / D), 0.0179, 2.5); }
// Pumps & Systems 2015: 100 ft of 4" sch 40 steel (Di 4.026"), 400 gpm water 60 °F → 8.46 ft
{ const D = 4.026 * in2m, Q = 400 * 3.785411784e-3 / 60;
  const dp = V.tubeDp(Q, D, 100 * ft, 0, 0.0018 * in2m, { rho: 999.0, mu: 1.12e-3 });
  chk('4" sch40, 400 gpm, 100 ft head loss [ft]', dp / (999.0 * 9.80665) / ft, 8.46, 3); }
// Kv definition (IEC 60534): Kv 1 m³/h at 1 bar water
chk('Kv 1 at 1 bar [m³/h]', V.kvFlow(1, 0, 1, { rho: 1000 }) * 3.6, 1.0, 0.25);
// Heat transfer: laminar fully developed 3.66, turbulent Gnielinski (ht library)
chk('Nu laminar fully developed', V.nuTube(500, 7, 1e-6), 3.66, 0.5);
chk('Nu Gnielinski Re 3e4 Pr 7', V.nuTube(3e4, 7, 0), 210.6, 1.5);
chk('Nu laminar developing Re 1000 Pr 7 L/D 50 (Baehr–Stephan)', V.nuTube(1000, 7, 1 / 50), 8.855, 3);
// Crane TP-410 ex. 7.22: air 19.3 psig, 100 °F, 10 ft ½" sch 80 (Di 0.546") → atmosphere, exit K 1 → 3762 scfh
{ const D = 0.546 * in2m, gas = Object.assign({}, air, { T: 310.93, mu: 1.9e-5, M: 28.96 });
  const r = V.gasTube(D * 100, 10 * ft * 100, 1, (19.3 * psi + 101325) / 100, 1013.25, gas, 0, 0.0018 * in2m * 1000);
  const scfh = r.G * Math.PI / 4 * D * D / (101325 / (R * 288.706)) * 3600 / ft ** 3;
  chk('Crane 7.22 air flow [scfh]', scfh, 3762, 5); }
// isothermal compressible flow vs fluids.isothermal_gas (choked and subsonic)
{ const gas = Object.assign({}, air, { mu: 1.82e-5, M: 28.96 }), m = (p1, p2, d, l) => V.gasTube(d / 10, l * 100, 0, p1 * 1000, p2 * 1000, gas, 0, 0.0015).G * Math.PI / 4 * (d / 1000) ** 2;
  chk('7 → 1.013 bar(a), ⌀4 mm × 3 m (choked) [kg/s]', m(7, 1.013, 4, 3), 0.007083, 1.5);
  chk('1.5 → 1.0 bar(a), ⌀4 mm × 3 m [kg/s]', m(1.5, 1.0, 4, 3), 0.001052, 1.5); }
// Clausing transmission probability, molecular flow
for (const [LR, a] of [[1, 0.6720], [2, 0.5136], [10, 0.1909]])
  chk(`molecular tube L/R ${LR} [l/s]`, V.gasTube(1, LR * 0.5, 0, 2e-6, 1e-6, air).Q / 1e-6, 11.6 * Math.PI / 4 * a, 1);
// Leybold eq. 1.26 (Knudsen), DN40 × 4 m at 1 mbar
chk('Knudsen DN40 × 4 m @ 1 mbar [l/s]', V.gasTube(4, 400, 0, 1.001, 0.999, air).Q / 0.002, 87.97, 3);
// ---- Other calculation tools, with the examples they publish. The same formulas are used there: this shows that they are applied correctly, not that they agree with reality.
// Pipe Flow Expert, verification of compressible flow, case 25: air 7 bar(g), 15 °C, 100 m steel pipe (0.046 mm), Δp in bar. Crane's table assumes constant density.
{ const gas = Object.assign({}, air, { T: 288.15, mu: 1.8069e-5, M: 28.96 }), p1 = 8013.25;
  for (const [d, q, pfe, crane] of [[26.64, 0.8, 0.0439, 0.044], [40.94, 10, 0.6673, 0.64], [52.48, 20, 0.718, 0.685], [62.68, 32, 0.7226, 0.682], [77.92, 30, 0.2004, 0.197]]) {
    const m = q / 60 * 101325 / (R * 288.15), A = Math.PI / 4 * (d / 1000) ** 2; let lo = 0, hi = 3000;
    for (let i = 0; i < 50; i++) { const x = (lo + hi) / 2; if (V.gasTube(d / 10, 1e4, 0, p1, p1 - x, gas, 0, 0.046).G * A < m) lo = x; else hi = x; }
    chk(`Pipe Flow Expert, air ${q} m³/min in ⌀${d} mm [bar]`, lo / 1000, pfe, 1.2); chk('  the same, Crane table 410M', lo / 1000, crane, 7.5);
  }
  // case 1: 6 in × 550 ft, 82 → 65 psia, 65 °F [lb/s]; the textbook gives 14.5
  const g2 = Object.assign({}, air, { T: 291.48, mu: 1.81e-5, M: 28.96 });
  chk('Pipe Flow Expert, air 6" × 550 ft [lb/s]', V.gasTube(6 * 2.54, 550 * ft * 100, 0, 82 * psi / 100, 65 * psi / 100, g2, 0, 0).G * Math.PI / 4 * (6 * in2m) ** 2 / 0.45359237, 14.38, 1); }
// Pipe Flow Expert, incompressible: oil 10 cSt, density 850, 4000 bbl/h, ID 15.5 in, 1 mile
chk('Pipe Flow Expert, oil pipeline, head loss [ft]', V.tubeDp(4000 * 0.158987 / 3600, 15.5 * in2m, 5280 * ft, 0, 0.0018 * in2m, { rho: 850, mu: 850e-5 }) / (850 * 9.80665) / ft, 29.93, 1);
// Engineering ToolBox, PE pipes with water of 20 °C, Pa per 100 m. The table rounds the friction factor up, so it lies above every exact calculation.
for (const [d, q, ref] of [[15.8, 3e-5, 3550], [15.8, 1e-4, 28763], [15.8, 3e-4, 199697], [27, 7e-5, 1216], [27, 3e-4, 15226], [27, 1.2e-3, 178656], [53, 4e-4, 1022], [53, 7e-3, 170663], [102, 0.003, 1583], [102, 0.04, 175898], [154, 0.007, 1007], [154, 0.12, 188338]]) {
  const r = V.tubeDp(q, d / 1000, 100, 0, 3e-6, { rho: 998.3, mu: 998.3 * 1.004e-6 }) / ref * 100 - 100;
  if (!(r > -15 && r < 0)) fail++;
  console.log(`${r > -15 && r < 0 ? 'ok  ' : 'FAIL'} Engineering ToolBox, ⌀${d} mm, ${(q * 6e4).toFixed(1)} l/min: ${r.toFixed(1)} %`); }
const { E, run } = { E: (id, t, x1, y1, x2, y2, p) => ({ id, t, x1: x1 * 16, y1: y1 * 16, x2: x2 * 16, y2: y2 * 16, ...p }), run: (sub, els) => { const s = new V.Sim(sub); s.elements = els; s.reset(); return s; } };
// cdfoley.com, vacuum calculator: 50 l, 35 m³/h, tube ⌀25 mm × 1 m, down to 0.1 mbar with constant pumping speed: 57.8 s
{ const c = E(1, 'chamber', 0, 0, 0, 4, { V: 50, A: 0, p0: 1013 }), s = run('air', [c, E(2, 'pipe', 0, 0, 10, 0, { dmm: 25, lm: 1 }), E(3, 'rotary', 10, 0, 16, 0, { S: 35 / 3.6, pult: 1e-4 }), E(4, 'source', 16, 0, 20, 0, { p: 1013 })]);
  while (s.nodeP(c) > 0.1 && s.t < 200) s.step(0.05);
  chk('cdfoley.com, pump-down of 50 l to 0.1 mbar [s]', s.t, 57.8, 5); }
// cyclogram.app, air per cycle at 6 bar(g), stroke 200 mm, tubes ⌀4 mm × 1 m: 2.24 l (⌀32/12), 3.38 l (⌀40/16)
for (const [dbore, drod, ref] of [[32, 12, 2.24], [40, 16, 3.38]]) {
  const valve = E(1, 'valve4', 0, 0, 8, 0, { on: false, cross: 'closed', spec: 'iso', C: 3, b: 0.3 }), [, , B, X] = V.postsOf(valve).map(p => ({ x: p.x / 16, y: p.y / 16 }));
  const els = [valve, E(2, 'source', 0, 0, 0, -3, { p: 7013 }), E(3, 'source', X.x, X.y, -3, X.y, { p: 1013 }), E(4, 'pipe', 8, 0, 30, 0, { dmm: 4, lm: 1 }), E(5, 'wire', B.x, B.y, 20, 30), E(6, 'pipe', 20, 30, 50, 30, { dmm: 4, lm: 1 }), E(7, 'wire', 50, 30, 50, 0), E(8, 'cyl', 30, 0, 50, 0, { dbore, drod, stroke: 200 })];
  const one = [true, false].map(on => ({ name: 'move', set: [{ id: 1, on }], until: { kind: 'time', s: 2 } })), used = steps => V.runCycle({ sub: 'air', elements: structuredClone(els), cycle: { steps } }).used;
  chk(`cyclogram.app, air per cycle, cylinder ⌀${dbore} × 200 mm [l]`, used([...one, ...one]) - used(one), ref, 6); }
// mechsimulator.com, hydraulic cylinder ⌀80 mm: 15.1 l/min move it with 50 mm/s, 30 kN need 59.7 bar
{ const c = E(1, 'cyl', 10, 0, 30, 0, { dbore: 80, drod: 45, stroke: 1000, fric: 0, load: 30000 }), s = run('oil32', [c, E(2, 'lpump', 0, 0, 10, 0, { kind: 'positive', Qset: 15.1, prelief: 400 }), E(3, 'source', 0, 0, 0, 4, { p: 1013 }), E(4, 'source', 30, 0, 34, 0, { p: 1013 })]);
  for (let i = 0; i < 400; i++) s.step(0.01);
  const x = V.position(c); for (let i = 0; i < 100; i++) s.step(0.01);
  chk('mechsimulator.com, speed of the cylinder [mm/s]', (V.position(c) - x) * 1000, 50, 1); chk('mechsimulator.com, pressure for 30 kN [bar]', s.nodeP(c, 0), 59.7, 1.5); }
console.log(fail ? `${fail} FAILED` : 'all reference cases within tolerance');
process.exit(fail ? 1 : 0);
