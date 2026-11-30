import { formatCount, formatShortDate } from '../progress';
import type { OpenChallenge } from './openChallenges';
import type { FriendRecord } from './model';

export function friendRowSubtitle(reps: number | null | undefined): string {
  if (reps == null) return 'Not on your board yet';
  return reps === 0 ? 'No reps this week' : `${formatCount(reps)} ${reps === 1 ? 'rep' : 'reps'} this week`;
}

export function friendBestSet(rec: FriendRecord | null): number | null {
  if (!rec) return null;
  return rec.bestSet ?? null;
}

export interface FriendChallengeRow {
  challengeId: string;
  title: string;
  status: string;
  section: 'open' | 'finished';
}

export function friendChallengeRows(
  friendId: string,
  rec: FriendRecord | null,
  now: number,
  timeZone: string,
  openRows: readonly OpenChallenge[] = [],
): FriendChallengeRow[] {
  const open = openRows
    .filter((r) => r.people.some((p) => p.userId === friendId && p.status !== 'declined' && p.status !== 'expired'))
    .map((r) => ({
      challengeId: r.challengeId,
      title: r.title,
      status: r.isMyTurn ? (r.needsResponse ? 'Invite' : 'Your turn') : r.statusLabel || 'Waiting',
      section: 'open' as const,
    }));
  const done = (rec?.finished ?? []).map((r) => ({
    challengeId: r.challengeId,
    title: r.title,
    status: `${r.outcomeLabel} · ${formatShortDate(r.finishedAt, timeZone, now)}`,
    section: 'finished' as const,
  }));
  return [...open, ...done];
}
