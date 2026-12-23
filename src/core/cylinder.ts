/* Cylinder for gases and liquids. Mass × acceleration of the piston and what it moves = force of the pressures − load − spring −
 * friction, by backward Euler together with the pressures. The gas in both ends keeps its temperature. */
import { P, TYPES } from './elements.ts';
import { PATM, clamp, fix, fmtLmin, fmtNum, fmtSlm } from './format.ts';
import { slmOf } from './gas-flow.ts';
import type { Ctx, El, Option, Rows, TwoPort } from './types.ts';

const ACT: Record<string, Option> = {
  double: { name: 'Double-acting', desc: 'Pressure moves the piston both ways. Connect both ends, e.g. to a 4/2 valve.' },
  single: { name: 'Single-acting, spring return', desc: 'Pressure extends the rod, a spring brings it back. The rod end is open to the atmosphere and needs no connection.' },
};
const area = (d: number) => Math.PI * d * d / 4e6; // mm → m²
const areas = (e: El): [number, number] => [area(e.dbore), Math.max(area(e.dbore) - area(e.drod), 0)];
const DEAD = 0.05; // clearance at each end, share of the swept volume
const DAMP = 3e4; // friction of the seals that grows with the speed: 0.3 bar at 1 m/s
const STOP = 1e-9; // m
export const position = (e: El) => clamp(e._x ?? e.start / 100 * e.stroke / 1000, 0, e.stroke / 1000);
/** volumes of both ends at a position, l */
function volumes(e: El, x: number): [number, number] {
  const [a, b] = areas(e), s = e.stroke / 1000;
  return [(a * x + DEAD * a * s) * 1000, (b * (s - x) + DEAD * b * s) * 1000];
}
/** force of the substance on the piston, N, less the spring; pressures as in the network */
export function pistonForce(e: El, pa: number, pb: number, liq: boolean) {
  const g = (p: number) => (liq ? p * 1e5 : (p - PATM) * 100), [a, b] = areas(e);
  return e.act === 'single' ? g(pa) * a - e.spring : g(pa) * a - g(pb) * b;
}
/** position at the end of the step */
function next(e: El, pa: number, pb: number, c: Ctx) {
  const dt = c.dt!, m = Math.max(e.mass, 0) / dt, f = pistonForce(e, pa, pb, !!c.fluid) - e.load + m * (e._v || 0);
  return clamp(position(e) + dt * Math.sign(f) * Math.max(Math.abs(f) - e.fric, 0) / (DAMP * areas(e)[0] + m), 0, e.stroke / 1000);
}

export const cylinder: TwoPort = {
  name: 'Cylinder', n: 2,
  params: [P('act', 'Type', '', 'double', { type: 'enum', opts: ACT }), P('dbore', 'Bore', 'mm', 32), P('drod', 'Rod diameter', 'mm', 12), P('stroke', 'Stroke', 'mm', 100),
    P('load', 'Load against extending', 'N', 0, { hint: 'Constant force that pushes the rod in, e.g. a weight to be lifted: 10 kg ≈ 98 N. Negative: the load pulls the rod out.' }),
    P('mass', 'Moving mass', 'kg', 1, { hint: 'Piston, rod and everything they move.' }), P('spring', 'Spring force', 'N', 50), P('fric', 'Friction', 'N', 20, { hint: 'Force needed to move the piston without a load. Usual: 3 to 10 % of the force at the working pressure.' }),
    P('start', 'Start position (0 = retracted)', '%', 0)],
  desc: 'Pneumatic or hydraulic cylinder. The drawn start is the end at the piston (pressure there extends the rod), the end of the line is the rod end. The speed follows from the flow through tubes and valves, the load and the moving mass. Without end cushioning; gas keeps its temperature, so real strokes with compressed air differ a little.',
  reset(e) { delete e._x; e._v = 0; e._Q = e._Q2 = 0; e._out = e._in = null; e._ts = null; },
  store(e, pa, pb, c) {
    const x0 = position(e), x = next(e, pa, pb, c), dt = c.dt!, [a, b] = areas(e), one = e.act === 'single';
    if (c.fluid) return [a * (x - x0) * 1000 / dt, one ? 0 : b * (x - x0) * 1000 / dt];
    const V0 = volumes(e, x0), V = volumes(e, x);
    return [(pa * V[0] - c.p0![e._n[0]] * V0[0]) / dt, one ? 0 : -(pb * V[1] - c.p0![e._n[1]] * V0[1]) / dt];
  },
  coarse(e, pa, pb, c) {
    const d = Math.abs(next(e, pa, pb, c) - position(e)) / (e.stroke / 1000), jump = (p: number, i: number) => Math.abs(p - c.p0![e._n[i]]) > 0.1 * p;
    return d > 0.02 || (!c.fluid && (jump(pa, 0) || (e.act !== 'single' && jump(pb, 1))));
  },
  commit(e, pa, pb, c) {
    [e._Q, e._Q2] = this.store!(e, pa, pb, c);
    const s = e.stroke / 1000, x0 = position(e), x = next(e, pa, pb, c), v = (x - x0) / c.dt!, at = (y: number) => (y < STOP ? 0 : y > s - STOP ? 1 : null);
    // time of a full stroke, from leaving one end to reaching the other
    if (at(x0) != null && at(x) !== at(x0)) e._ts = { from: at(x0)!, t: 0 };
    if (e._ts) {
      const end = at(x), v0 = Math.abs(e._v || v);
      e._ts.t += end != null && v0 > 0 ? Math.min(c.dt!, Math.abs(x - x0) / v0) : c.dt!;
      if (end != null) { if (end !== e._ts.from) { if (end) e._out = e._ts.t; else e._in = e._ts.t; } e._ts = null; }
    }
    e._x = x; e._v = at(x) == null ? v : 0;
  },
  label(e) { return `⌀${fmtNum(e.dbore)} × ${fmtNum(e.stroke)} mm`; },
  info(e, pa, pb, _, c) {
    const s = e.stroke / 1000, x = position(e), v = e._v || 0, liq = !!c.fluid, q = (y: number) => (liq ? fmtLmin(y) : fmtSlm(slmOf(y, c), c.gas.T));
    const rows: Rows = [['State', Math.abs(v) > 1e-6 ? (v > 0 ? 'extending' : 'retracting') : x < STOP ? 'retracted' : x > s - STOP ? 'extended' : 'stopped between the ends'],
      ['Position', `${fix(x * 1000, 1)} mm`], ['Speed', `${fix(Math.abs(v) * 1000, 0)} mm/s`], ['Force on the rod', `${fmtNum(pistonForce(e, pa, pb, liq))} N`], ['Flow', q(e._Q || 0)]];
    if (e._out) rows.push(['Last stroke out', `${fmtNum(e._out)} s`]);
    if (e._in) rows.push(['Last stroke back', `${fmtNum(e._in)} s`]);
    return rows;
  },
};
TYPES.cyl = cylinder;
