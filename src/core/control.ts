/* Parts that open and close by themselves with the pressure: check valve, pressure regulator, relief valve; and the
 * radiator of liquid circuits. They calculate their flow like a valve (cvalve) whose opening x (0…1) follows from the
 * pressures at both ends, and let the fluid pass from the start to the end of the drawn line only. */
import { P, SPECS, TYPES, cvalve } from './elements.ts';
import { PATM, clamp, fmtBar, fmtBarG, fmtNum, fmtP, fmtT, fmtW } from './format.ts';
import { kvFlow, liqKv, tubeFlow, tubeInfo } from './liquid.ts';
import { kvM } from './phase.ts';
import type { El, Param, Rows, TwoPort } from './types.ts';

/** Opening 0…1 from the pressures at inlet and outlet, mbar abs */
type Opens = (e: El, p1: number, p2: number) => number;
const { iso, kv, cv, dia } = SPECS;
const flowData = (Kv: number, C: number): Param[] => [P('spec', 'Flow data (fully open)', '', 'kv', { type: 'enum', opts: { iso, kv, cv, dia } }),
  P('C', 'Sonic conductance C', 'dm³/(s·bar)', C), P('b', 'Critical pressure ratio b', '', 0.3), P('Kv', 'Flow coefficient Kv', 'm³/h', Kv),
  P('Cv', 'Flow coefficient Cv', 'US gpm', +(Kv / 0.865).toPrecision(2)), P('deq', 'Smallest diameter', 'mm', 6)];
const value = (e: El) => (e.spec === 'iso' ? `C ${fmtNum(e.C)}` : e.spec === 'cv' ? `Cv ${fmtNum(e.Cv)}` : e.spec === 'dia' ? `⌀${fmtNum(e.deq)} mm` : `Kv ${fmtNum(e.Kv)}`);
const gauge = (p: number) => Math.max(p - PATM, 0); // mbar above the atmosphere

function selfActing(name: string, params: Param[], desc: string, x: Opens, own: Pick<TwoPort, 'label'>, open: (e: El, p1: number) => string = () => ''): TwoPort {
  const state = (e: El, p1: number, p2: number): Rows => {
    const f = p1 > p2 ? x(e, p1, p2) : 0;
    return [['State', f <= 0 ? 'closed' : f >= 1 ? 'fully open' + open(e, p1) : `${Math.max(1, Math.round(f * 100))} % open`]];
  };
  const bar = (p: number) => p * 1000 + PATM;
  return {
    name, n: 2, params, desc, oneWay: true, ...own,
    opens: (e, p1, p2) => (p1 > p2 ? x(e, p1, p2) : 0),
    flow(e, pa, pb, ctx) { const f = pa > pb ? x(e, pa, pb) : 0; return f > 0 ? f * cvalve.fwd(e, pa, pb, ctx.gas) : 0; },
    info: (e, pa, pb) => state(e, pa, pb),
    liq: {
      flow(e, pa, pb, ctx) { return pa > pb ? kvFlow(pa, pb, x(e, bar(pa), bar(pb)) * liqKv(e), ctx.fluid) : 0; },
      info: (e, pa, pb) => [...state(e, bar(pa), bar(pb)), ['Δp', fmtBar(Math.abs(pa - pb))]],
    },
    two: (e, a, b) => ({ m: kvM((a.p > b.p ? x(e, a.p * 1000, b.p * 1000) : 0) * liqKv(e), a, b.p), h: a.h }),
  };
}

TYPES.check = selfActing('Check valve', [P('pcr', 'Opens at Δp', 'mbar', 50, { hint: 'Opening (cracking) pressure from the datasheet; the valve is fully open at three times this value.' }), ...flowData(1.5, 5)],
  'Check valve (non-return valve): lets the fluid pass in drawing direction only, and only while the inlet pressure is higher than the outlet pressure by the opening pressure of its spring.',
  (e, p1, p2) => clamp((p1 - p2 - e.pcr) / Math.max(2 * e.pcr, 0.1), 0, 1), { label: value });

TYPES.regulator = selfActing('Pressure regulator', [P('pset', 'Outlet pressure', 'mbar', 4013, { press: true }),
  P('droop', 'Pressure drop until fully open', 'mbar', 200, { hint: 'The outlet pressure falls below the set value as the flow rises. This much below it the regulator is fully open (droop in the flow diagram of the datasheet).' }), ...flowData(1, 4)],
  'Pressure regulator (reducing valve): throttles so that the pressure at its outlet stays at the set value, as long as the inlet pressure is higher. Does not relieve: a pressure above the set value stays until the fluid is used.',
  (e, _, p2) => clamp((e.pset - p2) / Math.max(e.droop, 1), 0, 1), { label: (e, liq) => '→ ' + (liq ? fmtBarG((e.pset - PATM) / 1000) : fmtP(e.pset)) },
  (e, p1) => (p1 < e.pset ? ', the inlet pressure is below the set value' : ''));

TYPES.relief = selfActing('Relief valve', [P('pset', 'Opens at an inlet pressure of', 'mbar', 7013, { press: true }), ...flowData(2, 8)],
  'Relief or safety valve: closed below the set pressure at its inlet, fully open 10 % (gauge) above it. Connect its outlet to the atmosphere, the tank or the suction side.',
  (e, p1) => clamp((p1 - e.pset) / Math.max(0.1 * gauge(e.pset), 10), 0, 1), { label: (e, liq) => 'opens at ' + (liq ? fmtBarG((e.pset - PATM) / 1000) : fmtP(e.pset)) });

const airT = (e: El, c: { Tamb: number }) => (e.Tm == null ? c.Tamb : e.Tm);
TYPES.radiator = {
  only: 'liquid',
  name: 'Radiator / heat exchanger', n: 2,
  params: [P('UA', 'Heat transfer U·A', 'W/K', 50, { hint: 'From the datasheet: cooling power divided by the temperature difference between liquid and air. Example: 1500 W at 30 K → 50 W/K. A thermal resistance can be typed too, e.g. “0.02 K/W”.' }),
    P('Tm', 'Air / water temperature', '°C', null, { type: 'optnum', hint: 'Empty: the temperature of the surroundings.' }),
    P('dmm', 'Tube inner diameter', 'mm', 10), P('lm', 'Tube length', 'm', 4), P('K', 'Extra loss coefficient K', '', 5)],
  desc: 'Gives heat to air or to the water of another circuit at constant temperature: radiator with or without a fan, plate heat exchanger, chiller. The liquid leaves with T = T_air + (T_in − T_air)·exp(−U·A/(ṁ·c_p)). A warmer medium heats the liquid. Pressure drop as a tube.',
  flow(e, pa, pb, ctx) { return tubeFlow(pa, pb, e.dmm / 1000, e.lm, e.K, 1.5e-6, ctx.fluid); },
  label: e => `${fmtNum(e.UA)} W/K`,
  info(e, pa, pb, Q, ctx) {
    return ([['Heat given off', fmtW(e._Qh || 0)], ['Liquid in → out', fmtT(e._Tin) + ' → ' + fmtT(e._Tout)], ['Air / water', fmtT(airT(e, ctx))]] as Rows).concat(tubeInfo(Q, pa, pb, e.dmm / 1000, ctx.fluid));
  },
  vol: e => TYPES.condenser.vol!(e), UAends: true,
  two: (e, a, b, c) => TYPES.condenser.two!(e, a, b, c),
  accept(e, r) { e._Tin = r.Tin; e._Tout = r.Tout; e._Qh = -r.q! * 1000; },
};
