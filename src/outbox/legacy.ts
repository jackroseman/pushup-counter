import { HISTORY_KEY, type KeyValueStore, type SessionRecord } from '../storage/history';

/** The upload records the phone kept before the outbox (RFC 0013). */
export const LEGACY_SYNC_KEY = 'sync.v1';
export const LEGACY_BATTLE_QUEUE_KEY = 'battleUploads.v1';
export const LEGACY_DONE_KEY = 'outbox.legacy.v1';

const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const parse = async (kv: KeyValueStore, key: string): Promise<unknown> => {
  try {
    const raw = await kv.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

/**
 * Once, on the first launch of a build with the outbox: sets the old uploader never confirmed are
 * discarded (Jack's decision, RFC 0013), and the old upload records are removed. Sets the server
 * already has stay in the phone's list. Returns how many were discarded.
 */
export async function discardLegacyUploads(kv: KeyValueStore): Promise<number> {
  if (await kv.getItem(LEGACY_DONE_KEY)) return 0;
  const sync = (await parse(kv, LEGACY_SYNC_KEY)) as { uploaded?: unknown } | null;
  const queue = (await parse(kv, LEGACY_BATTLE_QUEUE_KEY)) as { pending?: unknown; failed?: unknown } | null;
  const uploaded = new Set(ids(sync?.uploaded));
  const stuckChallenge = new Set(
    [...(Array.isArray(queue?.pending) ? queue.pending : []), ...(Array.isArray(queue?.failed) ? queue.failed : [])].flatMap((q) => {
      const id = (q as { payload?: { id?: unknown } } | null)?.payload?.id;
      return typeof id === 'string' ? [id] : [];
    }),
  );
  const history = await parse(kv, HISTORY_KEY);
  let discarded = 0;
  if (Array.isArray(history)) {
    const keep = (history as SessionRecord[]).filter((r) => {
      const inChallenge = Boolean(r.challengeId || r.battleId);
      const confirmed = inChallenge ? !stuckChallenge.has(r.id) : uploaded.has(r.id);
      if (!confirmed) discarded++;
      return confirmed;
    });
    if (discarded > 0) await kv.setItem(HISTORY_KEY, JSON.stringify(keep));
  }
  await kv.removeItem(LEGACY_SYNC_KEY);
  await kv.removeItem(LEGACY_BATTLE_QUEUE_KEY);
  await kv.setItem(LEGACY_DONE_KEY, '1');
  return discarded;
}
