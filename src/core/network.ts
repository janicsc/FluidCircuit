/* Network of a circuit: nodes from the drawing, flows and their derivatives. */
import { PATM } from './format.ts';
import { TYPES } from './elements.ts';
import type { Ctx, Domain, DomainSettings, El, Net, Node, PartType, TwoPortModel } from './types.ts';

// ---- Network building ---------------------------------------------------
// elements: [{t, x1,y1,x2,y2, ...params}]. Posts of one-terminal elements: (x1,y1).
function postKeys(e: El) {
  const a = e.x1 + ',' + e.y1;
  return TYPES[e.t].n === 2 ? [a, e.x2 + ',' + e.y2] : [a];
}

export function buildNet(elements: El[], prev: PressureMap | null, dom?: DomainSettings): Net {
  dom = dom || DOMAINS.gas;
  const parent = new Map<string, string>();
  const find = (k: string) => { while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k)!)!); k = parent.get(k)!; } return k; };
  const add = (k: string) => { if (!parent.has(k)) parent.set(k, k); };
  for (const e of elements) for (const k of postKeys(e)) add(k);
  for (const e of elements) if (e.t === 'wire') { const [a, b] = postKeys(e); parent.set(find(a), find(b)); }
  const idx = new Map<string, number>();
  // pressures and temperatures are missing until they are spread below
  const nodes: (Omit<Node, 'p' | 'T' | 'Vm' | 'sep'> & { p: number | null; T: number | null })[] = [];
  for (const k of parent.keys()) {
    const r = find(k);
    if (!idx.has(r)) { idx.set(r, nodes.length); nodes.push({ keys: [], V: dom.V, fixed: null, p: null, T: null, conn: 0 }); }
    const n = nodes[idx.get(r)!];
    n.keys.push(k);
    idx.set(k, idx.get(r)!);
  }
  for (const e of elements) {
    const T = TYPES[e.t];
    e._n = postKeys(e).map(k => idx.get(k)!);
    for (const ni of e._n) nodes[ni].conn++;
    if (e._off) continue; // a part that does not work with the present state is not calculated
    if (T.volume && !dom.liq) T.volume(e).forEach((v, i) => { nodes[e._n[i]].V += v; });
    if (T.fixed && nodes[e._n[0]].fixed == null) { nodes[e._n[0]].fixed = T.fixed(e, dom.liq); nodes[e._n[0]].fixedT = T.fixedT!(e, dom.T0 != null ? dom.T0 : 20); }
  }
  // initial / carried-over pressures
  for (const n of nodes) {
    if (prev) for (const k of n.keys) if (prev.has(k)) { const v = prev.get(k)!; n.p = v[0]; n.T = v[1]; n.h = v[2]; break; }
  }
  for (const e of elements) if (e.t === 'chamber' && !e._off) {
    const n = nodes[e._n[0]];
    if (n.p == null) n.p = e.p0;
  }
  // Spread chamber initial pressures through passive open connections
  const passive = (e: El) => e.t === 'pipe' || e.t === 'orifice' || e.t === 'lflow' || (e.t === 'valve' && e.open) || (e.t === 'needle' && (e.open as number) > 0);
  for (let changed = !dom.liq, guard = 0; changed && guard < nodes.length; guard++) {
    changed = false;
    for (const e of elements) {
      if (!passive(e)) continue;
      const [a, b] = e._n, na = nodes[a], nb = nodes[b];
      if (na.p == null && nb.p != null && nb.fixed == null) { na.p = nb.p; changed = true; }
      else if (nb.p == null && na.p != null && na.fixed == null) { nb.p = na.p; changed = true; }
    }
  }
  for (const n of nodes) {
    if (n.p == null) n.p = dom.p0;
    if (n.T == null) n.T = dom.T0 != null ? dom.T0 : 20;
    if (n.fixed != null) n.p = n.fixed;
  }
  return { nodes: nodes as Node[], idx };
}

/** pressure, temperature and enthalpy at each grid point, carried over when the circuit is edited */
type PressureMap = Map<string, [p: number, T: number, h: number | undefined]>;
export function pressureMap(net: Net) {
  const m: PressureMap = new Map();
  for (const n of net.nodes) for (const k of n.keys) m.set(k, [n.p, n.T, n.h]);
  return m;
}

// ---- Solver (backward Euler + Newton, dense LU) -------------------------
export const modelOf = (T: PartType, ctx: Ctx): PartType | TwoPortModel => (ctx.fluid && T.n === 2 && T.liq) || T;
// step of the numerical derivative; for liquids finer than the range around Δp = 0 in which valves are linear (1e-6 bar)
const fdStep = (p: number, ctx: Ctx) => (ctx.fluid ? Math.abs(p) * 1e-10 + 1e-7 : Math.abs(p) * 1e-7 + ctx.hAbs);
export function evalFlows(elements: El[], p: ArrayLike<number>, ctx: Ctx, F: Float64Array, J: Float64Array[] | null) {
  const n = p.length;
  F.fill(0);
  if (J) for (let i = 0; i < n; i++) J[i].fill(0);
  for (const e of elements) {
    const type = TYPES[e.t];
    if (type.n === 2 && type.store) {
      const [a, b] = e._n;
      if (e._off || a === b) { e._Q = e._Q2 = 0; continue; }
      if (!ctx.dt) { F[a] -= e._Q || 0; F[b] += e._Q2 || 0; continue; }
      const pa = p[a], pb = p[b], Q = type.store(e, pa, pb, ctx);
      F[a] -= Q[0]; F[b] += Q[1];
      if (J) {
        const ha = fdStep(pa, ctx), hb = fdStep(pb, ctx), A = type.store(e, pa + ha, pb, ctx), B = type.store(e, pa, pb + hb, ctx);
        J[a][a] -= (A[0] - Q[0]) / ha; J[a][b] -= (B[0] - Q[0]) / hb; J[b][a] += (A[1] - Q[1]) / ha; J[b][b] += (B[1] - Q[1]) / hb;
      }
    } else if (type.n === 2) {
      const T = ctx.fluid && type.liq ? type.liq : type;
      if (!T.flow) continue;
      if (e._off) { e._Q = 0; continue; }
      const a = e._n[0], b = e._n[1];
      if (a === b) { e._Q = 0; continue; }
      const pa = p[a], pb = p[b];
      const Q = T.flow(e, pa, pb, ctx);
      e._Q = Q;
      F[a] -= Q; F[b] += Q;
      if (J) {
        const ha = fdStep(pa, ctx), hb = fdStep(pb, ctx);
        const dA = (T.flow(e, pa + ha, pb, ctx) - Q) / ha;
        const dB = (T.flow(e, pa, pb + hb, ctx) - Q) / hb;
        J[a][a] -= dA; J[a][b] -= dB; J[b][a] += dA; J[b][b] += dB;
      }
    } else if (type.store) { // accumulator
      if (e._off) { e._Q = 0; continue; }
      const a = e._n[0], pa = p[a], Q = ctx.dt ? type.store(e, pa, 0, ctx)[0] : e._Q || 0;
      F[a] -= Q;
      if (J && ctx.dt) { const h = fdStep(pa, ctx); J[a][a] -= (type.store(e, pa + h, 0, ctx)[0] - Q) / h; }
    } else {
      if (!type.flow) continue;
      if (e._off) { e._Q = 0; continue; }
      const a = e._n[0], pa = p[a];
      const Q = type.flow(e, pa, ctx);
      e._Q = Q;
      F[a] -= Q;
      if (J) { const h = fdStep(pa, ctx); J[a][a] -= (type.flow(e, pa + h, ctx) - Q) / h; }
    }
  }
}

// Domain settings: node capacitance, initial pressure, FD step, positivity.
export const DOMAINS: Record<Domain, DomainSettings> = {
  gas: { V: 0.001, p0: PATM, hAbs: 1e-22, positive: true },
  liquid: { V: 1e-4, p0: 0, hAbs: 1e-7, positive: false, T0: 20, liq: true }, // V = compliance l/bar
};
