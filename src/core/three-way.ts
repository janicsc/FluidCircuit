/* 3/2 valve: ports 1 (supply), 2 (outlet), 3 (exhaust). It is calculated as two paths, 1–2 and 2–3, each a part of type
 * cvalve; the 4/2 valve with ports P, A, B, R in the same way as four paths. So gases, liquids and evaporating substances work as with any valve. The spool position f (0 at rest,
 * 1 switched on) sets the opening of both paths. */
import { P, SPECS, TYPES } from './elements.ts';
import { clamp, fmtNum } from './format.ts';
import type { El, Option, TwoPort } from './types.ts';

const GRID = 16;
/** Connection points. Port 3 lies beside the middle of the part, on a grid point; mid is the centre of the symbol. */
export function postsOf(e: Pick<El, 't' | 'x1' | 'y1' | 'x2' | 'y2'> & { mirror?: boolean }) {
  const a = { x: e.x1, y: e.y1 }, b = { x: e.x2, y: e.y2 };
  if (TYPES[e.t].n !== 2) return [a];
  if (!TYPES[e.t].split) return [a, b];
  if (e.t === 'valve4') { // P – A as drawn, R beside P and B beside A
    const h = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y), k = 3 * GRID * (e.mirror ? -1 : 1), v = h ? { x: 0, y: k } : { x: k, y: 0 };
    return [a, b, { x: b.x + v.x, y: b.y + v.y }, { x: a.x + v.x, y: a.y + v.y }];
  }
  const m = middle(e), s = e.mirror ? -1 : 1, dx = e.x2 - e.x1, dy = e.y2 - e.y1;
  return [a, b, Math.abs(dx) >= Math.abs(dy) ? { x: m.x, y: m.y + 2 * GRID * s * (dx < 0 ? -1 : 1) } : { x: m.x - 2 * GRID * s * (dy < 0 ? -1 : 1), y: m.y }];
}
export function middle(e: Pick<El, 'x1' | 'y1' | 'x2' | 'y2'>) {
  const g = (u: number, v: number) => { const m = (u + v) / 2; return u === v ? m : Math.floor(m / GRID) * GRID; };
  return { x: g(e.x1, e.x2), y: g(e.y1, e.y2) };
}

/** the paths of a valve with several ports: numbers of the connection points they join */
export const PATHS: Record<string, [number, number][]> = { valve3: [[0, 1], [1, 2]], ejector: [[0, 1], [2, 1]], valve4: [[0, 1], [0, 2], [1, 3], [2, 3]] };
const HALF = 20; // half of the length of the symbol of the 4/2 valve
/** where the line from each connection point meets the symbol */
export function leadsOf(e: El) {
  const l = postsOf(e), m = middle(e);
  if (e.t !== 'valve4') return l.map(() => m);
  const cx = (e.x1 + e.x2) / 2, cy = (e.y1 + e.y2) / 2, L = Math.hypot(e.x2 - e.x1, e.y2 - e.y1) || 1, k = Math.min(HALF, L / 2), ux = (e.x2 - e.x1) / L * k, uy = (e.y2 - e.y1) / L * k;
  return l.map((p, i) => { const s = i === 1 || i === 2 ? 1 : -1, o = i > 1 ? { x: l[2].x - l[1].x, y: l[2].y - l[1].y } : { x: 0, y: 0 }; return { x: cx + o.x + s * ux, y: cy + o.y + s * uy }; });
}
/** flow from every port into the valve; the unit is that of the paths */
export function portFlows(e: El, q: (x: El) => number) {
  const f = postsOf(e).map(() => 0);
  PATHS[e.t].forEach(([i, j], k) => { f[i] += q(e._parts![k]); f[j] -= q(e._parts![k]); });
  return f;
}

const NORMAL: Record<string, Option> = {
  nc: { name: 'Normally closed (NC)', desc: 'At rest the supply (1) is closed and 2 is connected with 3. Switched on: 1 with 2.' },
  no: { name: 'Normally open (NO)', desc: 'At rest 1 is connected with 2. Switched on: the supply (1) is closed and 2 is connected with 3.' },
};
const CROSS: Record<string, Option> = {
  open: { name: 'Both paths open', desc: 'Usual for directly operated poppet valves: for a moment all three ports are connected and some supply is lost through port 3.' },
  closed: { name: 'Both paths closed', desc: 'Usual for spool valves with overlap: one path closes before the other opens.' },
};
// open shares of the paths: 1–2 and 2–3, or P–A, P–B, A–R, B–R
export function shares(e: El): number[] {
  if (e.t === 'valve4') { const [a, b] = two(e); return [a, b, b, a]; }
  return two(e);
}
function two(e: El): [number, number] {
  const f = e._f ?? (e.on ? 1 : 0), x = e.no === 'no' ? 1 - f : f;
  return e.cross === 'closed' ? [clamp(2 * x - 1, 0, 1), clamp(1 - 2 * x, 0, 1)] : [clamp(2 * x, 0, 1), clamp(2 - 2 * x, 0, 1)];
}
function set(e: El) { e._parts!.forEach((q, i) => { const s = shares(e)[i]; q.open = s > 0; q.pos = s * 100; }); }
const value = (e: El, two: boolean) => (e.spec === 'kv' ? 'Kv ' + fmtNum(two ? e.Kv2 : e.Kv) : e.spec === 'cv' ? 'Cv ' + fmtNum(two ? e.Cv2 : e.Cv) : e.spec === 'dia' ? '⌀' + fmtNum(two ? e.deq2 : e.deq) : 'C ' + fmtNum(two ? e.C2 : e.C));
const data = (k: 'C' | 'b' | 'Kv' | 'Cv' | 'deq', name: string, unit: string, def: number) => [P(k, name + ', 1 → 2', unit, def), P(`${k}2`, name + ', 2 → 3', unit, def)];
const { iso, kv, cv, dia } = SPECS;

export const valve3: TwoPort = {
  name: '3/2 valve', n: 2, toggle: 'on',
  params: [P('no', 'At rest', '', 'nc', { type: 'enum', opts: NORMAL }), P('on', 'Switched on', '', false, { type: 'bool' }),
    P('spec', 'Flow data', '', 'iso', { type: 'enum', opts: { iso, kv, cv, dia } }),
    ...data('C', 'Sonic conductance C', 'dm³/(s·bar)', 0.4), ...data('b', 'Critical pressure ratio b', '', 0.3),
    ...data('Kv', 'Flow coefficient Kv', 'm³/h', 0.1), ...data('Cv', 'Flow coefficient Cv', 'US gpm', 0.12), ...data('deq', 'Smallest diameter', 'mm', 2),
    P('tsw', 'Switching time (0 = at once)', 's', 0.02), P('cross', 'While switching', '', 'open', { type: 'enum', opts: CROSS }),
    P('mirror', 'Port 3 on the other side', '', false, { type: 'bool' })],
  desc: '3/2-way valve: connects port 2 either with the supply (1) or with the exhaust (3). Each path has its own flow value from the datasheet and is calculated like a valve with that value, for gases and liquids. Port 1 is the start of the drawn line, 2 its end, 3 lies beside it. Click to switch.',
  split(e) {
    if (e._f == null || !(e.tsw > 0)) e._f = e.on ? 1 : 0;
    const [a, b, c] = postsOf(e), at = (p: { x: number; y: number }, q: { x: number; y: number }, two: boolean) => ({
      t: 'cvalve', id: e.id, x1: p.x, y1: p.y, x2: q.x, y2: q.y, spec: e.spec, C: two ? e.C2 : e.C, b: two ? e.b2 : e.b, Kv: two ? e.Kv2 : e.Kv, Cv: two ? e.Cv2 : e.Cv,
      deq: two ? e.deq2 : e.deq, inlet: 'round', shape: 'straight', sw: true, warn: '' } as El);
    e._parts = [at(a, b, false), at(b, c, true)];
    set(e);
    return e._parts;
  },
  maxStep(e) { return e._f === (e.on ? 1 : 0) ? Infinity : e.tsw / 10; },
  move(e, dt) {
    const f = e._f! + (e.on ? dt : -dt) / e.tsw;
    e._f = f > 1 - 1e-6 ? 1 : f < 1e-6 ? 0 : f;
    set(e);
  },
  reset(e) { delete e._f; },
  label(e) { return `${value(e, false)} / ${value(e, true).replace(/^\D+ ?/, '')}`; },
};
TYPES.valve3 = valve3;

const REST: Record<string, Option> = {
  nc: { name: 'P → B, A → R', desc: 'At rest the pressure is at B, A is vented. Switched on: P → A, B → R.' },
  no: { name: 'P → A, B → R', desc: 'At rest the pressure is at A, B is vented. Switched on: P → B, A → R.' },
};
export const valve4: TwoPort = {
  name: '4/2 or 5/2 valve', n: 2, toggle: 'on',
  params: [P('on', 'Switched on', '', false, { type: 'bool' }), P('spec', 'Flow data', '', 'kv', { type: 'enum', opts: { iso, kv, cv, dia } }),
    P('C', 'Sonic conductance C', 'dm³/(s·bar)', 3), P('b', 'Critical pressure ratio b', '', 0.3), P('Kv', 'Flow coefficient Kv', 'm³/h', 0.7), P('Cv', 'Flow coefficient Cv', 'US gpm', 0.8), P('deq', 'Smallest diameter', 'mm', 5),
    P('no', 'At rest', '', 'nc', { type: 'enum', opts: REST }), P('tsw', 'Switching time (0 = at once)', 's', 0.02), P('cross', 'While switching', '', 'closed', { type: 'enum', opts: CROSS }),
    P('mirror', 'Ports B and R on the other side', '', false, { type: 'bool' })],
  desc: 'Switches a double-acting cylinder: connects the supply P with one of the outlets A and B, and the other outlet with the exhaust or tank R. Port P is the start of the drawn line, A its end; R lies beside P and B beside A. The two exhausts 3 and 5 of a 5/2 valve are one port here. Every path has the same flow value. Click to switch.',
  split(e) {
    if (e._f == null || !(e.tsw > 0)) e._f = e.on ? 1 : 0;
    const l = postsOf(e);
    e._parts = PATHS.valve4.map(([i, j]) => ({ t: 'cvalve', id: e.id, x1: l[i].x, y1: l[i].y, x2: l[j].x, y2: l[j].y, spec: e.spec, C: e.C, b: e.b, Kv: e.Kv, Cv: e.Cv, deq: e.deq, inlet: 'round', shape: 'straight', sw: true, warn: '' } as El));
    set(e);
    return e._parts;
  },
  maxStep: valve3.maxStep, move: valve3.move, reset: valve3.reset,
  label: e => value(e, false),
};
TYPES.valve4 = valve4;
