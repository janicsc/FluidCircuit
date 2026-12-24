/* Shared types of the calculation core. Units: see the file that uses them. */

import type { Warning, WarningLike } from './warnings.ts';
import type { FlowCurve } from './curves.ts';

/** Gas data at the temperature of the circuit; mol/lam/lamO are factors relative to air at 20 °C. */
export interface Gas {
  name: string;
  /** molar mass g/mol */ M: number;
  /** molecular conductance factor */ mol: number;
  /** laminar conductance factor */ lam: number;
  /** ionization-gauge correction */ ion: number;
  /** cp/cv */ g: number;
  /** temperature K (default 293.15) */ T?: number;
  /** viscosity Pa·s (default from lam) */ mu?: number;
  /** factor of choked orifice flow (default lam) */ lamO?: number;
}
/** What the tube hydraulics need: density kg/m³, viscosity Pa·s */
export interface Hyd { rho: number; mu: number }
/** Single-phase fluid with heat capacity J/(kg·K) and conductivity W/(m·K) */
export interface Thermal extends Hyd { cp: number; k: number }
/** Liquid; pv vapour pressure bar abs */
export interface Liquid extends Thermal { name: string; pv: number }
export type CustomLiquid = Partial<Liquid> | null;

// ---- Tables (js/substance-data.js) ----------------------------------------------------------
/** Properties on the saturation line, equally spaced in 1/T */
export interface SatTable { T: number[]; p: number[]; rl: number[]; hl: number[]; hv: number[]; cl: number[]; ml: number[]; kl: number[] }
export type SatName = keyof SatTable;
export type PhName = 'T' | 'hl' | 'hv' | 'rl' | 'rv' | 'sl' | 'sv' | 'hm' | 'dh' | 'dr';
export type GridName = 'gT' | 'gZ' | 'gs';
/** Pressure–enthalpy table over ln p; dl, l0, n, ny and the cache c are added at first use */
export type PhTable = Record<PhName | GridName, ArrayLike<number>> & {
  p0: number; p1: number; R: number; l0: number; dl: number; n: number; ny: number; c?: Map<number, Sat>;
};
export interface SubstanceData {
  M: number; /** triple point */ Tt: number; pt: number; /** critical point */ Tc: number; pc: number;
  gas: { T: number[]; mu: number[]; g: number[] };
  sat?: SatTable; ph?: PhTable;
}
/** Substance with tables; sat only if its change of state is covered */
interface TabledSubstance { name: string; d: SubstanceData; sat: SatTable | null; gas: Gas; fluid?: undefined; custom?: undefined }
/** Liquid with constant properties: fluid, or the values entered by the user */
interface PlainLiquid { name: string; fluid?: Liquid; custom?: boolean; d?: undefined; sat?: undefined; gas?: undefined }
export type Substance = TabledSubstance | PlainLiquid;

/** Saturation state at one pressure (l liquid, v vapour); u: position in the table */
export interface Sat { u: number; T: number; hl: number; hv: number; rl: number; rv: number; sl: number; sv: number; hm: number }
/** State at (p, h): x vapour share by mass; u, y: position in the table */
export interface PhState { T: number; rho: number; x: number; phase: 'liquid' | 'mix' | 'gas'; s: Sat; u?: number; y?: number }
/** State of a node of a circuit with change of state; vol: vapour share by volume */
export interface NodeState extends PhState { p: number; h: number; vol: number }

// ---- Circuit -----------------------------------------------------------------------------------
/** Circuit as saved in files, by any version */
export interface Doc {
  elements: El[]; sub?: string; sel?: string; custom?: CustomLiquid; Tamb?: number; cycle?: Cycle;
  // earlier versions
  domain?: string; fluid?: string; fluidKey?: string; gas?: string; gasKey?: string;
}
/** Step of a cycle: switches parts, then waits for a time or a measured value */
export interface CycleStep { name: string; set?: { id: number; on: boolean }[]; until: Until; max?: number }
export type Until = { kind: 'time'; s: number } | { kind: 'value'; id: number; op: '<' | '>'; v: number; unit?: string };
export interface Cycle { steps: CycleStep[] }

export type Domain = 'gas' | 'liquid';
/** Result of a two-phase part: flow m kg/s, outlet enthalpy h; still: heat at the ends without flow, kW */
export interface TwoResult {
  m: number; h: number; lam?: number; still?: [number, number]; T?: number;
  // added when the step is accepted
  q?: number; w?: number; Tin?: number; hin?: number; Tout?: number; rho?: number; inn?: string; out?: string;
}

/** Part of a circuit as saved in files. The parameters of its type are filled in by Sim.rebuild; those of other types are missing. */
export interface El {
  t: string; id?: number; name?: string;
  x1: number; y1: number; x2: number; y2: number;
  // parameters, see TYPES[t].params
  dmm: number; lm: number; lmm: number; K: number; ends: boolean; bend: number; /** pipe with a liquid: height of the end above the start, m */ dz?: number | null; /** bends as text, see parseBends */ bends?: string; rough: number; angle: boolean;
  /** valve open, or opening of the needle valve in % */ open: boolean | number;
  /** valve known by its pressure drop dpn at the flow qdp, for gases with the inlet pressure pdp */ dpn?: number; qdp?: number; pdp?: number;
  spec: string; C: number; b: number; Kv: number; Cv: number; d: number; deq: number; inlet: string; shape: string; pos: number; sw: boolean;
  /** needle valve: check valve beside it */ back: boolean; amax: number; dia: number; cd: number;
  S: number; curve: string; pult: number; on: boolean; K0: number; pon: number; pcrit: number; tup: number; cap: number;
  V: number; A: number; mat: string; p0: number; p: number; QL: number; sccm: number;
  kind: string; fs: number; target: number; tdir: string;
  H0: number; Qmax: number; Qset: number; prelief: number;
  /** cooled part: 'channel' or 'sheet' (thermal resistance Rth, pressure drop dpn at the flow qdp) */ cool?: string; Rth?: number;
  P: number; m: number; dch: number; Lch: number; eps: number; Rc: number; hamb: number; T0: number | null;
  disp: number; rpm: number; c: number; eta: number; UA: number; Tm: number | null; med: string; UAi: number; load: number;
  /** check valve, regulator, relief valve: opening pressure, set pressure and droop */ pcr: number; pset: number; droop: number;
  sh: number; band: number; tau: number; fill: number; sep: Separation;
  // state
  /** temperature: supply, cooled part or compartment */ T: number | null;
  /** run-up of a pump or opening of an expansion valve */ f: number;
  /** pumping time of a chamber */ tc: number;
  tHit: number | null; pStart: number | null; warn: string; wait: string;
  // 3/2 valve: values of the path 2–3, position of the spool, the two paths as calculated parts
  no: string; tsw: number; cross: string; mirror: boolean; C2: number; b2: number; Kv2: number; Cv2: number; deq2: number;
  /** fan: free flow m³/h, highest pressure Pa */ Vmax: number; pmax: number;
  /** ejector: supply pressure of the data, air consumption and suction flow in sl/min, highest vacuum in %; suck: path V–R, _nozzle: its path P–R */
  pnom: number; cons: number; qs: number; vac: number; suck?: boolean; _nozzle?: El; /** last supply pressure */ _pp?: number;
  /** suction cups: diameter mm, number, workpiece kg, leakage sl/min, volume cm³, bore mm */ dcup: number; cups: number; mwork: number; qleak: number; vcup: number; dopen: number;
  // cylinder
  act: string; dbore: number; drod: number; stroke: number; spring: number; mass: number; fric: number; start: number;
  /** hydraulic motor: load torque, Nm */ torq: number;
  /** accumulator: gas precharge, polytropic change; liquid in it, l */ ppre: number; gasn: string; _vl?: number;
  /** liquid in a tank, l */ Vt?: number | null;
  /** position m, speed m/s */ _x?: number; _v?: number; /** times of the last strokes, s */ _out?: number | null; _in?: number | null; _ts?: { from: number; t: number } | null;
  _f?: number; _parts?: El[]; _Q2?: number;
  // results and caches of the calculation
  _off?: string; /** warnings with their advice, see warnings.ts */ _warns?: Warning[]; /** warning about an open end or a missing tank */ _ends?: string; _n: number[]; _Q?: number; _m?: number; _r?: TwoResult | null; _hm?: number;
  _b?: BendSum; _bKey?: string;
  _vPrev?: number; _tcFix?: number; _cv?: CurvePoint[] | null; _cvKey?: string; _fc?: FlowCurve | null;
  _UA?: number; _UAk?: number; _md: number; _eps: number; _Tin?: number; _Tout?: number; _Qh?: number;
  _sl?: number; _sh?: number | null;
  // parameters of earlier versions
  l?: number; L?: number;
}
/** n equal bends: angle in °, radius of the centre line in mm */
export interface Bend { n: number; a: number; r: number }
/** Bends of a pipe together: angle in °, loss coefficient without wall friction, length of the centre line in m */
export interface BendSum { a: number; K: number; l: number }
/** speed over inlet pressure (vacuum pump) or flow over pressure rise (liquid pump) */
export type CurveKind = 'speed' | 'flow';
export type CurvePoint = [p: number, S: number];
export type Separation = 'liquid' | 'gas' | 'mix';

export interface Node {
  /** grid points */ keys: string[];
  /** volume l (gas) or compliance l/bar (liquid) */ V: number;
  /** pressure of a supply */ fixed: number | null; fixedT?: number;
  /** mbar abs (gas) or bar gauge (liquid) */ p: number; /** °C */ T: number;
  /** number of connected parts */ conn: number;
  // circuits with change of state: enthalpy kJ/kg, vapour share, volume m³
  h?: number; x?: number; Vm: number; sep: Separation | null;
}
export interface Net { nodes: Node[]; idx: Map<string, number> }
export interface DomainSettings { V: number; p0: number; hAbs: number; positive: boolean; T0?: number; liq?: boolean }

/** Conditions handed to the flow models; gas or fluid is set, depending on the state of the circuit */
export interface Ctx { sim: SimState; t: number; tEvent: number; hAbs: number; Tamb: number; gas: Gas; gasKey: string; fluid: Liquid;
  /** only while a step is solved: its length and the pressures at its start */ dt?: number; p0?: ArrayLike<number> }
/** Conditions handed to the two-phase models */
export interface TwoCtx { key: string; Tamb: number; dt: number; fwd: boolean }

export interface CircuitPhase { phase: Domain; /** part that decides, with its pressure and temperature */ el?: El | null; p?: number; T?: number; mixed?: boolean; two?: boolean; forced?: boolean }
/** Connected circuit with change of state: its parts and free nodes */
export interface Group { els: El[]; ix: number[]; h: number; hard: number; stuck?: boolean }

/** The parts of Sim (sim.ts) that the models use */
export interface SimState {
  /** lowest pressure of the liquid, bar gauge, see cavityFloor() */ floor?: number;
  /** gas taken from supplies above the atmosphere, mbar·l at the temperature of the gas; counted once it is set to 0 */ taken?: number;
  sub: string; elements: El[]; /** calculated parts: elements, with a 3/2 valve as its two paths */ parts: El[]; net: Net; t: number; Tamb: number; propT: number;
  domain: Domain; two: boolean; boiled: boolean; boils: boolean;
  /** a new circuit, its temperatures are not calculated yet */ fresh?: boolean; /** the liquid stores no heat: only the steady state is wanted */ noHeat?: boolean;
  readonly ctx: Ctx; readonly fluid: Liquid;
  nodeP(e: El, i?: number): number;
  nodeT(e: El, i?: number): number;
  // phase.ts
  _st: NodeState[]; _comp: number[]; _groups: Group[] | null; _sigs?: Set<string>; _limit: number;
}

// ---- Part types --------------------------------------------------------------------------------
export interface Option { name: string; desc?: string }
export interface Param {
  k: keyof El; label: string; unit: string; def: number | string | boolean | null | undefined;
  type?: 'bool' | 'enum' | 'curve' | 'optnum' | 'bends'; /** optnum that is filled in as soon as it is used, and must not be empty */ need?: boolean;
  /** meaning of the points of a curve */ curve?: CurveKind;
  opts?: Record<string, Option>; hint?: string;
  /** choices and hint shown for liquids */ optsL?: Record<string, Option>; hintL?: string;
  /** stored in mbar absolute, shown in the unit of the present state */ press?: boolean;
}
export type Rows = [label: string, value: string][];

export interface TwoPortModel {
  /** flow from a to b */ flow?(e: El, pa: number, pb: number, ctx: Ctx): number;
  info?(e: El, pa: number, pb: number, Q: number, ctx: Ctx): Rows;
}
interface TypeBase {
  /** part that takes up substance (cylinder, accumulator): flows into it at end 1 and out of it at end 2 during the step ctx.dt; whether the
   *  step is too long for it; takes over the state at the end of the step */
  store?(e: El, pa: number, pb: number, ctx: Ctx): [number, number]; coarse?(e: El, pa: number, pb: number, ctx: Ctx): boolean; commit?(e: El, pa: number, pb: number, ctx: Ctx): void;
  name: string; desc: string; key?: string; params: Param[];
  /** parameter switched by a click */ toggle?: 'open' | 'on'; pump?: boolean;
  /** start values of the state */ state?: Partial<El>;
  /** states of the substance the part works with; 'phase': needs the change of state */
  only?: 'gas' | 'liquid' | 'phase' | ((e: El) => 'gas' | 'liquid' | null);
  /** sets its warnings itself */ ownWarn?: boolean;
  migrate?(e: Partial<El>): void;
  reset?(e: El, sim: SimState): void;
  label?(e: El, liq?: boolean): string;
  /** gas volume at each end, l */ volume?(e: El): number[];
  step?(e: El, dt: number, pa: number, pb: number, ctx: Ctx, Q: number): void;
  fixed?(e: El, liq?: boolean): number;
  fixedT?(e: El, Tamb: number): number;
  timerVal?(e: El, sim: SimState): number; timerLog?: boolean;
  timer?(e: El, ctx: Ctx): string;
  /** part made of others (3/2 valve): makes them, moves them on by dt, divides a step while they move */
  split?(e: El): El[]; move?(e: El, dt: number): void; maxStep?(e: El): number;
  // circuits with change of state (phase.ts)
  /** inner volume, m³ */ vol?(e: El): number;
  two?(e: El, a: NodeState, b: NodeState, c: TwoCtx): TwoResult;
  accept?(e: El, r: TwoResult, dt: number, sim: SimState): void;
  check?(e: El, a: NodeState, sim: SimState, b: NodeState): WarningLike;
  info1?(e: El, s: NodeState): Rows;
  /** flows in one direction only */ oneWay?: boolean;
  /** opening 0…1 of a part that opens by itself, from the pressures in mbar abs */ opens?(e: El, p1: number, p2: number): number;
  /** its ends exchange heat even without flow */ UAends?: boolean;
}
export interface TwoPort extends TypeBase, TwoPortModel { n: 2;
  /** model for liquids of a part that works with both states */ liq?: TwoPortModel }
export interface OnePort extends TypeBase {
  n: 1;
  /** flow out of the node into the part */ flow?(e: El, p: number, ctx: Ctx): number;
  info?(e: El, p: number, _: undefined, Q: number, ctx: Ctx): Rows;
}
export type PartType = TwoPort | OnePort;
