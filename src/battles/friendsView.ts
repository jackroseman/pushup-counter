import { formatCount, formatShortDate } from '../progress';
import { formatOpponentNames, formatTimeLeft, type OpenChallenge } from './openChallenges';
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
  pendingAcceptance: boolean;
  opponentLine: string | null;
}

export function friendChallengeRows(
  friendId: string,
  rec: FriendRecord | null,
  now: number,
  timeZone: string,
  openRows: readonly OpenChallenge[] = [],
): FriendChallengeRow[] {
  const open = openRows
    .filter((r) => r.people.some((p) => p.userId === friendId && (p.status === 'invited' || p.status === 'accepted')))
    .map((r) => {
      const others = (r.opponents ?? []).filter((o) => o.userId !== friendId);
      const pending = r.pendingAcceptance === true || r.statusKey === 'waiting_to_accept';
      const status = pending
        ? formatTimeLeft(r) || r.statusLabel || 'Waiting'
        : r.isMyTurn
          ? r.needsResponse
            ? 'Invite'
            : 'Your turn'
          : r.statusLabel || formatTimeLeft(r) || 'Waiting';
      return {
        challengeId: r.challengeId,
        title: r.title,
        status,
        section: 'open' as const,
        pendingAcceptance: pending,
        opponentLine: others.length > 0 ? formatOpponentNames(others) : null,
      };
    });
  const done = (rec?.finished ?? []).map((r) => ({
    challengeId: r.challengeId,
    title: r.title,
    status: `${r.outcomeLabel} · ${formatShortDate(r.finishedAt, timeZone, now)}`,
    section: 'finished' as const,
    pendingAcceptance: false,
    opponentLine: null,
  }));
  return [...open, ...done];
}
