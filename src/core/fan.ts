/* Fan or blower for air at nearly atmospheric pressure: curve through free flow and highest pressure, like a centrifugal pump. */
import { P, TYPES } from './elements.ts';
import { fix, fmtNum, fmtW } from './format.ts';
import type { El, TwoPort } from './types.ts';

const EPS = 0.002; // linear near zero flow, so that the slope stays finite
const volume = (e: El, pin: number, pout: number) => { // l/s at the inlet
  const rise = (pout - pin) * 100 / Math.max(e.pmax, 1e-6), r = e.on ? 1 - rise : -rise, q = (Math.sqrt(EPS * EPS + 4 * Math.abs(r)) - EPS) / 2;
  return Math.sign(r) * q * e.Vmax / 3.6;
};
export const fan: TwoPort = {
  only: 'gas',
  name: 'Fan / blower', n: 2, toggle: 'on', pump: true,
  params: [P('Vmax', 'Free flow (without back pressure)', 'm³/h', 200), P('pmax', 'Highest pressure (no flow)', 'Pa', 300, { hint: 'Both ends of the fan curve in the datasheet. In between the pressure falls with the square of the flow.' }), P('on', 'Running', '', true, { type: 'bool' })],
  desc: 'Fan, ventilator or blower. Pressure rise Δp = p_max·(1 − (V/V_max)²). Switched off, the air can pass through it against the same resistance. Drawn from inlet to outlet.',
  flow(e, pin, pout) { const v = volume(e, pin, pout); return v * (v > 0 ? pin : pout); },
  label: e => `${fmtNum(e.Vmax)} m³/h · ${fmtNum(e.pmax)} Pa`,
  info(e, pin, pout, _, c) {
    const v = volume(e, pin, pout), T = c.gas.T || 293.15, cp = c.gas.g / (c.gas.g - 1) * 8.314 / c.gas.M; // J/(g·K)
    const heat = v * pin / 10 / (8.314 * T) * c.gas.M * cp * 10; // W for 10 K
    return [['State', e.on ? (v < -1e-3 * e.Vmax / 3.6 ? 'running, but air is pushed back through it' : 'running') : v < -1e-3 * e.Vmax / 3.6 ? 'off, air flows back through it: a flap or check valve prevents this' : 'off'], ['Flow', `${fmtNum(v * 3.6)} m³/h`], ['Pressure rise', `${fix((pout - pin) * 100, 0)} Pa`],
      ['Air power', fmtW(Math.max(0, (pout - pin) * v / 10))], ...(v > 0 ? [['Heat carried off at +10 K', fmtW(heat)] as [string, string]] : [])];
  },
};
TYPES.fan = fan;
