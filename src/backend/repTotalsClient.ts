import type { SupabaseClient } from '@supabase/supabase-js';
import { parseRepTotals, type RepTotals, type SetRange } from '../progress/allSets';

const RANGES: readonly SetRange[] = ['week', 'month', 'year'];

export type RepTotalsByRange = Record<SetRange, RepTotals>;

/** Week, Month and Year totals for the signed-in user, each worked out by the database. */
export async function fetchRepTotals(client: SupabaseClient): Promise<RepTotalsByRange> {
  const docs = await Promise.all(
    RANGES.map(async (p_range) => {
      const { data, error } = await client.rpc('my_rep_totals', { p_range });
      if (error) throw new Error(error.message);
      const doc = parseRepTotals(data);
      if (!doc) throw new Error('Totals came back in an unexpected shape.');
      return doc;
    }),
  );
  return { week: docs[0], month: docs[1], year: docs[2] };
}
