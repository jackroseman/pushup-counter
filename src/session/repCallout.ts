import { qualityLabel, type RepVerdict } from '../core';

export function repCallout(verdict: Pick<RepVerdict, 'quality' | 'counts'> | null, count: number, countOutLoud: boolean): string | null {
  if (!countOutLoud || !verdict?.quality) return null;
  if (verdict.counts) return verdict.quality === 'full' ? String(count) : `${count}, ${qualityLabel(verdict.quality).toLowerCase()}`;
  return verdict.quality === 'shallow' ? 'shallow' : null;
}
