import 'react-native-url-polyfill/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { backendConfig } from './config';
import { bindAuthLifecycle } from './session';

/** Session storage in the iOS Keychain. */
const secureStorage = {
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key),
};

export type AuthStorage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

/**
 * The one client used by the app. supabase-js already attaches the user JWT
 * (or the anonymous key, if there is no session) on every request. This
 * factory only sets storage, persistence, and the React Native auto-refresh
 * lifecycle so feature code never has to wait for a session itself.
 */
export function createBackendClient(
  url: string,
  anonKey: string,
  options: {
    storage: AuthStorage;
    fetch?: typeof fetch;
    bindLifecycle?: boolean;
  },
): SupabaseClient {
  const client = createClient(url, anonKey, {
    auth: {
      storage: options.storage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
    global: options.fetch ? { fetch: options.fetch } : undefined,
  });
  if (options.bindLifecycle !== false) bindAuthLifecycle(client);
  return client;
}

export const supabase: SupabaseClient | null = backendConfig
  ? createBackendClient(backendConfig.url, backendConfig.anonKey, { storage: secureStorage })
  : null;
