// Run: node test/physics.test.js
for (const f of ['substance-data', 'core']) require('../js/' + f + '.js');
const { Sim, tubeC, GASES, gasTube, massFlux, isoQ, kvQ, TYPES } = globalThis.VAC;
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) fails++; };
const air = GASES.air;

// Molecular limit of a long tube: C = 12.1 d³/l (1.28b), within aperture correction
const cm = tubeC(4, 400, 1e-6, 1e-6, air);
ok(Math.abs(cm / (12.1 * 64 / 400) - 1) < 0.05, `molecular DN40 4 m: ${cm.toFixed(3)} l/s vs 1.936`);
// Laminar limit (1.28a)
const cl = tubeC(4, 400, 1, 1, air);
ok(Math.abs(cl / (135 * 256 / 400 * 1) - 1) < 0.1, `laminar DN40 4 m @1 mbar: ${cl.toFixed(1)} l/s vs 86.4`);

function sim(els) { const s = new Sim(); s.elements = els; s.reset(); return s; }
function runTo(s, T, dt = 0.5) { while (s.t < T) s.step(dt); }

// Rough pump-down: 100 l, 10 l/s rotary, short wide pipe → t(1 mbar) ≈ V/S·ln(1013) ≈ 69 s (2.36)
{
  const s = sim([
    { t: 'chamber', x1: 0, y1: 0, x2: 0, y2: -1, V: 100, mat: 'none' },
    { t: 'pipe', x1: 0, y1: 0, x2: 1, y2: 0, d: 4, l: 20 },
    { t: 'rotary', x1: 1, y1: 0, x2: 2, y2: 0, S: 10, pult: 1e-3 },
    { t: 'source', x1: 2, y1: 0, x2: 2, y2: 1 },
  ]);
  let t1 = null;
  while (s.t < 600) { s.step(0.2); if (t1 == null && s.nodeP(s.elements[0]) < 1) t1 = s.t; }
  ok(t1 > 60 && t1 < 85, `rough pumpdown to 1 mbar in ${t1 && t1.toFixed(1)} s (theory ≈ 69 s)`);
  const pe = s.nodeP(s.elements[0]);
  ok(pe > 5e-4 && pe < 3e-3, `ultimate ${pe.toExponential(2)} mbar ≈ p_ult`);
}

// Turbo station with outgassing: should reach high vacuum, and fail without backing
function station(backing) {
  return sim([
    { t: 'chamber', x1: 0, y1: 0, x2: 0, y2: -1, V: 50, A: 8000, mat: 'ss' },
    { t: 'turbo', x1: 0, y1: 0, x2: 1, y2: 0, S: 250 },
    { t: 'pipe', x1: 1, y1: 0, x2: 2, y2: 0, d: 2.5, l: 100 },
    { t: 'rotary', x1: 2, y1: 0, x2: 3, y2: 0, S: 10, pult: 2e-3, on: backing },
    { t: 'source', x1: 3, y1: 0, x2: 3, y2: 1 },
  ]);
}
{
  const s = station(true);
  let dt = 0.05; while (s.t < 3 * 3600) { s.step(dt); dt = Math.min(dt * 1.01, 20); }
  const p = s.nodeP(s.elements[0]);
  // outgassing 8000 cm²·9e-8·(1/3)^0.9 ≈ 2.7e-4 mbar l/s / 250 l/s ≈ 1e-6 mbar
  ok(p > 3e-7 && p < 5e-6, `turbo station after 3 h: ${p.toExponential(2)} mbar (≈1e-6 expected)`);
  ok(s.elements[1].f > 0.99, 'turbo at full speed');
}
{
  const s = station(false);
  let dt = 0.05; while (s.t < 1800) { s.step(dt); dt = Math.min(dt * 1.01, 10); }
  ok(s.elements[1].f < 0.01 && s.nodeP(s.elements[0]) > 100, `no backing: turbo stays down, p=${s.nodeP(s.elements[0]).toFixed(0)} mbar`);
}
// Differential pumping across an orifice
{
  const s = sim([
    { t: 'mfc', x1: 0, y1: 0, x2: 0, y2: -1, sccm: 1 },
    { t: 'chamber', x1: 0, y1: 0, x2: 0, y2: 1, V: 10, mat: 'none', p0: 1e-6 },
    { t: 'ion', x1: 0, y1: 0, x2: -1, y2: 0, S: 1e9, pult: 0, on: false },
    { t: 'cryo', x1: 0, y1: 0, x2: -1, y2: 1, S: 100, f: 1, tup: 1, pult: 0 },
    { t: 'orifice', x1: 0, y1: 0, x2: 1, y2: 0, dia: 2 },
    { t: 'chamber', x1: 1, y1: 0, x2: 1, y2: 1, V: 10, mat: 'none', p0: 1e-6 },
    { t: 'cryo', x1: 1, y1: 0, x2: 1, y2: -1, S: 100, f: 1, tup: 1, pult: 0 },
  ]);
  runTo(s, 200, 0.5);
  const p1 = s.nodeP(s.elements[1]), p2 = s.nodeP(s.elements[5]);
  const C = 11.6 * Math.PI * 0.01;
  ok(Math.abs(p2 / p1 / (C / 100) - 1) < 0.1, `orifice ratio p2/p1=${(p2 / p1).toExponential(2)} vs C/S=${(C / 100).toExponential(2)}`);
}

// ---- Phase 1: gas flow with real components -------------------------------
{
  // Laminar + slip reproduces the full Knudsen equation (1.26), no end losses
  const d = 1, l = 200, p1 = 10, p2 = 9, pm = 9.5;
  const knud = (135 * d ** 4 / l * pm + 12.1 * d ** 3 / l * (1 + 192 * d * pm) / (1 + 237 * d * pm)) * (p1 - p2);
  const q = gasTube(d, l, 0, p1, p2, air).Q;
  ok(Math.abs(q / knud - 1) < 0.03, `tube @10 mbar: ${q.toFixed(3)} vs Knudsen ${knud.toFixed(3)} mbar·l/s`);
  // Turbulent, small Δp at 1.5 bar: compare with incompressible Darcy–Blasius
  const D = 0.004, L = 2, P1 = 150000, P2 = 149000, rho = P1 / (287 * 293.15), mu = 18.2e-6;
  let v = 10; for (let i = 0; i < 200; i++) { const Re = rho * v * D / mu; const f = Math.max(64 / Re, 0.3164 * Re ** -0.25); v = Math.sqrt((P1 - P2) / (f * L / D * rho / 2)); }
  const qInc = rho * v * Math.PI * D * D / 4 * 287 * 293.15 * 10;
  const r = gasTube(0.4, 200, 0, 1500, 1490, air);
  ok(r.Re > 2300 && Math.abs(r.Q / qInc - 1) < 0.02, `turbulent 4 mm × 2 m: ${r.Q.toFixed(1)} vs ${qInc.toFixed(1)} mbar·l/s, Re ${r.Re.toFixed(0)}`);
  // Choked flow: short 4 mm bore from atmosphere into vacuum ≈ 20·A·p₁ (book 1.29b)
  const rc = gasTube(0.4, 1, 0.5, 1013, 1, air);
  const qcrit = 20 * Math.PI * 0.04 * 1013;
  ok(rc.choked && rc.Q < qcrit && rc.Q > 0.6 * qcrit, `choked 4 mm: ${rc.Q.toFixed(0)} ≤ 20·A·p₁ = ${qcrit.toFixed(0)} mbar·l/s`);
  // Choked flow does not increase when downstream pressure drops further
  const q1 = gasTube(0.4, 100, 1.5, 1013, 100, air).Q, q2 = gasTube(0.4, 100, 1.5, 1013, 1, air).Q;
  ok(Math.abs(q2 / q1 - 1) < 0.01, `long tube choked plateau ${q1.toFixed(1)} / ${q2.toFixed(1)}`);
  // choked flow against an independent solution: bisection for the exit pressure p* with massFlux(p*) = p*/√(RT)
  const RT = 8314.46 / air.M * 293.15;
  let worst = 0, n = 0, jump = 0;
  for (const D of [0.001, 0.004, 0.025]) for (const L of [0.01, 0.5, 20]) for (const K of [0, 1.5, 10]) for (const p1 of [20, 1000, 9000]) {
    const P1 = p1 * 100, G = p => massFlux(P1 * P1 - p * p, D, L, K + 2 * Math.log(P1 / p), mu, RT, 1.5e-6);
    let lo = 0, hi = P1;
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (G(m) > m / Math.sqrt(RT)) lo = m; else hi = m; }
    const f = p2 => gasTube(D * 100, L * 100, K, p1, p2, air, 0, 0.0015), Gin = P1 * Math.sqrt(1.4 / RT) * (2 / 2.4) ** 3;
    worst = Math.max(worst, Math.abs(f(hi / 200).G / Math.min(hi / Math.sqrt(RT), Gin) - 1)); n++;
    jump = Math.max(jump, Math.abs(f(hi / 100 * (1 + 1e-9)).G / f(hi / 100 * (1 - 1e-9)).G - 1));
  }
  ok(worst < 1e-8, `choked flow of ${n} tubes equals the bisection solution (largest difference ${worst.toExponential(1)})`);
  ok(jump < 1e-7, `no jump where the flow starts to choke (${jump.toExponential(1)})`);
  // ISO 6358: C = 1 dm³/(s·bar), choked from 2 bar → 2 dm³/s ANR = 2000 mbar·l/s
  ok(Math.abs(isoQ(1, 0.3, 2000, 100, air) - 2000) < 1e-9, 'ISO 6358 choked flow');
  ok(Math.abs(isoQ(1, 0.3, 2000, 600, air) - 2000) < 1e-9 && isoQ(1, 0.3, 2000, 1999, air) < 200, 'ISO 6358 b and Δp→0');
  // Smallest-diameter estimate: choked flow = 20·A·p₁ × Cd (rounded 1, sharp 0.85) × shape (straight 1, 90° elbow 0.85)
  {
    const V = TYPES.cvalve, A = Math.PI * 0.2 * 0.2 / 4, qn = 20 * A * 1000; // ⌀2 mm, 1 bar into vacuum
    const q = (inlet, shape) => V.viscous({ spec: 'dia', deq: 2, inlet, shape }, 1000, 0, air);
    ok(Math.abs(q('round', 'straight') / qn - 1) < 1e-6, 'smallest ⌀, rounded, straight = ideal nozzle 20·A·p₁');
    ok(Math.abs(q(undefined, undefined) / qn - 1) < 1e-6, 'smallest ⌀ without inlet/shape (old files) = rounded, straight');
    ok(Math.abs(q('sharp', 'straight') / qn - 0.85) < 1e-6, 'smallest ⌀, sharp edge: Cd 0.85');
    ok(Math.abs(q('round', 'elbow') / qn - 0.85) < 1e-6, 'smallest ⌀, 90° elbow: × 0.85');
    ok(Math.abs(q('sharp', 'elbow') / qn - 0.7225) < 1e-6, 'smallest ⌀, sharp + elbow: 0.85 × 0.85');
    // ISO 6358 C [dm³/(s·bar)] = q/p₁ in l/s per bar: sharp ⌀2 mm → 0.2·0.85·3.14 ≈ 0.53, as measured with CFD (validation/step-cb)
    const C = q('sharp', 'straight') / 1000;
    ok(Math.abs(C - 0.534) < 0.005, `smallest ⌀2 mm sharp: C = ${C.toFixed(3)} dm³/(s·bar)`);
  }
  // Kv: continuous at the critical ratio p₂ = p₁/2
  ok(Math.abs(kvQ(1, 2000, 1000.001, air) / kvQ(1, 2000, 999.999, air) - 1) < 1e-4, 'Kv formula continuous at p₂ = p₁/2');
  // Flow is antisymmetric
  ok(Math.abs(gasTube(0.6, 50, 1, 300, 800, air).Q + gasTube(0.6, 50, 1, 800, 300, air).Q) < 1e-9, 'tube flow antisymmetric');
}
// Vent a 10 l chamber through an ISO valve (C=0.5, b=0.3) from 1.5 bar(a):
// choked phase at constant q = C·p₁ until p = b·p₁ = 450 mbar → t ≈ V·450/(C·1500) = 6 s
{
  const s = sim([
    { t: 'source', x1: 0, y1: 0, x2: -1, y2: 0, p: 1500 },
    { t: 'cvalve', x1: 0, y1: 0, x2: 1, y2: 0, spec: 'iso', C: 0.5, b: 0.3 },
    { t: 'chamber', x1: 1, y1: 0, x2: 1, y2: 1, V: 10, p0: 1e-3 },
    { t: 'gauge', x1: 1, y1: 0, x2: 2, y2: 0, kind: 'cdg', target: 450 },
  ]);
  s.startTimer();
  runTo(s, 30, 0.05);
  const t = s.elements[3].tHit;
  ok(t > 5.7 && t < 6.3, `vent to 450 mbar in ${t && t.toFixed(2)} s (choked theory 6.0 s)`);
  ok(Math.abs(s.nodeP(s.elements[2]) - 1500) < 1, 'chamber reaches supply pressure');
}

// cycle sequencer + adaptive time step: pump-down and vent cycle independent of dt
{
  require('../js/examples.js');
  const ex = VAC_EXAMPLES.find(e => e.id === 'cycle');
  const run = dt => { const els = JSON.parse(JSON.stringify(ex.els)); els.forEach((e, i) => { e.id = i + 1; });
    return VAC.runCycle({ domain: 'gas', elements: els, cycle: VAC.cycleFromNames(ex.cycle, els) }, { dt }); };
  const a = run(0.01), b = run(0.2);
  ok(!a.failed && !b.failed, 'pump-down and vent cycle completes at dt 0.01 and 0.2 s');
  ok(Math.abs(a.total - b.total) / a.total < 0.01, `cycle time ${a.total.toFixed(1)} s (dt 0.01) vs ${b.total.toFixed(1)} s (dt 0.2)`);
}
// every example builds a finite network and hardly ever has to repeat a step
{
  for (const ex of VAC_EXAMPLES) {
    const s = new Sim(ex.sub); s.elements = JSON.parse(JSON.stringify(ex.els)); s.reset();
    let calls = 0, steps = 0; const o = s.solve.bind(s), next = s.next.bind(s); s.solve = (p, dt) => { calls++; return o(p, dt); }; s.next = m => { steps++; return next(m); };
    for (let i = 0; i < 50; i++) s.step(0.05);
    const fin = s.net.nodes.every(n => isFinite(n.p) && isFinite(n.V));
    ok(fin && calls <= steps * 1.2 + 10, `example ${ex.id}: finite (${fin}), ${calls} solves / ${steps} steps in 2.5 s`);
  }
}
// large steps (steady state, fast replay): Newton with line search must converge without
// subdividing, also through √Δp flow laws of big valves near Δp = 0 (turbo example at t ≈ 20 s)
{
  for (const ex of VAC_EXAMPLES) {
    const s = new Sim(ex.sub); s.elements = JSON.parse(JSON.stringify(ex.els)); s.reset();
    let calls = 0, steps = 0; const o = s.solve.bind(s), next = s.next.bind(s); s.solve = (p, dt) => { calls++; return o(p, dt); }; s.next = m => { steps++; return next(m); };
    let dt = 0.05; const t0 = Date.now();
    while (s.t < 900) { s.step(dt); dt = Math.min(dt * 1.05, 5); }
    ok(calls <= steps * 1.5 && Date.now() - t0 < 3000, `example ${ex.id}: 900 s in growing steps up to 5 s: ${calls} solves / ${steps} steps, ${Date.now() - t0} ms`);
  }
}
// steady state of every example is computed quickly
{
  for (const ex of VAC_EXAMPLES) {
    const t0 = Date.now(), r = VAC.steadyState({ domain: ex.dom || 'gas', elements: ex.els });
    ok(r.vals.every(v => isFinite(v.v)) && Date.now() - t0 < 3000, `steady state ${ex.id}: ${r.settled ? 'settled after ' + r.t.toFixed(0) + ' s' : 'still changing (outgassing) after 2 h'}, ${Date.now() - t0} ms`);
  }
}
// base pressure with outgassing (Leybold 2.4): p = q·A / S + p_ult, q held at its 1 h / 10 h value
{
  const doc = h => VAC.steadyState({ domain: 'gas', elements: [
    { id: 1, t: 'chamber', x1: 160, y1: 160, x2: 160, y2: 80, V: 50, A: 10000, mat: 'ss', name: 'C' },
    { id: 2, t: 'rotary', x1: 160, y1: 160, x2: 288, y2: 160, S: 10, pult: 1e-6, on: true },
    { id: 3, t: 'source', x1: 288, y1: 160, x2: 288, y2: 224 }] }, { outgasT: h * 3600 });
  for (const h of [1, 10]) {
    const r = doc(h), p = r.vals.find(v => v.e.t === 'chamber').v, ref = 9e-8 * (1 / h) ** 0.9 * 10000 / 10 + 1e-6;
    ok(r.settled && Math.abs(p / ref - 1) < 0.02, `base pressure after ${h} h, stainless 1 m², 10 l/s: ${p.toExponential(3)} vs q·A/S + p_ult = ${ref.toExponential(3)} mbar`);
  }
}
// the examples are good designs: no design warning at steady state (warnings must mean something)
{
  for (const ex of VAC_EXAMPLES) {
    const r = VAC.steadyState({ domain: ex.dom || 'gas', elements: ex.els }), w = r.sim.elements.filter(e => e.warn).map(e => e.warn);
    ok(r.settled && !w.length, `example ${ex.id} settles without design warnings${w.length ? ': ' + w.join('; ') : ''}`);
  }
}
// units: turbo / diffusion inlet bore in mm; old files in cm are converted
{
  const s = new Sim('air');
  s.elements = [{ id: 1, t: 'turbo', x1: 0, y1: 0, x2: 64, y2: 0, S: 80, d: 6.3, K0: 1e9, pcrit: 5, tup: 60, on: true }];
  s.reset();
  ok(s.elements[0].dmm === 63 && s.elements[0].d === undefined, 'turbo: old inlet bore 6.3 cm → 63 mm');
  ok(TYPES.turbo.params.some(p => p.k === 'dmm' && p.unit === 'mm') && TYPES.diffusion.params.some(p => p.k === 'dmm' && p.unit === 'mm'), 'pump inlet bores are entered in mm');
}
{ // display: every pressure carries its unit, one exponent notation (10⁻³) everywhere
  const { fmtP } = VAC;
  ok(fmtP(1000) === '1000 mbar' && fmtP(2.3e-10) === '2.3·10⁻¹⁰ mbar' && fmtP(5e4) === '5.0·10⁴ mbar' && fmtP(0.5) === '0.50 mbar', `pressure display with unit and 10ⁿ notation (${fmtP(2.3e-10)})`);
}
{ // optional pumping-speed curve S(p) from a datasheet
  const { parseCurve, curveS } = VAC, thr = s => { try { parseCurve(s); return ''; } catch (e) { return e.message; } };
  ok(JSON.stringify(parseCurve('100:17; 1000:15\n2:19; 0,1:14')) === JSON.stringify([[0.1, 14], [2, 19], [100, 17], [1000, 15]]), 'speed curve parsed, sorted, decimal comma and ; / newline separators');
  ok(thr('1000:15') !== '' && thr('a:b, 1:2') !== '' && thr('-1:3, 2:4') !== '', `speed curve errors are readable ("${thr('1000:15')}")`);
  const e = { curve: '1000:10, 10:20, 0.1:5' };
  ok(Math.abs(curveS(e, 100) - 15) < 1e-9 && curveS(e, 5000) === 10 && curveS(e, 0.01) === 5, 'S(p): log-p interpolation, held at the ends');
  const run = curve => { const s = sim([{ t: 'chamber', x1: 0, y1: 0, x2: 0, y2: -1, V: 100, mat: 'none' }, { t: 'rotary', x1: 0, y1: 0, x2: 1, y2: 0, S: 10, curve, pult: 1e-4 }, { t: 'source', x1: 1, y1: 0, x2: 1, y2: 1 }]);
    while (s.nodeP(s.elements[0]) > 1 && s.t < 600) s.step(0.2); return s.t; };
  const t10 = run(''), t5 = run('1000:5, 1:5');
  ok(Math.abs(t5 / t10 - 2) < 0.05, `speed curve replaces S: 1 mbar after ${t5.toFixed(0)} s at 5 l/s vs ${t10.toFixed(0)} s at 10 l/s`);
}
// The solver chooses its own steps, so a measured time does not depend on the simulation speed (0.1x to 10000x, 60 pictures per second)
{
  const ex = VAC_EXAMPLES.find(x => x.id === 'cycle'), time = speed => {
    const s = VAC.simOf({ elements: JSON.parse(JSON.stringify(ex.els)).map((e, i) => ({ ...e, id: i + 1 })) });
    s.startTimer(); s.elements.find(e => e.name === 'Pump valve').open = true; s.rebuild(true);
    const g = s.elements.find(e => e.name === 'Pirani');
    while (g.tHit == null && s.t < 1000) for (let left = speed / 60; left > 1e-9 && g.tHit == null;) left -= s.next(left);
    return g.tHit;
  };
  const t = [0.1, 1, 10, 100, 1000, 10000].map(time);
  ok(Math.max(...t) / Math.min(...t) < 1.02, `time to the target at 0.1x to 10000x: ${t.map(x => x.toFixed(2)).join(' ')} s`);
}
// A step that cannot be solved is reported at the part, does not stop the calculation, and the warning goes away again
{
  const ex = VAC_EXAMPLES.find(x => x.id === 'cycle'), s = VAC.simOf({ elements: ex.els }), solve = s.solve, warned = () => s.elements.some(e => /did not converge/.test(e.warn));
  s.solve = function (...a) { return { ...solve.apply(this, a), conv: false, bad: s.net.nodes.findIndex(n => n.fixed == null) }; };
  s.step(0.1); const during = warned(), t = s.t;
  delete s.solve; s.step(0.1);
  ok(during && Math.abs(t - 0.1) < 1e-9 && !warned(), 'a step without a solution: warning, the time goes on, no warning afterwards');
}
// A step of 0 s (two animation frames with the same time) changes nothing and is not subdivided
{
  const ex = globalThis.VAC_EXAMPLES.find(x => x.id === 'cycle'), s = globalThis.VAC.simOf({ elements: ex.els });
  s.step(0.1);
  let solves = 0; const solve = s.solve; s.solve = function (...a) { solves++; return solve.apply(this, a); };
  const before = JSON.stringify([s.t, s.pressures()]);
  s.step(0);
  ok(solves === 0 && JSON.stringify([s.t, s.pressures()]) === before, `a step of 0 s returns at once (${solves} solves)`);
}
// Flow meter in gases: reads the flow of the parts next to it and does not disturb it
{
  const { steadyState, sensorOf, fmtSlm, simOf, docSubstance, slm } = VAC;
  const L = (t, x1, x2, p) => ({ id: x1 * 10 + x2, t, x1, y1: 0, x2, y2: x1 === x2 ? 1 : 0, ...p });
  // supply – orifice – (meter) – chamber with pump: from bar to high vacuum, at both ends of the pressure range
  const line = (meter, p, dia, S, flip) => [L('source', 0, 0, { p }), L('orifice', 0, 1, { dia }),
    ...(meter ? [flip ? { ...L('lflow', 1, 2), x1: 2, x2: 1 } : L('lflow', 1, 2)] : [{ ...L('wire', 1, 2) }]),
    L('chamber', 2, 2, { V: 10, p0: 1e-3 }), L('cryo', 2, 2, { S, tup: 1, cap: 1e12, pult: 1e-11 })];
  for (const [p, dia, S] of [[1013, 0.05, 1500], [1e-3, 5, 2000], [1e-7, 20, 2000]]) {
    const run = (m, flip) => { const s = sim(line(m, p, dia, S, flip)); runTo(s, 300, 1); return s; };
    const a = run(false), b = run(true), c = run(true, true), q = b.elements[2]._Q, q0 = b.elements[1]._Q;
    const pa = a.nodeP(a.elements[3]), pb = b.nodeP(b.elements[3]);
    ok(q > 0 && Math.abs(q / q0 - 1) < 1e-3 && Math.abs(pb / pa - 1) < 1e-3, `flow meter at ${p} mbar supply: ${fmtSlm(slm(q, b.ctx))}, orifice ${fmtSlm(slm(q0, b.ctx))}, chamber pressure changes by ${((pb / pa - 1) * 100).toExponential(1)} %`);
    ok(Math.abs(c.elements[2]._Q / q + 1) < 1e-3, 'reversed flow meter shows the flow as negative');
  }
  // gas inlet of 1000 sccm (20 °C) = 1 sl/min, also in a warm circuit
  for (const T of [20, 80]) {
    const s = sim([L('mfc', 0, 0, { sccm: 1000 }), L('lflow', 0, 1), L('source', 1, 1, { p: 100 })]); s.Tamb = T; s.reset(); runTo(s, 5);
    const x = sensorOf(s.elements[1], s);
    ok(x.unit === 'sl/min' && Math.abs(x.get(s) - 1) < 2e-3, `1000 sccm at ${T} °C: ${x.get(s).toFixed(4)} ${x.unit}`);
  }
  // closed volume: no flow, not even rounding errors; the initial pressure of the chamber reaches across the meter
  const z = sim([L('chamber', 0, 0, { V: 1, p0: 300 }), L('lflow', 0, 1), L('pipe', 1, 2)]);
  ok(z.nodeP(z.elements[2], 1) === 300, 'the initial pressure of a chamber spreads through the flow meter');
  runTo(z, 100);
  ok(z.elements[1]._Q === 0 && Math.abs(z.nodeP(z.elements[0]) / 300 - 1) < 1e-9, 'closed volume: the meter shows 0 and the pressure stays');
  const st = steadyState({ sub: 'air', elements: [L('source', 0, 0, { p: 1013 }), L('orifice', 0, 1, { dia: 0.005 }), L('lflow', 1, 2), L('source', 2, 2, { p: 900 })] });
  ok(st.settled && st.t < 600, `steady state with a very small flow at high pressure settles (${st.t.toFixed(0)} s)`);
  ok(fmtSlm(12.34) === '12.3 sl/min' && fmtSlm(-2) === '-2.00 sl/min' && fmtSlm(0) === '0 sl/min' && fmtSlm(6e-8) === '1.0·10⁻⁶ mbar·l/s', `display: ${fmtSlm(12.34)}, ${fmtSlm(6e-8)}`);
  const old = { elements: [L('pipe', 0, 1), L('lflow', 1, 2)] };
  ok(docSubstance(old).sub === 'water' && simOf(old).domain === 'liquid', 'an old file with a flow meter and no substance still opens as a liquid');
}
{ // the timeout belongs to a sensor condition: a step that only waits lasts as long as entered
  const r = VAC.runCycle({ sub: 'air', elements: [{ id: 1, t: 'chamber', x1: 0, y1: 0, x2: 0, y2: 32, V: 1 }], cycle: { steps: [{ name: 'Wait', max: 2, set: [], until: { kind: 'time', s: 5 } }] } });
  ok(!r.failed && Math.abs(r.total - 5) < 1e-6, `a step of 5 s is not stopped by a timeout of 2 s (${r.failed || r.total + ' s'})`);
  const q = VAC.runCycle({ sub: 'air', elements: [{ id: 1, t: 'chamber', x1: 0, y1: 0, x2: 0, y2: 32, V: 1 }], cycle: { steps: [{ name: 'Never', max: 2, set: [], until: { kind: 'value', id: 1, op: '<', v: 1 } }] } });
  ok(q.failed === 'target not reached' && Math.abs(q.res[0].at.v - 1013) < 1 && q.res[0].at.unit === 'mbar', `a target that is never reached: given up after ${q.res[0].dur.toFixed(1)} s, with the last value`);
}
process.exit(fails ? 1 : 0);
