/* Vacuum handling: ejector (vacuum generator driven by compressed air) and suction cup.
 * Ejector: ports P (supply, start of the line), R (exhaust, end) and V (vacuum, beside the middle, as port 3 of the 3/2 valve). It is
 * calculated as two paths: the nozzle P–R, and V–R, which draws in air in proportion to the distance to the highest vacuum. */
import { setWarn } from './warnings.ts';
import { P, TYPES } from './elements.ts';
import { PATM, clamp, fix, fmtNum } from './format.ts';
import { isoQ, orificeC, slmOf } from './gas-flow.ts';
import { PATHS, postsOf } from './three-way.ts';
import type { Ctx, El, OnePort, Rows, TwoPort } from './types.ts';

const NOZZLE_B = 0.5; // critical pressure ratio of the nozzle
/** mbar·l/s of 1 sl/min */
const perSlm = (c: Ctx) => 1 / slmOf(1, c);
/** share of the full suction at the supply pressure pp */
const drive = (e: El, pp: number, pr: number) => clamp((pp - pr) / Math.max(e.pnom - PATM, 1), 0, 1);
/** lowest pressure that the ejector reaches at V */
const ultimate = (e: El, pp: number, pr: number) => Math.max(pr - drive(e, pp, pr) * e.vac / 100 * PATM, 1);

export const ejector: TwoPort = {
  only: 'gas', name: 'Vacuum ejector', n: 2,
  params: [P('pnom', 'Supply pressure of the data below', 'mbar', 6013, { press: true, hint: 'The datasheet gives consumption, suction flow and vacuum at this pressure. At a lower supply pressure all three fall.' }),
    P('cons', 'Air consumption', 'sl/min', 60), P('qs', 'Suction flow (without vacuum)', 'sl/min', 35), P('vac', 'Highest vacuum', '%', 85, { hint: '85 % means 0.86 bar below the atmosphere. Then nothing more is drawn in.' }),
    P('mirror', 'Vacuum port on the other side', '', false, { type: 'bool' })],
  desc: 'Vacuum generator without moving parts: compressed air flows from P through a nozzle to the exhaust R and draws in air at V, for example from suction cups. The suction flow falls evenly from its full value to zero at the highest vacuum. Without compressed air, V is open to the exhaust and the vacuum is lost; a check valve at V holds it. Connect an atmosphere to R. Compared with datasheets, times to 0.3 … 0.6 bar vacuum are mostly within 20 %; the last part towards the highest vacuum takes up to twice as long as calculated.',
  split(e) {
    const l = postsOf(e);
    e._parts = PATHS.ejector.map(([i, j], k) => ({ t: 'ejector', id: e.id, x1: l[i].x, y1: l[i].y, x2: l[j].x, y2: l[j].y, pnom: e.pnom, cons: e.cons, qs: e.qs, vac: e.vac, suck: k === 1, _off: e._off, warn: '' } as El));
    e._parts[1]._nozzle = e._parts[0];
    return e._parts;
  },
  maxStep: () => Infinity,
  flow(e, pa, pb, c) {
    if (!e.suck) { const f = e.cons * perSlm(c) / Math.max(e.pnom, 1); return pa >= pb ? isoQ(f, NOZZLE_B, pa, pb, c.gas) : -isoQ(f, NOZZLE_B, pb, pa, c.gas); }
    const n = e._nozzle!._n;
    if (c.p0 && n) e._pp = c.p0[n[0]]; // supply pressure at the start of the step
    return e.qs * perSlm(c) * (pa - ultimate(e, e._pp ?? pb, pb)) / Math.max(e.vac / 100 * PATM, 1);
  },
  label: e => `${fmtNum(e.qs)} sl/min · ${fmtNum(e.vac)} %`,
};
TYPES.ejector = ejector;

const area = (e: El) => Math.PI / 4 * (e.dcup / 1000) ** 2 * e.cups; // m²
/** holding force in N */
export const holdingForce = (e: El, p: number) => (e.on ? Math.max(0, PATM - p) * 100 * area(e) : 0);
const weight = (e: El) => e.mwork * 9.81;
export const cup: OnePort = {
  only: 'gas', name: 'Suction cup', n: 1, toggle: 'on', ownWarn: true,
  params: [P('dcup', 'Cup diameter', 'mm', 40, { hint: 'Diameter of the sealed area. Under vacuum it is often 5 to 10 % smaller than the diameter in the catalogue.' }), P('cups', 'Number of cups', '', 1), P('mwork', 'Mass of the workpiece', 'kg', 2),
    P('on', 'Workpiece on the cup', '', true, { type: 'bool' }), P('qleak', 'Leakage at the lip (all cups)', 'sl/min', 0.5, { hint: 'At full vacuum. Smooth and dense: almost 0. Rough or porous, e.g. cardboard: many sl/min; measure it with a flow meter.' }),
    P('vcup', 'Inner volume per cup', 'cm³', 10), P('dopen', 'Bore of the cup fitting', 'mm', 4, { hint: 'Air flows in through it while no workpiece covers the cup.' })],
  desc: 'Suction cup with a workpiece. Holding force = pressure below the atmosphere × area. Real cups tear off earlier: in a published test at 36 to 75 % of this force. For lifting straight up, plan at least three times the weight; for fast or sideways movement four times or more. Click to put the workpiece on or take it away.',
  flow(e, p, c) {
    if (e.on) return -e.qleak * perSlm(c) * (1 - p / PATM);
    const d = e.dopen / 10, a = Math.PI / 4 * d * d * e.cups;
    return -orificeC(a, d, PATM, p, c.gas) * (PATM - p);
  },
  volume: e => [Math.max(e.vcup * e.cups / 1000, 1e-4)],
  step(e, _dt, p) { const f = holdingForce(e, p); setWarn(e, e.on && p < PATM - 20 && f < weight(e) && `holding force ${fmtNum(f)} N is below the weight of ${fmtNum(weight(e))} N`); },
  reset(e) { setWarn(e); },
  label: e => `${e.cups > 1 ? fmtNum(e.cups) + ' × ' : ''}⌀${fmtNum(e.dcup)} mm`,
  info(e, p) {
    if (!e.on) return [['State', 'no workpiece']] as Rows;
    const f = holdingForce(e, p), w = weight(e), s = w > 0 ? f / w : Infinity;
    return [['State', s < 1 ? 'workpiece not held' : s < 3 ? 'little reserve, less than three times the weight' : 'workpiece held'], ['Vacuum', `${fix(Math.max(0, 1 - p / PATM) * 100, 0)} %`],
      ['Holding force', `${fmtNum(f)} N`], ['Weight of the workpiece', `${fmtNum(w)} N`], ...(w > 0 ? [['Force ÷ weight', fix(s, 1)] as [string, string]] : [])];
  },
};
TYPES.cup = cup;
