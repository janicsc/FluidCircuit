# C and b from a STEP file: does it work? (feasibility study)

Question: can the simulator compute the ISO 6358 sonic conductance **C** and critical pressure ratio **b** of a part
from its STEP file, and is CFD worth it compared with a simple geometric estimate?

## Reference data

No source publishes vendor STEP files together with measured C and b (vendor CAD needs a login; catalogues give C/b
but not the inner geometry). Machined test parts from the literature are the only clean reference:

* **Yang et al. 2017** (Adv. Mech. Eng. 9(2), doi:10.1177/1687814016687264, CC BY): 14 short-tube orifices,
  d = 0.5–5 mm, L = 2–50 mm, port D = 10 mm, measured to ISO 6358 at p1 = 500 kPa. C read from Fig. 5, b from Fig. 6
  (±2 % / ±0.005). Only nominal dimensions are published.
* **Kayser & Shambaugh 1991**, **Deckker & Chang 1965** (via Yang Tables 5/6): discharge coefficients of sharp
  short tubes with *measured* diameters → C only.

## Pipeline (all scripts here)

1. `step_geom.make_step` writes each test part as a vendor would ship it: a solid block with ports and the bore,
   STEP AP214 (`steps/*.step`).
2. `step_geom.extract` reads **only the STEP file**: fluid space = bounding box minus solid, the through-channel is
   sliced along the longest axis → area profile → narrowest bore d, its length L, port D. Recovers d and D exactly,
   L to ±0.2 mm (slice spacing).
3. Estimates from the extracted geometry (`models.py`):
   * **aperture**: what the simulator does today with an equivalent orifice: C = 0.86 · 0.1992 · A, b = 0.528.
   * **1D**: compressible loss model: inlet contraction with compressible Cc (0.63 → 0.84 at choking), Borda
     re-expansion, Fanno friction, exit expansion.
   * **CFD**: OpenFOAM v1912 `rhoPimpleFoam` (LTS, k-ω SST), axisymmetric, ISO measuring line with taps,
     5 outlet pressures per part, C and b fitted like in the standard (`cfd_case.py`, `cfd_run.py`).
4. `compare.py` → `table.md`, `results.json`.

## Results

| Part (nominal) | d, L from STEP [mm] | C meas | C aperture | C 1D | C CFD | b meas | b aperture | b 1D | b CFD |
|---|---|---|---|---|---|---|---|---|---|
| d 0.5 × L 2 | 0.50, 2.0 | 0.0477 | 0.0336 (-29 %) | 0.0329 (-31 %) | – | 0.53 | 0.53 | 0.60 | – |
| d 0.5 × L 5 | 0.50, 5.0 | 0.0457 | 0.0336 (-26 %) | 0.0329 (-28 %) | – | 0.51 | 0.53 | 0.52 | – |
| d 0.5 × L 10 | 0.50, 10.1 | 0.0457 | 0.0336 (-26 %) | 0.0319 (-30 %) | – | 0.49 | 0.53 | 0.44 | – |
| d 1 × L 2 | 1.00, 2.0 | 0.123 | 0.135 (+9 %) | 0.132 (+7 %) | – | 0.50 | 0.53 | 0.62 | – |
| d 1 × L 5 | 1.00, 5.0 | 0.121 | 0.135 (+11 %) | 0.132 (+9 %) | – | 0.54 | 0.53 | 0.60 | – |
| d 1 × L 10 | 1.00, 10.1 | 0.116 | 0.135 (+16 %) | 0.132 (+13 %) | – | 0.54 | 0.53 | 0.55 | – |
| d 2 × L 2 | 2.00, 2.0 | 0.6 | 0.538 (-10 %) | 0.527 (-12 %) | – | 0.51 | 0.53 | 0.65 | – |
| d 2 × L 10 | 2.00, 10.1 | 0.584 | 0.538 (-8 %) | 0.527 (-10 %) | 0.523 (-10 %) | 0.51 | 0.53 | 0.62 | 0.45 |
| d 2 × L 20 | 2.00, 20.1 | 0.581 | 0.538 (-7 %) | 0.527 (-9 %) | – | 0.45 | 0.53 | 0.58 | – |
| d 2 × L 50 | 2.00, 50.2 | 0.532 | 0.538 (+1 %) | 0.518 (-3 %) | 0.489 (-8 %) | 0.42 | 0.53 | 0.47 | 0.43 |
| d 5 × L 2 | 5.00, 2.0 | 3.82 | 3.36 (-12 %) | 3.4 (-11 %) | 3.44 (-10 %) | 0.50 | 0.53 | 0.76 | 0.34 |
| d 5 × L 10 | 5.00, 10.1 | 3.63 | 3.36 (-7 %) | 3.4 (-6 %) | – | 0.48 | 0.53 | 0.75 | – |
| d 5 × L 20 | 5.00, 20.1 | 3.6 | 3.36 (-7 %) | 3.4 (-5 %) | – | 0.47 | 0.53 | 0.74 | – |
| d 5 × L 50 | 5.00, 50.2 | 3.47 | 3.36 (-3 %) | 3.4 (-2 %) | – | 0.47 | 0.53 | 0.70 | – |

- C_ap: mean |err| 12.4 %, max 29.5 % (n=14)
- C_1d: mean |err| 12.6 %, max 31.1 % (n=14)
- C_cfd: mean |err| 9.5 %, max 10.4 % (n=3)
- C_yang: mean |err| 12.6 %, max 36.4 % (n=14)
- b_ap: mean |Δb| 0.037, max 0.106
- b_1d: mean |Δb| 0.126, max 0.264
- b_cfd: mean |Δb| 0.075, max 0.158

| Extra source | d [mm] | L/d | β | C meas | C aperture | C 1D |
|---|---|---|---|---|---|---|
| Kayser 1991 | 1.12 | 2.8 | 0.071 | 0.16 | 0.17 (+6 %) | 0.166 (+4 %) |
| Kayser 1991 | 1.41 | 2.2 | 0.089 | 0.262 | 0.268 (+2 %) | 0.262 (+0 %) |
| Kayser 1991 | 1.66 | 1.9 | 0.104 | 0.368 | 0.369 (+0 %) | 0.36 (-2 %) |
| Deckker 1965 | 3.26 | 2 | 0.032 | 1.42 | 1.43 (+1 %) | 1.4 (-1 %) |
| Deckker 1965 | 12.74 | 2 | 0.125 | 21.6 | 21.8 (+1 %) | 21.4 (-1 %) |
| Deckker 1965 | 3.26 | 1 | 0.032 | 1.42 | 1.43 (+1 %) | 1.4 (-2 %) |
| Deckker 1965 | 12.74 | 1 | 0.125 | 21.7 | 21.8 (+1 %) | 21.4 (-2 %) |
| Deckker 1965 | 3.26 | 0.5 | 0.032 | 1.48 | 1.43 (-3 %) | 1.4 (-6 %) |
| Deckker 1965 | 12.74 | 0.5 | 0.125 | 22.6 | 21.8 (-3 %) | 21.4 (-6 %) |

- extra C_ap: mean |err| 2.0 %, max 6.2 % (n=9)
- extra C_1d: mean |err| 2.6 %, max 5.6 % (n=9)

C in dm³/(s·bar). CFD: 3 parts × 5 pressure ratios, each run 9 000–15 000 iterations (≈ 15 min on one core,
71 min for all 15 runs on 4 cores). The d = 1 mm case did not converge within that budget (mass flow ±10 %) and is
left out.

## Findings

1. **STEP → geometry works.** The bore, its length and the port size come out of the STEP file without user input
   (for a straight through-channel). Real vendor parts (seats, side ports, several flow paths) need the user to pick
   the two ports, and a valve must be modelled open.
2. **C: the simple estimate is as good as CFD.** On the independent data with *measured* diameters (Kayser, Deckker)
   the aperture estimate is off by 2 % on average (max 6 %). On Yang's parts, the 1D model and CFD agree with each
   other within 1–6 %, and all estimates are off from the measurement in the same direction (−3…−12 % at d = 2 and
   5 mm, +7…+16 % at 1 mm, −26…−31 % at 0.5 mm). Even the paper's own fitted formula, evaluated with the nominal sizes, misses by up to
   36 %. The error is the **difference between the nominal and the real part** (bore tolerance, burrs, edge radius:
   a 0.6 mm bore instead of 0.5 mm explains the d = 0.5 mm rows), not the flow model. A STEP file shows the nominal
   geometry, so the real part differs from it in the same way.
3. **b: geometry alone predicts it poorly.** The fixed b = 0.528 of the aperture is closest on average (|Δb| 0.04).
   The 1D model overestimates b (pressure recovery after the vena contracta), and CFD with 5 pressure points
   scatters ±0.08 (good for the long tube, too low for d 5 × L 2). Measured b of these parts lies between 0.42 and
   0.54 whatever the geometry.
4. **CFD cost vs. benefit:** for a simple bore CFD adds nothing over the 1D estimate (same C, b not better) and costs
   about 1 h per part. It only pays off for complex internal geometry (valve seats, several restrictions in series)
   where no 1D model exists, and even then the nominal-vs-real difference (≈ ±10 % on C) remains.

## Recommendation

* Import STEP → extract the narrowest cross-section and the bore length → offer **C from the area (Cd 0.84–0.86)
  and b = 0.5** as a starting value, clearly marked as an estimate (±10–15 %, worse below 1 mm).
* Prefer datasheet C/b when available; the estimate is a fallback for parts without data.
* CFD as an optional offline service for complex parts only; not worth a server for simple fittings.
* Missing: a check on real vendor parts (fitting/valve STEP + catalogue C/b). Those STEP files need a vendor login.

## Reproduce

```
pip install gmsh   # plus libGLU (apt: libglu1-mesa)
python3 compare.py > table.md
# CFD (apt: openfoam, ~1 h):
python3 cfd_run.py /tmp/cfd orifice_d2_L10 2 10 10 orifice_d2_L50 2 50 10 orifice_d5_L2 5 2 10
python3 cfd_run.py --reevaluate && python3 compare.py > table.md
```
