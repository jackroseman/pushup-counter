import { ensureAuthSession, shouldReloadAfterAuthEvent } from '../src/backend/session';

describe('ensureAuthSession', () => {
  it('returns the session from getSession before any caller continues', async () => {
    const order: string[] = [];
    const session = { access_token: 'token', user: { id: 'user-1' } };
    const client = {
      auth: {
        getSession: async () => {
          order.push('getSession');
          return { data: { session } };
        },
      },
    };
    const result = await ensureAuthSession(client as never);
    order.push('after');
    expect(result).toBe(session);
    expect(order).toEqual(['getSession', 'after']);
  });

  it('returns null when there is no saved session', async () => {
    const client = {
      auth: {
        getSession: async () => ({ data: { session: null } }),
      },
    };
    expect(await ensureAuthSession(client as never)).toBeNull();
  });
});

describe('shouldReloadAfterAuthEvent', () => {
  it('reloads after the session is restored, signed in, or refreshed', () => {
    expect(shouldReloadAfterAuthEvent('INITIAL_SESSION')).toBe(true);
    expect(shouldReloadAfterAuthEvent('SIGNED_IN')).toBe(true);
    expect(shouldReloadAfterAuthEvent('TOKEN_REFRESHED')).toBe(true);
    expect(shouldReloadAfterAuthEvent('SIGNED_OUT')).toBe(false);
    expect(shouldReloadAfterAuthEvent('USER_UPDATED')).toBe(false);
  });
});
