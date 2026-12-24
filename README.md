# FluidCircuit – circuit simulator for gases, vacuum and liquids

**[Open FluidCircuit](https://janicsc.github.io/FluidCircuit/)** – free, in the browser, for desktop PCs.

![Vacuum chamber example: circuit, inspector and scope](docs/screenshot.png)

An interactive simulator in the style of Falstad's circuit simulator, with one mode. Choose the substance; its
pressure and temperature decide whether the circuit is calculated as a gas or a liquid:

- **Gas and vacuum** – chambers, tubing, fittings, datasheet valves (ISO 6358 C/b,
  Kv, Cv), pumps, gauges and flow meters: pump-down and vent times (e.g. of a small vacuum chamber),
  with a cycle timer on each gauge.
- **Liquid** – hoses, quick couplings, valves (Kv), centrifugal and gear
  pumps, supply/return, flow meters and cooled parts: flow split, pressure drop,
  coolant and part temperatures, cool-down times.

Pressures/temperatures are shown in colour, flow as moving dots, with a scope.

Tested in Chromium (the engine of Chrome and Edge), Firefox and WebKit (the engine of Safari) on a desktop PC.
Safari deletes the data of a page after 7 days of use without a visit to it, so keep important circuits there as a
file, too.

Open `index.html` in a browser – no installation, no dependencies. Everything is calculated in the
browser; circuits are stored there and in the files you save, nothing is sent to a server.

## Substance and state

- Substances: air, N₂, O₂, Ar, He, H₂, water, CO₂, R134a, propane, water–glycol 30 %,
  Galden HT135, hydraulic oil ISO VG 32 and 46 (at 40 °C) and an own liquid. One substance per circuit.
- The vapour pressure curve decides the state at each supply and chamber. If one of
  them starts liquid, the circuit is calculated as a liquid, otherwise as a gas. The
  state is shown next to the substance, the reason in the inspector; it can also be
  set by hand. Air, glycol mixtures, Galden, hydraulic oil and the own liquid have no change of state.
- Tubes, valves, fittings, supplies, pressure gauges and flow meters work with both. Parts that do
  not fit (e.g. a turbo pump with water) stay in the circuit, greyed out and left out
  of the calculation.
- **Evaporation and condensation are calculated** for N₂, O₂, Ar, water, CO₂, R134a and
  propane as soon as a liquid reaches its boiling point or a refrigeration part is in
  the circuit (see below). Otherwise – helium, hydrogen, glycol mixture, own liquid, a
  state set by hand, a gas that would condense – the parts are marked red with the
  boiling point.
- Pressures are stored in mbar absolute. Liquids are shown in bar(g). Gases are shown in mbar absolute, compressed
  air (a supply or chamber above the atmosphere, no vacuum pump) in bar(g), circuits with a fan in Pa(g);
  Options offers mbar, bar(g), Pa(g), Pa, Torr and psi(g).
- Tables: `js/substance-data.js`, generated from CoolProp by
  `validation/substance_tables.py` (vapour pressure, density, viscosity, heat capacity,
  conductivity and enthalpy on the saturation line; pressure–enthalpy tables with
  temperature, density and entropy; thin-gas properties).
- Limits: gases are ideal, so dense vapour (R134a, propane or CO₂ at several bar)
  deviates; a gas has the temperature of the circuit everywhere; ice is not covered;
  the ionization gauge has no correction factor for R134a and propane.
- Files, projects and saved parts of the earlier version with two modes are converted
  when opened. If both modes held a circuit, the other one is kept as a project.

## Change of state and refrigeration

- Each point has a pressure and an enthalpy; temperature, density and vapour share
  follow from the table. Mass and energy are balanced at every point, so a closed
  circuit keeps its filling.
- Parts: compressor (displacement, speed, dead volume, isentropic efficiency),
  condenser, thermostatic expansion valve, evaporator (cooled compartment or a fixed
  temperature), receiver with the filling. A thin pipe serves as a capillary tube.
- Example “Refrigerator (R134a)”: cools to 5 °C, pauses until 8 °C and cools again. The
  **p–h diagram** shows the cycle live; the inspector shows power and COP.
- Checked against published refrigeration cycles, see `docs/VALIDATION.md`.
- Limits: liquid and vapour flow at the same speed and are in equilibrium; one U·A value
  for the whole heat exchanger; pipes exchange no heat; the expansion valve senses the
  superheat at the compressor inlet; pressures up to 95 % of the critical pressure (no
  transcritical CO₂); no ice; no oil in the refrigerant. Some unusual circuits (e.g. several
  compressors and expansion valves without a sensible flow path) do not converge; their
  parts are then marked and keep the last state. On slow computers the clock runs
  slower than the chosen speed.

## Analogy

| Electric circuit | Vacuum circuit |
| --- | --- |
| voltage | pressure p (mbar) |
| current | throughput q = pV flow (mbar·l/s) |
| conductance | conductance C (l/s), q = C·Δp |
| capacitor | chamber volume V (l) |
| voltage source | atmosphere / gas supply |
| current source | gas inlet (MFC), leak, wall outgassing |

## Components

Pipes, valves and fittings (one part: bore, C/b, Kv, Cv, K or smallest diameter; switched
or not), 3/2 valve, 4/2 or 5/2 valve, cylinder, speed controller, vacuum ejector, suction cup, fan, check valve, pressure regulator, relief / safety valve, needle / leak valve, orifice, chamber (with wall
outgassing), atmosphere/gas supply, leak, mass-flow controller, backing pump (rotary
vane, scroll, diaphragm; typical ones in the library), Roots pump, turbomolecular pump, diffusion pump,
cryopump, sputter-ion pump, Pirani / ionization / capacitance / combination gauges,
radiator / heat exchanger for liquids, flow meter (sl/min at 20 °C and 1013 mbar, below 0.01 sl/min in mbar·l/s).

## Physics

Based on Leybold, *Fundamentals of Vacuum Technology*:

- Tubes: molecular flow with the Clausing transmission probability (Santeler,
  < 1 %), transition via the Knudsen factor of eq. 1.26; viscous flow as
  compressible isothermal pipe flow (Crane TP-410) with exact Colebrook friction,
  roughness, loss coefficients K and choking; elbows via effective length (1.32).
- Bends of a pipe (number, angle, radius of the centre line): K in viscous flow and for
  liquids after Rennels & Hudson, *Pipe Flow* (2012), at Re = 10⁵ and without its wall
  friction term, because the pipe length includes the bends; 90° at r/d = 1.5 gives
  K ≈ 0.18, a sharp corner 0.84. In molecular flow only the angle counts (1.32).
- 3/2 valve: two paths (1–2 and 2–3), each calculated like a valve with its own flow
  value; normally closed or normally open, with a switching time during which both paths
  are briefly open or briefly closed.
- Valves/fittings with datasheet values: ISO 6358 (C, b), VDI/VDE 2173 (Kv), Cv.
- Valves/fittings without a datasheet ("Smallest diameter"): the narrowest
  diameter of the flow path plus two choices, each explained in the inspector:
  - *Edge at the smallest diameter*: **rounded / smooth** (Cd 1.0 – push-in
    fittings where the tube bore is the narrowest point, nozzles, chamfered bores)
    or **sharp-edged bore** (Cd 0.85 – drilled restrictors, valve seats; measured
    0.84–0.86).
  - *Flow path*: **straight through** (× 1.0) or **90° elbow** (× 0.85; SMC KQ2
    catalogue, elbow vs. straight of the same size −13…−17 %).

  Choked flow = 20·A·p₁ × Cd × shape, i.e. C ≈ 0.2·Cd·shape·A[mm²] dm³/(s·bar),
  choked below p₂/p₁ ≈ 0.53. Accuracy about ±10–15 % (worse below 1 mm, where the
  real bore differs from the drawing); a datasheet C, b is always better. Basis:
  `validation/step-cb/README.md` (14 measured orifices, 1D model and CFD).
- Orifices: molecular C = 11.6·A l/s (1.30); viscous Prandtl formulas incl. choked
  flow below p₂/p₁ = 0.528 (1.29) times a discharge coefficient (sharp-edged 0.86,
  nozzle ≈ 0.97); the transition follows the measurements of Fujimoto & Usami.
- Gas type: conductance factors (Table 1.1), ionization-gauge correction (Table 3.2).
- Outgassing: Table X rates, q ∝ t^−α, clock restarts on venting.
- Pumps: Q = S(p_in)·(p_in − p_out/K(p_out)) – ultimate pressure, Roots compression,
  turbo run-up and fore-vacuum limit (log K₀ ∝ √M), diffusion-pump critical backing
  pressure, cryopump capacity, ion-pump start pressure.
- Backing pumps take an optional speed curve S(p) from the datasheet (table of
  points in the units of the datasheet, log-p interpolation). Dry pumps reach their nominal speed only around 1–10 mbar;
  with the nominal value alone, pump-down times come out 20–30 % short.
- Choked tube flow: the exit pressure is solved directly from the pipe equation (Newton).
- Solver: nodal analysis, backward Euler with Newton iterations and dense LU –
  stable across 13 decades of pressure. The solver chooses the length of its steps itself: a chamber changes by about
  2 % per step, a piston moves by at most 2 % of its stroke. Results therefore do not depend on the simulation speed;
  on slow computers the clock runs slower. A step without a solution is reported as a warning at the part.

Pipes with a liquid can rise or fall: the weight ρ·g·h of the column is added to the friction. It is not counted while
a substance evaporates. The other parts are level.

Not covered: adiabatic cooling during fast pump-down, water hammer, heat conduction between parts.

How far results are off is summed up in the program under Help › How accurate is it?
Pump curves are generic – enter datasheet values. Validation against reference
tools and published cases: see `docs/VALIDATION.md`.

### Cylinder, 4/2 valve, ejector, suction cup and fan

- Cylinder: mass × acceleration = pressure forces − load − spring − friction, solved with the pressures in one implicit
  step; the step is divided while the piston moves. Gas keeps its temperature (isothermal), p·V is kept exactly. Seals:
  constant friction plus 0.3 bar per m/s. No end cushioning. Not available while a substance evaporates.
- 4/2 valve: four paths (P–A, P–B, A–R, B–R), each calculated like a valve. The exhausts 3 and 5 of a 5/2 valve are one port.
- Speed controller: needle valve with a check valve beside it, fully open against the drawing direction.
- Vacuum ejector: consumption as through a nozzle with b = 0.5; suction flow falls in a straight line from its datasheet value
  to zero at the highest vacuum, which is proportional to the supply pressure (gauge). Without supply V is open to the exhaust.
- Suction cup: holding force = (1013 mbar − p) · area; leakage proportional to the vacuum; without a workpiece open through its bore.
- Fan: Δp = p_max·(1 − (V/V_max)²) from the two ends of the datasheet curve; stopped, the same resistance.

## Parts that open by themselves

Check valve, pressure regulator and relief valve are calculated like a valve with their flow data (C/b, Kv, Cv or
smallest diameter), whose opening follows from the pressures in a straight line and which lets nothing flow back:

- Check valve: starts to open at its opening pressure, fully open at three times that value.
- Pressure regulator: closed at the set outlet pressure, fully open at the entered drop below it (droop). Not relieving.
- Relief valve: starts to open at the set inlet pressure, fully open 10 % (gauge) above it.

A running pump with an open end and a liquid circuit without a tank or supply are reported. A turbo pump keeps its speed
up to its max. fore-vacuum pressure; above it the speed falls in a straight line and is zero at twice the limit.

## Physics of liquids

- Tube: Darcy–Weisbach, laminar 64/Re, turbulent exact Colebrook–White with
  roughness (bridge Re 2000–2300), minor losses K·ρv²/2.
- Fittings/valves: Δp = ρ/1000·(Q/Kv)² (Q m³/h, Δp bar) or K at a bore.
  A pressure drop at a given flow (filters, couplings) is converted to a Kv.
- Fittings without a datasheet ("Smallest diameter"): Δp = K·ρv²/2 at the narrowest
  diameter, with the same two choices as with gases, each explained in the inspector:
  - *Edge at the smallest diameter*: **rounded / smooth** (K 1.05 = 0.05 inlet + 1 exit)
    or **sharp-edged bore** (K 1.5 = 0.5 inlet + 1 exit; bores ≥ about 2 diameters long,
    a thin orifice plate has K ≈ 2.7).
  - *Flow path*: **straight through** (+ 0) or **90° elbow** (+ 0.9).

  Textbook values (Crane TP-410), not checked against measured fittings. If the fitting
  is no narrower than the hose, use "Loss coefficient K" instead (elbow ≈ 0.9), since no
  inlet and exit loss occurs there. A datasheet Kv is always better.
- Centrifugal pump Δp = ρgH₀(1 − (Q/Q_max)²); positive displacement with relief.
  Instead, both take a pump curve: points of flow over pressure from the datasheet (bar, kPa, MPa, psi, m;
  l/min, l/s, m³/h, gpm), joined by a smooth line without overshoot (monotone cubic). Below the first point the flow
  is held; above the last one it goes on straight to zero (at most twice the pressure) with a warning. The points
  hold for water: the pressure of a centrifugal pump grows with the density.
- Cooled part: lumped m·c, heat load, channel h from Nu (VDI Heat Atlas G1:
  laminar with entrance effects, Gnielinski turbulent), ε-NTU coolant heating. The heat balances of all parts are solved together with
  those of the liquid (SDIRK2, second order), so closed circuits keep the energy balance as well.
  Or from the datasheet: thermal resistance to the coolant inlet, Rth = 1/(ε·ṁ·cp), and pressure drop at one flow of water.
- Hydraulic motor: Δp = 2π·T/V + friction (2 bar at 1500 rpm), n = Q/V, each with the root of the overall efficiency; no inertia.
- Cylinder pulled by its load faster than liquid flows in: the pressure stays a little above the vapour pressure, a cavity forms and is filled again.
- Accumulator, expansion vessel: p·Vⁿ of the precharged gas is constant, n = 1 (slow) or 1.4 (fast); empty below the precharge pressure.
- Radiator / heat exchanger: ε-NTU against air or water of constant temperature with one U·A value.
- The liquid stores heat: the content of a line has the temperature at its outlet, that of a channel a mean of inlet and cooled part, a tank holds the volume given for it. Changes
  of temperature therefore arrive smeared, not as a sharp front. Boiling is only reported in closed circuits.
- Coolant temperature is carried with the flow and mixed at junctions.
- Fluids: water 20/40 °C, water–glycol 30 %, propylene glycol 30 %, Galden, hydraulic oil ISO VG 32/46 at 40 °C.

## Controls

Pick a component (parts list on the left, the Parts library or its key), drag on the grid. The search field also knows
everyday names (compressed air, safety valve, heat sink) and names the state a part needs. Click valves/pumps to switch,
double-click to edit, right-click for more (scope, reverse, duplicate). Ctrl+S = save as project, Ctrl+Z/Y,
Ctrl+C/V, Del, Space = pause/run, Home = reset, − and + = simulation speed, wheel = zoom, Alt/middle-drag = pan.
Keys 1, 2, 3 hide and show parts, scope and properties, 0 shows the drawing only; the borders between the panels can be dragged.
Values can be typed with a unit (`7 bar`, `700 kPa`, `2.5 cm`); they are converted to the unit of the field.
A moved part takes its lines along (Ctrl-drag: without them). A valve, pump or fitting drawn or dropped on a tube is inserted into it.

## Design report (PDF)

File › Download PDF report writes an A4 report: circuit diagram, cycle with step
times and a pressure (or temperature) curve, steady state with pump operating
points, design warnings, all input values and the basis of calculation. The cycle
and steady state are recalculated from the reset circuit, so the report does not
depend on the live simulation.

The circuit itself is embedded in the PDF as the attachment `circuit.json`
(visible only in a viewer's attachments panel). File › Open file… (Ctrl+O), or
dropping the PDF on the circuit, restores the circuit, cycle, notes and scope
settings – also after another program re-saved the PDF with compressed streams.

Files, pasted circuits and imported parts are checked when opened (`js/circuit-file.js`):
only known fields with valid values are taken over. Replaced values are listed in a dialog.

## Sharing by link

File › Share link… packs the whole circuit into the part of the address after `#`
(`js/share-link.js`), typically 80 to 310 characters including the address, plus
the notes if wanted. No server is involved, so it works on any static host such as
GitHub Pages, but not in the claude.ai viewer or from a local file. Opening a link
goes through the same check as files; the circuit that was open is kept as a project.

The link format is frozen: links that people have sent must still open in later
versions. New parts, values or defaults need no change to it. `test/share-link.test.js`
holds old links to guard this.

## Tests

```
node test/build.test.mjs         # js/core.js matches src/core (needs npm install)
node test/check-links.test.mjs   # no links to Claude conversations in files, commits and pull requests
node test/open-pr.test.mjs       # when a workflow opens a pull request, and with which text
node test/already-tested.test.mjs # when main needs no second test after a merge
node test/physics.test.js
node test/drawing.test.js          # moving parts with their lines, inserting parts into tubes
node test/line-flow.test.js        # flow through connections and leads, shown as moving dots
node test/circuit-file.test.js     # files from outside: invalid or manipulated content
node test/share-link.test.js     # links that were sent earlier still open
node test/liquid.test.js
node test/cylinder.test.js       # cylinder, 4/2 valve, speed controller, fan
node test/vacuum-handling.test.js # vacuum ejector, suction cup
node test/control.test.js        # check valve, regulator, relief valve, radiator, closed cooling loops, open pump ends
node test/substances.test.js      # state and change of state against published values, old files
node test/refrigeration.test.js # evaporation, condensation, published refrigeration cycles
node test/validation.test.js     # reference cases, see docs/VALIDATION.md
node test/experiments.test.js    # published measurements reproduced, see docs/VALIDATION.md
node test/e2e.test.js            # browser UI tests (Playwright)
node test/walkthrough.test.js    # every example, dialog and menu (desktop), 3 × 500 random actions, task efficiency
node test/guidelines.test.js     # one check per applicable ux-guidelines.com rule (docs/UX.md)
node test/safari.test.mjs        # short test in the real Safari (macOS) or WebKitGTK (Linux), no packages needed
```

Other features: steady state with pump operating points, pump curves in the
pump dialog, value editing in the side panel, named projects, a kept reference
run in the scope, and complete keyboard operation of the editor.

`npm test` runs all of them except the Safari test, several files at the same time (`test/run.mjs`). `BROWSER=firefox` or `BROWSER=webkit` runs the three browser
suites in another browser (first `npx playwright install firefox webkit`); GitHub runs them in all three with the one-file version, and in Chromium also with the separate files. The tool targets desktop PCs; phones are not tested. The browser suite drives the real UI: tour, grouped
toolbar and keyboard menus, drawing/undo, edit dialog validation, parts library,
empty state, every example, substance and state, old files, persistence, reduced motion, keyboard-only editing, projects,
reference run, WCAG AA text contrast everywhere – and checks the numbers the UI
shows against references: pump-down time V/S·ln(p0/p) (Leybold 2.36) for three
pump sizes via “Compare variants”, Kv flow per IEC 60534, a centrifugal pump against a Kv valve
(intersection of pump and system curve), and the live pump-down and vent cycle against
the headless engine. UX rules follow ux-guidelines.com (Nielsen, Shneiderman,
WCAG/POUR, Fitts, Doherty, alarm fatigue, progressive disclosure).

## Development

The calculation core is TypeScript (`src/core`), the interface JavaScript (`js`). The built core
`js/core.js` is committed, so the page also opens without a build. After a change in `src/core`:

```
npm install
npm run build                  # src/core → js/core.js
npm run build -- --bundle      # also dist/fluidcircuit.html, the whole tool in one file
npm run typecheck
```

What the interface knows about a type of part (symbol, readings, fields in use, usual values) is one entry in `js/parts.js`;
its calculation is in `src/core`.

| File in `js` | Content |
|---|---|
| `app.js` | circuit with undo, mouse and keyboard, menus, main loop; puts the files below together |
| `parts.js`, `presets.js` | types of parts, parts list |
| `circuit-view.js`, `colours.js`, `drawing.js` | drawing of the circuit, colours, moving and joining parts |
| `inspector.js`, `units.js`, `valve.js` | readings and fields of a part, numbers typed with a unit, valve / fitting |
| `scope.js`, `cycle.js`, `analysis.js` | curves over time, cycle editor, steady state and variants |
| `design-report.js`, `report.js` | content of the PDF report, writing the PDF |
| `library.js`, `catalog.js`, `examples.js` | parts library, built-in parts, examples |
| `files.js`, `circuit-file.js`, `share-link.js`, `projects.js` | opening files and links, checking them, link format, saving in the browser |
| `panels.js`, `help.js`, `tour.js` | panels, help texts, quick tour |

GitHub runs the tests for every pull request (`.github/workflows/test.yml`). After a merge `.github/workflows/pages.yml`
tests `main` and publishes it to GitHub Pages only if the tests pass; if the pull request was tested with exactly this
content, it is published at once. What gets published is the one-file version, so that a browser cannot mix cached files of
two versions. `.github/workflows/open-pr.yml` opens a pull request for a `claude/` branch when the message of its last
commit has the line `Pull-Request: open`. Unfinished branches can be tested with Actions > Tests > "Run workflow": failed
tests show in the jobs, but the run passes and sends no email.

## Sources and accuracy

Data and fonts from others are listed in [`THIRD-PARTY.md`](THIRD-PARTY.md). Product and company names belong
to their owners; there is no connection with them. Results are estimates without warranty: check them against
datasheets and measurements before you build or order something, especially where pressure is a hazard.

## Licence

MIT, see [`LICENSE`](LICENSE). Material from others keeps its own terms (`THIRD-PARTY.md`).
