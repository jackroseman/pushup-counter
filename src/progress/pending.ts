import type { OutboxEntry } from '../outbox/outbox';

/** A set saved on this phone that the server may not have yet. The server drops any it already stores. */
export interface PendingSet {
  clientSetId: string;
  startedAt: number;
  countedReps: number;
  timeZone?: string;
}

/**
 * The sets to send with a progress request, so Today and You include them before they upload. They
 * are the solo sets still in the outbox. A challenge set is left out, and so is any set the server
 * has answered, because the outbox removes an entry as soon as the server does.
 */
export function pendingSets(entries: readonly OutboxEntry[], userId: string): PendingSet[] {
  return entries.flatMap((e) =>
    e.kind === 'set' && e.pending && (e.userId === null || e.userId === userId)
      ? [{ clientSetId: e.clientSetId, startedAt: e.pending.startedAt, countedReps: e.pending.countedReps, ...(e.pending.timeZone ? { timeZone: e.pending.timeZone } : {}) }]
      : [],
  );
}
