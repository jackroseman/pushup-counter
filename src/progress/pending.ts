import { skipReason, type SyncState } from '../backend/sync';
import type { SessionRecord } from '../storage/history';
import { phoneCount } from './counted';

/** A set saved on this phone that the server may not have yet. The server drops any it already stores. */
export interface PendingSet {
  clientSetId: string;
  startedAt: number;
  countedReps: number;
  timeZone?: string;
}

/**
 * The sets to send with a progress request, so Today and You include them before they upload.
 * A set the phone never uploads (a challenge set, one with no reps, or one the server refused) is left out,
 * because it would count here and never anywhere else.
 */
export function pendingSets(history: readonly SessionRecord[], sync: SyncState, userId: string): PendingSet[] {
  // Another account's upload record says nothing about this one. The server drops what it already has.
  const done = new Set(sync.userId === userId ? [...sync.uploaded, ...sync.rejected, ...sync.deleting] : []);
  return history
    .filter((record) => skipReason(record) === null && !done.has(record.id))
    .map((record) => ({
      clientSetId: record.id,
      startedAt: record.startedAt,
      countedReps: phoneCount(record),
      ...(record.timeZone ? { timeZone: record.timeZone } : {}),
    }));
}
