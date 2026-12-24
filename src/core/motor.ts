/* Hydraulic motor: the pressure drop follows from the torque of the load, the speed from the flow. The mass of what it turns is
 * not calculated, so the speed follows the flow at once. */
import { P, TYPES } from './elements.ts';
import { clamp, fix, fmtBar, fmtNum, fmtW } from './format.ts';
import type { El, Rows, TwoPort } from './types.ts';

const SOFT = 2; // bar of additional drop at 1500 rpm: friction that grows with the speed, also gives the flow a finite slope
/** share of torque and of flow that arrives; the overall efficiency is the product of both */
const part = (e: El) => Math.sqrt(clamp(e.eta, 1, 100) / 100);
const perRev = (e: El) => e.disp / 1000; // l
/** pressure drop that the load needs, bar: T = Δp·V/2π */
export const loadDp = (e: El) => Math.max(e.torq, 0) * 2 * Math.PI / (e.disp * 1e-6) / part(e) / 1e5;
/** revolutions per minute, negative if driven from end 2 */
export const speed = (e: El) => (e._Q || 0) * part(e) / perRev(e) * 60;

export const motor: TwoPort = {
  only: 'liquid', name: 'Hydraulic motor', n: 2,
  params: [P('disp', 'Displacement per revolution', 'cm³', 16), P('torq', 'Load torque', 'Nm', 10, { hint: 'Torque that the driven machine needs, in either direction of rotation. The motor only turns once the pressure drop is high enough for it.' }),
    P('eta', 'Overall efficiency', '%', 85, { hint: 'Usual: gear motor 75–85 %, piston motor 85–92 %, slow orbital motor about 70 %.' })],
  desc: 'Gear, vane or piston motor. The torque of the load sets the pressure drop (Δp = 2π·T ÷ displacement), the flow sets the speed (flow ÷ displacement), each with its losses. It turns in both directions. Starting and the inertia of the machine are not calculated.',
  flow(e, pa, pb) {
    const d = pa - pb, x = Math.abs(d) - loadDp(e), slope = perRev(e) * 25 / part(e) / SOFT; // l/s per bar
    return Math.sign(d) * Math.max(x, 0) * slope + d * slope * 1e-6;
  },
  label: e => `${fmtNum(e.disp)} cm³ · ${fmtNum(e.torq)} Nm`,
  info(e, pa, pb) {
    const n = speed(e), dp = Math.abs(pa - pb), on = Math.abs(n) > 0.5, w = 2 * Math.PI * Math.abs(n) / 60 * e.torq;
    return [['State', on ? (n > 0 ? 'turning' : 'turning backwards') : `stopped, needs ${fmtBar(loadDp(e))}`], ['Speed', `${fix(on ? Math.abs(n) : 0, 0)} rpm`], ['Power at the shaft', fmtW(on ? w : 0)], ['Δp', fmtBar(dp)],
      ...(on ? [['Hydraulic power taken', fmtW(dp * 100 * Math.abs(e._Q || 0))]] : [])] as Rows;
  },
};
TYPES.hmotor = motor;
