import type { SupabaseClient } from '@supabase/supabase-js';
import { AppState, type AppStateStatus } from 'react-native';

type AuthClient = Pick<SupabaseClient, 'auth'>;

function isAppStateStatus(state: string | null | undefined): state is AppStateStatus {
  return state === 'active' || state === 'background' || state === 'inactive' || state === 'extension';
}

/**
 * React Native pauses JS timers in the background, so the client's auto-refresh
 * has to be started and stopped with the app. Also re-read the saved session as
 * soon as we come to the foreground, so a refresh that could not run while
 * backgrounded happens before the next request is sent as the anonymous role.
 *
 * Per-request waiting is already done by supabase-js: every rpc/from call
 * goes through fetchWithAuth, which awaits getSession() (and initializePromise).
 */
export function bindAuthLifecycle(client: AuthClient): () => void {
  const sync = (state: AppStateStatus) => {
    if (state === 'active') {
      client.auth.startAutoRefresh();
      void client.auth.getSession();
    } else {
      client.auth.stopAutoRefresh();
    }
  };
  const initial = AppState.currentState;
  if (isAppStateStatus(initial)) sync(initial);
  const sub = AppState.addEventListener('change', sync);
  return () => sub.remove();
}

/** Auth events that mean account RPCs may now succeed after they failed as anonymous. */
export function shouldReloadAfterAuthEvent(event: string): boolean {
  return event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED';
}
