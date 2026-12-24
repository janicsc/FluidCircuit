/* Cycle sequencer: steps that switch valves/pumps and wait for a time or a
 * sensor condition. Works live (UI) and headless (variant sweeps, tests).
 * cycle = { steps: [{ name, set: [{ id, on }], until: { kind: 'time', s } |
 *           { kind: 'value', id, op: '<' | '>', v }, max }] }
 */
import { TYPES } from './elements.ts';
import { position } from './cylinder.ts';
import { speed } from './motor.ts';
import { PATM } from './format.ts';
import { METER_C, slmOf } from './gas-flow.ts';
import * as phase from './phase.ts';
import { Sim } from './sim.ts';
import { docSubstance } from './substances.ts';
import type { Cycle, CycleStep, Doc, El, SimState, Until } from './types.ts';

export interface Sensor { unit: string; /** plotted and interpolated logarithmically */ log?: boolean; get(sim: SimState): number | null; /** rounding error of the value */ noise?(sim: SimState): number }

// Measured value of an element and its unit (null if it has none in the present state of the substance)
export function sensorOf(e: El, sim: SimState): Sensor | null {
  if (e._off) return null;
  switch (e.t) {
    case 'gauge': case 'chamber': case 'cup': case 'source': return sim.domain === 'liquid' ? { unit: 'bar', get: sim => sim.nodeP(e) } : { unit: 'mbar', log: true, get: sim => sim.nodeP(e) };
    case 'ltemp': return { unit: '°C', get: sim => sim.nodeT(e) };
    case 'cyl': return { unit: 'mm', get: () => position(e) * 1000 };
    case 'hmotor': return { unit: 'rpm', get: () => speed(e) };
    case 'lpart': return { unit: '°C', get: () => e.T };
    case 'evaporator': return e.med === 'fixed' ? null : { unit: '°C', get: sim => phase.evaporator.T(e, sim) };
    case 'lflow': case 'lpump':
      if (sim.domain === 'gas') return { unit: 'sl/min', get: sim => slmOf(e._Q || 0, sim.ctx), noise: sim => slmOf(1e-15 * METER_C * sim.nodeP(e), sim.ctx) };
      if (phase.massFlow(sim)) return { unit: 'g/s', get: () => (e._m || 0) * 1000 }; return { unit: 'l/min', get: () => (e._Q || 0) * 60 };
    default: return null;
  }
}
// target value of a cycle step in the unit of its sensor: mbar absolute ↔ bar gauge if the state changed since it was entered
export function targetOf(u: { v: number; unit?: string }, unit: string) {
  if (u.unit === 'mbar' && unit === 'bar') return (u.v - PATM) / 1000;
  if (u.unit === 'bar' && unit === 'mbar') return u.v * 1000 + PATM;
  return u.v;
}
// new simulation of a saved circuit (any version)
export function simOf(doc: Doc) {
  const m = docSubstance(doc), sim = new Sim(m.sub, m.sel);
  sim.custom = m.custom;
  sim.elements = JSON.parse(JSON.stringify(doc.elements));
  if (doc.Tamb != null) sim.Tamb = doc.Tamb;
  sim.reset();
  return sim;
}
export const switchable = (e: El) => { const T = TYPES[e.t]; return !!(T && T.toggle && e.sw !== false); };

export class CycleRun {
  sim: SimState & Pick<Sim, 'startTimer' | 'rebuild' | 'reset'>; cycle: Cycle | null | undefined; steps: CycleStep[];
  /** measured steps */ res: { name: string; start: number; dur: number; fail?: string; /** value of its sensor when it was given up */ at?: { v: number; unit: string } }[];
  /** present step, -1 before the start */ i: number;
  done: boolean; failed?: string;
  /** gas taken from supplies above the atmosphere (compressed air), standard litres */ used = 0;
  t0 = 0; tUse = 0; tStart = 0; prevT = 0; prevV: number | null = null;
  constructor(sim: CycleRun['sim'], cycle?: Cycle | null) { this.sim = sim; this.cycle = cycle; this.steps = (cycle && cycle.steps) || []; this.res = []; this.i = -1; this.done = !this.steps.length; }
  byId(id: number) { return this.sim.elements.find(e => e.id === id); }
  /** Back to the start of the circuit, with the valves and pumps of the cycle as they stand before its first step, whatever was
   * clicked or run before. Otherwise the starting pressures would belong to another position of the valves. */
  reset() {
    const sets = this.steps.flatMap(s => s.set || []);
    for (const id of new Set(sets.map(a => a.id))) {
      const e = this.byId(id), on = sets.filter(a => a.id === id).map(a => !!a.on);
      if (e && switchable(e)) e[TYPES[e.t].toggle!] = !on[0] && (on.at(-1)! || !on.includes(true)); // off; on if the cycle first switches it off, unless it is off again at the end (then the first step only makes sure)
    }
    this.sim.reset();
  }
  start() {
    this.res = []; this.i = -1; this.done = false; this.t0 = this.tUse = this.sim.t; this.used = 0; this.sim.taken = 0;
    this.sim.startTimer();
    this.next();
  }
  next() {
    this.i++;
    if (this.i >= this.steps.length) { this.done = true; return; }
    const st = this.steps[this.i];
    for (const a of st.set || []) { const e = this.byId(a.id); if (e && switchable(e)) e[TYPES[e.t].toggle!] = !!a.on; }
    this.sim.rebuild(true);
    this.tStart = this.sim.t; this.prevT = this.sim.t; this.prevV = this.value(st);
  }
  value(st: CycleStep) {
    const u: Partial<Until> = st.until || {};
    if (u.kind !== 'value') return null;
    const e = this.byId(u.id!), s = e && sensorOf(e, this.sim);
    return s ? s.get(this.sim) : null;
  }
  // call after every sim.step
  tick() {
    if (this.done || this.i < 0) return;
    const tUse = this.tUse, q = this.sim.domain === 'gas' && this.sim.t > tUse ? slmOf((this.sim.taken || 0) / (this.sim.t - tUse), this.sim.ctx) : 0; // sl/min
    this.sim.taken = 0; this.tUse = this.sim.t;
    const st = this.steps[this.i], u: Until = st.until || { kind: 'time', s: 0 }, t = this.sim.t;
    let tHit: number | null = null;
    if (u.kind === 'time') { if (t - this.tStart >= (u.s || 0) - 1e-9) tHit = this.tStart + (u.s || 0); }
    else {
      const v = this.value(st);
      if (v == null) { this.fail('sensor missing'); return; }
      const s = sensorOf(this.byId(u.id)!, this.sim)!, tv = targetOf(u, s.unit), hit = u.op === '>' ? v >= tv : v <= tv;
      if (hit) {
        const v0 = this.prevV!, lg = s.log && v > 0 && v0 > 0 && tv > 0;
        const f = lg ? Math.log(tv / v0) / Math.log(v / v0) : (tv - v0) / (v - v0);
        tHit = this.prevT + (t - this.prevT) * (isFinite(f) ? Math.min(Math.max(f, 0), 1) : 1);
      }
      this.prevT = t; this.prevV = v;
    }
    this.used += q * (Math.max(tHit ?? t, tUse) - tUse) / 60;
    if (tHit != null) { this.res.push({ name: st.name, start: this.tStart, dur: tHit - this.tStart }); this.next(); return; }
    if (u.kind === 'value' && t - this.tStart > (st.max || 3600)) { this.fail('target not reached'); const v = this.value(st), r = this.res.at(-1)!; if (v != null) r.at = { v, unit: sensorOf(this.byId(u.id)!, this.sim)!.unit }; }
  }
  fail(why: string) { this.res.push({ name: this.steps[this.i].name, start: this.tStart, dur: this.sim.t - this.tStart, fail: why }); this.done = true; this.failed = why; }
  get total() { return this.res.reduce((a, r) => a + r.dur, 0); }
}

type CycleOpts = { dt?: number; settle?: number; maxSteps?: number; onStep?: (sim: Sim, run: CycleRun) => void };
// Headless run on a copy of the circuit. Returns {res, total, failed, sim}. Strokes of a cylinder and other short steps
// are calculated again with a finer time step (onStep then starts again at the beginning, too).
export function runCycle(doc: Doc, opts: CycleOpts = {}) {
  const r = runOnce(doc, opts);
  if (opts.dt || r.failed) return r;
  const waits = r.res.filter((x, i) => x.dur > 0 && doc.cycle!.steps[i].until?.kind === 'value').map(x => x.dur);
  const dt = Math.max(Math.min(...waits) / 200, r.total / 20000);
  return waits.length && dt < r.dt / 1.5 ? runOnce(doc, { ...opts, dt }) : r;
}
function runOnce(doc: Doc, opts: CycleOpts) {
  const sim = simOf(doc);
  const dt = opts.dt || (sim.domain === 'liquid' ? 0.1 : 0.02);
  const run = new CycleRun(sim, doc.cycle);
  run.reset();
  if (opts.settle) for (let t = 0; t < opts.settle; t += dt * 5) sim.step(dt * 5);
  run.start();
  const tEnd = sim.t + (doc.cycle!.steps || []).reduce((a, s) => a + (s.until && s.until.kind === 'time' ? s.until.s || 0 : s.max || 3600), 0) + 1;
  let n = 0;
  while (!run.done && sim.t < tEnd && n++ < (opts.maxSteps || 2e6)) { sim.step(dt); run.tick(); if (opts.onStep) opts.onStep(sim, run); }
  return { res: run.res, total: run.total, used: run.used, failed: run.failed || (run.done ? null : 'not finished'), sim, dt };
}

// Headless steady state: run until all sensor values settle. Returns {vals:[{e, unit, v}], t, settled}
export function steadyState(doc: Doc, opts?: { outgasT?: number; dt?: number; tMax?: number; dtMax?: number }) {
  opts = opts || {};
  const sim = simOf(doc);
  // wall outgassing decays as t^-α and never settles: hold it at its value after opts.outgasT (default 1 h)
  sim.noHeat = true;
  const tFix = opts.outgasT || 3600;
  for (const e of sim.elements) if (e.t === 'chamber') e._tcFix = tFix;
  const sens = sim.elements.map(e => ({ e, s: sensorOf(e, sim)! })).filter(x => x.s);
  const read = () => sens.map(x => x.s.get(sim)!);
  let dt = opts.dt || 0.05, prev = read(), calm = 0, settled = false;
  const tMax = opts.tMax || (sim.two ? 3e5 : 7200); // a cooled compartment settles over hours
  while (sim.t < tMax) {
    sim.step(dt);
    const v = read();
    const ch = Math.max(0, ...v.map((x, i) => Math.max(0, Math.abs(x - prev[i]) - (sens[i].s.noise ? sens[i].s.noise!(sim) : 0)) / (Math.abs(x) + Math.abs(prev[i]) + 1e-12) / dt));
    prev = v;
    if (ch < 1e-6) { if (++calm > 30) { settled = true; break; } } else calm = 0;
    dt = Math.min(dt * (sim.two ? 1.15 : 1.05), opts.dtMax || (sim.two ? 300 : 5));
  }
  return { vals: sens.map((x, i) => ({ e: x.e, unit: x.s.unit, v: prev[i] })), t: sim.t, settled, sim };
}

// Example cycles name their elements; resolve to ids
type NamedStep = Omit<CycleStep, 'set' | 'until'> & { set?: [name: string, on: boolean][]; until: { kind: 'time'; s: number } | { kind: 'value'; el: string; op: '<' | '>'; v: number } };
export function cycleFromNames(c: NamedStep[], els: El[]): Cycle {
  const id = (n: string) => { const e = els.find(x => x.name === n); return e && e.id != null ? e.id : null; };
  return { steps: c.map(s => ({ name: s.name, max: s.max || 600,
    set: (s.set || []).map(([n, on]) => ({ id: id(n)!, on })).filter(a => a.id != null),
    until: s.until.kind === 'value' ? { kind: 'value', id: id(s.until.el)!, op: s.until.op, v: s.until.v } : { kind: 'time', s: s.until.s } })) };
}
