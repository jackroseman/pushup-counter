import {
  APPLE_REVOKE_URL,
  APPLE_TOKEN_URL,
  AppleConfig,
  AppleIO,
  appleClientSecret,
  appleSubOf,
  drainRevocations,
  parseAppleTokenRequest,
  parseQueued,
  QueuedRevocation,
  readAppleConfig,
  storeAppleToken,
} from '../supabase/functions/_shared/appleToken';

const subtle = globalThis.crypto.subtle;
const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
const decodeJson = (s: string): unknown => JSON.parse(new TextDecoder().decode(fromB64url(s)));
let publicKey: CryptoKey;
let CONFIG: AppleConfig;
beforeAll(async () => {
  const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  publicKey = pair.publicKey;
  const pkcs8 = new Uint8Array(await subtle.exportKey('pkcs8', pair.privateKey));
  const pem = `-----BEGIN PRIVATE KEY-----\n${toB64(pkcs8).replace(/(.{64})/g, '$1\n')}\n-----END PRIVATE KEY-----\n`;
  CONFIG = { teamId: 'TEAM123456', keyId: 'KEY1234567', clientId: 'com.example.app', privateKeyPem: pem };
});
const APPLE_SUB = '001234.abcdef.0001';

const b64url = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const idToken = (claims: object) => `${b64url({ alg: 'RS256' })}.${b64url(claims)}.sig`;

type Call = { url: string; form: Record<string, string> };
function apple(responses: Partial<Record<string, () => { status: number; body?: unknown }>>) {
  const calls: Call[] = [];
  const io: AppleIO = {
    async postForm(url, form) {
      calls.push({ url, form });
      const r = responses[url]?.() ?? { status: 200 };
      return { status: r.status, json: async () => r.body ?? null };
    },
    clientSecret: async (clientId) => `secret-for-${clientId}`,
  };
  return { io, calls };
}
const tokenOk = (claims: object = { sub: APPLE_SUB, aud: 'com.example.app' }) => () => ({
  status: 200,
  body: { access_token: 'a', refresh_token: 'r-new', id_token: idToken(claims) },
});

describe('client secret', () => {
  it('is an ES256 JWT for the given client id that verifies with the key', async () => {
    const secret = await appleClientSecret({ config: CONFIG, clientId: 'com.example.app.dev', subtle, nowSeconds: 1_000 });
    const [h, p, s] = secret.split('.');
    expect(decodeJson(h)).toEqual({ alg: 'ES256', kid: 'KEY1234567' });
    expect(decodeJson(p)).toEqual({
      iss: 'TEAM123456', iat: 1_000, exp: 1_300, aud: 'https://appleid.apple.com', sub: 'com.example.app.dev',
    });
    const valid = await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, fromB64url(s), new TextEncoder().encode(`${h}.${p}`));
    expect(valid).toBe(true);
  });
});

describe('config', () => {
  it('is off until all four values are set', () => {
    const env: Record<string, string> = { APPLE_TEAM_ID: 'T', APPLE_SIWA_KEY_ID: 'K', APPLE_CLIENT_ID: 'C' };
    expect(readAppleConfig((n) => env[n])).toBeNull();
    env.APPLE_SIWA_PRIVATE_KEY = ' pem ';
    expect(readAppleConfig((n) => env[n])).toEqual({ teamId: 'T', keyId: 'K', clientId: 'C', privateKeyPem: 'pem' });
  });
});

describe('request parsing', () => {
  it('accepts a code or a drain and nothing else', () => {
    expect(parseAppleTokenRequest({ authorizationCode: ' c1 ' })).toEqual({ kind: 'store', authorizationCode: 'c1' });
    expect(parseAppleTokenRequest({ drain: true })).toEqual({ kind: 'drain' });
    expect(parseAppleTokenRequest({ authorizationCode: '' })).toBeNull();
    expect(parseAppleTokenRequest({ drain: 'yes' })).toBeNull();
    expect(parseAppleTokenRequest(null)).toBeNull();
  });
  it('reads the Apple account id from the Supabase identity', () => {
    expect(appleSubOf([{ provider: 'email' }, { provider: 'apple', identity_data: { sub: APPLE_SUB } }])).toBe(APPLE_SUB);
    expect(appleSubOf([{ provider: 'apple', provider_id: 'p1', identity_data: {} }])).toBe('p1');
    expect(appleSubOf([{ provider: 'email', identity_data: { sub: 'x' } }])).toBeNull();
    expect(appleSubOf(undefined)).toBeNull();
  });
});

describe('storing the token at sign-in', () => {
  const base = { userId: 'u1', appleSub: APPLE_SUB, authorizationCode: 'code-1' };

  it('trades the code server-side and stores one token for that user', async () => {
    const { io, calls } = apple({ [APPLE_TOKEN_URL]: tokenOk() });
    const saved: unknown[] = [];
    const r = await storeAppleToken({ ...base, config: CONFIG, io, save: async (row) => void saved.push(row) });
    expect(r).toEqual({ kind: 'stored' });
    expect(calls).toEqual([{ url: APPLE_TOKEN_URL, form: { client_id: 'com.example.app', client_secret: 'secret-for-com.example.app', code: 'code-1', grant_type: 'authorization_code' } }]);
    expect(saved).toEqual([{ userId: 'u1', clientId: 'com.example.app', refreshToken: 'r-new' }]);
  });

  it('does nothing until the Apple key is configured', async () => {
    const { io, calls } = apple({});
    const r = await storeAppleToken({ ...base, config: null, io, save: async () => { throw new Error('no'); } });
    expect(r).toEqual({ kind: 'not_configured' });
    expect(calls).toHaveLength(0);
  });

  it("refuses a code from another Apple account and revokes the token it produced", async () => {
    const { io, calls } = apple({ [APPLE_TOKEN_URL]: tokenOk({ sub: 'someone-else', aud: 'com.example.app' }) });
    const save = jest.fn();
    const r = await storeAppleToken({ ...base, config: CONFIG, io, save });
    expect(r).toEqual({ kind: 'rejected', reason: 'wrong_user' });
    expect(save).not.toHaveBeenCalled();
    expect(calls.map((c) => c.url)).toEqual([APPLE_TOKEN_URL, APPLE_REVOKE_URL]);
    expect(calls[1].form.token).toBe('r-new');
  });

  it('refuses a token issued to a different app', async () => {
    const { io } = apple({ [APPLE_TOKEN_URL]: tokenOk({ sub: APPLE_SUB, aud: 'com.other.app' }) });
    const save = jest.fn();
    expect(await storeAppleToken({ ...base, config: CONFIG, io, save })).toEqual({ kind: 'rejected', reason: 'wrong_user' });
    expect(save).not.toHaveBeenCalled();
  });

  it('requires an Apple identity on the user', async () => {
    const { io, calls } = apple({ [APPLE_TOKEN_URL]: tokenOk() });
    expect(await storeAppleToken({ ...base, appleSub: null, config: CONFIG, io, save: jest.fn() })).toEqual({ kind: 'rejected', reason: 'no_apple_identity' });
    expect(calls).toHaveLength(0);
  });

  it('reports an expired or reused code without saving', async () => {
    const { io } = apple({ [APPLE_TOKEN_URL]: () => ({ status: 400, body: { error: 'invalid_grant' } }) });
    const save = jest.fn();
    expect(await storeAppleToken({ ...base, config: CONFIG, io, save })).toEqual({ kind: 'rejected', reason: 'apple_refused' });
    expect(save).not.toHaveBeenCalled();
  });

  it('revokes the fresh token when it cannot be saved (account deleted meanwhile)', async () => {
    const { io, calls } = apple({ [APPLE_TOKEN_URL]: tokenOk() });
    const r = await storeAppleToken({ ...base, config: CONFIG, io, save: async () => { throw new Error('fk violation'); } });
    expect(r).toEqual({ kind: 'failed', reason: 'save_failed' });
    expect(calls.map((c) => c.url)).toEqual([APPLE_TOKEN_URL, APPLE_REVOKE_URL]);
  });

  it('treats a network error or Apple outage as a failure, not a rejection', async () => {
    const down: AppleIO = { postForm: async () => { throw new Error('timeout'); }, clientSecret: async () => 's' };
    expect(await storeAppleToken({ ...base, config: CONFIG, io: down, save: jest.fn() })).toEqual({ kind: 'failed', reason: 'apple_unreachable' });
    const { io } = apple({ [APPLE_TOKEN_URL]: () => ({ status: 503 }) });
    expect(await storeAppleToken({ ...base, config: CONFIG, io, save: jest.fn() })).toEqual({ kind: 'failed', reason: 'apple_unreachable' });
  });
});

describe('revoking queued tokens after delete', () => {
  const queue: QueuedRevocation[] = [
    { id: 1, client_id: 'com.example.app', refresh_token: 'r1' },
    { id: 2, client_id: 'com.example.app.dev', refresh_token: 'r2' },
  ];
  function ops(rows = queue) {
    const settled: { revoked: number[]; failed: number[] }[] = [];
    const lease = jest.fn(async () => rows);
    return { lease, settled, ops: { lease, settle: async (revoked: number[], failed: number[]) => void settled.push({ revoked, failed }) } };
  }

  it("revokes each token for the app it came from and settles the results", async () => {
    let n = 0;
    const { io, calls } = apple({ [APPLE_REVOKE_URL]: () => ({ status: n++ === 0 ? 200 : 400 }) });
    const o = ops();
    expect(await drainRevocations({ config: CONFIG, io, ops: o.ops })).toEqual({ configured: true, revoked: 1, failed: 1 });
    expect(calls.map((c) => [c.form.client_id, c.form.client_secret, c.form.token, c.form.token_type_hint])).toEqual([
      ['com.example.app', 'secret-for-com.example.app', 'r1', 'refresh_token'],
      ['com.example.app.dev', 'secret-for-com.example.app.dev', 'r2', 'refresh_token'],
    ]);
    expect(o.settled).toEqual([{ revoked: [1], failed: [2] }]);
  });

  it('keeps the queue untouched when the key is not configured', async () => {
    const { io, calls } = apple({});
    const o = ops();
    expect(await drainRevocations({ config: null, io, ops: o.ops })).toEqual({ configured: false });
    expect(o.lease).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it('marks a network failure as failed so it retries', async () => {
    const down: AppleIO = { postForm: async () => { throw new Error('offline'); }, clientSecret: async () => 's' };
    const o = ops([queue[0]]);
    expect(await drainRevocations({ config: CONFIG, io: down, ops: o.ops })).toEqual({ configured: true, revoked: 0, failed: 1 });
    expect(o.settled).toEqual([{ revoked: [], failed: [1] }]);
  });

  it('skips malformed lease rows', () => {
    expect(parseQueued([{ id: '7', client_id: 'c', refresh_token: 't' }, { id: 8, client_id: 1 }, null])).toEqual([{ id: 7, client_id: 'c', refresh_token: 't' }]);
    expect(parseQueued(null)).toEqual([]);
  });
});
