// apple-token: Sign in with Apple token storage and revocation (#107).
//   Signed-in user (Authorization: Bearer <user JWT>): { authorizationCode } -> trade Apple's
//     one-time code for a refresh token and store it for that user (public.save_apple_token).
//   Anyone: { drain: true } -> send queued revocations to Apple. The queue is filled by the
//     database when an account is deleted, so the worst a caller can do is make queued
//     revocations go out sooner. Called by the app after Delete account and by pg_cron
//     (private.wake_apple_token).
// Needs APPLE_TEAM_ID, APPLE_SIWA_KEY_ID, APPLE_CLIENT_ID and APPLE_SIWA_PRIVATE_KEY (the .p8
// contents) as Edge Function secrets. Until all four are set it stores nothing and leaves
// the queue alone. Deployed with --no-verify-jwt by .github/workflows/supabase-deploy.yml.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { parseSecretKeys } from '../_shared/expoPush.ts';
import {
  AppleIO,
  appleClientSecret,
  appleSubOf,
  drainRevocations,
  parseAppleTokenRequest,
  parseQueued,
  readAppleConfig,
  storeAppleToken,
} from '../_shared/appleToken.ts';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const secretKeys = parseSecretKeys(Deno.env.get('SUPABASE_SECRET_KEYS'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
const admin = createClient(SUPABASE_URL, secretKeys[0] ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
});
const config = readAppleConfig((name) => Deno.env.get(name));

const io: AppleIO = {
  async postForm(url, form) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form),
      signal: AbortSignal.timeout(10_000),
    });
    return { status: res.status, json: () => res.json() };
  },
  clientSecret(clientId) {
    if (!config) throw new Error('apple not configured');
    return appleClientSecret({ config, clientId, subtle: crypto.subtle, nowSeconds: Math.floor(Date.now() / 1000) });
  },
};

let registered = false;
async function drain() {
  if (!registered) {
    const { error } = await admin.rpc('register_apple_token_url', { p_url: `${SUPABASE_URL}/functions/v1/apple-token` });
    registered = !error;
  }
  return drainRevocations({
    config,
    io,
    ops: {
      async lease(limit) {
        const { data, error } = await admin.rpc('lease_apple_revocations', { p_limit: limit });
        if (error) throw new Error(error.message);
        return parseQueued(data);
      },
      async settle(revoked, failed) {
        const { error } = await admin.rpc('settle_apple_revocations', { p_revoked: revoked, p_failed: failed });
        if (error) throw new Error(error.message);
      },
    },
  });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  if (!secretKeys.length) return json(500, { error: 'server key missing' });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'invalid JSON' });
  }
  const parsed = parseAppleTokenRequest(body);
  if (!parsed) return json(400, { error: 'send { authorizationCode } or { drain: true }' });

  if (parsed.kind === 'drain') {
    try {
      return json(200, await drain());
    } catch (e) {
      return json(500, { error: e instanceof Error ? e.message : 'drain failed' });
    }
  }

  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data, error } = jwt ? await admin.auth.getUser(jwt) : { data: null, error: true };
  if (error || !data?.user) return json(401, { error: 'sign in required' });

  const result = await storeAppleToken({
    config,
    userId: data.user.id,
    appleSub: appleSubOf(data.user.identities),
    authorizationCode: parsed.authorizationCode,
    io,
    async save({ userId, clientId, refreshToken }) {
      const { error: saveError } = await admin.rpc('save_apple_token', {
        p_user: userId,
        p_client_id: clientId,
        p_refresh_token: refreshToken,
      });
      if (saveError) throw new Error(saveError.message);
    },
  });
  const status = result.kind === 'stored' || result.kind === 'not_configured' ? 200 : result.kind === 'rejected' ? 400 : 502;
  return json(status, result);
});
