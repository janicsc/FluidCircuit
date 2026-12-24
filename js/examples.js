/* Example circuits. Coordinates in grid units (×16 px). sub: substance (default air); group: heading in the menu. */
(function (G) {
  'use strict';
  const E = (t, x1, y1, x2, y2, p) => Object.assign({ t, x1, y1, x2, y2 }, p || {});
  const atm = (x, y, bx, by) => E('source', x, y, bx, by);
  const barg = p => +(p * 1000 + 1013).toFixed(6); // bar gauge → mbar absolute

  const EXAMPLES = [
    {
      id: 'cycle', name: 'Vacuum chamber: pump-down and vent cycle',
      notes: 'Small vacuum chamber (8 l). Pump line: soft-pump valve (⌀1.5 mm) parallel to a DN25 angle valve, 2 m DN25 hose, dry pump 10 l/s. ' +
        'Vent line: N₂ at 1.5 bar(a) → 3 m tube 4 mm ID → push-in fittings → vent solenoid valve (ISO 6358 C/b). ' +
        'Cycle: (1) click “Soft-pump valve”, (2) below ~50 mbar click “Pump valve”, (3) close both, click “Vent valve”. ' +
        'The gauges stop their timers at 1 mbar and 1000 mbar; the timer starts with the first switching action (or “Restart cycle timer”). ' +
        'Replace C/b, Kv or tube sizes with your datasheet values.',
      els: [
        E('chamber', 16, 10, 16, 5, { V: 8, name: 'Test chamber' }),
        E('wire', 16, 10, 22, 10), E('gauge', 22, 10, 22, 7, { kind: 'pirani', name: 'Pirani', target: 1, tdir: 'down' }),
        E('wire', 16, 10, 10, 10), E('gauge', 10, 10, 10, 7, { kind: 'cdg', fs: 2000, name: 'Diaphragm', target: 1000, tdir: 'up' }),
        // pump line
        E('wire', 16, 10, 16, 13),
        E('valve', 16, 13, 16, 19, { d: 2.5, l: 8, K: 0.5, angle: true, open: false, name: 'Pump valve' }),
        E('wire', 16, 13, 23, 13),
        E('cvalve', 23, 13, 23, 19, { spec: 'dia', deq: 1.5, open: false, name: 'Soft-pump valve' }),
        E('wire', 23, 19, 16, 19),
        E('pipe', 16, 19, 16, 25, { d: 2.5, l: 200, K: 0.6 }),
        E('rotary', 16, 25, 24, 25, { S: 10, pult: 1e-2, name: 'Dry pump' }), atm(24, 25, 24, 28),
        // vent line
        E('source', -8, 20, -8, 23, { p: 1500, name: 'N₂ 1.5 bar(a)' }),
        E('pipe', -8, 20, -8, 13, { d: 0.4, l: 300, ends: false }),
        E('cvalve', -8, 13, -4, 13, { spec: 'iso', C: 1.2, b: 0.4, sw: false, name: 'Fitting' }),
        E('cvalve', -4, 13, 3, 13, { spec: 'iso', C: 0.4, b: 0.3, open: false, name: 'Vent valve' }),
        E('cvalve', 3, 13, 8, 13, { spec: 'iso', C: 1.2, b: 0.4, sw: false, name: 'Fitting' }),
        E('pipe', 8, 13, 16, 13, { d: 0.4, l: 50, ends: false }),
      ],
      scope: ['Pirani', 'Diaphragm'],
      cycle: [
        { name: 'Soft pump to 50 mbar', set: [['Vent valve', false], ['Pump valve', false], ['Soft-pump valve', true]], until: { kind: 'value', el: 'Diaphragm', op: '<', v: 50 } },
        { name: 'Pump to 1 mbar', set: [['Pump valve', true]], until: { kind: 'value', el: 'Pirani', op: '<', v: 1 } },
        { name: 'Hold under vacuum', set: [], until: { kind: 'time', s: 10 } },
        { name: 'Vent to 1000 mbar', set: [['Pump valve', false], ['Soft-pump valve', false], ['Vent valve', true]], until: { kind: 'value', el: 'Diaphragm', op: '>', v: 1000 } },
        { name: 'Close vent valve', set: [['Vent valve', false]], until: { kind: 'time', s: 0 } },
      ],
    },
    {
      id: 'air', group: 'Compressed air and ventilation', name: 'Compressed air: regulator, valve and cylinder volume',
      notes: 'Shop air at 8 bar (gauge) → pressure regulator 5 bar → 3/2 valve → 5 m tube with 4 mm bore → a volume of 0.5 l, like the chamber of a pneumatic cylinder. Click the 3/2 valve to fill the volume, click it again to vent it through port 3. ' +
        'Run cycle measures both times. Pressures are shown above the atmosphere, bar(g), as on a gauge; Options offers other units. Compare tube sizes with “Compare variants…”.',
      els: [
        E('source', 2, 8, 2, 4, { p: barg(8), name: 'Shop air' }),
        E('regulator', 2, 8, 8, 8, { pset: barg(5), droop: 300, spec: 'iso', C: 5, b: 0.4, name: 'Regulator' }),
        E('gauge', 8, 8, 8, 4, { kind: 'mano', name: 'Line' }),
        E('valve3', 8, 8, 16, 8, { spec: 'iso', C: 1, b: 0.3, C2: 1, b2: 0.3, tsw: 0.02, name: 'Valve' }),
        E('source', 12, 10, 12, 13, { name: 'Exhaust' }),
        E('pipe', 16, 8, 24, 8, { dmm: 4, lm: 5, name: 'Tube' }),
        E('chamber', 24, 8, 24, 13, { V: 0.5, name: 'Cylinder' }),
        E('gauge', 24, 8, 28, 8, { kind: 'mano', name: 'Cylinder pressure' }),
      ],
      scope: ['Line', 'Cylinder pressure'],
      cycle: [
        { name: 'Fill to 4 bar', set: [['Valve', true]], until: { kind: 'value', el: 'Cylinder pressure', op: '>', v: barg(4) } },
        { name: 'Vent to 0.1 bar', set: [['Valve', false]], until: { kind: 'value', el: 'Cylinder pressure', op: '<', v: barg(0.1) } },
      ],
    },
    {
      id: 'pneu', group: 'Compressed air and ventilation', speed: -0.5, name: 'Pneumatic cylinder with 5/2 valve',
      notes: 'Shop air 6 bar → 5/2 valve → two tubes with 4 mm bore, 2 m long → double-acting cylinder ⌀32 × 100 mm that lifts 200 N. Click the valve to move the cylinder. Select the cylinder to see its force, its speed and the time of the last stroke; ' +
        'Run cycle measures both strokes. The speed controller throttles the air that leaves while the rod extends: change its opening, the load or the supply pressure.',
      els: [
        E('source', 4, 12, 4, 8, { p: barg(6), name: 'Shop air' }),
        E('wire', 4, 12, 8, 12),
        E('valve4', 8, 12, 15, 12, { spec: 'kv', Kv: 0.5, tsw: 0.02, name: '5/2 valve' }),
        E('source', 8, 15, 5, 15, { name: 'Exhaust' }),
        E('pipe', 15, 12, 22, 12, { dmm: 4, lm: 2, name: 'Tube A' }),
        E('wire', 22, 12, 22, 7),
        E('pipe', 15, 15, 31, 15, { dmm: 4, lm: 2, name: 'Tube B' }),
        E('needle', 31, 7, 31, 15, { back: true, amax: 5, open: 8, name: 'Speed controller' }),
        E('cyl', 22, 7, 31, 7, { dbore: 32, drod: 12, stroke: 100, load: 200, mass: 20, fric: 20, name: 'Cylinder' }),
        E('gauge', 22, 7, 19, 7, { kind: 'mano', name: 'p extend' }),
        E('gauge', 31, 7, 34, 7, { kind: 'mano', name: 'p retract' }),
      ],
      scope: ['Cylinder', 'p extend', 'p retract'],
      cycle: [
        { name: 'Extend', set: [['5/2 valve', true]], until: { kind: 'value', el: 'Cylinder', op: '>', v: 99.9 } },
        { name: 'Retract', set: [['5/2 valve', false]], until: { kind: 'value', el: 'Cylinder', op: '<', v: 0.1 } },
      ],
    },
    {
      id: 'grip', group: 'Compressed air and ventilation', speed: 0, name: 'Vacuum gripper: ejector and suction cups',
      notes: 'Shop air 5 bar → valve → ejector, which draws the air out of two suction cups through a tube. The gauge shows the vacuum, the cups their holding force. Click the valve to switch the compressed air on and off, click the cups to take the workpiece away. ' +
        'Run cycle measures how long it takes to grip (0.6 bar below the atmosphere) and to release. Try a longer tube, more leakage at the lip or a heavier workpiece.',
      els: [
        E('source', 5, 8, 5, 4, { p: barg(5), name: 'Shop air' }),
        E('valve', 5, 8, 12, 8, { dmm: 3, open: false, name: 'Valve' }),
        E('ejector', 12, 8, 20, 8, { pnom: barg(5), cons: 50, qs: 28, vac: 85, name: 'Ejector' }),
        E('source', 20, 8, 23, 8, { name: 'Exhaust' }),
        E('wire', 16, 10, 16, 12),
        E('gauge', 16, 12, 12, 12, { kind: 'mano', name: 'Vacuum' }),
        E('pipe', 16, 12, 25, 12, { dmm: 4, lm: 1, name: 'Tube' }),
        E('cup', 25, 12, 25, 15, { dcup: 36, cups: 2, vcup: 6, mwork: 5, qleak: 1, name: 'Suction cups' }),
      ],
      scope: ['Vacuum', 'Suction cups'],
      cycle: [
        { name: 'Grip', set: [['Valve', true]], until: { kind: 'value', el: 'Vacuum', op: '<', v: barg(-0.6) } },
        { name: 'Release', set: [['Valve', false]], until: { kind: 'value', el: 'Vacuum', op: '>', v: barg(-0.05) } },
      ],
    },
    {
      id: 'fan', group: 'Compressed air and ventilation', name: 'Cabinet ventilation: fan, filter and duct',
      notes: 'A fan (170 m³/h free flow, 60 Pa) draws air through a filter mat and a control cabinet and blows it through 3 m of duct. Pressures are shown in Pa against the surroundings, as in the fan datasheet. ' +
        'Select the fan to see the flow that is left and the heat it carries off when the air warms up by 10 K. Try a clogged filter (loss coefficient K 40), a wider duct or another fan.',
      els: [
        E('source', 4, 8, 4, 12, { name: 'Surroundings' }),
        E('valve', 4, 8, 10, 8, { dmm: 120, lmm: 20, K: 8, name: 'Filter mat' }),
        E('chamber', 10, 8, 10, 13, { V: 400, A: 0, name: 'Cabinet' }),
        E('gauge', 10, 8, 10, 4, { kind: 'mano', name: 'p cabinet' }),
        E('fan', 10, 8, 17, 8, { Vmax: 170, pmax: 60, name: 'Fan' }),
        E('gauge', 17, 8, 17, 4, { kind: 'mano', name: 'p duct' }),
        E('pipe', 17, 8, 26, 8, { dmm: 100, lm: 3, name: 'Duct' }),
        E('lflow', 26, 8, 31, 8, { name: 'Flow' }),
        E('source', 31, 8, 31, 12, { name: 'Outside' }),
      ],
      scope: ['p cabinet', 'p duct'],
    },
    {
      id: 'rough', name: 'Rough pump-down',
      notes: 'A 100 l chamber is pumped by a 36 m³/h (10 l/s) rotary vane pump through a DN25 line. ' +
        'Theory (eq. 2.36): t = V/S_eff · ln(1013/p) ≈ 70 s to 1 mbar. Near the ultimate pressure the pump speed falls off and the wall outgassing becomes visible. ' +
        'Click the vent valve to vent, click the pump to stop it.',
      els: [
        E('chamber', 10, 12, 10, 7, { V: 100, A: 12000, mat: 'ss', name: 'Chamber' }),
        E('wire', 3, 12, 10, 12), E('gauge', 3, 12, 3, 8, { kind: 'pirani', name: 'Pirani' }),
        E('valve', 10, 12, 10, 17, { open: false, d: 1.6, name: 'Vent' }), atm(10, 17, 10, 20),
        E('pipe', 10, 12, 20, 12, { d: 2.5, l: 150 }),
        E('rotary', 20, 12, 26, 12, { S: 10, pult: 2e-3 }), atm(26, 12, 26, 16),
      ],
      scope: ['Pirani'],
    },
    {
      id: 'turbo', name: 'Turbo pumping station',
      notes: 'Chamber (50 l, 0.8 m² stainless steel) on a 250 l/s turbomolecular pump, backed by a 10 l/s rotary vane pump. ' +
        'The turbo runs up once the fore-vacuum is low enough; after that the wall outgassing (∝ 1/t) sets the pressure. Increase the speed to watch hours pass. ' +
        'Try: close the foreline valve – the fore-vacuum rises past the turbo\'s 5 mbar limit and its compression collapses. ' +
        'Switch the gas to helium or hydrogen: the turbo\'s compression drops by orders of magnitude (log K₀ ∝ √M).',
      els: [
        E('chamber', 12, 10, 12, 5, { V: 50, A: 8000, mat: 'ss', name: 'Chamber' }),
        E('wire', 12, 10, 18, 10), E('gauge', 18, 10, 18, 7, { kind: 'combi', name: 'Chamber gauge' }),
        E('valve', 12, 10, 6, 10, { open: false, d: 1.6, name: 'Vent' }), atm(6, 10, 6, 13),
        E('valve', 12, 10, 12, 15, { d: 10, l: 8, name: 'Gate valve' }),
        E('turbo', 12, 15, 12, 21, { S: 250 }),
        E('pipe', 12, 21, 18, 21, { d: 2.5, l: 100 }),
        E('gauge', 18, 21, 18, 17, { kind: 'pirani', name: 'Fore-vacuum' }),
        E('valve', 18, 21, 23, 21, { d: 2.5, l: 6, name: 'Foreline valve' }),
        E('rotary', 23, 21, 29, 21, { S: 10, pult: 2e-3 }), atm(29, 21, 29, 25),
      ],
      scope: ['Chamber gauge', 'Fore-vacuum'],
    },
    {
      id: 'roots', name: 'Roots pump vs. no Roots',
      notes: 'Two identical 1000 l chambers. The upper one has a 250 m³/h Roots pump in front of its 60 m³/h rotary vane pump; it switches on below 15 mbar. ' +
        'Below the switch-on pressure the upper chamber pumps down much faster and reaches a lower ultimate pressure (Roots compression ≈ 40).',
      els: [
        E('chamber', 10, 8, 10, 3, { V: 1000, A: 60000, name: 'With Roots' }),
        E('wire', 3, 8, 10, 8), E('gauge', 3, 8, 3, 4, { kind: 'pirani', name: 'Gauge A' }),
        E('pipe', 10, 8, 18, 8, { d: 6.3, l: 200 }),
        E('roots', 18, 8, 24, 8, { S: 70 }),
        E('pipe', 24, 8, 28, 8, { d: 4, l: 50 }),
        E('rotary', 28, 8, 34, 8, { S: 17, pult: 2e-3 }), atm(34, 8, 34, 12),
        E('chamber', 10, 20, 10, 25, { V: 1000, A: 60000, name: 'Without Roots' }),
        E('wire', 3, 20, 10, 20), E('gauge', 3, 20, 3, 24, { kind: 'pirani', name: 'Gauge B' }),
        E('pipe', 10, 20, 28, 20, { d: 6.3, l: 200 }),
        E('rotary', 28, 20, 34, 20, { S: 17, pult: 2e-3 }), atm(34, 20, 34, 24),
      ],
      scope: ['Gauge A', 'Gauge B'],
    },
    {
      id: 'conductance', dx: 6, name: 'Conductance limits pumping speed',
      notes: 'Two equal chambers on equal 250 l/s turbo pumps. The upper one is connected by a short DN100 tube, the lower by 1 m of DN16. ' +
        'In molecular flow C = 12.1·d³/l ≈ 0.5 l/s for the thin tube, and S_eff = S·C/(S+C) (eq. 1.24) – the big pump is wasted. ' +
        'Hover over the pipes to read their conductance and flow regime.',
      els: [
        E('chamber', 8, 8, 8, 4, { V: 20, A: 3000, mat: 'ss', name: 'Wide line' }),
        E('gauge', 8, 8, 3, 8, { kind: 'combi', name: 'DN100 short' }),
        E('pipe', 8, 8, 16, 8, { d: 10, l: 20 }),
        E('turbo', 16, 8, 22, 8, { S: 250 }), E('wire', 22, 8, 22, 13),
        E('chamber', 8, 18, 8, 22, { V: 20, A: 3000, mat: 'ss', name: 'Narrow line' }),
        E('gauge', 8, 18, 3, 18, { kind: 'combi', name: 'DN16 1 m' }),
        E('pipe', 8, 18, 16, 18, { d: 1.6, l: 100 }),
        E('turbo', 16, 18, 22, 18, { S: 250 }), E('wire', 22, 18, 22, 13),
        E('pipe', 22, 13, 28, 13, { d: 2.5, l: 100 }),
        E('rotary', 28, 13, 34, 13, { S: 10, pult: 2e-3 }), atm(34, 13, 34, 17),
      ],
      scope: ['DN100 short', 'DN16 1 m'],
    },
    {
      id: 'diff', dx: 6, name: 'Differential pumping',
      notes: 'Gas (1 sccm) flows into chamber 1. A 2 mm aperture leads to chamber 2. Both are pumped by 250 l/s turbos on a shared backing pump. ' +
        'Pressure ratio p₂/p₁ ≈ C/S = 0.36/250 ≈ 1.5·10⁻³ (molecular aperture C = 11.6·A). Try argon as the gas, or a larger aperture.',
      els: [
        E('chamber', 10, 10, 10, 5, { V: 10, A: 2000, name: 'Chamber 1' }),
        E('mfc', 10, 10, 5, 10, { sccm: 1 }),
        E('orifice', 10, 10, 20, 10, { dia: 2 }),
        E('chamber', 20, 10, 20, 5, { V: 10, A: 2000, name: 'Chamber 2' }),
        E('wire', 10, 10, 10, 13), E('wire', 20, 10, 20, 13),
        E('gauge', 10, 13, 6, 13, { kind: 'combi', name: 'p₁' }),
        E('gauge', 20, 13, 24, 13, { kind: 'combi', name: 'p₂' }),
        E('turbo', 10, 13, 10, 19, { S: 250 }), E('turbo', 20, 13, 20, 19, { S: 250 }),
        E('wire', 10, 19, 20, 19),
        E('pipe', 20, 19, 26, 19, { d: 2.5, l: 100 }),
        E('rotary', 26, 19, 32, 19, { S: 10, pult: 2e-3 }), atm(32, 19, 32, 23),
      ],
      scope: ['p₁', 'p₂'],
    },
    {
      id: 'diffusion', dx: 5, name: 'Diffusion pump station',
      notes: 'Operating sequence: (1) The diffusion pump heats up for ~15 min, backed through the open foreline valve. ' +
        '(2) Close the foreline valve, open the roughing valve and rough the chamber to < 0.1 mbar. ' +
        '(3) Close the roughing valve, open the foreline valve, then open the high-vacuum valve. ' +
        'Keep the fore-vacuum below the critical backing pressure (0.4 mbar), otherwise the vapor jet breaks down.',
      els: [
        E('chamber', 10, 8, 10, 3, { V: 200, A: 20000, name: 'Chamber' }),
        E('gauge', 10, 8, 5, 8, { kind: 'combi', name: 'Chamber gauge' }),
        E('valve', 10, 8, 10, 15, { d: 10, open: false, name: 'HV valve' }),
        E('diffusion', 10, 15, 10, 21, { S: 500 }),
        E('valve', 10, 21, 18, 21, { d: 2.5, name: 'Foreline valve' }),
        E('valve', 10, 8, 18, 8, { d: 2.5, open: false, name: 'Roughing valve' }),
        E('pipe', 18, 8, 18, 21, { d: 2.5, l: 150 }),
        E('gauge', 18, 21, 22, 17, { kind: 'pirani', name: 'Fore-vacuum' }),
        E('rotary', 18, 21, 25, 21, { S: 10, pult: 2e-3 }), atm(25, 21, 25, 25),
      ],
      scope: ['Chamber gauge', 'Fore-vacuum'],
    },
    {
      id: 'uhv', dx: 4, name: 'UHV: ion pump and leaks',
      notes: 'A turbo pumps the chamber down; the sputter-ion pump only becomes effective below ~10⁻⁵ mbar. Then close the gate valve. ' +
        'The final pressure is set by outgassing + leak: p = Q/S. Edit the leak rate or set the wall material to “Stainless, baked” (after a bake-out) to go deeper.',
      els: [
        E('chamber', 12, 10, 12, 5, { V: 20, A: 4000, mat: 'ss', name: 'UHV chamber' }),
        E('ion', 12, 10, 17, 10, { S: 100 }),
        E('gauge', 12, 10, 7, 10, { kind: 'ion', name: 'Ion gauge' }),
        E('leak', 12, 10, 8, 6, { QL: 1e-9 }),
        E('valve', 12, 10, 12, 15, { d: 6.3, name: 'Gate valve' }),
        E('turbo', 12, 15, 12, 21, { S: 80, tup: 60, dmm: 63 }),
        E('pipe', 12, 21, 18, 21, { d: 1.6, l: 100 }),
        E('rotary', 18, 21, 24, 21, { S: 5, pult: 1e-2, name: 'Scroll pump' }), atm(24, 21, 24, 25),
      ],
      scope: ['Ion gauge'],
    },
    {
      id: 'vent', dx: 4, name: 'Venting through an orifice (choked flow)',
      notes: 'Open the vent valve: air enters through a 1 mm orifice. As long as the chamber is below 0.528 × 1013 ≈ 535 mbar the flow is choked (eq. 1.29a): ' +
        'the throughput is constant and the pressure rises linearly. Then the flow slows down. Close the vent valve and open the pump valve to pump down again.',
      els: [
        E('chamber', 12, 10, 12, 5, { V: 20, mat: 'none', p0: 0.01, name: 'Chamber' }),
        E('gauge', 12, 10, 7, 10, { kind: 'cdg', fs: 1000, name: 'Diaphragm gauge' }),
        E('orifice', 12, 10, 18, 10, { dia: 1 }),
        E('valve', 18, 10, 24, 10, { open: false, d: 1, name: 'Vent valve' }), atm(24, 10, 27, 10),
        E('valve', 12, 10, 12, 15, { open: false, d: 2.5, name: 'Pump valve' }),
        E('rotary', 12, 15, 12, 21, { S: 10, pult: 2e-3 }), atm(12, 21, 12, 24),
      ],
      scope: ['Diaphragm gauge'],
    },
    {
      id: 'chiller', group: 'Cooling and pumps', sub: 'water', name: 'Chiller loop: two cooled parts in parallel',
      notes: 'Chiller supply 2.5 bar(g), 18 °C → 5 m hose ⌀10 mm → quick coupling → manifold. Branch A cools a motor (400 W, aluminium), ' +
        'branch B a frame (150 W, stainless steel). Return via coupling and hose to 0.5 bar(g). ' +
        'Double-click the throttle valve to change its opening and watch the flow split, the pressure drops and the part temperatures. ' +
        'Click a part or a flow meter to see Reynolds number, h, UA and the time constant. All velocities stay below 3 m/s; raise the supply pressure to see the design warnings.',
      els: [
        E('source', 2, 8, 2, 5, { p: barg(2.5), T: 18, name: 'Chiller supply' }),
        E('pipe', 2, 8, 9, 8, { dmm: 10, lm: 5, K: 1, ends: false }),
        E('gauge', 9, 8, 9, 11, { kind: 'mano', name: 'p supply' }),
        E('cvalve', 9, 8, 13, 8, { spec: 'kv', sw: false, Kv: 1.2, name: 'Coupling' }),
        E('wire', 13, 8, 13, 3), E('wire', 13, 8, 13, 13),
        E('lflow', 13, 3, 17, 3, { name: 'Flow A' }),
        E('lpart', 17, 3, 25, 3, { P: 400, m: 3, mat: 'al', dch: 8, Lch: 1.5, K: 4, name: 'Motor' }),
        E('cvalve', 25, 3, 30, 3, { spec: 'kv', Kv: 1.5, pos: 100, name: 'Throttle A' }),
        E('lflow', 13, 13, 17, 13, { name: 'Flow B' }),
        E('lpart', 17, 13, 25, 13, { P: 150, m: 12, mat: 'ss', dch: 6, Lch: 2, K: 6, name: 'Frame' }),
        E('cvalve', 25, 13, 30, 13, { spec: 'kv', Kv: 1.5, pos: 100, name: 'Valve B' }),
        E('wire', 30, 3, 30, 8), E('wire', 30, 13, 30, 8),
        E('cvalve', 30, 8, 34, 8, { spec: 'kv', sw: false, Kv: 1.2, name: 'Coupling' }),
        E('ltemp', 34, 8, 34, 11, { name: 'T return' }),
        E('pipe', 34, 8, 41, 8, { dmm: 10, lm: 5, K: 1, ends: false }),
        E('source', 41, 8, 41, 5, { p: barg(0.5), T: 18, name: 'Chiller return' }),
      ],
      scope: ['Motor', 'Frame'],
    },
    {
      id: 'pumpop', group: 'Cooling and pumps', sub: 'water', name: 'Pump operating point and throttling',
      notes: 'Centrifugal pump (H₀ 30 m, Q_max 40 l/min) draws from an open tank and pushes through 10 m of ⌀12 mm tube and a throttle valve. ' +
        'The operating point is where the pump curve meets the system curve. Change the valve opening (double-click) or the tube, ' +
        'or switch the pump type to positive displacement. Open the valve fully to see the velocity warning in the tube. Click the pump to switch it off.',
      els: [
        E('source', 4, 14, 4, 17, { p: barg(0), T: 20, name: 'Tank' }),
        E('lpump', 4, 14, 4, 7, { kind: 'centrifugal', H0: 30, Qmax: 40, name: 'Pump' }),
        E('gauge', 4, 7, 1, 7, { kind: 'mano', name: 'p pump' }),
        E('pipe', 4, 7, 14, 7, { dmm: 12, lm: 10, K: 2, ends: false }),
        E('lflow', 14, 7, 18, 7, { name: 'Flow' }),
        E('cvalve', 18, 7, 24, 7, { spec: 'kv', Kv: 2, pos: 60, name: 'Throttle valve' }),
        E('pipe', 24, 7, 24, 14, { dmm: 12, lm: 2, K: 1, ends: false }),
        E('source', 24, 14, 24, 17, { p: barg(0), T: 20, name: 'Tank return' }),
      ],
      scope: ['Flow', 'p pump'],
    },
    {
      id: 'lift', group: 'Cooling and pumps', sub: 'water', name: 'Pump fills a tank on the roof',
      notes: 'The pump draws water from a cistern 2 m below it and lifts it by 10 m into an open tank. The pressure behind the pump is the weight of the water column (about 0.1 bar per metre) plus friction: select the riser to see both shares. ' +
        'Switch the pump off: the check valve keeps the water in the riser. Change the height of the riser, its diameter or the shut-off head of the pump.',
      els: [
        E('source', 4, 19, 4, 22, { p: barg(0), T: 20, name: 'Cistern' }),
        E('pipe', 4, 19, 4, 9, { dmm: 28, lm: 4, dz: 2, K: 1, name: 'Suction line' }),
        E('lpump', 4, 9, 10, 9, { kind: 'centrifugal', H0: 20, Qmax: 60, name: 'Pump' }),
        E('check', 10, 9, 15, 9, { pcr: 20, spec: 'kv', Kv: 8, name: 'Check valve' }),
        E('gauge', 15, 9, 15, 13, { kind: 'mano', name: 'p riser' }),
        E('lflow', 15, 9, 20, 9, { name: 'Flow' }),
        E('pipe', 20, 9, 20, 1, { dmm: 22, lm: 14, dz: 10, K: 2, name: 'Riser' }),
        E('source', 20, 1, 24, 1, { p: barg(0), T: 20, name: 'Roof tank' }),
      ],
      scope: ['Flow', 'p riser'],
    },
    {
      id: 'leaktest', group: 'Compressed air and ventilation', name: 'Leak test by pressure drop',
      notes: 'A part with 2 l is filled to 6 bar (gauge), then the valve closes and the pressure is watched for one minute. Run cycle lists the pressure at the end of every step: ' +
        'the drop while measuring gives the leak, volume × pressure drop ÷ time. The leak rate of 20 ml/min is meant at 1 bar; at 6 bar about six times as much escapes. Change the leak rate or the volume, and see which drop your gauge would have to resolve. ' +
        'In a real test wait longer before measuring, until the temperature has settled; it is constant here.',
      els: [
        E('source', 3, 8, 3, 4, { p: barg(6), name: 'Shop air' }),
        E('valve', 3, 8, 10, 8, { dmm: 6, lmm: 20, open: false, name: 'Fill valve' }),
        E('chamber', 10, 8, 10, 13, { V: 2, name: 'Part' }),
        E('wire', 10, 8, 16, 8),
        E('gauge', 16, 8, 16, 4, { kind: 'mano', name: 'Pressure' }),
        E('leak', 16, 8, 21, 8, { QL: 0.337667, name: 'Leak' }),
      ],
      scope: ['Pressure'],
      cycle: [
        { name: 'Fill', set: [['Fill valve', true]], until: { kind: 'time', s: 5 } },
        { name: 'Settle', set: [['Fill valve', false]], until: { kind: 'time', s: 10 } },
        { name: 'Measure', set: [], until: { kind: 'time', s: 60 } },
      ],
    },
    {
      id: 'hydr', group: 'Hydraulics', sub: 'oil46', speed: 0, name: 'Hydraulic power unit with cylinder',
      notes: 'Gear pump 10 l/min → 4/2 valve → cylinder ⌀40/25 × 300 mm that works against 10 kN (the weight of 1 t). The speed is flow ÷ piston area, the pressure is load ÷ area: about 80 bar. At the end of the stroke the oil has nowhere to go and the relief valve opens at 120 bar. The throttle keeps the load from running ahead on the way back. ' +
        'Click the valve to move the cylinder; Run cycle measures both strokes. Change the load, the flow of the pump or the diameters.',
      Tamb: 40,
      els: [
        E('source', 0, 15, 0, 18, { p: barg(0), T: 40, name: 'Tank' }),
        E('lpump', 0, 15, 0, 8, { kind: 'positive', Qset: 10, prelief: 200, name: 'Pump' }),
        E('gauge', 0, 8, 0, 4, { kind: 'mano', name: 'p pump' }),
        E('wire', 0, 8, 8, 8),
        E('relief', 8, 8, 8, 15, { pset: barg(120), spec: 'kv', Kv: 0.5, name: 'Relief valve' }),
        E('source', 8, 15, 8, 18, { p: barg(0), T: 40, name: 'Tank' }),
        E('wire', 8, 8, 17, 8),
        E('valve4', 17, 8, 24, 8, { spec: 'kv', Kv: 3, tsw: 0.05, name: '4/2 valve' }),
        E('source', 17, 11, 17, 15, { p: barg(0), T: 40, name: 'Tank' }),
        E('needle', 30, 8, 24, 8, { back: true, amax: 40, open: 6, name: 'Lowering throttle' }),
        E('wire', 30, 8, 30, 5),
        E('pipe', 24, 11, 39, 11, { dmm: 10, lm: 2, name: 'Hose B' }),
        E('wire', 39, 11, 39, 5),
        E('cyl', 30, 5, 39, 5, { dbore: 40, drod: 25, stroke: 300, load: 10000, mass: 100, fric: 200, name: 'Cylinder' }),
      ],
      scope: ['Cylinder', 'p pump'],
      cycle: [
        { name: 'Extend', set: [['4/2 valve', true]], until: { kind: 'value', el: 'Cylinder', op: '>', v: 299.9 } },
        { name: 'Retract', set: [['4/2 valve', false]], until: { kind: 'value', el: 'Cylinder', op: '<', v: 0.1 } },
      ],
    },
    {
      id: 'accu', group: 'Hydraulics', sub: 'oil46', speed: 0, name: 'Accumulator for a fast stroke',
      notes: 'A small gear pump (3 l/min) fills the accumulator between the strokes, up to the relief valve at 120 bar. When the valve switches, the oil of the accumulator moves the cylinder in less than a second; the pump alone would need more than seven. ' +
        'Run cycle measures filling and stroke. Try a smaller accumulator or another precharge: it has to stay below the pressure that the load needs, otherwise the accumulator is empty before the stroke ends.',
      Tamb: 40,
      els: [
        E('source', 0, 15, 0, 18, { p: barg(0), T: 40, name: 'Tank' }),
        E('lpump', 0, 15, 0, 8, { kind: 'positive', Qset: 3, prelief: 200, name: 'Pump' }),
        E('wire', 0, 8, 9, 8),
        E('relief', 9, 8, 9, 15, { pset: barg(120), spec: 'kv', Kv: 0.5, name: 'Relief valve' }),
        E('source', 9, 15, 9, 18, { p: barg(0), T: 40, name: 'Tank' }),
        E('wire', 9, 8, 15, 8), E('accu', 15, 8, 15, 4, { V: 2, ppre: barg(60), gasn: 'fast', name: 'Accumulator' }),
        E('gauge', 9, 8, 9, 4, { kind: 'mano', name: 'p supply' }),
        E('wire', 15, 8, 20, 8),
        E('valve4', 20, 8, 27, 8, { spec: 'kv', Kv: 1, tsw: 0.05, name: '4/2 valve' }),
        E('source', 20, 11, 20, 15, { p: barg(0), T: 40, name: 'Tank' }),
        E('needle', 33, 8, 27, 8, { back: true, amax: 40, open: 20, name: 'Speed controller' }),
        E('wire', 33, 8, 33, 5),
        E('pipe', 27, 11, 42, 11, { dmm: 10, lm: 2, name: 'Hose B' }),
        E('wire', 42, 11, 42, 5),
        E('cyl', 33, 5, 42, 5, { dbore: 40, drod: 25, stroke: 300, load: 7000, mass: 100, fric: 200, name: 'Cylinder' }),
      ],
      scope: ['Cylinder', 'p supply'],
      cycle: [
        { name: 'Fill the accumulator', set: [['4/2 valve', false]], until: { kind: 'value', el: 'p supply', op: '>', v: 115 } },
        { name: 'Extend', set: [['4/2 valve', true]], until: { kind: 'value', el: 'Cylinder', op: '>', v: 299.9 } },
        { name: 'Retract', set: [['4/2 valve', false]], until: { kind: 'value', el: 'Cylinder', op: '<', v: 0.1 } },
      ],
    },
    {
      id: 'loop', group: 'Cooling and pumps', sub: 'eg30', name: 'Closed cooling loop with radiator',
      notes: 'Pump, cooled part with 800 W, radiator with a fan and a small tank that sets the pressure of the loop. The part warms up until the radiator gives off as much heat as comes in. ' +
        'Change the heat load, the U·A value of the radiator or the temperature of the surroundings, and read the temperature the part ends at under “Steady state…”. Click the pump to see what happens without flow.',
      Tamb: 25,
      els: [
        E('source', 4, 14, 4, 18, { p: barg(0.2), name: 'Tank' }),
        E('lpump', 4, 14, 4, 7, { kind: 'centrifugal', H0: 8, Qmax: 25, name: 'Pump' }),
        E('wire', 4, 7, 4, 4), E('lflow', 4, 4, 10, 4, { name: 'Flow' }),
        E('pipe', 10, 4, 17, 4, { dmm: 10, lm: 2, ends: false }),
        E('lpart', 17, 4, 25, 4, { P: 800, m: 3, mat: 'al', dch: 8, Lch: 1.2, K: 5, T0: 25, name: 'Heat sink' }),
        E('ltemp', 25, 4, 28, 4, { name: 'T hot' }),
        E('pipe', 25, 4, 25, 14, { dmm: 10, lm: 2, ends: false }),
        E('radiator', 25, 14, 14, 14, { UA: 60, dmm: 10, lm: 4, K: 5, name: 'Radiator' }),
        E('pipe', 14, 14, 4, 14, { dmm: 10, lm: 1, ends: false }),
      ],
      scope: ['Heat sink', 'T hot'],
    },
    {
      id: 'cooldown', group: 'Cooling and pumps', sub: 'water', name: 'Cool-down time of a hot part',
      notes: 'A 10 kg aluminium plate starts at 60 °C (no heat load). Click “Coolant valve” to start the flow – the timer on the part stops at 25 °C. ' +
        'Try a larger channel, a longer channel or a different substance (top bar) and compare the cool-down times.',
      els: [
        E('source', 2, 8, 2, 5, { p: barg(3), T: 18, name: 'Supply' }),
        E('pipe', 2, 8, 9, 8, { dmm: 6, lm: 3, K: 1, ends: false }),
        E('cvalve', 9, 8, 14, 8, { spec: 'kv', Kv: 1, open: false, name: 'Coolant valve' }),
        E('lpart', 14, 8, 22, 8, { P: 0, m: 10, mat: 'al', dch: 8, Lch: 2, K: 4, T0: 60, target: 25, tdir: 'down', name: 'Plate' }),
        E('ltemp', 22, 8, 22, 11, { name: 'T out' }),
        E('pipe', 22, 8, 29, 8, { dmm: 6, lm: 3, K: 1, ends: false }),
        E('source', 29, 8, 29, 5, { p: barg(0), T: 18, name: 'Return' }),
      ],
      scope: ['Plate', 'T out'],
      cycle: [
        { name: 'Cool down to 25 °C', set: [['Coolant valve', true]], until: { kind: 'value', el: 'Plate', op: '<', v: 25 } },
      ],
    },
    {
      id: 'fridge', group: 'Refrigeration and boiling', sub: 'R134a', name: 'Refrigerator (R134a)',
      notes: 'Compressor, condenser on the back, expansion valve and evaporator in the cooled compartment, filled with 120 g R134a. The compartment starts at room temperature and gains 1.5 W per kelvin through its insulation. ' +
        'Watch how the evaporator takes in heat at low temperature and the condenser gives it off at high temperature. Run cycle: the compressor cools to 5 °C, pauses until 8 °C and cools again, like a thermostat. ' +
        'Open the p–h diagram to see the cycle; the inspector of the compressor shows power and COP.',
      Tamb: 25,
      els: [
        E('compressor', 24, 16, 24, 8, { disp: 3, rpm: 2900, c: 5, eta: 40, name: 'Compressor' }),
        E('condenser', 24, 4, 8, 4, { UA: 14, dmm: 5, lm: 9, name: 'Condenser' }),
        E('wire', 24, 8, 24, 4), E('receiver', 8, 4, 2, 4, { V: 0.15, fill: 120, name: 'Receiver' }),
        E('pipe', 8, 4, 8, 9, { dmm: 4, lm: 1, ends: false }),
        E('txv', 8, 9, 8, 14, { dia: 0.4, sh: 4, band: 6, tau: 20, name: 'Expansion valve' }),
        E('wire', 8, 14, 8, 18),
        E('evaporator', 8, 18, 24, 18, { UA: 10, med: 'space', C: 15, UAi: 1.5, load: 0, dmm: 6, lm: 8, name: 'Compartment' }),
        E('wire', 24, 18, 24, 16),
        E('gauge', 24, 4, 28, 4, { kind: 'mano', name: 'High pressure' }),
        E('gauge', 24, 18, 28, 18, { kind: 'mano', name: 'Low pressure' }),
      ],
      scope: ['Compartment', 'High pressure', 'Low pressure'],
      cycle: [
        { name: 'Cool to 5 °C', set: [['Compressor', true]], until: { kind: 'value', el: 'Compartment', op: '<', v: 5 }, max: 20000 },
        { name: 'Pause until 8 °C', set: [['Compressor', false]], until: { kind: 'value', el: 'Compartment', op: '>', v: 8 }, max: 20000 },
        { name: 'Cool to 5 °C again', set: [['Compressor', true]], until: { kind: 'value', el: 'Compartment', op: '<', v: 5 }, max: 20000 },
      ],
    },
    {
      id: 'boiling', group: 'Refrigeration and boiling', sub: 'water', name: 'Water boils in a heated part',
      notes: 'Water at 60 °C flows slowly through a part heated with 3 kW. At 2 bar absolute water boils at 120.2 °C: once the outlet reaches this ' +
        'temperature, it stays there and the heat goes into evaporation. The steady state follows from the energy balance: heat = flow × (heating to 120.2 °C + vapour share × heat of evaporation). ' +
        'Open the throttle or lower the heat load and the water stays liquid.',
      els: [
        E('source', 2, 8, 2, 5, { p: 5000, T: 60, name: 'Supply' }),
        E('cvalve', 2, 8, 8, 8, { spec: 'kv', Kv: 0.01, name: 'Throttle' }),
        E('lflow', 8, 8, 13, 8, { name: 'Flow' }),
        E('lpart', 13, 8, 21, 8, { P: 3000, m: 1, mat: 'cu', dch: 8, Lch: 2, K: 4, T0: 60, name: 'Heater' }),
        E('ltemp', 21, 8, 21, 11, { name: 'T outlet' }),
        E('pipe', 21, 8, 28, 8, { dmm: 20, lm: 1, ends: false, name: 'Outlet' }),
        E('source', 28, 8, 28, 5, { p: 2000, T: 60, name: 'Return' }),
      ],
      scope: ['Heater', 'T outlet'],
    },
    {
      id: 'flash', group: 'Refrigeration and boiling', sub: 'R134a', name: 'R134a evaporates behind an expansion valve',
      notes: 'Liquid R134a at 10 bar and 30 °C (vapour pressure 7.70 bar) is throttled to 3 bar, as in the expansion valve of a refrigerator. ' +
        'Before the valve it stays liquid; behind it about a fifth evaporates and the mixture cools down to 0.7 °C, although no heat is taken away: the enthalpy stays the same. The p–h diagram shows this as a vertical line.',
      els: [
        E('source', 2, 8, 2, 5, { p: 10000, T: 30, name: 'Condenser outlet' }),
        E('pipe', 2, 8, 9, 8, { dmm: 6, lm: 2, ends: false }),
        E('ltemp', 9, 8, 9, 11, { name: 'T before' }),
        E('cvalve', 9, 8, 15, 8, { spec: 'kv', Kv: 0.02, name: 'Expansion valve' }),
        E('ltemp', 15, 8, 15, 11, { name: 'T behind' }),
        E('pipe', 15, 8, 22, 8, { dmm: 10, lm: 2, ends: false }),
        E('source', 22, 8, 22, 5, { p: 3000, T: 30, name: 'Evaporator' }),
      ],
      scope: ['T before', 'T behind'],
    },
  ];

  for (const ex of EXAMPLES) for (const e of ex.els) {
    e.x1 += ex.dx || 0; e.x2 += ex.dx || 0;
    for (const k of ['x1', 'y1', 'x2', 'y2']) e[k] *= 16;
  }
  G.VAC_EXAMPLES = EXAMPLES;
})(typeof window !== 'undefined' ? window : globalThis);
