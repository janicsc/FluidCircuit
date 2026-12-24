/* Flow through the lines that have no flow model of their own: ideal connections and the leads of chambers, vessels and
 * supplies. It follows from the balance at every connection point and is only used to draw the flow. */
import { TYPES } from './elements.ts';
import { solveLinear } from './linear.ts';
import { PATHS, postsOf } from './three-way.ts';
import type { El, SimState } from './types.ts';

const NOISE = 1e-6; // share of the flow at a node that is rounding of the solver

/** flow out of a supply (negative: into it): l/s or mbar·l/s, kg/s while a substance evaporates */
export function netFlow(sim: SimState, e: El) {
  let net = 0; const ni = e._n[0];
  for (const x of sim.parts) if (x._n) {
    const T = TYPES[x.t], q = (sim.two ? x._m : x._Q) || 0;
    if (T.n === 1) { if ((T.flow || T.store) && x._n[0] === ni) net += q; continue; }
    if (!T.flow && !T.store) continue;
    if (x._n[0] === ni) net += q;
    if (x._n[1] === ni) net -= T.store ? x._Q2 || 0 : q;
  }
  return net;
}

interface Post { /** flow of the parts into this point */ q: number; /** amount of it that is stored here */ sink: number; /** volume of the parts here */ V: number; src: El[]; vessels: { e: El; V: number }[] }

/** Flow from end 1 to end 2 of every connection, and from the connection point into every chamber, vessel and supply.
 * Units as El._Q: mbar·l/s for gases, l/s for liquids. */
export function lineFlows(sim: SimState): Map<El, number> {
  const out = new Map<El, number>(), up = new Map<string, string>(), posts = new Map<string, Post>(), rho = new Map<string, number>();
  const find = (k: string) => { while (up.has(k)) k = up.get(k)!; return k; };
  const post = (k: string) => { let p = posts.get(k); if (!p) posts.set(k, p = { q: 0, sink: 0, V: 0, src: [], vessels: [] }); return p; };
  const ends = (e: El) => (TYPES[e.t].n === 2 ? [e.x1 + ',' + e.y1, e.x2 + ',' + e.y2] : [e.x1 + ',' + e.y1]);
  // while a part is dragged, sim.parts is older than the drawing: the paths of a 3/2 or 4/2 valve get the present places of its ports
  const parts = sim.elements.flatMap(e => { const p = postsOf(e); return e._parts ? e._parts.map((x, k) => { const [i, j] = PATHS[e.t][k]; return { ...x, x1: p[i].x, y1: p[i].y, x2: p[j].x, y2: p[j].y }; }) : [e]; });
  const wires = parts.filter(e => e.t === 'wire');
  for (const e of wires) { const [a, b] = ends(e); post(a); post(b); const ra = find(a), rb = find(b); if (ra !== rb) up.set(ra, rb); }
  // the balance holds for the mass if the substance changes its state, otherwise for _Q
  for (const e of parts) {
    if (e.t === 'wire' || e._off) continue;
    const T = TYPES[e.t], k = ends(e), vessel = e.t === 'chamber' || e.t === 'receiver';
    if (sim.two && e._n) k.forEach((x, i) => { const s = sim._st[e._n[i]]; if (s) rho.set(find(x), s.rho); });
    if (e.t === 'source') { post(k[0]).src.push(e); continue; }
    const V = sim.two ? k.map(() => (T.vol ? T.vol(e) / k.length : 0)) : sim.domain === 'gas' && T.volume ? T.volume(e) : [];
    k.forEach((x, i) => { if (V[i]) post(x).V += V[i]; });
    if (vessel) { post(k[0]).vessels.push({ e, V: V[0] || 0 }); continue; } // the outgassing of a chamber starts behind its lead
    const q = (sim.two ? e._m : e._Q) || 0;
    post(k[0]).q -= q;
    if (k[1] != null) post(k[1]).q += T.n === 2 && T.store ? e._Q2 || 0 : q;
  }
  const nodes = new Map<string, { posts: Post[]; ix: Map<string, number>; wires: El[] }>();
  const node = (k: string) => { const r = find(k); let n = nodes.get(r); if (!n) nodes.set(r, n = { posts: [], ix: new Map(), wires: [] }); return n; };
  for (const [k, p] of posts) { const n = node(k); n.ix.set(k, n.posts.length); n.posts.push(p); }
  for (const e of wires) node(ends(e)[0]).wires.push(e);
  for (const [root, { posts: ps, ix, wires: ws }] of nodes) {
    const scale = ps.reduce((m, p) => Math.max(m, Math.abs(p.q)), 0);
    // what flows in and not out again goes to the supplies, otherwise into the volumes, otherwise it is an error of the balance
    const rest = ps.reduce((s, p) => s + p.q, 0);
    const share = (f: (p: Post) => number) => { const s = ps.reduce((a, p) => a + f(p), 0); if (s > 0) for (const p of ps) p.sink = rest * f(p) / s; return s > 0; };
    share(p => p.src.length) || share(p => p.V) || share(p => Math.abs(p.q));
    const val = (q: number) => (Math.abs(q) <= NOISE * scale ? 0 : sim.two ? q / (rho.get(root) || 1000) * 1000 : q);
    for (const p of ps) {
      for (const e of p.src) out.set(e, val(p.sink / p.src.length));
      for (const { e, V } of p.vessels) out.set(e, val(p.src.length || !p.V ? 0 : p.sink * V / p.V));
    }
    if (!ws.length) continue;
    // connections of equal bore: the flow in a loop divides by the drawn lengths; the last point is the reference
    const n = ps.length - 1, A = Array.from({ length: n }, () => new Float64Array(n)), b = Float64Array.from({ length: n }, (_, i) => ps[i].q - ps[i].sink);
    const lines = ws.map(e => { const [i, j] = ends(e).map(k => ix.get(k)!); return { e, i, j, g: i === j ? 0 : 1 / Math.hypot(e.x2 - e.x1, e.y2 - e.y1) }; });
    for (const { i, j, g } of lines) {
      if (i < n) A[i][i] += g;
      if (j < n) A[j][j] += g;
      if (i < n && j < n) { A[i][j] -= g; A[j][i] -= g; }
    }
    const u = scale ? solveLinear(A, b) : b;
    for (const { e, i, j, g } of lines) out.set(e, val(scale ? g * ((i < n ? u[i] : 0) - (j < n ? u[j] : 0)) : 0));
  }
  return out;
}
