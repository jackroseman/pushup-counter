import { useCallback, useEffect, useState } from 'react';

import { fetchRepTotals, type RepTotalsByRange } from '../backend/repTotalsClient';
import { supabase } from '../backend/supabase';

export type RepTotalsState =
  | { status: 'signedOut' }
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; totals: RepTotalsByRange };

/**
 * The database's chart totals for the signed-in user, and nothing else: there is no fallback to sets saved
 * on the phone. Reloads when `refreshKey` changes (for example when the account's progress was refreshed).
 * After the first answer, a reload keeps the last answer on screen until the next one arrives.
 */
export function useRepTotals(userId: string | null, refreshKey: unknown): RepTotalsState & { reload: () => void } {
  const [answer, setAnswer] = useState<{ userId: string; result: { totals: RepTotalsByRange } | { error: true } } | null>(null);
  const reload = useCallback(() => {
    if (!supabase || !userId) return;
    fetchRepTotals(supabase).then(
      (totals) => setAnswer({ userId, result: { totals } }),
      () => setAnswer((cur) => (cur && cur.userId === userId && 'totals' in cur.result ? cur : { userId, result: { error: true } })),
    );
  }, [userId]);
  useEffect(reload, [reload, refreshKey]);
  if (!userId) return { status: 'signedOut', reload };
  if (!answer || answer.userId !== userId) return { status: 'loading', reload };
  return 'totals' in answer.result ? { status: 'ready', totals: answer.result.totals, reload } : { status: 'error', reload };
}
