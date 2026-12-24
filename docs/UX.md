# UX review against ux-guidelines.com

All 84 references of https://www.ux-guidelines.com (fetched 2026-12-15) were read
and applied to FluidCircuit, an engineering editor for vacuum and cooling
circuits. Each row gives the verdict and what was found or changed. The interface tests (`test/ui-*.test.js`) check how the
program behaves, for example undo, keyboard, contrast and error messages. Matters of taste and wording are not tested.
Rules marked n/a do not apply to this kind of application; the reason is given.
The tool is designed for desktop PCs only; phone and touch use is out of scope and not tested.
The app was also walked through in the browser (every dialog, with a gas and a liquid) and the problems found there were fixed (see the end).

## Layout by workflow

The screen is ordered as the work flows, left to right and top to bottom, like an IDE or a schematic editor (Jakob's law):

| Workflow step | Region | Why there |
|---|---|---|
| 1 Build | **Parts palette, left**: every part visible, grouped, with its key; "Find a part" filter | recognition rather than recall; no dropdowns to open (Hick, Fitts) |
| 2 Set values | **Inspector, right**: the selected part's live values and parameters (labels above full-width fields), Show in scope, Delete, all options; with nothing selected: gas/coolant, ambient temperature, notes | stays on the selection; does not jump with the mouse (change blindness) |
| 3 Simulate | **Top bar**: Pause/Run, Reset, time, speed in fixed steps | global commands, always visible, like a play bar |
| 4 Observe | **Canvas, centre**, with a hover tooltip of live values and the colour scale; **scope** below | values next to the part being looked at (proximity) |
| 5 Analyse | **Cycle & analysis, bottom right**: Run/Edit cycle, step times, Steady state, Compare variants | next to the scope, where the results are read; folds away |
| 6 Document | **File › Download PDF report**; the PDF carries the circuit, **File › Open file…** (Ctrl+O) or a drop on the circuit continues from it | one file for the review and for the next iteration; nothing to keep in sync |

**Appearance: a control cabinet.** The grey surface (after RAL 7035, the usual cabinet colour) holds everything that is
operated or set. The screens show only what the simulation reports: circuit, scope, clock and the live values of the
selected part. So a glance tells input from result. The panel follows the light or dark setting of the system (dark: anthracite after RAL 7016); the screens are white or nearly black. On white, the pressure and temperature colours are darkened hue by hue to a contrast of at least 3 : 1. One accent colour (petrol) marks the active tool and the main button of an area.
- The parts palette shows the schematic symbol of each part, drawn by the same code as the circuit.
- The colour scale stands upright like a manometer, highest value on top; pointers in the curve colours show the present values.
  Before, the numbers under the pressure colours ran in the wrong direction (red was labelled 10⁻¹⁰ mbar).
- Typeface: Sofia Sans Semi Condensed, close to the DIN lettering of technical labels and narrow enough for long parameter
  names; IBM Plex Mono for readings on the screens; Oxanium only for the title.
- Logo: the pump symbol in a line, whose triangle is also a play button. The same drawing is the icon of the browser tab.
- From 1100 px window width the top bar fits without overlaps.

**Time controls.** Three solutions were compared:
1. Play bar: Pause/Run, Reset, and the speed in 11 fixed steps (0.1× to 10000×) with − and + and a list. **Chosen.**
2. A row of buttons, one for each power of ten: one click to any speed, but too wide for the top bar and too coarse for fast cylinders (0.3×).
3. Automatic speed that follows how fast the circuit changes: nothing to set, but the clock runs unevenly, so motions can no longer be judged by eye.

The slider before had 100 positions on 84 px: round values were hard to hit, and the numbers did not say what they mean.
Now every step is a round value, the list says what it means (1000× = 17 min per second), and Space, Home, − and + do the same from the keyboard.
"Stop" is now "Pause", because the simulation continues where it was. The button has the accent colour while the simulation is paused.

**Room for the drawing: panels hide, resize and fold.** (`js/panels.js`)
- Buttons at the top right of the circuit, Options and the keys 1 (parts), 2 (scope), 3 (properties) hide and show the panels; 0 shows the drawing only.
- The borders are drag handles after the WAI-ARIA window splitter pattern: arrow keys move them, Home and End go to the limits, Enter hides the panel, a double-click restores the size. The arrangement is remembered in this browser.
- Below 1100 px window width the top bar takes two lines.
- In narrow windows, or with a large page zoom (WCAG 1.4.4), panels first get smaller and then fold: the parts first, then the properties. A panel opened by hand stays, and the chosen arrangement returns with the space.
- The inspector uses the full height; "Cycle & analysis" below it folds with a click on its title.
- A circuit that fills the view fills it again after a change of size. A view set by hand stays.
- No free-floating panels: they cover the drawing and have to be tidied up.

Checked by `test/ui-editing.test.js` (region order, palette, search, inspector, tooltip) and `test/ui-layout.test.js` (panels).

**Fixed with the new layout:**
- The context menu stayed visible after a click elsewhere: a CSS rule overrode `hidden`. Now `[hidden]` always wins, and a test checks real visibility.
- Drop-down lists in the side panel were cut off at 96 px. Fields are now full width, and a test checks that the longest option fits.

## Apply standards

| Reference | Verdict | Finding / measure |
|---|---|---|
| Nielsen 1 – system status | ✔ | live clock and values, "✓ Saved", running cycle step, sweep "Running 3/5…", "Calculating…" |
| Nielsen 2 – real world | ✔ | engineering units: mbar, l/s, l/min, bar(g) for readings vs. bar for Δp, mm for all bores (turbo/diffusion converted from cm) |
| Nielsen 3 – control & freedom | ✔ | undo/redo for every edit, switch, side-panel and cycle change (`record()` compares the circuit with the last step, nothing has to announce a change); each browser tab keeps its own circuit, saved projects and parts are shared; Undo in messages (New, delete part/project, open project); Escape closes menus, dialogs, tour |
| Nielsen 4 – consistency | ✔ | one field builder + validator for dialog and side panel; same menu/toolbar pattern for gases and liquids |
| Nielsen 5 – error prevention | ✔ | invalid numbers rejected with reason; Run disabled during sweeps; nameless saves refused |
| Nielsen 6 – recognition | ✔ | all parts listed with keys; selected element's values stay visible; folded settings show their values |
| Nielsen 7 – flexibility | ✔ | shortcuts and keyboard placement for experts, toolbar for novices |
| Nielsen 8 – minimalist | ✔ | ≤ 10 toolbar controls, folded settings/notes, options in the dialog |
| Nielsen 9 – recover from errors | ✔ | errors say what is wrong and what to enter; warnings name the remedy |
| Nielsen 10 – help | ✔ | Help › How it works, optional tour, empty-state guidance |
| Norman (affordance, signifiers, feedback, mapping) | ✔ | valves/pumps look switchable and change symbol + label; drawing direction = flow direction |
| Rams' 10 principles | ✔ | "honest": typical part values labelled typical; "as little design as possible": no decoration |
| Shneiderman 1–8 | ✔ | as Nielsen; closure: cycle ends in "Cycle time", sweeps in table+chart+CSV; user in control: tour offered, never forced; nothing changes the circuit without an action ("Use" on a variant) |
| Tognazzini (anticipation, autonomy, latency, defaults) | ✔ | sensible defaults per part; work saved automatically; latency see Doherty |
| WCAG POUR 1.4.3 contrast | ✔ fixed | two greys (#5f6a77 on scope) were 3.4:1 → raised; all visible text ≥ 4.5:1 checked with gas, liquid and in dialogs |
| WCAG 1.1.1 non-text | ✔ | canvases and charts carry labels; pump curve role=img |
| WCAG 2.1.1 keyboard | ✔ fixed | editor was mouse-only → arrows select, Enter edits, O switches, Shift+arrows move, keyboard placement |
| WCAG 2.4.7 focus visible | ✔ | focus ring everywhere incl. canvas; skip link |
| WCAG 2.5.8 target size | ✔ | buttons ≥ 24 px for mouse use (touch out of scope) |
| WCAG 4.1.2 name/role/value | ✔ | menus with aria-expanded/menuitem, errors role=alert, live region on canvas |
| Curb-cut effect | ✔ | keyboard editing also speeds up mouse users |
| Chesterton's fence | ✔ | Falstad convention "click switches" kept (users know it); Shift-click added to select only |
| Microsoft 18 AI guidelines | n/a | no AI features |

## Design controls

| Reference | Verdict | Finding / measure |
|---|---|---|
| Fitts's law | ✔ | large Pause/Run at the top of the panel; zoom at canvas corner |
| Steering law | ✔ | no nested menus; group menus are one level; every menu opens fully on screen |
| Contour bias | ✔ | one corner radius throughout |
| Stroop effect / colour alone | ✔ | open/closed shown by symbol and text, warnings by ⚠ and text, not colour only |
| Navigation patterns | ✔ | menu bar + toolbar + side panel; substance list |
| Information retrieval | ✔ | parts library search (accepts "6x4" for "6 × 4") and categories |
| Doherty threshold (400 ms) | ✔ fixed | turbo example made the solver subdivide 2000×/step → line search; 1 solve/step, steady state of any example < 0.1 s; sweeps yield between variants |
| Change blindness | ✔ | applied variants and saves confirmed in a message; values update in place with the scope trace |
| Alarm fatigue | ✔ fixed | two examples raised velocity warnings by default → redesigned; examples now settle without warnings, so a warning always means something; every warning has a remedy |
| Power law of practice | ✔ | keys shown next to menu items |
| Yerkes–Dodson | ✔ | calm UI, no time pressure |

## Retain users / compose pages

| Reference | Verdict | Finding / measure |
|---|---|---|
| Aesthetic-usability | ✔ | panel and screens keep their roles in light and dark mode, but usability checked separately (this table) |
| Peak-end rule | ✔ | cycle and sweep end with a clear result; Undo after destructive steps |
| Zeigarnik effect | ✔ | cycle shows the remaining steps while running |
| IKEA effect | ✔ | "My parts" library grows with own datasheet values |
| Uncanny valley, Fogg, Hook model | n/a | no avatars, no engagement loops |
| Eye-scanning / Gutenberg / grid & hierarchy | ✔ | controls top-left → canvas → results right/bottom; bold headings for panel groups |
| Line length | ✔ fixed | help text ran to ~130 characters per line → limited to 80 ch |
| Gestalt / negative space | ✔ | cards group related controls (Run, Cycle, Settings, Details) |
| Von Restorff | ✔ | one primary (accent) button per area |
| Visual search / banner blindness | ✔ | warnings in red with ⚠ next to the element and in the panel, not in a banner |
| Golden/silver ratio, thirds, odds, canons, aspect ratio | n/a | page composition rules for editorial layouts; editor uses a functional grid |
| Weber–Fechner, Ebbinghaus, Müller-Lyer | ✔ | logarithmic pressure colours and axes; charts on common baselines |

## Explain data / shape choices

| Reference | Verdict | Finding / measure |
|---|---|---|
| Data visualization | ✔ | line charts for time and sweeps, log axes over decades, operating point marked on the pump curve |
| Chartjunk | ✔ | no 3D, light grid, reference run dashed instead of extra colours |
| Universal icons / picture superiority | ✔ | standard vacuum symbols (DIN 28401 style) plus text labels |
| Processing fluency / curse of knowledge | ✔ | parameter labels spelled out ("Sonic conductance C"), units beside every field |
| Progressive disclosure / cognitive load / Miller | ✔ | side panel shows the essentials; library, pump curve, all options in the dialog |
| Serial position | ✔ | most used parts first in the toolbar, examples grouped by topic |
| Hick's law / paradox of choice / decision fatigue | ✔ | 3 direct parts + 4 groups instead of 28 buttons; typical parts preselected |
| Jakob's law / least astonishment | ✔ | desktop menu conventions, Escape/arrows/Ctrl shortcuts; variants change nothing until "Use"; steady state does not touch the live run |
| Default effect / choice architecture / satisficing | ✔ | defaults are plausible real parts; typical values labelled as such |
| Anchoring | ✔ | sweep proposes ±50 % around the current value, user can change it |
| Explainability / automation bias | ✔ | every result shows its basis (regime, Re, conductance, NPSH, Δp uncertainty in transitional flow); validation documented in VALIDATION.md |
| Ambiguity effect | ✔ | steady state states the settling time or why it does not settle |
| Social proof, denomination effect, dark patterns, nudge | n/a | no commerce or persuasion; no dark patterns used |
| Gall's, Conway's, Postel's, Goodhart's, Hofstadter's, Lindy, Pareto, Zipf, survivorship, least privilege, human-in-the-loop, out-of-the-loop, Tesler's law | ✔ / n/a | Postel: inputs accept "1,5", "1e-3", "10^-3", "6x4"; Tesler: physics complexity kept in the engine, not in the UI; others concern teams/systems, not this UI |

## Walk-through, robustness and task efficiency (`test/ui-walk.test.js` and `test/ui-random.test.js`)

- **All examples (desktop):** each loads and runs. No broken value (NaN, undefined…) is shown and the layout is intact. On desktop every named part (68 in all) can be selected by clicking it, and Enter opens its editor.
- **All 8 dialogs with a gas and a liquid (16 cases):** each fits the screen, nothing scrolls sideways and no button text is clipped. Each takes focus, closes with Escape and returns focus. Every menu opens fully inside the screen.
- **3 × 500 random user actions** (drag, click, Shift-click, keys, run/stop, reset, zoom, change of substance, nonsense input in fields) with fixed seeds: no error and no broken value.
  - Afterwards both circuits survive a reload unchanged, and 300 undo steps cause no error.
  - Also run with seeds 777, 4242, 99 and 2026: no failures.
- **Task efficiency** (counted once, not an automated test). The time is an expert estimate with the keystroke-level model (Card, Moran & Newell 1980): M 1.35 s, P 1.1 s, click 0.2 s, K 0.28 s.

| Task | Actions | Estimated time |
|---|---|---|
| Cycle time (pump-down + vent) of the vacuum chamber | 3 | 8.0 s |
| Change the pump speed of a part | 4 | 8.8 s |
| Compare three pump sizes | 5 | 14.2 s |
| Steady-state flows and temperatures of the chiller loop | 3 | 8.0 s |
| Draw a pipe | 2 | 5.4 s |

These are objective proxies for ease of use. A test with 5 real users (Nielsen) remains the recommended next step and cannot be done here.

### Bugs found by this walk-through and fixed (with regression checks)
- Starting a drawing with the keyboard and then switching mode crashed the preview on every frame.
- Changes made less than 2 s before closing the page were lost. The page now saves when it is hidden or closed.
- An emptied circuit came back as the first example after a reload.
- Closing a dialog opened from a menu, or the steady-state dialog after its update, left the keyboard focus nowhere (WCAG 2.4.3).

## Cognitive walkthrough (expert method in place of a user test)

The core tasks were run step by step through the UI from a first-time user's point of view, on desktop, with a screenshot at each step. Each step was checked against the four walkthrough questions (Wharton et al. 1994):
1. Does the user know what to do?
2. Do they see the control?
3. Do they connect the control with the goal?
4. Do they see the progress?

The tasks: first visit, an empty circuit, placing parts from a group menu, the pump-down and vent cycle time, and the steady state of the chiller loop.

**What passes:**
- The first visit offers the tour without forcing it.
- The empty circuit explains what to do and offers an example.
- The group menus show their keys.
- The cycle card shows the step times while the cycle runs and the total cycle time at the end.
- The steady state is listed per sensor with units.

**Findings, all fixed:**
| Finding | Guideline | Fix |
|---|---|---|
| Chamber pressure ("1000") and supply pressure ("1500") on the canvas had no unit | Nielsen 2, curse of knowledge | values shown with mbar; chamber box widened |
| Pressure axes read "1E4" while the colour legend reads "10³"; readings "1.0E-3 mbar" | Nielsen 4 consistency | one notation everywhere: 10³ and 1.0·10⁻³ mbar |
| Temperature of a cooled part was drawn across the channel symbol and was hard to read | legibility, visual search | the value sits on a dark plate |
| Settings summary "Air · 10×" was cryptic | Nielsen 6 recognition | "Air · speed 10×" |
| Fit placed the circuit under the zoom buttons (seen on small windows) | Fitts, legibility | Fit leaves the button strip and hint line free |

## Workflow test

Common tasks were done in the browser from start to end, and the detours were counted. Fixed (checks in `test/ui-editing.test.js`):
- A part just placed was not selected; setting its values took Escape and Shift-click first. Now its values are in the inspector at once.
- Undo after opening an example or a file brought the parts back but not the cycle, notes and scope curves.
- Ctrl+Z right after Enter in a field changed the text in the field, but not the circuit. In lists and switches it did nothing.
- Ctrl+S opened the browser's “Save page” dialog. Now it saves as a project.
- Compare variants forgot its choices, and with many cycle steps the total time and “Use” were out of view.

- Moving a part tore it off its lines. Now they follow, at right angles where possible; Ctrl-drag moves the part alone.
- Putting a valve into a tube took 10 more actions. Now it is inserted where it is drawn or dropped, and the total tube length stays the same.

Still open: several parts cannot be changed at once; a click on a pump or valve that should only select it also switches it.

## Limits

Short parameter labels ("Kv", "Cv" without unit) were spelled out ("Flow coefficient Kv", Cv in US gpm). Undo messages no longer vanish while the pointer is on them (WCAG 2.2.1).

A ready-to-run user test with tasks and the System Usability Scale is in `USABILITY-TEST.md`.

**Ease of use** rests on three things:
- the guideline review above;
- the cognitive walkthrough;
- the measured action counts and keystroke-level times.

There has been no study with real users. **Bug-free** means that no defect is known: every test passes. It does not prove that no bug exists.

## Problems found in the browser walk-through and fixed

1. The solver oscillated at turbulent valves near Δp = 0 (turbo example), up to 2000 sub-steps per step. Fixed with a line search.
2. Steady state never settled with wall outgassing (q ∝ t^−α). It is now held at its value after 1, 10 or 100 h, which can be selected. Checked against p = q·A/S + p_ult.
3. The rotary-pump model had a numerical back-flow of 1e-7 l/s, which raised the ultimate pressure by 1e-5 mbar. Reduced to 1e-10.
4. Steady-state warnings named elements with internal ids ("Motor #8").
5. Two liquid examples loaded with velocity warnings.
6. The first visit opened the tour automatically (Shneiderman 7). It is now offered in a message instead.
7. "-0.00 l/min" and "-0.0 m" were displayed.
8. Undo lost the selection.
9. Downloads did nothing in the claude.ai viewer.
10. The toast was destroyed inside rebuilt dialogs.
11. Scope labels had too little contrast.
12. The help text ran to about 130 characters per line.
