/* Calculation core, built into js/core.js (npm run build). The interface and the tests use it as the global VAC;
 * js/substance-data.js has to be loaded before. */
import { bendK, bendsOf, parseBends, GAUGES, MATERIALS, P, SPECS, TYPES, opening } from './elements.ts';
import { CURVES, curveS, curveText, flowCurve, parseCurve, readCurve } from './curves.ts';
import { PATM, PRESS_UNITS, clamp, fmtBar, fmtBarG, fmtC, fmtG, fmtGasDp, fmtLmin, fmtNum, fmtP, fmtQ, fmtSlm, fmtT, fmtTime, fmtW, fromPress, pressUnit, setPressUnit, timerText, toPress } from './format.ts';
import { GASES, colebrook, flowRegime, fricF, gFU, gasTube, isoQ, knudsenC, kvQ, massFlux, orificeC, rarefaction, regimeOf, slm, slmOf, tubeC } from './gas-flow.ts';
import './control.ts';
import './fan.ts';
import { holdingForce } from './vacuum-handling.ts';
import { speed } from './motor.ts';
import { fillShare } from './accumulator.ts';
import { pistonForce, position } from './cylinder.ts';
import { factor, solveLinear } from './linear.ts';
import { lineFlows, netFlow } from './line-flow.ts';
import { SOLIDS, channelHA, kvFlow, liqKv, liquidThermal, nuTube, tubeDp, tubeQ } from './liquid.ts';
import { DOMAINS, modelOf } from './network.ts';
import { charge, check, evaluate, infoTwo, init, kvM, march, massFlow, results, share, step, tubeM } from './phase.ts';
import { entropyPh, hPT, hPs, hasPh, phCount, satPh, statePh } from './properties.ts';
import { CycleRun, cycleFromNames, runCycle, sensorOf, simOf, steadyState, switchable, targetOf } from './sequence.ts';
import { Sim } from './sim.ts';
import { PATHS, leadsOf, middle, portFlows, postsOf, shares } from './three-way.ts';
import { CUSTOM, FLUIDS, SUBSTANCES, canPhase, circuitPhase, docSubstance, gasAt, hvap, liquidAt, migrateEl, offReason, psat, satProp, stateAt, tsat } from './substances.ts';

const phase = { massFlow, init, step, evaluate, check, charge, infoTwo, results, march, share, fmtG, kvM, tubeM };
const VAC = {
  // parts and parameters
  TYPES, P, GAUGES, MATERIALS, SOLIDS, SPECS, opening, CURVES, readCurve, parseCurve, curveText, curveS, flowCurve, parseBends, bendK, bendsOf, liqKv,
  // connection points, 3/2 valve
  postsOf, leadsOf, middle, shares, PATHS, portFlows, position, pistonForce, holdingForce, fillShare, speed,
  // simulation
  Sim, DOMAINS, modelOf, lineFlows, netFlow, solveLinear, factor, liquidThermal, phase, phCount,
  simOf, runCycle, steadyState, CycleRun, cycleFromNames, sensorOf, switchable, targetOf,
  // flow and heat transfer
  gasTube, isoQ, kvQ, massFlux, tubeC, orificeC, knudsenC, flowRegime, gFU, rarefaction, slm, slmOf,
  fricF, colebrook, regimeOf, tubeDp, tubeQ, kvFlow, channelHA, nuTube,
  // substances
  SUBSTANCES, GASES, FLUIDS, CUSTOM, psat, tsat, hvap, satProp, stateAt, liquidAt, gasAt, circuitPhase, canPhase, offReason, migrateEl, docSubstance,
  hasPh, satPh, statePh, entropyPh, hPs, hPT,
  // formatting
  PATM, PRESS_UNITS, pressUnit, setPressUnit, toPress, fromPress, clamp, timerText, fmtNum, fmtP, fmtC, fmtQ, fmtTime, fmtBar, fmtBarG, fmtLmin, fmtSlm, fmtT, fmtW, fmtG, fmtGasDp,
};
export type Vac = typeof VAC;
(globalThis as unknown as { VAC: Vac }).VAC = VAC;
