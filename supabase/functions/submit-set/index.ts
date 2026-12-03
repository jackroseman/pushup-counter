// submit-set: the only way a best-set challenge attempt gets into the database.
//   POST { ...set payload (same shape as the solo submit_set RPC), challengeId, linkFinishedSet? }
// linkFinishedSet attaches a solo set the same user just finished (sets.challenge_id), instead
// of inserting a second copy. submit_set() enforces recency, ownership, and the challenge rules.
//   POST { entries: [ ...set payloads, each with challengeId ] }   (the outbox, RFC 0013)
// answers 200 { results: [{ id, status, reasonCode?, message? }] }, one per entry, from submit_sets().
// A badly shaped entry is refused on its own and stored in set_rejections; the rest still go in.
// Any other failure is a non-200 answer, and the phone keeps every entry and tries again.
//   Authorization: Bearer <user JWT>
// Verifies the user, checks the data's shape (_shared/setValidation.ts), then calls
// submit_set() as the service role with the verified user id. The DB triggers enforce the
// challenge rules (accepted participant, open best-set challenge, attempts left, deadline).
// Afterwards it runs finalize_challenges() (so a challenge completes the moment the last
// person plays) and wakes notify to send the pushes. Idempotent: a retry returns the same set id.
// Deployed with --no-verify-jwt like notify; the function checks the JWT itself.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { parseSecretKeys } from '../_shared/expoPush.ts';
import { checkBattleEntries, MAX_ENTRIES, statusForDbError, validateBattleSet } from '../_shared/setValidation.ts';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
  });

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const secretKeys = parseSecretKeys(Deno.env.get('SUPABASE_SECRET_KEYS'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
const admin = createClient(SUPABASE_URL, secretKeys[0] ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  if (!secretKeys.length) return json(500, { error: 'server key missing' });

  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth, error: authError } = jwt ? await admin.auth.getUser(jwt) : { data: null, error: true };
  if (authError || !auth?.user) return json(401, { error: 'sign in required' });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'invalid JSON' });
  }
  const entries = (body as { entries?: unknown } | null)?.entries;
  if (entries !== undefined) {
    if (!Array.isArray(entries) || entries.length < 1 || entries.length > MAX_ENTRIES) {
      return json(400, { error: `entries must be a list of 1 to ${MAX_ENTRIES} sets` });
    }
    const checked = checkBattleEntries(entries);
    const valid = checked.flatMap((c) => (c.ok ? [{ ...c.payload, userId: auth.user.id }] : []));
    let accepted: { id: string; status: string }[] = [];
    if (valid.length) {
      const { data, error } = await admin.rpc('submit_sets', { p: valid });
      if (error) return json(500, { error: error.message });
      accepted = Array.isArray(data) ? data.filter((a): a is { id: string; status: string } => typeof a?.id === 'string' && typeof a?.status === 'string') : [];
    }
    let next = 0;
    const results: unknown[] = [];
    for (const c of checked) {
      if (c.ok) {
        results.push(accepted[next++]);
        continue;
      }
      const message = "Some of this set's data is out of range.";
      if (c.id) {
        await admin.from('set_rejections').upsert(
          { user_id: auth.user.id, client_set_id: c.id, reason_code: 'bad_value', message, dismissed_at: null, created_at: new Date().toISOString() },
          { onConflict: 'user_id,client_set_id' },
        );
      }
      results.push({ id: c.id, status: 'rejected', reasonCode: 'bad_value', message });
    }
    if (accepted.some((a) => a.status === 'accepted')) {
      await admin.rpc('finalize_challenges').then(() => undefined, () => undefined);
      const drain = fetch(`${SUPABASE_URL}/functions/v1/notify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ drain: true }),
      }).then(() => undefined, () => undefined);
      (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime?.waitUntil(drain);
    }
    return json(200, { results });
  }
  const v = validateBattleSet(body);
  if (!v.ok) return json(400, { error: v.error });

  const { data: setId, error } = await admin.rpc('submit_set', { p: { ...v.payload, userId: auth.user.id } });
  if (error) return json(statusForDbError(error.message, error.code), { error: error.message });

  // Best effort: complete/lock the battle if this was the last attempt, then send pushes.
  await admin.rpc('finalize_challenges').then(() => undefined, () => undefined);
  const drain = fetch(`${SUPABASE_URL}/functions/v1/notify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ drain: true }),
  }).then(() => undefined, () => undefined);
  // Keep the instance alive for the drain without making the user wait for it.
  (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime?.waitUntil(drain);

  return json(200, { setId });
});
