/* Parts library: generic parts with TYPICAL values (not a specific product).
 * Replace them with datasheet values and save your own parts ("My parts").
 * Entry: [category, name, element type, params, note]. One list for gases and liquids: the library shows the
 * parts that work with the present state. Tubes and couplings serve both; a part known only by C, b (gas) or Kv
 * is converted by the flow models.
 */
(function (G) {
  'use strict';
  const est = 'Estimated from the bore (C ≈ 0.1·d² l/(s·bar), b ≈ 0.3–0.45) – use the datasheet value.';
  const typ = 'Typical value – use the datasheet value.';
  const tube = (od, id, mat) => ['Tubing', `${mat} tube ${od} × ${id} mm`, 'pipe', { dmm: id, lm: 1, rough: 0.0015, ends: false, K: 0 }, 'Smooth plastic tube; set the length.'];
  const pf = (od, bore, kind, f) => ['Fittings & couplings', `Push-in fitting ${kind}, tube ${od} mm`, 'cvalve',
    { spec: 'iso', C: +(0.1 * bore * bore * f).toFixed(2), b: 0.4, sw: false, name: `Fitting ${od} mm` }, est];
  const sol = d => ['Valves', `Solenoid valve 2/2, orifice ${d} mm`, 'cvalve', { spec: 'iso', C: +(0.1 * d * d).toFixed(2), b: 0.3, open: false, name: 'Solenoid valve' }, est];
  const GAS = [
    tube(4, 2.5, 'PU'), tube(6, 4, 'PU'), tube(8, 6, 'PU / PA'), tube(10, 8, 'PA'), tube(12, 9, 'PU'),
    ['Tubing', 'PTFE tube 1/4" × 0.17" (6.35 × 4.35 mm)', 'pipe', { dmm: 4.35, lm: 1, rough: 0.0015, ends: false }, 'Smooth tube.'],
    ['Tubing', 'Stainless tube 1/4" × 0.035" (6.35 × 4.57 mm)', 'pipe', { dmm: 4.57, lm: 1, rough: 0.0015, ends: false }, 'Drawn, electropolished.'],
    ['Vacuum lines', 'KF16 smooth tube (ID 16 mm)', 'pipe', { dmm: 16, lm: 0.5, rough: 0.0015, ends: true }, ''],
    ['Vacuum lines', 'KF25 smooth tube (ID 24 mm)', 'pipe', { dmm: 24, lm: 1, rough: 0.0015, ends: true }, ''],
    ['Vacuum lines', 'KF40 smooth tube (ID 41 mm)', 'pipe', { dmm: 41, lm: 1, rough: 0.0015, ends: true }, ''],
    ['Vacuum lines', 'KF16 corrugated hose (min. ID 16 mm)', 'pipe', { dmm: 16, lm: 1, rough: 1, K: 0.5, ends: true }, 'Corrugation approximated by roughness 1 mm and K 0.5 – check the hose maker’s conductance data.'],
    ['Vacuum lines', 'KF25 corrugated hose (min. ID 25 mm)', 'pipe', { dmm: 25, lm: 1, rough: 1, K: 0.5, ends: true }, 'Corrugation approximated by roughness 1 mm and K 0.5 – check the hose maker’s conductance data.'],
    ['Vacuum lines', 'KF40 corrugated hose (min. ID 40 mm)', 'pipe', { dmm: 40, lm: 1, rough: 1, K: 0.5, ends: true }, 'Corrugation approximated by roughness 1 mm and K 0.5 – check the hose maker’s conductance data.'],
    pf(4, 2.5, 'straight', 1), pf(4, 2.5, 'elbow', 0.7), pf(6, 4, 'straight', 1), pf(6, 4, 'elbow', 0.7),
    pf(8, 5.5, 'straight', 1), pf(8, 5.5, 'elbow', 0.7), pf(10, 7, 'straight', 1), pf(12, 9, 'straight', 1),
    sol(1), sol(1.6), sol(2.5), sol(4),
    ['Fittings & couplings', 'Soft-pump orifice ⌀0.5 mm', 'orifice', { dia: 0.5 }, ''],
    ['Fittings & couplings', 'Soft-pump orifice ⌀1 mm', 'orifice', { dia: 1 }, ''],
    ['Valves', 'Check valve G1/4, 50 mbar', 'check', { pcr: 50, spec: 'iso', C: 3, b: 0.3, name: 'Check valve' }, typ],
    ['Valves', 'Pressure regulator G1/4, 6 bar(g)', 'regulator', { pset: 7013, droop: 500, spec: 'iso', C: 5, b: 0.4, name: 'Regulator' }, typ],
    ['Valves', 'Safety valve G1/4, 8 bar(g)', 'relief', { pset: 9013, spec: 'dia', deq: 6, name: 'Safety valve' }, typ],
    ['Valves', '5/2 solenoid valve G1/8 (Kv ≈ 0.5)', 'valve4', { spec: 'kv', Kv: 0.5, tsw: 0.02, name: '5/2 valve' }, est],
    ['Valves', '5/2 solenoid valve G1/4 (Kv ≈ 1)', 'valve4', { spec: 'kv', Kv: 1, tsw: 0.03, name: '5/2 valve' }, est],
    ['Pumps', 'Axial fan 80 mm', 'fan', { Vmax: 70, pmax: 40, name: 'Fan' }, typ],
    ['Pumps', 'Axial fan 120 mm', 'fan', { Vmax: 170, pmax: 60, name: 'Fan' }, typ],
    ['Pumps', 'Centrifugal fan 160 mm', 'fan', { Vmax: 500, pmax: 400, name: 'Fan' }, typ],
    ['Pumps', 'Side channel blower 0.75 kW', 'fan', { Vmax: 140, pmax: 15000, name: 'Blower' }, typ],
    ['Pumps', 'Vacuum ejector, nozzle 0.7 mm', 'ejector', { pnom: 6013, cons: 25, qs: 12, vac: 85, name: 'Ejector' }, est],
    ['Pumps', 'Vacuum ejector, nozzle 1 mm', 'ejector', { pnom: 6013, cons: 50, qs: 28, vac: 85, name: 'Ejector' }, est],
    ['Pumps', 'Vacuum ejector, nozzle 1.5 mm', 'ejector', { pnom: 6013, cons: 110, qs: 65, vac: 85, name: 'Ejector' }, est],
    ['Drives', 'Suction cup 20 mm, flat', 'cup', { dcup: 18, vcup: 1, mwork: 0.5, name: 'Suction cup' }, est],
    ['Drives', 'Suction cup 40 mm, flat', 'cup', { dcup: 36, vcup: 6, mwork: 2, name: 'Suction cup' }, est],
    ['Drives', 'Suction cup 60 mm, bellows', 'cup', { dcup: 54, vcup: 40, mwork: 5, name: 'Suction cup' }, est],
    ['Drives', 'Pneumatic cylinder 20 × 50 mm', 'cyl', { act: 'double', dbore: 20, drod: 8, stroke: 50, mass: 0.5, fric: 10, name: 'Cylinder' }, est],
    ['Drives', 'Pneumatic cylinder 32 × 100 mm', 'cyl', { act: 'double', dbore: 32, drod: 12, stroke: 100, mass: 1, fric: 20, name: 'Cylinder' }, est],
    ['Drives', 'Pneumatic cylinder 63 × 200 mm', 'cyl', { act: 'double', dbore: 63, drod: 20, stroke: 200, mass: 5, fric: 60, name: 'Cylinder' }, est],
    ['Drives', 'Pneumatic cylinder 20 × 25 mm, spring return', 'cyl', { act: 'single', dbore: 20, drod: 8, stroke: 25, spring: 20, mass: 0.3, fric: 8, name: 'Cylinder' }, est],
    ['Valves', '3/2 solenoid valve, normally closed, orifice 1.6 mm', 'valve3', { no: 'nc', spec: 'iso', C: 0.26, b: 0.3, C2: 0.26, b2: 0.3, tsw: 0.015, cross: 'open', name: '3/2 valve' }, est],
    ['Valves', '3/2 solenoid valve, normally open, orifice 1.6 mm', 'valve3', { no: 'no', spec: 'iso', C: 0.26, b: 0.3, C2: 0.26, b2: 0.3, tsw: 0.015, cross: 'open', name: '3/2 valve' }, est],
    ['Valves', 'Angle valve KF16', 'valve', { dmm: 16, lmm: 60, K: 0.5, angle: true, open: false }, typ],
    ['Valves', 'Angle valve KF25', 'valve', { dmm: 25, lmm: 80, K: 0.5, angle: true, open: false }, typ],
    ['Valves', 'Angle valve KF40', 'valve', { dmm: 40, lmm: 100, K: 0.5, angle: true, open: false }, typ],
    ['Valves', 'Gate valve DN63', 'valve', { dmm: 63, lmm: 70, K: 0.2, open: false }, typ],
    ['Valves', 'Gate valve DN100', 'valve', { dmm: 100, lmm: 80, K: 0.2, open: false }, typ],
    ['Pumps', 'Vacuum ejector (compressed air), small', 'rotary', { S: 0.8, pult: 150, name: 'Ejector' }, 'Typical suction side only: its own air consumption is not calculated.'],
    ['Pumps', 'Diaphragm pump 2 m³/h, 2 mbar', 'rotary', { S: 0.55, pult: 2, name: 'Diaphragm pump' }, typ],
    ['Pumps', 'Dry scroll pump 5 m³/h', 'rotary', { S: 1.4, pult: 2e-2, name: 'Scroll pump' }, typ],
    ['Pumps', 'Dry scroll pump 15 m³/h', 'rotary', { S: 4.2, pult: 1e-2, name: 'Scroll pump' }, typ],
    ['Pumps', 'Dry scroll pump 30 m³/h', 'rotary', { S: 8.3, pult: 1e-2, name: 'Scroll pump' }, typ],
    ['Pumps', 'Rotary vane pump 2-stage 10 m³/h', 'rotary', { S: 2.8, pult: 2e-3, name: 'Rotary vane' }, typ],
    ['Pumps', 'Rotary vane pump 2-stage 35 m³/h', 'rotary', { S: 9.7, pult: 2e-3, name: 'Rotary vane' }, typ],
    ['Pumps', 'Multistage Roots dry pump 100 m³/h', 'rotary', { S: 28, pult: 5e-3, name: 'Dry pump' }, typ],
    ['Pumps', 'Turbo pump 80 l/s (DN63)', 'turbo', { S: 80, dmm: 63 }, typ],
    ['Pumps', 'Turbo pump 300 l/s (DN100)', 'turbo', { S: 300, dmm: 100 }, typ],
    ['Pumps', 'Turbo pump 700 l/s (DN160)', 'turbo', { S: 700, dmm: 160 }, typ],
    ['Supplies', 'N₂ supply 1.5 bar(a)', 'source', { p: 1500, name: 'N₂ supply' }, ''],
    ['Supplies', 'Compressed air 7 bar(a)', 'source', { p: 7000, name: 'Compressed air' }, ''],
  ];

  const qc = (dn, kv) => ['Fittings & couplings', `Quick coupling DN${dn}, valved (Kv ≈ ${kv})`, 'cvalve', { spec: 'kv', sw: false, Kv: kv, name: `Coupling DN${dn}` }, 'Typical for valved (non-spill) couplings; non-valved ones have 2–3× higher Kv. Use the datasheet value.'];
  const fk = (n, K) => ['Fittings & couplings', n, 'cvalve', { spec: 'K', sw: false, K, d: 8, name: n }, 'Loss coefficient (Crane TP-410 / Idelchik); set the bore d.'];
  const LIQ = [
    tube(12, 10, 'PA'), tube(16, 13, 'PU'),
    ['Tubing', 'EPDM hose 1/2" (ID 13 mm)', 'pipe', { dmm: 13, lm: 1, K: 0, ends: false, rough: 0.005 }, ''],
    ['Tubing', 'Stainless tube 3/8" × 0.035" (ID 7.75 mm)', 'pipe', { dmm: 7.75, lm: 1, K: 0, ends: false, rough: 0.0015 }, ''],
    ['Tubing', 'Drilled cooling channel ⌀6 mm', 'pipe', { dmm: 6, lm: 0.5, K: 0, ends: false, rough: 0.02 }, 'Drilled: roughness ≈ 0.01–0.05 mm; add K ≈ 1.2 per 90° drilled corner.'],
    qc(2.5, 0.12), qc(5, 0.5), qc(7.2, 1.2), qc(10, 2.4), qc(13, 4.5),
    fk('Elbow 90°, push-in', 1.2), fk('Elbow 90°, bend r/d = 1.5', 0.4), fk('Tee, flow through run', 0.4),
    fk('Tee, flow through branch', 1.3), fk('Drilled 90° corner (blind holes)', 1.2), fk('Entrance (sharp)', 0.5), fk('Exit into manifold', 1.0),
    ['Fittings & couplings', 'Filter / strainer (clean, Kv ≈ 2)', 'cvalve', { spec: 'kv', sw: false, Kv: 2, name: 'Filter' }, typ],
    ['Valves', 'Ball valve 1/4", full bore (Kv ≈ 3)', 'cvalve', { spec: 'kv', Kv: 3, pos: 100, name: 'Ball valve' }, typ],
    ['Valves', 'Ball valve 1/2", full bore (Kv ≈ 10)', 'cvalve', { spec: 'kv', Kv: 10, pos: 100, name: 'Ball valve' }, typ],
    ['Valves', 'Needle / balancing valve (Kv ≈ 0.3)', 'cvalve', { spec: 'kv', Kv: 0.3, pos: 50, name: 'Balancing valve' }, typ],
    ['Valves', 'Solenoid valve 2/2, 3 mm (Kv ≈ 0.2)', 'cvalve', { spec: 'kv', Kv: 0.2, pos: 100, name: 'Solenoid valve' }, typ],
    ['Pumps', 'Small centrifugal pump (H₀ 10 m, 30 l/min)', 'lpump', { kind: 'centrifugal', H0: 10, Qmax: 30 }, typ],
    ['Pumps', 'Chiller pump (H₀ 35 m, 40 l/min)', 'lpump', { kind: 'centrifugal', H0: 35, Qmax: 40 }, typ],
    ['Pumps', 'Gear pump 2 l/min, relief 8 bar', 'lpump', { kind: 'positive', Qset: 2, prelief: 8, name: 'Gear pump' }, typ],
    ['Valves', 'Check valve 1/2", 30 mbar (Kv ≈ 4)', 'check', { pcr: 30, spec: 'kv', Kv: 4, name: 'Check valve' }, typ],
    ['Valves', 'Relief valve 1/2", 3 bar(g)', 'relief', { pset: 4013, spec: 'kv', Kv: 2, name: 'Relief valve' }, typ],
    ['Valves', '4/2 directional valve NG6 (Kv ≈ 3)', 'valve4', { spec: 'kv', Kv: 3, tsw: 0.05, name: '4/2 valve' }, typ],
    ['Drives', 'Hydraulic cylinder 25/16, stroke 200 mm', 'cyl', { act: 'double', dbore: 25, drod: 16, stroke: 200, mass: 20, fric: 50, name: 'Cylinder' }, typ],
    ['Drives', 'Hydraulic cylinder 40/25, stroke 300 mm', 'cyl', { act: 'double', dbore: 40, drod: 25, stroke: 300, mass: 50, fric: 100, name: 'Cylinder' }, typ],
    ['Drives', 'Hydraulic cylinder 63/36, stroke 500 mm', 'cyl', { act: 'double', dbore: 63, drod: 36, stroke: 500, mass: 100, fric: 200, name: 'Cylinder' }, typ],
    ['Volumes', 'Bladder accumulator 1 l, 60 bar(g) precharge', 'accu', { V: 1, ppre: 61013, gasn: 'fast', name: 'Accumulator' }, typ],
    ['Volumes', 'Bladder accumulator 10 l, 90 bar(g) precharge', 'accu', { V: 10, ppre: 91013, gasn: 'fast', name: 'Accumulator' }, typ],
    ['Volumes', 'Expansion vessel 18 l, 1.5 bar(g) precharge', 'accu', { V: 18, ppre: 2513, gasn: 'slow', name: 'Expansion vessel' }, typ],
    ['Drives', 'Hydraulic gear motor 8 cm³', 'hmotor', { disp: 8, torq: 5, eta: 80, name: 'Motor' }, typ],
    ['Drives', 'Hydraulic gear motor 16 cm³', 'hmotor', { disp: 16, torq: 15, eta: 80, name: 'Motor' }, typ],
    ['Drives', 'Hydraulic orbital motor 100 cm³', 'hmotor', { disp: 100, torq: 100, eta: 75, name: 'Motor' }, typ],
    ['Cooling', 'Radiator 120 mm with fan', 'radiator', { UA: 10, dmm: 6, lm: 2, K: 5, name: 'Radiator' }, typ],
    ['Cooling', 'Radiator 360 mm with fans', 'radiator', { UA: 30, dmm: 8, lm: 3, K: 5, name: 'Radiator' }, typ],
    ['Cooling', 'Oil / water cooler with fan, 300 mm', 'radiator', { UA: 100, dmm: 12, lm: 6, K: 8, name: 'Cooler' }, typ],
    ['Cooling', 'Plate heat exchanger, small', 'radiator', { UA: 500, dmm: 15, lm: 2, K: 10, Tm: 15, name: 'Heat exchanger' }, 'Typical value; enter the temperature of the other circuit.'],
    ['Supplies', 'Chiller supply 4 bar(g), 20 °C', 'source', { p: 5013, T: 20, name: 'Chiller supply' }, ''],
    ['Supplies', 'Chiller return 0.3 bar(g)', 'source', { p: 1313, T: 20, name: 'Chiller return' }, ''],
    ['Supplies', 'Facility cooling water 5 bar(g), 15 °C', 'source', { p: 6013, T: 15, name: 'PCW supply' }, ''],
  ];
  const PH = [
    ['Refrigeration', 'Refrigerator compressor 3 cm³', 'compressor', { disp: 3, c: 5, eta: 40, name: 'Compressor' }, typ],
    ['Refrigeration', 'Freezer compressor 8 cm³', 'compressor', { disp: 8, c: 5, eta: 50, name: 'Compressor' }, typ],
    ['Refrigeration', 'Wire-and-tube condenser, refrigerator', 'condenser', { UA: 14, dmm: 5, lm: 9, name: 'Condenser' }, typ],
    ['Refrigeration', 'Condenser with fan, small', 'condenser', { UA: 60, dmm: 7, lm: 10, name: 'Condenser' }, typ],
    ['Refrigeration', 'Plate evaporator, refrigerator', 'evaporator', { UA: 10, C: 15, UAi: 1.5, dmm: 6, lm: 8, name: 'Evaporator' }, typ],
    ['Refrigeration', 'Evaporator with fan, small', 'evaporator', { UA: 50, med: 'fixed', dmm: 9, lm: 10, name: 'Evaporator' }, typ],
    ['Refrigeration', 'Capillary tube ⌀0.7 mm × 2 m', 'pipe', { dmm: 0.7, lm: 2, rough: 0.0015, ends: true, name: 'Capillary' }, 'Fixed throttle of household refrigerators; the length sets the flow.'],
  ];
  // supplies carry pressures that make sense for one state only, although the part itself works with both
  const all = GAS.map(x => ['gas', x]).concat(LIQ.map(x => ['liquid', x]), PH.map(x => ['phase', x]));
  const cats = [...new Set(all.map(([, x]) => x[0]))]; // keep the parts of a category together
  G.VAC_CATALOG = cats.flatMap(c => all.filter(([, x]) => x[0] === c)).map(([ph, [cat, name, t, p, note]], i) => ({ id: 'c' + i, ph: cat === 'Supplies' ? ph : null, cat, name, t, p, note }));
})(typeof window !== 'undefined' ? window : globalThis);
