// Sign in with Apple token storage and revocation (#107), with injected I/O so the decisions
// are jest-tested (__tests__/appleToken.test.ts) and the apple-token Edge Function only wires
// Deno, Supabase and fetch together.
//
// Apple REST API: https://developer.apple.com/documentation/sign_in_with_apple/sign_in_with_apple_rest_api
//   POST /auth/token  (authorization_code -> refresh_token)
//   POST /auth/revoke (refresh_token -> revoked; Apple answers 200 with an empty body)

export const APPLE_TOKEN_URL = 'https://appleid.apple.com/auth/token';
export const APPLE_REVOKE_URL = 'https://appleid.apple.com/auth/revoke';
const APPLE_AUDIENCE = 'https://appleid.apple.com';
const SECRET_LIFETIME_S = 300;

/** Everything needed to sign a client secret. Only privateKeyPem is secret. */
export interface AppleConfig {
  teamId: string;
  keyId: string;
  clientId: string;
  privateKeyPem: string;
}

/** Reads the four APPLE_* variables. null until all four are set (the key is not created yet). */
export function readAppleConfig(env: (name: string) => string | undefined): AppleConfig | null {
  const teamId = env('APPLE_TEAM_ID')?.trim();
  const keyId = env('APPLE_SIWA_KEY_ID')?.trim();
  const clientId = env('APPLE_CLIENT_ID')?.trim();
  const privateKeyPem = env('APPLE_SIWA_PRIVATE_KEY')?.trim();
  if (!teamId || !keyId || !clientId || !privateKeyPem) return null;
  return { teamId, keyId, clientId, privateKeyPem };
}

const encoder = new TextEncoder();

function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64urlDecode(s: string): string {
  const padded = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function pemToPkcs8(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/**
 * The ES256 JWT Apple accepts as client_secret. `sub` is the client id the token belongs to,
 * so a queued revocation is signed for the app it came from.
 */
export async function appleClientSecret(args: {
  config: AppleConfig;
  clientId: string;
  subtle: SubtleCrypto;
  nowSeconds: number;
}): Promise<string> {
  const { config, clientId, subtle, nowSeconds } = args;
  const header = { alg: 'ES256', kid: config.keyId };
  const payload = { iss: config.teamId, iat: nowSeconds, exp: nowSeconds + SECRET_LIFETIME_S, aud: APPLE_AUDIENCE, sub: clientId };
  const signingInput = `${base64url(encoder.encode(JSON.stringify(header)))}.${base64url(encoder.encode(JSON.stringify(payload)))}`;
  const key = await subtle.importKey('pkcs8', pemToPkcs8(config.privateKeyPem), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const signature = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(signingInput)));
  return `${signingInput}.${base64url(signature)}`;
}

export interface FormResponse {
  status: number;
  json(): Promise<unknown>;
}

export interface AppleIO {
  postForm(url: string, form: Record<string, string>): Promise<FormResponse>;
  clientSecret(clientId: string): Promise<string>;
}

/** Claims we check on the id_token Apple returns from /auth/token (fetched over TLS from Apple). */
export function idTokenClaims(idToken: unknown): { sub: string; aud: string } | null {
  if (typeof idToken !== 'string') return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  try {
    const claims: unknown = JSON.parse(base64urlDecode(parts[1]));
    if (!claims || typeof claims !== 'object') return null;
    const sub = 'sub' in claims ? claims.sub : undefined;
    const aud = 'aud' in claims ? claims.aud : undefined;
    if (typeof sub !== 'string' || typeof aud !== 'string') return null;
    return { sub, aud };
  } catch {
    return null;
  }
}

function parseTokenResponse(body: unknown): { refreshToken: string; idToken: unknown } | null {
  if (!body || typeof body !== 'object' || !('refresh_token' in body)) return null;
  const refreshToken = body.refresh_token;
  if (typeof refreshToken !== 'string' || !refreshToken) return null;
  return { refreshToken, idToken: 'id_token' in body ? body.id_token : undefined };
}

export type StoreResult =
  | { kind: 'stored' }
  | { kind: 'not_configured' }
  | { kind: 'rejected'; reason: 'no_apple_identity' | 'apple_refused' | 'wrong_user' }
  | { kind: 'failed'; reason: 'apple_unreachable' | 'save_failed' };

/** Parses the request body: { authorizationCode } or { drain: true }. */
export type AppleTokenRequest = { kind: 'store'; authorizationCode: string } | { kind: 'drain' };

export function parseAppleTokenRequest(body: unknown): AppleTokenRequest | null {
  if (!body || typeof body !== 'object') return null;
  if ('drain' in body && body.drain === true) return { kind: 'drain' };
  if ('authorizationCode' in body && typeof body.authorizationCode === 'string') {
    const code = body.authorizationCode.trim();
    if (code && code.length <= 2048) return { kind: 'store', authorizationCode: code };
  }
  return null;
}

/**
 * Trades the one-time authorization code for a refresh token and stores it for the signed-in
 * user. The code must belong to the same Apple account as the user's Supabase identity, so
 * one person cannot attach someone else's token to their account. If saving fails after
 * Apple issued a token, that token is revoked right away so it is not left behind.
 */
export async function storeAppleToken(args: {
  config: AppleConfig | null;
  userId: string;
  appleSub: string | null;
  authorizationCode: string;
  io: AppleIO;
  save(row: { userId: string; clientId: string; refreshToken: string }): Promise<void>;
}): Promise<StoreResult> {
  const { config, userId, appleSub, authorizationCode, io, save } = args;
  if (!config) return { kind: 'not_configured' };
  if (!appleSub) return { kind: 'rejected', reason: 'no_apple_identity' };

  let res: FormResponse;
  try {
    res = await io.postForm(APPLE_TOKEN_URL, {
      client_id: config.clientId,
      client_secret: await io.clientSecret(config.clientId),
      code: authorizationCode,
      grant_type: 'authorization_code',
    });
  } catch {
    return { kind: 'failed', reason: 'apple_unreachable' };
  }
  if (res.status >= 500) return { kind: 'failed', reason: 'apple_unreachable' };
  const token = parseTokenResponse(await res.json().catch(() => null));
  if (res.status !== 200 || !token) return { kind: 'rejected', reason: 'apple_refused' };
  const { refreshToken } = token;

  const claims = idTokenClaims(token.idToken);
  if (!claims || claims.sub !== appleSub || claims.aud !== config.clientId) {
    await revokeOne({ io, clientId: config.clientId, refreshToken });
    return { kind: 'rejected', reason: 'wrong_user' };
  }

  try {
    await save({ userId, clientId: config.clientId, refreshToken });
  } catch {
    await revokeOne({ io, clientId: config.clientId, refreshToken });
    return { kind: 'failed', reason: 'save_failed' };
  }
  return { kind: 'stored' };
}

async function revokeOne(args: { io: AppleIO; clientId: string; refreshToken: string }): Promise<boolean> {
  const { io, clientId, refreshToken } = args;
  try {
    const res = await io.postForm(APPLE_REVOKE_URL, {
      client_id: clientId,
      client_secret: await io.clientSecret(clientId),
      token: refreshToken,
      token_type_hint: 'refresh_token',
    });
    return res.status === 200;
  } catch {
    return false;
  }
}

export interface QueuedRevocation {
  id: number;
  client_id: string;
  refresh_token: string;
}

/** Rows from lease_apple_revocations; anything malformed is skipped (it retries after the lease). */
export function parseQueued(data: unknown): QueuedRevocation[] {
  if (!Array.isArray(data)) return [];
  const rows: QueuedRevocation[] = [];
  for (const r of data) {
    if (!r || typeof r !== 'object' || !('id' in r) || !('client_id' in r) || !('refresh_token' in r)) continue;
    const id = Number(r.id);
    if (Number.isSafeInteger(id) && typeof r.client_id === 'string' && typeof r.refresh_token === 'string') {
      rows.push({ id, client_id: r.client_id, refresh_token: r.refresh_token });
    }
  }
  return rows;
}

export interface RevocationOps {
  lease(limit: number): Promise<QueuedRevocation[]>;
  settle(revoked: number[], failed: number[]): Promise<void>;
}

export type DrainResult = { configured: false } | { configured: true; revoked: number; failed: number };

/**
 * Sends every due revocation to Apple. Without a key nothing is leased, so the queue waits
 * until the key is configured instead of burning retries.
 */
export async function drainRevocations(args: { config: AppleConfig | null; io: AppleIO; ops: RevocationOps; limit?: number }): Promise<DrainResult> {
  const { config, io, ops, limit = 50 } = args;
  if (!config) return { configured: false };
  const rows = await ops.lease(limit);
  const revoked: number[] = [];
  const failed: number[] = [];
  for (const row of rows) {
    const ok = await revokeOne({ io, clientId: row.client_id, refreshToken: row.refresh_token });
    (ok ? revoked : failed).push(row.id);
  }
  if (rows.length) await ops.settle(revoked, failed);
  return { configured: true, revoked: revoked.length, failed: failed.length };
}

/** The Apple account id (`sub`) of the user's Sign in with Apple identity, from auth.getUser(). */
export function appleSubOf(identities: unknown): string | null {
  if (!Array.isArray(identities)) return null;
  for (const identity of identities) {
    if (!identity || typeof identity !== 'object' || !('provider' in identity) || identity.provider !== 'apple') continue;
    const data = 'identity_data' in identity ? identity.identity_data : undefined;
    const sub = data && typeof data === 'object' && 'sub' in data ? data.sub : undefined;
    if (typeof sub === 'string' && sub) return sub;
    const providerId = 'provider_id' in identity ? identity.provider_id : undefined;
    if (typeof providerId === 'string' && providerId) return providerId;
  }
  return null;
}
