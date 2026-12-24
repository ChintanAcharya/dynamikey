import type { DynamicLabel } from './lessonModel';

// Midpoints of the keyboard velocity ranges used by the bundled exercises.
export const DYNAMIC_TARGETS: Record<
  Exclude<DynamicLabel, 'cresc' | 'dim'>,
  number
> = {
  ppp: 15,
  pp: 25,
  p: 40,
  mp: 55,
  mf: 70,
  f: 90,
  ff: 105,
  fff: 120,
};
