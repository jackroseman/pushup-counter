import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { AppState, type AppStateStatus } from 'react-native';

type AuthClient = Pick<SupabaseClient, 'auth'>;

/** Wait until the saved session is on the client, and refresh it if it is expired. */
export async function ensureAuthSession(client: AuthClient): Promise<Session | null> {
  const { data } = await client.auth.getSession();
  return data.session;
}

/**
 * React Native pauses JS timers in the background, so the client's auto-refresh
 * has to be started and stopped with the app. Also re-read the saved session as
 * soon as we come to the foreground, so a request cannot go out with only the
 * anonymous key while a refresh is still pending.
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
  if (initial === 'active' || initial === 'background' || initial === 'inactive' || initial === 'extension') {
    sync(initial);
  }
  const sub = AppState.addEventListener('change', sync);
  return () => sub.remove();
}

/** Auth events that mean account RPCs may now succeed after they failed as anonymous. */
export function shouldReloadAfterAuthEvent(event: string): boolean {
  return event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED';
}
