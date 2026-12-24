import type { RepVerdict } from '../core';

/** A counted rep plays the sound. Shallow reps stay silent, same as the counted-rep rule. */
export function shouldPlayRepSound(verdict: Pick<RepVerdict, 'counts'> | null, repSound: boolean): boolean {
  return repSound && verdict?.counts === true;
}
