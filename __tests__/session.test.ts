import { shouldReloadAfterAuthEvent } from '../src/backend/session';
import { createBackendClient } from '../src/backend/supabase';

const ANON_KEY = 'sb_publishable_testanonkey';
const RESTORED_JWT = 'user-access-token-restored';
const REFRESHED_JWT = 'user-access-token-refreshed';
const SUPABASE_URL = 'https://example.supabase.co';
const STORAGE_KEY = 'sb-example-auth-token';

function delayedStorage(initial: Record<string, string>, delayMs: number) {
  const data = { ...initial };
  return {
    getItem: (key: string) =>
      new Promise<string | null>((resolve) => {
        setTimeout(() => resolve(data[key] ?? null), delayMs);
      }),
    setItem: async (key: string, value: string) => {
      data[key] = value;
    },
    removeItem: async (key: string) => {
      delete data[key];
    },
  };
}

function sessionPayload(accessToken: string, expiresAtUnix: number) {
  return {
    access_token: accessToken,
    refresh_token: 'refresh-token-1',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expiresAtUnix,
    user: { id: 'user-1', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
  };
}

function authorizationOf(init?: RequestInit): string {
  return new Headers(init?.headers).get('Authorization') ?? '';
}

describe('createBackendClient', () => {
  it('sends the restored user JWT, not the anon key, when a request starts before storage has finished loading', async () => {
    const rpcAuth: string[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes('/rest/v1/rpc/')) {
        rpcAuth.push(authorizationOf(init));
        return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    const client = createBackendClient(SUPABASE_URL, ANON_KEY, {
      storage: delayedStorage(
        { [STORAGE_KEY]: JSON.stringify(sessionPayload(RESTORED_JWT, Math.floor(Date.now() / 1000) + 3600)) },
        80,
      ),
      fetch: fetchImpl,
      bindLifecycle: false,
    });

    const { error } = await client.rpc('my_challenges');

    expect(error).toBeNull();
    expect(rpcAuth).toEqual([`Bearer ${RESTORED_JWT}`]);
  });

  it('sends the refreshed user JWT, not the anon key, when a request starts while an expired session is being refreshed', async () => {
    const rpcAuth: string[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes('/token?grant_type=refresh_token')) {
        return new Response(
          JSON.stringify({
            access_token: REFRESHED_JWT,
            refresh_token: 'refresh-token-2',
            token_type: 'bearer',
            expires_in: 3600,
            user: { id: 'user-1', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/rest/v1/rpc/')) {
        rpcAuth.push(authorizationOf(init));
        return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    const client = createBackendClient(SUPABASE_URL, ANON_KEY, {
      storage: delayedStorage(
        { [STORAGE_KEY]: JSON.stringify(sessionPayload(RESTORED_JWT, Math.floor(Date.now() / 1000) - 60)) },
        80,
      ),
      fetch: fetchImpl,
      bindLifecycle: false,
    });

    const { error } = await client.rpc('my_challenges');

    expect(error).toBeNull();
    expect(rpcAuth).toEqual([`Bearer ${REFRESHED_JWT}`]);
  });
});

describe('shouldReloadAfterAuthEvent', () => {
  it('reloads after the session is restored or refreshed', () => {
    expect(shouldReloadAfterAuthEvent('INITIAL_SESSION')).toBe(true);
    expect(shouldReloadAfterAuthEvent('SIGNED_IN')).toBe(true);
    expect(shouldReloadAfterAuthEvent('TOKEN_REFRESHED')).toBe(true);
  });

  it('does not reload on sign-out or token errors', () => {
    expect(shouldReloadAfterAuthEvent('SIGNED_OUT')).toBe(false);
    expect(shouldReloadAfterAuthEvent('TOKEN_REFRESHED_FAILED')).toBe(false);
    expect(shouldReloadAfterAuthEvent('USER_UPDATED')).toBe(false);
  });
});
