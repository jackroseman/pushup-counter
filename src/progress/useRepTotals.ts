import { useCallback, useEffect, useState } from 'react';

import { fetchRepTotals, type RepTotalsByRange } from '../backend/repTotalsClient';
import { supabase } from '../backend/supabase';

/**
 * The database's chart totals for the signed-in user. `totals` is null when signed out, before the first
 * answer, or when the call failed; the screens then draw from the sets saved on this phone instead.
 * Reloads when `refreshKey` changes (for example when the account's progress was refreshed).
 */
export function useRepTotals(userId: string | null, refreshKey: unknown) {
  const [state, setState] = useState<{ userId: string; totals: RepTotalsByRange } | null>(null);
  const reload = useCallback(() => {
    if (!supabase || !userId) return;
    fetchRepTotals(supabase).then(
      (totals) => setState({ userId, totals }),
      () => setState(null),
    );
  }, [userId]);
  useEffect(reload, [reload, refreshKey]);
  return { totals: userId && state?.userId === userId ? state.totals : null, reload };
}
