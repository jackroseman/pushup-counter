/**
 * The counted number for a saved set, used by every screen (RFC 0002 phase 2): the server's count
 * when the server has the set, otherwise the phone's judgeSet count (the same rule). Pure.
 */
import { countOf, judgeRecord, type RepVerdict } from '../core';
import type { SessionRecord } from '../storage/history';
import type { ServerSet } from './remote';

type JudgedRecord = Pick<SessionRecord, 'startedAt' | 'endedAt' | 'reps' | 'calibratedTopDistance' | 'version' | 'trace' | 'challengeId' | 'battleId'>;

/** The server's counted reps by SessionRecord id, for the sets it has. */
export type ServerCounts = ReadonlyMap<string, number>;

export function serverCounts(sets: readonly Pick<ServerSet, 'clientSetId' | 'countedReps'>[] | null | undefined): ServerCounts {
  return new Map((sets ?? []).map((s) => [s.clientSetId, s.countedReps]));
}

const judged = new WeakMap<object, RepVerdict[]>();

/** Each rep's grade, reason and whether it counts, as the server will judge it. Saved records don't change, so this is cached. */
export function repVerdicts(record: JudgedRecord): RepVerdict[] {
  let v = judged.get(record);
  if (!v) {
    v = judgeRecord(record, { challenge: Boolean(record.challengeId || record.battleId) });
    judged.set(record, v);
  }
  return v;
}

/** Reps that count on the phone (before upload). */
export function phoneCount(record: JudgedRecord): number {
  return countOf(repVerdicts(record));
}

/** The number every screen shows for a set: the server's once it has the set, otherwise the phone's. */
export function setCount(record: JudgedRecord & { id: string }, server?: ServerCounts | null): number {
  return server?.get(record.id) ?? phoneCount(record);
}

/**
 * The instant "you scored N" for a challenge attempt (challenge_entries): reps that count and, in a
 * timed challenge, finished within the duration. The challenge screen shows the server's number once uploaded.
 */
export function challengeCount(record: JudgedRecord, durationS: number | null): number {
  const limit = durationS ? durationS * 1000 : Infinity;
  return judgeRecord(record, { challenge: true }).filter((v) => v.counts && v.completedMs <= limit).length;
}

/** "1 rep didn't count" / "3 reps didn't count". */
export function didntCount(n: number): string {
  return `${n} ${n === 1 ? 'rep' : 'reps'} didn't count`;
}
