import { createClient } from '@supabase/supabase-js';
import type { RangeDays } from './sections';

/** The admin functions the page calls, in schema `admin`. */
export type AdminFunction = 'overview' | 'daily' | 'retention' | 'challenges' | 'notifications' | 'sync_health';

const TAKES_RANGE: ReadonlySet<AdminFunction> = new Set(['overview', 'daily', 'challenges', 'sync_health']);

/** The database refused: the signed-in account is not on the admin list. */
export class DeniedError extends Error {}
/** The session ended or is no longer valid. */
export class SessionEndedError extends Error {}

export interface AdminApi {
  hasSession(): Promise<boolean>;
  /** Calls back when the session ends, from anywhere. Returns the way to stop listening. */
  onSessionEnded(callback: () => void): () => void;
  /** Starts Sign in with Apple. The page leaves for Apple, so this resolves only on failure. */
  signInWithApple(): Promise<void>;
  signOut(): Promise<void>;
  call(fn: AdminFunction, days: RangeDays): Promise<unknown>;
}

export type BackendConfig = { readonly url: string; readonly anonKey: string };

export function createAdminApi(config: BackendConfig, pageUrl: () => string): AdminApi {
  const client = createClient(config.url, config.anonKey, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return {
    async hasSession() {
      const { data, error } = await client.auth.getSession();
      return !error && data.session !== null;
    },
    onSessionEnded(callback) {
      const { data } = client.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT') callback();
      });
      return () => { data.subscription.unsubscribe(); };
    },
    async signInWithApple() {
      const { error } = await client.auth.signInWithOAuth({ provider: 'apple', options: { redirectTo: pageUrl() } });
      if (error) throw error;
    },
    async signOut() {
      await client.auth.signOut();
    },
    async call(fn, days) {
      const admin = client.schema('admin');
      const response = TAKES_RANGE.has(fn) ? await admin.rpc(fn, { p_days: days }) : await admin.rpc(fn);
      const { error, status } = response;
      if (error) {
        if (error.code === '42501') throw new DeniedError(error.message);
        if (status === 401) throw new SessionEndedError(error.message);
        throw new Error(error.message);
      }
      const data: unknown = response.data;
      return data;
    },
  };
}
