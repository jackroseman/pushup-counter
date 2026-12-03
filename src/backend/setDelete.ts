import type { SessionRecord } from '../storage/history';

export type DeleteSetResult = { ok: true } | { ok: false; reason: 'challenge' };

/** A set that belongs to a challenge stays: challenge results must not change under other players. */
export const isChallengeSet = (r: Pick<SessionRecord, 'challengeId' | 'battleId'>) => !!(r.challengeId || r.battleId);

export async function deleteSet(opts: {
  record: SessionRecord;
  userId: string | null;
  /** Queues the delete for the server; it stays queued until the server has it. */
  queueDelete: (id: string) => Promise<unknown>;
  removeLocal: (id: string) => Promise<unknown>;
  inChallenge: ((userId: string, id: string) => Promise<boolean>) | null;
}): Promise<DeleteSetResult> {
  const { record, userId } = opts;
  if (isChallengeSet(record)) return { ok: false, reason: 'challenge' };
  if (userId && opts.inChallenge) {
    // Offline: delete here and let the queued server delete sort it out (it never touches challenge sets).
    const linked = await opts.inChallenge(userId, record.id).catch(() => false);
    if (linked) return { ok: false, reason: 'challenge' };
  }
  await opts.removeLocal(record.id);
  await opts.queueDelete(record.id);
  return { ok: true };
}
