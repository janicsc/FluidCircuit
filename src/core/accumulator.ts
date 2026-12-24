/* Accumulator (hydraulic accumulator, expansion vessel, pressure tank): a gas behind a bladder or diaphragm that the liquid
 * compresses. Below the precharge pressure it is empty; above it p·Vⁿ of the gas stays constant. */
import { P, TYPES } from './elements.ts';
import { PATM, clamp, fix, fmtBarG, fmtLmin, fmtNum } from './format.ts';
import type { El, OnePort, Option, Rows } from './types.ts';

const GAS: Record<string, Option> = {
  slow: { name: 'Slow (minutes)', desc: 'The gas keeps the temperature of the surroundings (isothermal, n = 1). Usual for expansion vessels, pressure holding and leakage.' },
  fast: { name: 'Fast (seconds)', desc: 'No time to exchange heat (adiabatic, n = 1.4): less volume between the same pressures. Usual when it feeds a cylinder or damps a pump.' },
};
/** share of the volume that liquid takes at p, bar gauge */
export const fillShare = (e: El, p: number) => { const r = Math.max(e.ppre, 1) / Math.max(p * 1000 + PATM, 1); return r < 1 ? 1 - r ** (e.gasn === 'fast' ? 1 / 1.4 : 1) : 0; };
/** liquid in it at p, l */
const content = (e: El, p: number) => e.V * fillShare(e, p);
const now = (e: El) => clamp(e._vl || 0, 0, e.V);

export const accumulator: OnePort = {
  only: 'liquid', name: 'Accumulator', n: 1,
  params: [P('V', 'Volume', 'l', 1, { hint: 'Nominal volume, i.e. that of the gas before liquid comes in.' }),
    P('ppre', 'Gas precharge pressure', 'mbar', 2513, { press: true, hint: 'Pressure of the gas while no liquid is in it. Usual: 90 % of the lowest working pressure of a hydraulic system; for an expansion vessel a little below the filling pressure.' }),
    P('gasn', 'Filling and emptying', '', 'slow', { type: 'enum', opts: GAS })],
  desc: 'Stores liquid under pressure like a capacitor stores charge: hydraulic accumulator, expansion vessel, pressure tank or pulsation damper. Gas behind a bladder or diaphragm is compressed by the liquid. It covers short peaks of flow, holds the pressure while the pump is off and damps pressure peaks. Below the precharge pressure it is empty.',
  reset(e) { e._vl = 0; e._Q = 0; },
  store(e, p, _, c) { return [(content(e, p) - now(e)) / c.dt!, 0]; },
  coarse(e, p, _, c) { return Math.abs(content(e, p) - now(e)) > 0.05 * e.V || (Math.abs(p - c.p0![e._n[0]]) > 0.1 * (Math.abs(p) + 1) && now(e) > 0); },
  commit(e, p, _, c) { e._Q = this.store!(e, p, 0, c)[0]; e._vl = content(e, p); },
  label: e => `${fmtNum(e.V)} l · gas ${fmtBarG((e.ppre - PATM) / 1000)}`,
  info(e) {
    const v = now(e), q = e._Q || 0;
    return [['State', v < 1e-6 * e.V ? 'empty: pressure below the precharge' : Math.abs(q) * 60 < 1e-3 ? 'holding' : q > 0 ? 'filling' : 'emptying'],
      ['Liquid in it', `${fmtNum(v)} l (${fix(v / e.V * 100, 0)} %)`], ['Flow', fmtLmin(Math.abs(q))]] as Rows;
  },
};
TYPES.accu = accumulator;
