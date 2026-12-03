import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { payloadContext } from '../backend/identity';
import { supabase } from '../backend/supabase';
import { toSetPayload } from '../backend/sync';
import { notifyServerSetsChanged } from '../backend/syncEvents';
import { phoneCount } from '../progress/counted';
import type { SessionRecord } from '../storage/history';
import { historyStore } from '../storage/historyStore';
import { discardLegacyUploads } from './legacy';
import { createOutbox, NETWORK_PROBE_MS, type FlushResult, type PendingSummary, type SetAnswer, type WakeReason } from './outbox';
import { supabaseTransport } from './transport';

let account: { userId: string; deviceId: string | null } | null = null;

export const outbox = createOutbox({
  kv: AsyncStorage,
  transport: supabaseTransport(() => supabase, () => account?.deviceId ?? null),
});

export interface OutboxRun {
  reason: WakeReason;
  result: FlushResult;
}
const runListeners = new Set<(r: OutboxRun) => void>();
export function onOutboxRun(l: (r: OutboxRun) => void): () => void {
  runListeners.add(l);
  return () => runListeners.delete(l);
}

/** Sends everything that is due for the signed-in account. Resolves to null when nobody is signed in. */
export async function wakeOutbox(reason: WakeReason): Promise<FlushResult | null> {
  if (!account) return null;
  const result = await outbox.flush(account.userId, reason);
  for (const l of [...runListeners]) {
    try {
      l({ reason, result });
    } catch {
      // a listener must never break sending
    }
  }
  if (result.removed > 0) notifyServerSetsChanged();
  return result;
}

async function currentUserId(): Promise<string | null> {
  if (account) return account.userId;
  try {
    return (await supabase?.auth.getSession())?.data.session?.user.id ?? null;
  } catch {
    return null;
  }
}

/**
 * Writes a finished set to the outbox and starts sending. Rejects when the phone could not write it,
 * so the caller can tell the person. A challenge set also says which challenge it is for.
 */
export async function enqueueSet(record: SessionRecord, opts?: { challengeId?: string; linkFinishedSet?: boolean }): Promise<void> {
  const payload = toSetPayload(record, payloadContext(null));
  if (opts?.linkFinishedSet) payload.linkFinishedSet = true;
  const challengeId = opts?.challengeId ?? record.challengeId ?? record.battleId;
  const pending: PendingSummary | undefined = challengeId
    ? undefined
    : { startedAt: record.startedAt, countedReps: phoneCount(record), ...(record.timeZone ? { timeZone: record.timeZone } : {}) };
  await outbox.enqueue({
    clientSetId: record.id,
    userId: await currentUserId(),
    payload,
    ...(challengeId ? { challengeId } : {}),
    ...(pending ? { pending } : {}),
  });
  void wakeOutbox('enqueue').catch(() => {});
}

/** Queues a challenge attempt and waits for the server's answer. `rejected` is set when the server refused it. */
export async function submitChallengeAttempt(
  record: SessionRecord,
  challengeId: string,
  opts?: { linkFinishedSet?: boolean },
): Promise<{ rejected: SetAnswer | null }> {
  const payload = toSetPayload(record, payloadContext(null));
  if (opts?.linkFinishedSet) payload.linkFinishedSet = true;
  await outbox.enqueue({ clientSetId: record.id, userId: await currentUserId(), payload, challengeId });
  const result = await wakeOutbox('enqueue').catch(() => null);
  return { rejected: result?.rejected.find((a) => a.id === record.id) ?? null };
}

/** Removes a set from the server's list of sets. It stays queued until the server has the delete. */
export async function enqueueSetDelete(clientSetId: string): Promise<void> {
  await outbox.enqueueDelete(clientSetId, await currentUserId());
  void wakeOutbox('enqueue').catch(() => {});
}

/** Sets another phone deleted: drop them from this phone's list. The server keeps a record of each delete. */
async function dropDeletedLocally(): Promise<void> {
  if (!account || !supabase) return;
  const ids: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('deleted_sets').select('client_set_id').eq('user_id', account.userId).range(from, from + 999);
    if (error) throw new Error(error.message);
    ids.push(...(data ?? []).map((r) => r.client_set_id as string));
    if (!data || data.length < 1000) break;
  }
  if (!ids.length) return;
  const gone = new Set(ids);
  const mine = (await historyStore.load()).filter((r) => gone.has(r.id));
  for (const r of mine) await historyStore.remove(r.id);
  if (mine.length) notifyServerSetsChanged();
}

/**
 * Starts sending for this account until the returned function is called. Wakes on launch, when the app
 * comes to the foreground, when the session refreshes, after a try finds no network (every 15 s while
 * the app is open, because there is no native network listener), and when the next try is due.
 */
export function startOutbox(userId: string, deviceId: () => string | null): () => void {
  account = { userId, get deviceId() { return deviceId(); } };
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const schedule = (r: FlushResult | null) => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (stopped || !r || r.paused === 'auth') return;
    if (r.offline && AppState.currentState === 'active') {
      timer = setTimeout(() => void run('network'), NETWORK_PROBE_MS);
    } else if (r.nextAttemptAt !== null) {
      const delay = Math.min(Math.max(r.nextAttemptAt - Date.now(), 1000), 2 ** 30);
      timer = setTimeout(() => void run('timer'), delay);
    }
  };

  const run = async (reason: WakeReason) => {
    if (stopped) return;
    await wakeOutbox(reason).catch(() => null);
    if (reason === 'launch' || reason === 'foreground' || reason === 'manual') void dropDeletedLocally().catch(() => {});
  };

  // Every run, whoever started it (a set finishing, the Settings row), decides when the next try happens.
  const offRuns = onOutboxRun(({ result }) => schedule(result));
  const sub = AppState.addEventListener('change', (state) => {
    if (state === 'active') void run('foreground');
  });
  const auth = supabase?.auth.onAuthStateChange((event) => {
    if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') void run('token');
  });
  discardLegacyUploads(AsyncStorage)
    .catch(() => 0)
    .then(() => run('launch'));

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    sub.remove();
    offRuns();
    auth?.data.subscription.unsubscribe();
    account = null;
  };
}

/** The person tapped Sets backed up: try everything now. */
export const retryOutboxNow = () => wakeOutbox('manual');
