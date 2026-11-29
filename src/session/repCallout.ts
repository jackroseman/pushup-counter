import { qualityLabel, type RepVerdict } from '../core';

/**
 * What is said after each rep, with Count out loud on (Settings). A rep that counts: the new count,
 * plus the grade when it wasn't Full ("5, good"). A Shallow rep doesn't count: just "shallow". A
 * rep that fails another check says nothing. Off: nothing.
 */
export function repCallout(verdict: Pick<RepVerdict, 'quality' | 'counts'> | null, count: number, countOutLoud: boolean): string | null {
  if (!countOutLoud || !verdict?.quality) return null;
  if (verdict.counts) return verdict.quality === 'full' ? String(count) : `${count}, ${qualityLabel(verdict.quality).toLowerCase()}`;
  return verdict.quality === 'shallow' ? 'shallow' : null;
}
