/* Warnings at a part. Each one is made in one place together with the advice what to do about it. */
import type { El } from './types.ts';

export interface Warning {
  text: string;
  /** advice for the user */ fix?: string;
  /** the substance would change its state or leaves the tables */ state?: 'boils' | 'condenses' | 'limit';
}
/** a plain text is a warning without advice; empty entries are left out */
export type WarningLike = Warning | string | null | undefined | false;

/** Replaces the warnings of a part, without arguments: removes them. The only place that writes e.warn. */
export function setWarn(e: El, ...list: WarningLike[]) {
  e._warns = list.flatMap(w => (!w ? [] : typeof w === 'string' ? [{ text: w }] : [w]));
  e.warn = e._warns.map(w => w.text).join('; ');
}
export const NOT_SOLVED: Warning = { text: 'the calculation did not converge in this step' };
