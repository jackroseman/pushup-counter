import type { KeyValueStore } from '../storage/history';

/**
 * The set outbox (RFC 0013). Every finished set, and every set delete, is written here first and
 * stays until the server answers. The phone only queues, sends and removes; the server decides
 * what each set is worth and why one is refused. Pure logic with injected storage, clock, random
 * and transport, so the retry path is unit-tested without a network.
 */

export const OUTBOX_KEY = 'outbox.v1';
/** Most sets one call carries. The server enforces the same limit. */
export const MAX_BATCH = 20;
/** Delay after the 1st, 2nd, ... failed try. The last value repeats; there is no maximum number of tries. */
export const BACKOFF_MS = [5_000, 30_000, 120_000, 600_000, 3_600_000, 21_600_000] as const;
/** While the app is open, a try that found no network is repeated at this pace (no native network listener). */
export const NETWORK_PROBE_MS = 15_000;

export interface PendingSummary {
  startedAt: number;
  countedReps: number;
  timeZone?: string;
}

interface EntryBase {
  clientSetId: string;
  /** The account that recorded it. Null when the phone had no session yet; the next account to sign in claims it. */
  userId: string | null;
  queuedAt: number;
  /** Tries that failed so far. Sent with the next try so the server can record how hard delivery was. */
  attempts: number;
  nextAttemptAt: number;
}

export interface SetEntry extends EntryBase {
  kind: 'set';
  /** Set when the set belongs to a challenge. It then goes through the submit-set Edge Function. */
  challengeId?: string;
  payload: Record<string, unknown>;
  /** What Today and You add while the set has not reached the server. Solo sets only. */
  pending?: PendingSummary;
}

export interface DeleteEntry extends EntryBase {
  kind: 'delete';
}

export type OutboxEntry = SetEntry | DeleteEntry;

export type SetAnswerStatus = 'accepted' | 'duplicate' | 'deleted' | 'rejected';

export interface SetAnswer {
  id: string;
  status: SetAnswerStatus;
  reasonCode?: string;
  message?: string;
}

/**
 * What came back from one call.
 *  answered: the server saw every entry and said what it did with each.
 *  auth: the session is missing or expired. The entries wait for a refresh and no try is counted.
 *  network: nothing reached the server.
 *  server: the call failed on the server (5xx, timeout, lock). The entries stay queued.
 */
export type Outcome =
  | { kind: 'answered'; results: SetAnswer[] }
  | { kind: 'auth'; error: string }
  | { kind: 'network'; error: string }
  | { kind: 'server'; error: string };

export interface Transport {
  /** Sets of one kind only: all solo, or all challenge. */
  sendSets(entries: SetEntry[], challenge: boolean): Promise<Outcome>;
  /** One delete. `answered` with any status means the server has the delete. */
  sendDelete(entry: DeleteEntry): Promise<Outcome>;
}

export type WakeReason = 'enqueue' | 'launch' | 'foreground' | 'token' | 'network' | 'manual' | 'timer';

export interface FlushResult {
  sent: number;
  removed: number;
  rejected: SetAnswer[];
  /** The soonest time something is due again, or null when nothing waits. */
  nextAttemptAt: number | null;
  paused: 'auth' | null;
  /** The last try found no network (the caller may probe again soon). */
  offline: boolean;
}

export interface OutboxSnapshot {
  entries: readonly OutboxEntry[];
  waiting: number;
}

export function backoffDelay(failedTries: number, random: () => number): number {
  const base = BACKOFF_MS[Math.min(Math.max(failedTries, 1), BACKOFF_MS.length) - 1];
  // Up to 20% shorter, so the delay never passes the table's value and the longest stays at 6 hours.
  return Math.round(base * (1 - 0.2 * Math.min(Math.max(random(), 0), 1)));
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

export function sanitizeEntries(raw: unknown): OutboxEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: OutboxEntry[] = [];
  for (const x of raw) {
    if (!isRecord(x) || typeof x.clientSetId !== 'string' || !x.clientSetId) continue;
    const base = {
      clientSetId: x.clientSetId,
      userId: typeof x.userId === 'string' ? x.userId : null,
      queuedAt: num(x.queuedAt, 0),
      attempts: Math.max(0, Math.floor(num(x.attempts, 0))),
      nextAttemptAt: num(x.nextAttemptAt, 0),
    };
    if (x.kind === 'delete') out.push({ kind: 'delete', ...base });
    else if (x.kind === 'set' && isRecord(x.payload)) {
      const p = x.pending;
      out.push({
        kind: 'set',
        ...base,
        payload: x.payload,
        ...(typeof x.challengeId === 'string' ? { challengeId: x.challengeId } : {}),
        ...(isRecord(p) && typeof p.startedAt === 'number' && typeof p.countedReps === 'number'
          ? { pending: { startedAt: p.startedAt, countedReps: p.countedReps, ...(typeof p.timeZone === 'string' ? { timeZone: p.timeZone } : {}) } }
          : {}),
      });
    }
  }
  return out;
}

export interface OutboxDeps {
  kv: KeyValueStore;
  transport: Transport;
  now?: () => number;
  random?: () => number;
}

export function createOutbox(deps: OutboxDeps) {
  const now = deps.now ?? Date.now;
  const random = deps.random ?? Math.random;
  const { kv, transport } = deps;

  // One writer at a time: every read-modify-write of the stored list goes through this chain.
  let chain: Promise<unknown> = Promise.resolve();
  const exclusive = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = chain.then(fn, fn);
    chain = run.then(() => undefined, () => undefined);
    return run;
  };

  const read = async (): Promise<OutboxEntry[]> => {
    const raw = await kv.getItem(OUTBOX_KEY);
    if (!raw) return [];
    try {
      return sanitizeEntries(JSON.parse(raw));
    } catch {
      return [];
    }
  };
  const write = async (entries: readonly OutboxEntry[]) => {
    const raw = JSON.stringify(entries);
    if ((await kv.getItem(OUTBOX_KEY)) === raw) return false;
    await kv.setItem(OUTBOX_KEY, raw);
    changed();
    return true;
  };

  const listeners = new Set<() => void>();
  const changed = () => {
    for (const l of [...listeners]) {
      try {
        l();
      } catch {
        // a listener must never break sending
      }
    }
  };

  /** Queues a set. Rejects when the phone cannot write it, so the caller can tell the person. */
  const enqueue = (entry: Omit<SetEntry, 'kind' | 'attempts' | 'nextAttemptAt' | 'queuedAt'> & { queuedAt?: number }) =>
    exclusive(async () => {
      const list = await read();
      const t = now();
      const next: SetEntry = { kind: 'set', attempts: 0, nextAttemptAt: t, ...entry, queuedAt: entry.queuedAt ?? t };
      // The same set queued again (for example linked to a challenge) replaces the earlier entry.
      await write([...list.filter((e) => !(e.kind === 'set' && e.clientSetId === next.clientSetId)), next]);
    });

  /** Queues the delete of a set. A set still waiting to upload is dropped from the queue first. */
  const enqueueDelete = (clientSetId: string, userId: string | null) =>
    exclusive(async () => {
      const list = await read();
      const t = now();
      const rest = list.filter((e) => e.clientSetId !== clientSetId);
      await write([...rest, { kind: 'delete', clientSetId, userId, queuedAt: t, attempts: 0, nextAttemptAt: t }]);
    });

  const snapshot = async (): Promise<OutboxSnapshot> => {
    const entries = await exclusive(read);
    return { entries, waiting: entries.length };
  };

  let running: Promise<FlushResult> | null = null;
  let again: WakeReason | null = null;

  const flushOnce = async (userId: string | null, reason: WakeReason): Promise<FlushResult> => {
    const result: FlushResult = { sent: 0, removed: 0, rejected: [], nextAttemptAt: null, paused: null, offline: false };
    if (!userId) return result;

    // A wake-up that is not the timer makes everything due now: the network came back, the session
    // refreshed, or the person asked.
    if (reason !== 'timer') {
      await exclusive(async () => {
        const list = await read();
        const t = now();
        if (list.some((e) => e.nextAttemptAt > t)) await write(list.map((e) => (e.nextAttemptAt > t ? { ...e, nextAttemptAt: t } : e)));
      });
    }

    const mine = (e: OutboxEntry) => e.userId === null || e.userId === userId;
    const due = async () => {
      const t = now();
      return (await exclusive(read)).filter((e) => mine(e) && e.nextAttemptAt <= t).sort((a, b) => a.queuedAt - b.queuedAt);
    };

    /**
     * Applies one call's outcome to the stored list. Returns false when sending should stop.
     * An entry is matched by kind, id and queue time, so a set queued again while its first copy was
     * in flight (for example linked to a challenge) is never removed by the answer to the old copy.
     */
    const apply = async (sent: OutboxEntry[], outcome: Outcome): Promise<boolean> => {
      if (outcome.kind === 'auth') {
        result.paused = 'auth';
        return false;
      }
      const keyOf = (e: OutboxEntry) => `${e.kind}:${e.clientSetId}:${e.queuedAt}`;
      const sentKeys = new Set(sent.map(keyOf));
      const answered = outcome.kind === 'answered' ? new Set(outcome.results.map((r) => r.id)) : new Set<string>();
      const isAnswered = (e: OutboxEntry) => sentKeys.has(keyOf(e)) && answered.has(e.clientSetId);
      await exclusive(async () => {
        const t = now();
        const list = await read();
        // Answered entries leave. Entries that got no answer (a failed call, or one the server did not
        // mention) stay, with a later try time. Nothing is ever dropped for failing.
        await write(
          list
            .filter((e) => !isAnswered(e))
            .map((e) => (sentKeys.has(keyOf(e)) ? { ...e, attempts: e.attempts + 1, nextAttemptAt: t + backoffDelay(e.attempts + 1, random) } : e)),
        );
      });
      if (outcome.kind === 'answered') {
        result.removed += sent.filter(isAnswered).length;
        for (const a of outcome.results) if (a.status === 'rejected') result.rejected.push(a);
        return true;
      }
      if (outcome.kind === 'network') {
        result.offline = true;
        return false;
      }
      return true;
    };

    const withTries = (e: SetEntry): SetEntry => ({
      ...e,
      payload: { ...e.payload, queuedAt: e.queuedAt, attempts: e.attempts + 1 },
    });
    const sendBatch = async (batch: SetEntry[], challenge: boolean): Promise<boolean> => {
      result.sent += batch.length;
      let outcome: Outcome;
      try {
        outcome = await transport.sendSets(batch.map(withTries), challenge);
      } catch (e) {
        outcome = { kind: 'network', error: e instanceof Error ? e.message : String(e) };
      }
      // A failing call that carried several sets is sent again one by one, so one bad set cannot hold the others back.
      if (outcome.kind === 'server' && batch.length > 1) {
        for (const one of batch) if (!(await sendBatch([one], challenge))) return false;
        return true;
      }
      return apply(batch, outcome);
    };

    // Deletes go first, so a set deleted offline is never counted again.
    for (const d of (await due()).filter((e): e is DeleteEntry => e.kind === 'delete')) {
      result.sent += 1;
      let outcome: Outcome;
      try {
        outcome = await transport.sendDelete(d);
      } catch (e) {
        outcome = { kind: 'network', error: e instanceof Error ? e.message : String(e) };
      }
      if (!(await apply([d], outcome))) return finish(result, userId);
    }
    for (const challenge of [false, true]) {
      const sets = (await due()).filter((e): e is SetEntry => e.kind === 'set' && !!e.challengeId === challenge);
      for (let i = 0; i < sets.length; i += MAX_BATCH) {
        if (!(await sendBatch(sets.slice(i, i + MAX_BATCH), challenge))) return finish(result, userId);
      }
    }
    return finish(result, userId);
  };

  const finish = async (result: FlushResult, userId: string | null): Promise<FlushResult> => {
    const list = await exclusive(read);
    const next = list.filter((e) => e.userId === null || e.userId === userId).map((e) => e.nextAttemptAt);
    result.nextAttemptAt = next.length ? Math.min(...next) : null;
    return result;
  };

  /**
   * Sends everything that is due. Only one run happens at a time; a wake-up that arrives during a run
   * makes it run once more when it ends.
   */
  const flush = (userId: string | null, reason: WakeReason): Promise<FlushResult> => {
    if (running) {
      if (reason !== 'timer') again = reason;
      return running;
    }
    const job = (async () => {
      let last = await flushOnce(userId, reason);
      while (again) {
        const r = again;
        again = null;
        last = await flushOnce(userId, r);
      }
      return last;
    })();
    running = job;
    const clear = () => {
      running = null;
    };
    job.then(clear, clear);
    return job;
  };

  return {
    enqueue,
    enqueueDelete,
    snapshot,
    flush,
    onChange: (l: () => void) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
}

export type Outbox = ReturnType<typeof createOutbox>;
