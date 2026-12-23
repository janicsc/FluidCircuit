/* 3/2 valve: ports 1 (supply), 2 (outlet), 3 (exhaust). It is calculated as two paths, 1–2 and 2–3, each a part of type
 * cvalve, so gases, liquids and evaporating substances work as with any valve. The spool position f (0 at rest,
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
  const m = middle(e), s = e.mirror ? -1 : 1, dx = e.x2 - e.x1, dy = e.y2 - e.y1;
  return [a, b, Math.abs(dx) >= Math.abs(dy) ? { x: m.x, y: m.y + 2 * GRID * s * (dx < 0 ? -1 : 1) } : { x: m.x - 2 * GRID * s * (dy < 0 ? -1 : 1), y: m.y }];
}
export function middle(e: Pick<El, 'x1' | 'y1' | 'x2' | 'y2'>) {
  const g = (u: number, v: number) => { const m = (u + v) / 2; return u === v ? m : Math.floor(m / GRID) * GRID; };
  return { x: g(e.x1, e.x2), y: g(e.y1, e.y2) };
}

const NORMAL: Record<string, Option> = {
  nc: { name: 'Normally closed (NC)', desc: 'At rest the supply (1) is closed and 2 is connected with 3. Switched on: 1 with 2.' },
  no: { name: 'Normally open (NO)', desc: 'At rest 1 is connected with 2. Switched on: the supply (1) is closed and 2 is connected with 3.' },
};
const CROSS: Record<string, Option> = {
  open: { name: 'Both paths open', desc: 'Usual for directly operated poppet valves: for a moment all three ports are connected and some supply is lost through port 3.' },
  closed: { name: 'Both paths closed', desc: 'Usual for spool valves with overlap: one path closes before the other opens.' },
};
// open shares of the paths 1–2 and 2–3
export function shares(e: El): [number, number] {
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
