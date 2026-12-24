/* Simulation of a circuit: implicit nodal solver (backward Euler + Newton, dense LU), timers, state of the substance. */
import { NOT_SOLVED, setWarn } from './warnings.ts';
import { PATM, clamp, fmtNum, fmtP } from './format.ts';
import { TYPES } from './elements.ts';
import { openEnds, pumpEnds } from './ends.ts';
import { solveLinear } from './linear.ts';
import { liquidThermal } from './liquid.ts';
import { DOMAINS, buildNet, evalFlows, pressureMap } from './network.ts';
import * as phase from './phase.ts';
import { SUBSTANCES, canPhase, circuitPhase, gasAt, liquidAt, migrateEl, offReason, psat } from './substances.ts';
import { PATHS } from './three-way.ts';
import type { CircuitPhase, Ctx, CustomLiquid, Domain, DomainSettings, El, Group, Liquid, Net, NodeState, SimState } from './types.ts';

// a gas that is colder than its boiling point at the local pressure would condense (or freeze)
function gasStateCheck(sim: SimState) {
  const u = SUBSTANCES[sim.sub], T = sim.Tamb;
  if (!u.sat || T >= u.d.Tc) return;
  const solid = T < u.d.Tt, pc = solid ? u.d.pt : psat(sim.sub, T);
  for (const e of sim.parts) {
    if (e.t === 'wire' || e._off || TYPES[e.t].ownWarn) continue;
    const p = Math.max(...e._n.map(i => sim.net.nodes[i].p)) / 1000;
    setWarn(e, p >= pc && (solid ? { text: 'below the triple point temperature – the substance would freeze here; this is not calculated', state: 'limit' }
      : { text: `would condense here: ${fmtP(p * 1000)} is above the vapour pressure ${fmtP(pc * 1000)} at ${fmtNum(T)} °C; phase change is not calculated`, state: 'condenses',
        fix: 'Lower the pressure or raise the temperature of the circuit; if the substance is meant to be liquid, set State to Automatic.' }));
  }
}

// lowest pressure of a liquid in a circuit with a cylinder, bar gauge: a little above the vapour pressure; the volume of the cavity
// is CAVITY · (floor − p), so it has to be filled again before the pressure rises
const CAVITY = 200; // l/bar
const cavityFloor = (sim: Sim) => (sim.domain === 'liquid' && sim.parts.some(e => e.t === 'cyl' && !e._off) ? (sim.fluid.pv || 0) + 0.01 - PATM / 1000 : -Infinity);
const noStore = (e: El, two: boolean) => (two && TYPES[e.t].store ? 'not calculated while the substance can evaporate or condense' : '');

// parameters and state by name
const rec = (x: object) => x as Record<string, unknown>;

export class Sim implements SimState {
  sub: string; sel: string; custom: CustomLiquid = null; Tamb = 20;
  domain: Domain = 'gas'; dom: DomainSettings = DOMAINS.gas; phase: CircuitPhase = { phase: 'gas' };
  /** change of state is calculated (phase.ts) */ two = false;
  /** … because a liquid reached its boiling point */ boiled = false;
  /** see SimState */ fresh = false; noHeat = false;
  /** a liquid is at its boiling point, set by liquidThermal */ boils = false;
  elements: El[] = []; parts: El[] = []; net!: Net; t = 0; /** start of the cycle timer */ tEvent = 0;
  floor = -Infinity;
  /** step that was accurate last, s */ h = 1e-3; /** steps without a solution, recently */ fails = 0; /** node whose flows do not balance, or -1 */ bad = -1;
  taken?: number;
  /** temperature of the liquid properties: mean of the circuit */ propT = 20;
  /** net flow into the nodes and its derivatives by the pressures */ F!: Float64Array; J!: Float64Array[];
  _sub?: string; _fl?: { sub: string; T: number; c: CustomLiquid; f: Liquid };
  _st!: NodeState[]; _comp!: number[]; _groups!: Group[] | null; _sigs?: Set<string>; _limit!: number;
  // sub: key of SUBSTANCES; sel: 'auto' (state from pressure and temperature), 'gas' or 'liquid'
  constructor(sub?: string, sel?: string) { this.sub = sub || 'air'; this.sel = sel || 'auto'; }
  get ctx(): Ctx {
    const c = { sim: this, t: this.t, tEvent: this.tEvent || 0, hAbs: this.dom.hAbs, Tamb: this.Tamb } as unknown as Ctx;
    if (this.domain === 'gas') { c.gas = gasAt(this.sub, this.Tamb)!; c.gasKey = this.sub; } else c.fluid = this.fluid;
    return c;
  }
  get fluid(): Liquid {
    const k = this._fl;
    if (k && k.sub === this.sub && k.T === this.propT && k.c === this.custom) return k.f;
    this._fl = { sub: this.sub, T: this.propT, c: this.custom, f: liquidAt(this.sub, this.propT, this.custom) };
    return this._fl.f;
  }
  // gas or liquid, from the pressures and temperatures of supplies and chambers; true if it changed
  updatePhase() {
    const two = this.two;
    this.phase = circuitPhase(this.sub, this.sel, this.elements, this.Tamb);
    this.two = !!this.phase.two || (this.boiled && this.phase.phase === 'liquid' && canPhase(this.sub, this.sel));
    for (const e of this.elements) e._off = offReason(e, this.phase.phase, this.two) || noStore(e, this.two);
    if (this.phase.phase === this.domain) return this.two !== two;
    this.domain = this.phase.phase; this.dom = DOMAINS[this.domain];
    return true;
  }
  // Cycle timer: time from the timer start until a target value is crossed.
  startTimer() {
    this.tEvent = this.t;
    for (const e of this.elements) {
      const T = TYPES[e.t];
      if (!T.timerVal) continue;
      const v = T.timerVal(e, this);
      const armed = this.hasTimer(e) && e.target > 0 && !(e.tdir === 'down' && v <= e.target) && !(e.tdir === 'up' && v >= e.target);
      e.tHit = null; e.pStart = armed ? v : null; e._vPrev = v;
    }
  }
  // gauge timers have an absolute target in mbar and run only in gases
  hasTimer(e: El) { return !!TYPES[e.t].timerVal && !e._off && !(e.t === 'gauge' && this.domain === 'liquid'); }
  timerRunning() { return this.elements.some(e => TYPES[e.t].timerVal && e.target > 0 && e.pStart != null && e.tHit == null); }
  checkTimers(dt: number) {
    for (const e of this.elements) {
      const T = TYPES[e.t];
      if (!T.timerVal) continue;
      const v = T.timerVal(e, this);
      if (e.target > 0 && e.tHit == null && e.pStart != null && e._vPrev != null) {
        const s0 = Math.sign(e.pStart - e.target), s1 = Math.sign(v - e.target);
        if (s0 !== 0 && s1 !== s0) {
          const f = T.timerLog ? Math.log : (x: number) => x;
          const l0 = f(Math.max(e._vPrev, 1e-300)), l1 = f(Math.max(v, 1e-300)), lt = f(e.target);
          const fr = l1 !== l0 ? clamp((lt - l0) / (l1 - l0), 0, 1) : 1;
          e.tHit = this.t - dt + fr * dt - this.tEvent;
        }
      }
      e._vPrev = v;
    }
  }
  rebuild(keep = true) {
    let prev = keep && this.net ? pressureMap(this.net) : null;
    this.elements.forEach(migrateEl);
    for (const e of this.elements) {
      const T = TYPES[e.t];
      if (T.migrate) T.migrate(e);
      for (const p of T.params) if (e[p.k] === undefined) rec(e)[p.k] = p.def;
      if (T.state) for (const k in T.state) if (rec(e)[k] === undefined) rec(e)[k] = rec(T.state)[k];
    }
    for (const e of this.elements) if (!TYPES[e.t].ownWarn) setWarn(e);
    if (this._sub !== this.sub) { this._sub = this.sub; this.boiled = false; if (this.two) prev = null; } // enthalpies of another substance mean nothing
    if (this.updatePhase()) prev = null; // other state: start again from the initial pressures
    this.parts = this.elements.flatMap(e => { const T = TYPES[e.t]; return T.split ? e._parts = T.split(e) : [e]; });
    this.h = 1e-3; this.bad = -1; this.fails = 0; // a valve or pump may have been switched
    this.net = buildNet(this.parts, prev, Object.assign({}, this.dom, { T0: this.Tamb }));
    for (const e of this.elements) if (e._parts) { e._n = []; PATHS[e.t].forEach(([i, j], k) => { [e._n[i], e._n[j]] = e._parts![k]._n; }); }
    const n = this.net.nodes.length;
    this.F = new Float64Array(n);
    this.J = Array.from({ length: n }, () => new Float64Array(n));
    if (!prev) { // liquid properties at the mean supply temperature, later at the mean of the circuit
      const src = this.net.nodes.filter(x => x.fixedT != null);
      this.propT = src.length ? src.reduce((a, x) => a + x.fixedT!, 0) / src.length : this.Tamb;
    }
    if (this.two) phase.init(this, prev ? 'edit' : 'fresh');
    else if (!prev && this.domain === 'liquid') { // a line fills within milliseconds: start with it filled, or the liquid would seem to boil in it
      const p = this.solve(this.pressures(), 0.1).p;
      this.net.nodes.forEach((x, i) => { x.p = Math.max(p[i], this.floor); });
    }
    this.evaluate();
    this.fresh = !prev;
    this.checkState(0);
    this.fresh = false;
  }
  // liquid: coolant temperatures and design checks; gas: parts where it would condense
  checkState(dt: number) {
    if (this.two) phase.check(this); else if (this.domain === 'liquid') { liquidThermal(this, dt); if (dt > 0) this.startBoiling(); } else gasStateCheck(this);
    for (const e of this.elements) if (e._parts) { const [a, b] = e._parts; e._Q = a._Q; e._Q2 = b._Q; setWarn(e, ...(a.warn ? a : b)._warns || []); }
    for (const e of this.elements) { // on top of other warnings of the part
      const on = !this.two && this.bad >= 0 && !e._off && e.t !== 'wire' && e._n.includes(this.bad);
      if (on && !e.warn) setWarn(e, NOT_SOLVED); else if (!on && e.warn === NOT_SOLVED.text) setWarn(e);
    }
    const x = openEnds(this);
    for (const e of this.elements) if (TYPES[e.t].pump || e.t === 'lflow' || e.t === 'cyl' || e.t === 'ejector' || e.t === 'accu' || e.t === 'valve4') { // on top of the warnings of the pump itself
      if (e._ends && e.warn === e._ends) setWarn(e);
      const ends = pumpEnds(e, this, x);
      if (ends) setWarn(e, ends);
      e._ends = ends ? e.warn : '';
    }
  }
  // a liquid reached its boiling point: go on with the calculation of the change of state from the present pressures and temperatures
  startBoiling() {
    if (!this.boils || !canPhase(this.sub, this.sel)) return;
    this.boiled = true;
    const T = this.elements.map(e => e.T);
    this.phase.two = this.two = true;
    for (const e of this.elements) { setWarn(e); e._off = offReason(e, 'liquid', true) || noStore(e, true); }
    phase.init(this, 'keep');
    this.elements.forEach((e, i) => { if (T[i] !== undefined) e.T = T[i]; });
    phase.check(this);
  }
  reset() {
    this.boiled = false;
    this.elements.forEach(migrateEl);
    this.t = 0; this.tEvent = 0;
    for (const e of this.elements) {
      const T = TYPES[e.t];
      if (T.state) Object.assign(e, T.state);
      if (T.reset) T.reset(e, this);
      setWarn(e);
    }
    this.rebuild(false);
  }
  pressures() { return this.net.nodes.map(n => n.p); }
  evaluate() { if (this.two) phase.evaluate(this, 0); else evalFlows(this.parts, this.pressures(), this.ctx, this.F, null); }
  // One implicit (backward Euler) step from p0 by Newton; returns {p, conv, bad}
  solve(p0: number[], dt: number) {
    const nodes = this.net.nodes, n = nodes.length, ctx = Object.assign(this.ctx, { dt, p0 }), pos = this.dom.positive;
    const p = p0.slice(), Ft = new Float64Array(n);
    // residual of the backward-Euler node balance (throughput units)
    // what a node holds: compliance of the lines; where a cylinder is pulled faster than liquid flows in, a cavity at the floor pressure
    const lo = this.floor = cavityFloor(this), held = (i: number, q: number) => nodes[i].V * q + (q < lo ? CAVITY * (q - lo) : 0);
    const resid = (q: ArrayLike<number>, F: Float64Array) => { let r = 0; for (let i = 0; i < n; i++) if (nodes[i].fixed == null) { const x = F[i] - (held(i, q[i]) - held(i, p0[i])) / dt; r += x * x; } return r; };
    let conv = false, worst = Infinity;
    for (let it = 0; it < 12 && !conv; it++) {
      evalFlows(this.parts, p, ctx, this.F, this.J);
      const r0 = resid(p, this.F);
      const A = this.J.map(r => { const a = new Float64Array(n); for (let j = 0; j < n; j++) a[j] = -r[j]; return a; }); // much faster than Float64Array.from(r, v => -v)
      const b = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        if (nodes[i].fixed != null) { A[i].fill(0); A[i][i] = 1; b[i] = 0; continue; }
        const c = (nodes[i].V + (p[i] < lo ? CAVITY : 0)) / dt;
        A[i][i] += c;
        b[i] = this.F[i] - (held(i, p[i]) - held(i, p0[i])) / dt;
      }
      // a wide, short tube carries a lot of flow at a tiny pressure difference: what is out of balance must be small, too
      conv = !pos || nodes.every((x, i) => x.fixed != null || Math.abs(b[i]) * dt < 1e-5 * x.V * p[i]); worst = 0;
      const d = solveLinear(A, b);
      const full = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        if (nodes[i].fixed != null) { full[i] = p[i]; continue; }
        let np = p[i] + d[i];
        if (!isFinite(np)) { np = p[i]; conv = false; worst = Infinity; }
        if (pos) {
          if (!(np > p[i] * 0.01)) np = p[i] * 0.01; // positivity, ≤ 2 decades / iteration
          if (np < 1e-16) np = 1e-16;
          const r = Math.abs(np - p[i]) / np;
          if (r > 1e-7) conv = false;
          worst = Math.max(worst, r);
        } else {
          const r = Math.abs(np - p[i]) / (1e-3 + Math.abs(np));
          if (Math.abs(np - p[i]) > 1e-9 + 1e-8 * Math.abs(np)) conv = false;
          worst = Math.max(worst, r);
        }
        full[i] = np;
      }
      // backtracking line search: steep √Δp flow laws (turbulent valves near Δp = 0) make the
      // undamped Newton step overshoot and oscillate; shorten it until the residual drops
      let lam = 1, best: ArrayLike<number> = full;
      if (!conv && it > 0 && isFinite(r0)) {
        let bestR = Infinity;
        for (let k = 0; k < 8; k++) {
          const q = new Float64Array(n);
          for (let i = 0; i < n; i++) q[i] = pos ? p[i] * (full[i] / p[i]) ** lam : p[i] + lam * (full[i] - p[i]);
          evalFlows(this.parts, q, ctx, Ft, null);
          const rq = resid(q, Ft);
          if (rq < bestR) { bestR = rq; best = q; }
          else if (bestR < r0) break; // the shorter step was no better
          if (rq <= 0.1 * r0) break;
          lam /= 2;
        }
      }
      for (let i = 0; i < n; i++) p[i] = best[i];
    }
    // accept small residual oscillation (non-smooth element models) and every solution whose flows balance
    if (conv || worst < 1e-3) return { p, conv: true, bad: -1 };
    evalFlows(this.parts, p, ctx, this.F, null);
    const through = new Float64Array(n);
    for (const e of this.parts) if (e._n) for (const i of e._n) through[i] += Math.abs(e._Q || 0) / 2;
    let bad = -1, most = 1e-4;
    for (let i = 0; i < n; i++) if (nodes[i].fixed == null) { const r = Math.abs(this.F[i] - (held(i, p[i]) - held(i, p0[i])) / dt) / (through[i] || 1e-300); if (!(r <= most)) { most = r; bad = i; } }
    return { p, conv: bad < 0, bad };
  }
  /** Change of the pressures during a step relative to what is accurate enough (1): 2 % in a chamber; parts that store judge it themselves */
  change(p0: number[], p: number[], dt: number) {
    const ctx = Object.assign(this.ctx, { dt, p0 }); let c = 0;
    for (const e of this.parts) {
      const T = TYPES[e.t], [a, b] = e._n;
      if (e._off || a === b) continue;
      if (e.t === 'chamber') c = Math.max(c, Math.abs(p[a] - p0[a]) / Math.max(p[a], p0[a]) / 0.02);
      else if (T.store && T.coarse!(e, p[a], p[b], ctx)) c = Math.max(c, 4);
    }
    return c;
  }
  /** Pressures after a step of at most max; returns its length. The step gets shorter until it is accurate and can be solved. */
  flow(max: number) {
    const nodes = this.net.nodes, p0 = this.pressures();
    let dt = Math.min(max, this.h), tries = 0, r, c;
    for (;; tries++, dt /= 2) {
      r = this.solve(p0, dt); c = this.change(p0, r.p, dt);
      if (r.conv ? c <= 1.5 || tries >= 20 : tries >= (this.fails > 100 ? 0 : 10)) break; // without a solution: go on with a warning
    }
    this.fails = Math.max(0, this.fails + (r.conv ? -1 : 1)); this.bad = r.bad;
    const grow = r.conv ? clamp(1 / c, 0.2, 2) : 32;
    if (dt === this.h || tries || grow < 2) this.h = dt * grow; // a step cut short by max says nothing about longer ones
    const ctx = Object.assign(this.ctx, { dt, p0 }), p = r.p;
    if (this.taken != null) {
      evalFlows(this.parts, p, ctx, this.F, null);
      nodes.forEach((x, i) => { if (x.fixed != null && x.fixed > PATM * 1.01) this.taken! += Math.max(-this.F[i], 0) * dt; });
    }
    for (const e of this.parts) if (TYPES[e.t].store && !e._off && e._n[0] !== e._n[1]) TYPES[e.t].commit!(e, p[e._n[0]], p[e._n[1]], ctx);
    nodes.forEach((x, i) => { x.p = p[i]; });
    const end = this.ctx;
    evalFlows(this.parts, p, end, this.F, null);
    end.t = this.t + dt;
    for (const e of this.elements) {
      const T = TYPES[e.t];
      if (T.step && !e._off) T.step(e, dt, p[e._n[0]], p[e._n[1]], end, e._Q || 0);
    }
    return dt;
  }
  /** One step, at most max seconds and as long as accuracy allows; returns its length. The only way time goes on. */
  next(max: number) {
    if (!(max > 0)) return 0; // the implicit step divides by dt and would never converge
    const moving = this.elements.filter(e => e._parts && TYPES[e.t].maxStep!(e) < Infinity); // 3/2 valve between its ends
    let dt = Math.min(max, ...moving.map(e => TYPES[e.t].maxStep!(e)));
    if (this.net.nodes.length) {
      const f = this.elements.map(e => e.f || 0), T = this.elements.map(e => e.T);
      if (this.two) phase.step(this, dt); else dt = this.flow(dt);
      this.checkState(dt);
      // pumps that run up and parts that warm up: the next step at most 2 % and 1 K
      this.elements.forEach((e, i) => { const c = Math.max(Math.abs((e.f || 0) - f[i]) / 0.02, T[i] == null || e.T == null ? 0 : Math.abs(e.T - T[i]!)); if (c > 0) this.h = Math.min(this.h, dt / c); });
    }
    for (const e of moving) TYPES[e.t].move!(e, dt);
    this.t += dt;
    this.checkTimers(dt);
    return dt;
  }
  step(dt: number) {
    const end = this.t + dt;
    for (let left = dt; left > 1e-9 * dt;) left -= this.next(left);
    this.t = end; // without the rounding errors of the sum
  }
  nodeP(e: El, i = 0) { return this.net.nodes[e._n[i]].p; }
  nodeT(e: El, i = 0) { return this.net.nodes[e._n[i]].T; }
}
