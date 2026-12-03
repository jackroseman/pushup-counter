// The app only hands Apple's code to the server and wakes the revocation queue. Neither may
// block or break sign-in or Delete account (#107).
import type { SupabaseClient } from '@supabase/supabase-js';
import { signInWithApple } from '../src/backend/auth';
import { deleteAccount } from '../src/backend/identity';

const mockInvoke = jest.fn();
const mockSignInWithIdToken = jest.fn();
const mockSignInAsync = jest.fn();

jest.mock('../src/backend/supabase', () => ({
  supabase: {
    auth: { signInWithIdToken: (...a: unknown[]) => mockSignInWithIdToken(...a) },
    functions: { invoke: (...a: unknown[]) => mockInvoke(...a) },
  },
}));
jest.mock('expo-apple-authentication', () => ({
  AppleAuthenticationScope: { FULL_NAME: 0 },
  signInAsync: (...a: unknown[]) => mockSignInAsync(...a),
  isAvailableAsync: async () => true,
}));
jest.mock('@react-native-async-storage/async-storage', () => ({ setItem: async () => {} }));
jest.mock('expo-notifications', () => ({}));

beforeEach(() => {
  mockInvoke.mockReset();
  mockSignInWithIdToken.mockReset().mockResolvedValue({ error: null });
  mockSignInAsync.mockReset().mockResolvedValue({ identityToken: 'id-token', authorizationCode: 'code-1', fullName: null, user: 'u' });
});

describe('sign-in hands the authorization code to the server', () => {
  it('sends the code after Supabase sign-in succeeds', async () => {
    mockInvoke.mockResolvedValue({ data: { kind: 'stored' }, error: null });
    expect(await signInWithApple()).toEqual({ ok: true });
    expect(mockInvoke).toHaveBeenCalledWith('apple-token', { body: { authorizationCode: 'code-1' } });
    expect(mockSignInWithIdToken.mock.invocationCallOrder[0]).toBeLessThan(mockInvoke.mock.invocationCallOrder[0]);
  });

  it('still signs in when storing the token fails', async () => {
    mockInvoke.mockRejectedValue(new Error('offline'));
    expect(await signInWithApple()).toEqual({ ok: true });
  });

  it('sends nothing when Apple gives no code or Supabase sign-in fails', async () => {
    mockSignInAsync.mockResolvedValueOnce({ identityToken: 'id-token', authorizationCode: null, fullName: null, user: 'u' });
    await signInWithApple();
    mockSignInWithIdToken.mockResolvedValueOnce({ error: { message: 'bad token' } });
    expect(await signInWithApple()).toEqual({ ok: false, cancelled: false, message: 'bad token' });
    expect(mockInvoke).not.toHaveBeenCalled();
  });
});

describe('Delete account wakes the revocation queue', () => {
  function client(rpcError: { message: string } | null, invoke: () => Promise<unknown>) {
    const calls: string[] = [];
    const c = {
      rpc: async (name: string) => {
        calls.push(`rpc:${name}`);
        return { error: rpcError };
      },
      functions: { invoke: async (name: string, opts: unknown) => { calls.push(`invoke:${name}:${JSON.stringify(opts)}`); return invoke(); } },
      auth: {
        getSession: async () => ({ data: { session: { user: { id: 'u' } } } }),
        signOut: async () => { calls.push('signOut'); return { error: null }; },
      },
    };
    return { calls, c: c as unknown as SupabaseClient };
  }

  it('deletes first, then asks the server to send the revocation', async () => {
    const { calls, c } = client(null, async () => ({ data: { configured: true, revoked: 1, failed: 0 }, error: null }));
    expect(await deleteAccount(c)).toEqual({ ok: true });
    expect(calls).toEqual(['rpc:delete_my_account', 'invoke:apple-token:{"body":{"drain":true}}', 'signOut']);
  });

  it('still succeeds when the revoke call fails', async () => {
    const { c } = client(null, async () => { throw new Error('offline'); });
    expect(await deleteAccount(c)).toEqual({ ok: true });
  });

  it('does not wake the queue when the delete failed', async () => {
    const { calls, c } = client({ message: 'not signed in' }, async () => ({}));
    expect(await deleteAccount(c)).toEqual({ ok: false, message: 'not signed in' });
    expect(calls).toEqual(['rpc:delete_my_account']);
  });
});
