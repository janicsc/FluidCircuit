# Validation

The simulator is used to size pumps, tubes, valves and cooling channels, so its
models follow the methods of standard engineering references. This document
lists the methods and how well they agree with references.

- `validation/compare.py` runs **88 comparisons**. The references are independent tools, published worked examples and standards. The full table is in [`validation/results.md`](../validation/results.md).
- `test/validation.test.js` repeats the key cases with no extra dependencies. Run it with `node test/validation.test.js`.
- `test/experiments.test.js` reproduces **published measurements** with the whole simulator (see "Experiments reproduced" below).

**Result: all 88 comparisons are within tolerance.**

## References used

| Reference | What it checks |
|---|---|
| **Crane TP-410** published answers (ex. 7.1, 7.16, 7.22) | friction factor, compressed-air line Δp, air flow to atmosphere |
| **Pumps & Systems** (Hardee, Apr 2015): 4" sch 40, 400 gpm, 100 ft → 8.46 ft | Darcy–Weisbach + Colebrook |
| **fluids** (open-source library; it reproduces the Crane TP-410 solved problems) | Colebrook, Darcy + K, isothermal gas flow incl. choking |
| **ht** (the matching heat-transfer library) | Gnielinski, Dittus–Boelter, Baehr–Stephan laminar entrance |
| **CoolProp** | water and water–glycol properties |
| **IEC 60534-2-1**, **VDI/VDE 2173**, **Swagelok Cv formula**, **ISO 6358** | valve flow coefficients |
| **Clausing** transmission probabilities, **Leybold** eq. 1.26 (Knudsen) | vacuum conductance |
| Own **adiabatic Fanno** solution | how much isothermal and adiabatic gas flow differ |

Online calculators (pressure-drop.com, Engineering ToolBox, Pipe Flow Expert)
could not be reached from the build environment. They use the same method
(Darcy–Weisbach with Colebrook–White plus K values), and so does `fluids`. The
Pipe Flow Expert verification set itself is based on the Crane cases above.

## Summary of agreement

| Area | Method in the simulator | Agreement |
|---|---|---|
| Friction factor | exact Colebrook–White (Clamond), laminar 64/Re | 1e-13 vs exact Colebrook (30 points of the Moody chart); Crane 7.1 +1.2 % (Crane rounds) |
| Liquid Δp, tubes + fittings | Darcy–Weisbach + K·ρv²/2 | 0.00 % vs fluids (21 hose cases, ⌀4–13 mm, 0.5–20 l/min); 4" line +0.15 % vs published |
| Valve Kv (liquid) | Δp = ρ/1000·(Q/Kv)² | −0.1 % (a small linearisation near Δp = 0) |
| Heat transfer, turbulent | Gnielinski (VDI Heat Atlas G1), entrance factor | −0.2 … −0.8 % vs ht Gnielinski; Dittus–Boelter is 1–19 % lower (it is known to be less accurate) |
| Heat transfer, laminar | VDI G1 developing flow, constant wall temperature | −0.1 … −1 % vs Baehr–Stephan; 3.66 fully developed |
| Compressed-air lines | isothermal compressible flow + acceleration term, Colebrook, choking | Crane 7.22 −0.1 % (test) / −0.6 % (harness); Crane 7.16 +3.7 % vs Crane's own tabular method, −0.3 % vs fluids; 0.00 % vs fluids (7 vent/supply lines, choked and subsonic) |
| Same lines vs adiabatic flow | — | flows 0.3–4.5 % higher than the adiabatic Fanno solution |
| Gas through Kv/Cv valves | VDI/VDE 2173 | Swagelok formula −0.6 … −4 %; IEC 60534 −2 … −12 % (it depends on x_T; the gap grows when the flow is choked) |
| Molecular conductance | Clausing probability (Santeler fit) | ≤ 0.6 % vs the Clausing table (L/R 0.1–100) |
| Transition / laminar vacuum flow | Knudsen eq. 1.26 | −0.8 … −2 % |
| Fluid properties | constant, at the stated temperature | water ≤ 0.4 %, glycols ≤ 1.6 % vs CoolProp (glycol cp corrected from −3 %) |

## Experiments reproduced

`test/experiments.test.js` rebuilds published test set-ups in the simulator and
compares with the measured values. Values marked "read from figure" were
digitised from the published plots (about ±2 % of full scale).

| Experiment | Set-up in the simulator | Result |
|---|---|---|
| **Leybold VARODRY VD 65 / 100 / 160** pump-down, Full Line Catalog 2022, Dry Pumps p. 60 (catalogue tolerance ±10 %) | 100 l chamber, angle valve DN40, pipe DN40 × 1 m (length not stated), speed curve S(p) read from the same page | times to 100 / 10 / 1 / 0.1 mbar: −2 … −7 % |
| **Leybold VARODRY VD 200**, same page | as above | −11 … −15 %: outside the catalogue tolerance. Likely cause: the real pipe/valve set-up for the largest pump is not stated; the 200 m³/h pump is most sensitive to it. Treat simulated times of large dry pumps on DN40 lines with this margin. |
| Same, **constant nominal S** instead of the curve | VD 65 at 65 m³/h | 55 s instead of 71 s to 0.1 mbar (−23 %): always enter the speed curve for dry pumps |
| **Fujimoto & Usami** (1984), orifice flow into vacuum, air (fit in Sharipov & Seleznev, J. Phys. Chem. Ref. Data 27 (1998), eq. 4.14) | orifice ⌀1 mm, rarefaction δ = 0.05 … 11 | reduced flow G within +0.0 … +0.6 % |
| **Dutton & Coverdill**, Int. J. Eng. Educ. 13 (1997): filling and emptying a 29.1 l tank through a 1.63 mm nozzle (QN1.1, t_char = V/(A·c₀) = 40.5 s), read from figures 4b and 6b | chamber 29.1 l, orifice ⌀1.63 mm, Cd 0.97; filling from 0.028·p_s, discharge from 10.9 bar(a) to atmosphere | P⁺ within ±0.04 at all compared points. The measurements follow the isothermal model, as the simulator does; the adiabatic model would be up to 30 % faster. |
| **Erdoğan, Taşkaya, Akbaba**, Sci. Rep. 16 (2026) 21845, Tables 2 and 3: water in ⌀0.5 / 0.75 / 1 mm tubes, 10–50 ml/min | straight tube 20 cm (length from the paper's validation section), water at about 23 °C | Reynolds numbers within −2 … −3 %. Measured Δp / simulated straight-tube Δp = 0.95 … 1.43: the paper does not describe its tap positions and inlet/outlet losses, which add to the measured value. At Re 2350 (transitional) the simulator gives 1.66 bar vs 1.26 bar measured (conservative Colebrook). The ⌀0.381 mm tube is not used: its Δp is 2.4–3.3× the straight-tube value, consistent with a smaller real bore (Δp ∝ d⁻⁴). |
| **McKeon et al.**, J. Fluid Mech. 511 (2004) 41: [smooth pipes](https://collaborate.princeton.edu/en/publications/friction-factors-for-smooth-pipe-flow/), measured in Oregon and Princeton (error 1–4 %) | friction factor, 14 points from Re 3264 to 3.6·10⁷ | 0 … −2.4 %, −4.1 % at Re 3.6·10⁷. Below Re 3000 see "Limits". |
| **Meyer et al.**, Int. Commun. Heat Mass Transfer 105 (2019) 84: [water in smooth tubes ⌀4–19 mm](https://repository.up.ac.za/handle/2263/70329), fit to 1180 measured points (95 % of them within ±10 %) | Nusselt number, L/D = 400, Pr 4 and 6.5 | Re 10⁴ … 2·10⁵: +7 … +20 %. Re 3000 … 5000: −19 … −48 %. The paper itself finds 92 % of its points within ±20 % of the Gnielinski equation. |
| **Schmalz ejectors** [VR 07, VR 09](https://pimmedia.schmalz.com/MAM_Library/Dokumente/Datenblatt_Produktfamilie/0_/000/00036/Datasheet_Inline%20Ejectors%20VR_en-EN.pdf), [SEG 10, 15, 20 HS](https://pimmedia.schmalz.com/MAM_Library/Dokumente/Datenblatt_Produktfamilie/0_/000/00031/Datasheet_Basic%20Ejectors%20SEG_en-EN.pdf), evacuation times per litre | 1 l chamber; ejector entered with consumption, suction flow and highest vacuum of the datasheet; supply 5 bar(g) (the datasheets do not state the supply pressure of these tables) | time to 300 … 600 mbar vacuum −21 … +11 %, to 700 mbar −24 … −36 %, to 800 mbar −34 … −48 % |
| Same, **SEG 30 HS** | as above | 300 … 600 mbar: +21 … +53 %, 800 mbar: −30 %. The datasheet times are shorter than its own suction flows allow. |
| **Pneumatic cylinder with meter-out valve**, [Int. J. Fluid Power 4 (2003) No. 3, 47](https://journals.riverpublishers.com/index.php/IJFP/article/download/603/343/1499), fig. 3 | ⌀45/15 × 450 mm, 4 bar abs, throttle 13.2 l/min/bar, 5/2 valve 490 l/min/bar, b = 0.3. Not stated and assumed: friction 5 % of the force, 2 kg, no tubes, throttling of the extending stroke only (the paper mentions a quick return; with both strokes throttled the cycle would take more than twice the measured time) | cycle time 2.99 s, measured 2.62 s: +14 % (+10 % without friction). |
| **Orbital motors BMP 100 and BMP 200**, [Anfield catalogue 2023](https://anfieldind.com/wp-content/uploads/2023/08/Anfield-Orbital-Motors-Catalog-BMP-R022823.pdf), performance tables | torque and flow given, 30 … 60 l/min, 80 … 175 bar, 36 points; one overall efficiency of 70 % (mean of the tables) | speed −14 … +13 %, pressure drop −20 … +1 %. Near stall (small flow, high pressure) the real motor is much slower. |
| **Bladder accumulators**, [EPOLL catalogue](https://gidroul.ru/image/data/pdf_product/_EPOLL.pdf), sizing charts in sections 3.12 and 3.13 | 15 l at 3.8 … 8.5 bar, 1.5 l at 100 … 190 bar, isothermal and adiabatic | delivered volume +3.5 … +4.2 % |
| **ebm-papst fans** [K2E190](https://docs.rs-online.com/9a6a/A700000013462758.pdf) and [K3G560](https://www.farnell.com/datasheets/2896944.pdf), measured to ISO 5801 | free flow from the datasheet, highest pressure from the last point given; compared at the points between | flow −4 … +2 %, one point of the K2E190 at 60 Hz +14 % |
| **Centrifugal pump** [Pedrollo CP 200](https://pedrollo.ro/wp-content/uploads/sites/7/schede-tecniche/EN/CP-ST_EN-datasheet_50Hz.pdf), ISO 9906 grade 3B | shut-off head from the datasheet, largest flow from the last point given, no pump curve | head −1 … +4.4 % |

The tolerances in the test were set after these comparisons, a little wider than the deviations found. They show when a
later change makes a result worse.

**Ejectors close to their highest vacuum:** the straight line between suction flow and vacuum agrees with the suction flows in the
datasheets of the SEG series (within 0.05 of the full flow). Nevertheless the same datasheets give up to twice the calculated
time for the last 100 … 200 mbar. Entering the suction flow point by point would not help: the times calculated from it miss
the datasheet times by up to a factor of 2 as well, in both directions. So the model was kept, and the part now names this limit.

Searched but not usable (no numeric data, or set-up not described):
the water-cooled plates of the CBM Muon Chamber (arXiv 2204.09752, only plate
temperatures, no flows or pressure drops), Tison 1993 (not accessible), the
KNF diaphragm-pump data sheets (no chamber set-up). Public measurements of
4–8 mm hoses with push-in fittings were not found; the Kv/K data of the
manufacturer remains the reference for those.

## Changes made during validation

- **Friction:** Haaland (liquid) and Blasius (gas) were replaced by the exact
  Colebrook–White solution.
  - Gas tubes now have a **wall roughness** input.
- **Gas pipe flow:**
  - Added the **acceleration term** 2·ln(p₁/p₂) (Crane eq. 1-6).
  - Choking now uses the **isothermal limit** that matches this equation (Ma = 1/√γ at the exit), in addition to the isentropic inlet limit.
- **Molecular flow:** short tubes now use the Clausing transmission probability. The previous series formula was up to about 12 % off for L ≈ d.
- **Heat transfer:** now VDI Heat Atlas G1:
  - laminar with thermal and hydrodynamic entrance effects;
  - Gnielinski with entrance factor;
  - VDI interpolation between Re 2300 and 10⁴.
- **Glycol properties** updated to CoolProp values.
- **Orifices** (experiments above): discharge coefficient (default 0.86, sharp-edged) on the viscous flow; transition weighting from the Fujimoto & Usami measurements. Before: −2.5 … −10 % in the transition range and +16 % in the continuum limit.
- **Backing pumps**: optional speed curve S(p) from the datasheet.
- **Design checks** (shown in red, with details in the info panel):
  - flow velocity > 3 m/s;
  - pressure at vapour pressure (cavitation / outgassing);
  - pump NPSH available < 2 m. NPSHa is also shown in the pump's info so it can be compared with the datasheet NPSHr.

## State and change of state

`test/substances.test.js` checks where the simulator sees a substance as liquid or gas. The tables come from CoolProp; the references are published separately.

| Case | Reference | Agreement |
|---|---|---|
| Water, boiling point at 8 pressures | [steam table](https://www.engineeringtoolbox.com/saturated-steam-properties-d_457.html) | within 0.05 °C; heat of evaporation within 0.2 % |
| R134a, vapour pressure | [Tega table](https://www.tega.de/fileadmin/Downloads_und_Bilder/kaeltemittel/H-FKW/Dampfdrucktabellen_EN/R_134a_pT_EN.pdf) | within 0.04 % |
| Propane, vapour pressure | [Heatis chart](https://www.heatis.co/en/guides/refrigerant-pressure-temperature-chart/) | within 0.21 % |
| CO₂, vapour pressure | [data page](https://en.wikipedia.org/wiki/Carbon_dioxide_(data_page)) | within 0.70 % |
| N₂, O₂, H₂, He, normal boiling point | [NIST](https://www.nist.gov/system/files/documents/2016/09/08/cryogenicsii.pdf) | within 0.15 °C |

The same limits are checked in whole circuits: water at 20 °C drawn into vacuum boils below 23.4 mbar, heated water starts to boil when the outlet reaches the steam-table temperature (within 0.4 °C), R134a evaporates behind a throttle, vapour condenses in a cold circuit.

### Refrigeration cycles and vapour share

`test/refrigeration.test.js` builds closed circuits from compressor, condenser, receiver, expansion valve and evaporator. The simulator finds all pressures, temperatures and the mass flow itself; the temperatures of the surrounding media are chosen so that the published pressures result.

| R134a cycle | | Published | Simulator |
|---|---|---|---|
| [Çengel & Boles, example 11-1](https://tbc-python.fossee.in/convert-notebook/Thermodynamics_An_Engineering_Approach_by_Michael_A_Boles_Yunus_A_Cengel/Chapter11_1.ipynb): ideal, 0.14 / 0.8 MPa, 0.05 kg/s | cooling | 7.18 kW | 7.17 kW |
| | power | 1.81 kW | 1.81 kW |
| | COP | 3.97 | 3.97 |
| Çengel & Boles, example 11-2 (same source): real, −10 °C / 50 °C / 26 °C | cooling | 7.93 kW | 8.00 kW |
| | power | 2.02 kW | 2.02 kW |
| | COP | 3.93 | 3.96 |
| [Purdue ME 200](https://engineering.purdue.edu/~wassgren/teaching/ME20000/Examples/Cycles_08.pdf): 1.4 / 9 bar, 6 kg/min | cooling | 14.2 kW | 14.3 kW |
| | power | 3.89 kW | 3.99 kW |
| | COP | 3.64 | 3.59 |
| | vapour behind the valve | 35.1 % | 35.0 % |

- Boiling: 3 kW into 4.76 g/s water of 60 °C at 2 bar gives 120.2 °C and 17.1 % vapour, equal to the energy balance with the steam table.
- Energy and filling are conserved: heat given off = cooling + compressor power within 0.5 %, filling within 0.001 %.
- Not compared with measurements of a real refrigerator: U·A values, efficiencies and capillary flow must come from datasheets.

## Limits and how to use the results for sizing

1. **Transitional flow (Re ≈ 2000–4000):**
   - Friction is not well defined in this range, so the simulator uses Colebrook from Re 2300. This is the conservative choice.
   - The info panel shows "transitional, Δp ±30 %". Avoid sizing in this range, or add margin.
   - In the very quiet laboratory flow of McKeon et al. the flow stays laminar up to Re 2900. There the simulator gives up to about 60 % more friction. Real tubing with fittings becomes turbulent earlier.
   - The laminar points of that paper lie above the theory 64/Re, which the simulator uses: by 1–2 % at Re 100–500, rising to 26 % at Re 2900. The reason is not clear from the paper. Bashir et al. (2019) measured 64/Re within 2.8 % in a long tube.
2. **Fittings, couplings, valves:**
   - The result is only as good as K, Kv or C/b. Use manufacturer data.
   - Typical K values (Crane): 90° elbow ≈ 30·f_T, tee branch ≈ 60·f_T, sharp entrance 0.5, exit 1.0.
   - Quick couplings often dominate the pressure drop of a cooling loop.
3. **Gas valves:** prefer **ISO 6358 C/b** data (common for pneumatic components). Kv/Cv conversions for gases differ by up to about 12 % between standards when the flow is choked.
4. **Isothermal vs adiabatic flow:**
   - For short, fast lines, the gas flows can be up to about 5 % higher than in adiabatic flow, so vent times can come out up to about 5 % short.
   - Pump-down times are hardly affected, because they are dominated by the pump and by molecular/laminar flow.
   - Add this margin for critical vent times.
5. **Cooled parts are lumped:**
   - The part temperature is a single average value; temperature differences inside the part (hot spots, distortion) need FEA.
   - The property correction (Pr/Pr_w)^0.11 is omitted. This is conservative when the coolant is being heated.
   - Even so, turbulent heat transfer (Re > 10⁴) can come out up to 20 % too high (Meyer et al. above): plan for a part up to 20 % further above the coolant temperature. Between Re 2300 and 5000 it comes out too low, so the real part is cooler.
6. **Fluid properties** of water, CO₂, R134a, propane and the other table substances follow the mean temperature of the circuit. Water–glycol, Galden and own liquids are constant at the stated temperature.
7. **Vacuum pumps:** enter the datasheet speed curve. The nominal speed alone makes pump-down times of dry pumps 20–30 % too short.
8. **Liquid pumps:** enter points of the datasheet curve. Without them the curve of a centrifugal pump is a parabola through the shut-off head and the maximum flow. Check NPSH.
9. **Vacuum ejectors:** the last 100–200 mbar before the highest vacuum take up to twice the calculated time.
10. **Not compared with measurements so far:** suction cups, check valves, regulators and relief valves, radiators, a real refrigerator. A measured circuit with its data is welcome as a GitHub issue.
