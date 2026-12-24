/* What is connected to what: circuits without a tank or supply, and pumps with an open end. */
import { TYPES } from './elements.ts';
import type { El, SimState } from './types.ts';

/** free: no tank or supply in the circuit of the part, so the pressure level of a liquid is undefined there; loop: only one,
 *  so the liquid circulates; alone: nothing else is connected to the node */
export function openEnds(sim: SimState) {
  const nodes = sim.net.nodes, used = nodes.map(() => 0), root = nodes.map((_, i) => i);
  const find = (i: number) => { while (root[i] !== i) i = root[i]; return i; };
  for (const e of sim.parts) {
    const T = TYPES[e.t];
    if (e.t === 'wire' || !e._n || !(T.flow || T.fixed || T.store) || e.t === 'gauge') continue;
    for (const i of new Set(e._n)) used[i]++;
    if (T.n === 2 && !T.store) root[find(e._n[0])] = find(e._n[1]);
  }
  const held = nodes.map(() => 0);
  nodes.forEach((x, i) => { if (x.fixed != null) held[find(i)]++; });
  return { free: (e: El) => !held[find(e._n[0])], loop: (e: El) => held[find(e._n[0])] === 1, alone: (i: number, own = 1) => used[i] <= own };
}
/** Warning for a running pump whose ends are not connected, or without a tank; '' if all is well */
export function pumpEnds(e: El, sim: SimState, x: ReturnType<typeof openEnds>): string {
  const T = TYPES[e.t];
  if (e.t === 'cyl' && !e._off && x.alone(e._n[0])) return 'the piston end is not connected';
  if (e.t === 'cyl' && !e._off && e.act !== 'single' && x.alone(e._n[1])) return 'the rod end is not connected, so nothing can flow out of it there';
  if (e.t === 'accu' && !e._off && x.alone(e._n[0])) return 'not connected';
  if (e.t === 'valve4' && !e._off && e._n.length > 3) {
    if (x.alone(e._n[3], 2)) return `port R is not connected: put ${sim.domain === 'gas' ? 'an atmosphere' : 'a return'} there, otherwise the cylinder cannot move`;
    if (x.alone(e._n[0], 2)) return 'port P is not connected: the supply belongs there';
  }
  if (e.t === 'ejector' && !e._off && x.alone(e._n[1], 2)) return 'the exhaust R is not connected: put an atmosphere there';
  if (e.t === 'ejector' && !e._off && x.alone(e._n[0])) return 'no compressed air at P';
  if (e.t === 'lflow' && !e._off && (x.alone(e._n[0]) || x.alone(e._n[1]))) return 'one end is not connected – a flow meter belongs in the line, not beside it';
  if (!T.pump || T.n !== 2 || T.only === 'phase' || !e.on || e._off) return '';
  if (x.alone(e._n[1])) return sim.domain === 'gas' ? 'the outlet is not connected' : 'not connected at the outlet';
  if (x.alone(e._n[0])) return 'not connected at the inlet';
  if (e.t === 'rotary' && sim.net.nodes[e._n[1]].p > 1500) return 'a vacuum pump cannot blow against more than about 1.5 bar abs.; for compressed air use a “Gas supply” with the pressure of the compressor';
  return sim.domain === 'liquid' && (!sim.two || sim.boiled) && x.free(e) ? 'no tank or supply in this circuit, so its pressure is not defined' : '';
}
