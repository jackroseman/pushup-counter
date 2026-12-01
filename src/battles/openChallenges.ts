import { formatCount } from '../progress';
import type { ChallengeKind, ChallengeWindow } from './model';

export type CtaType = 'accept_decline' | 'play' | 'start_set' | 'none';

export type OpenStatusKey =
  | 'invited_you'
  | 'waiting_to_accept'
  | 'awaiting_result'
  | 'play'
  | 'waiting_on'
  | 'start'
  | 'tied'
  | 'you_lead'
  | 'behind'
  | 'contribute'
  | 'goal_done'
  | 'streak_today'
  | 'goal_done_today';

export interface OpenOpponent {
  userId: string;
  displayName: string | null;
  username: string | null;
  status: string;
}

export interface OpenPerson {
  userId: string;
  username: string | null;
  displayName: string | null;
  status: string;
  isMe: boolean;
}

export interface OpenChallenge {
  challengeId: string;
  kind: ChallengeKind;
  title: string;
  status: string;
  myParticipantStatus: string;
  startsAt: string | null;
  endsAt: string | null;
  timeLeftS: number | null;
  timeLeftAmount: number | null;
  timeLeftUnit: 'day' | 'hour' | 'minute' | null;
  canDoPushUps: boolean;
  needsResponse: boolean;
  isMyTurn: boolean;
  needsAction: boolean;
  turnReason: string | null;
  ctaType: CtaType;
  ctaLabel: string | null;
  statusKey: OpenStatusKey | string;
  statusLabel: string | null;
  sortRank: number;
  myValidReps: number | null;
  leaderUserId: string | null;
  leaderDisplayName: string | null;
  leaderReps: number | null;
  waitingOn: { userId: string; displayName: string }[];
  people: OpenPerson[];
  teamTotal: number | null;
  teamTarget: number | null;
  streakDay: number | null;
  streakLength: number | null;
  progressFrac: number | null;
  primaryOpponentUserId: string | null;
  primaryOpponentDisplayName: string | null;
  awaitingResult: boolean;
  durationDays: number | null;
  windowUnit: ChallengeWindow | null;
  targetReps: number | null;
  pendingAcceptance: boolean;
  pendingInvitees: { userId: string; displayName: string }[];
  opponents: OpenOpponent[];
  inviteExpiresAt: string | null;
}

export interface ChallengeFriendRow {
  userId: string;
  username: string;
  displayName: string | null;
  wins: number;
  ties: number;
  losses: number;
  forfeits: number;
  lastFinishedAt: string | null;
  lastOutcome: string | null;
  sortRank: number;
}

export interface ChallengeRecordEvent {
  challengeId: string;
  kind: ChallengeKind;
  title: string;
  outcome: string;
  outcomeLabel: string;
  finishedAt: string;
  sortRank: number;
}

export interface ChallengeRecordPeriod {
  key: string;
  label: string;
  from: string | null;
  to: string;
  isDefault: boolean;
}

export interface MyChallengeRecord {
  periodFrom: string;
  periodTo: string;
  wins: number;
  ties: number;
  losses: number;
  forfeits: number;
  cancelled: number;
  expired: number;
  declined: number;
  friends: ChallengeFriendRow[];
  otherEvents: ChallengeRecordEvent[];
}

export interface FriendFinishedRow {
  challengeId: string;
  kind: ChallengeKind;
  title: string;
  outcome: string;
  outcomeLabel: string;
  finishedAt: string;
  myReps: number | null;
  theirReps: number | null;
  sortRank: number;
}

export function formatTimeLeft(row: Pick<OpenChallenge, 'timeLeftAmount' | 'timeLeftUnit' | 'timeLeftS' | 'awaitingResult'>): string {
  if (row.awaitingResult) return '';
  const n = row.timeLeftAmount;
  const unit = row.timeLeftUnit;
  if (n == null || !unit || n <= 0) {
    if (row.timeLeftS != null && row.timeLeftS <= 0) return '';
    return '';
  }
  if (unit === 'day') return n === 1 ? '1 day left' : `${n} days left`;
  if (unit === 'hour') return n === 1 ? '1 hour left' : `${n} hours left`;
  return n === 1 ? '1 minute left' : `${n} minutes left`;
}

export function formatStatusLine(row: OpenChallenge): string {
  let status = row.statusLabel;
  if ((row.statusKey === 'contribute' || row.statusKey === 'goal_done') && row.teamTarget != null) {
    status = `${formatCount(row.teamTotal ?? 0)} of ${formatCount(row.teamTarget)}`;
  }
  const left = formatTimeLeft(row);
  return [status, left].filter(Boolean).join(' · ');
}

export function actionRows(rows: readonly OpenChallenge[]): OpenChallenge[] {
  return rows.filter((r) => r.isMyTurn);
}

export function waitingRows(rows: readonly OpenChallenge[]): OpenChallenge[] {
  return rows.filter((r) => !r.isMyTurn);
}

export function needsActionRows(rows: readonly OpenChallenge[]): OpenChallenge[] {
  return rows.filter((r) => r.needsAction ?? r.isMyTurn);
}

export function todayActionRows(rows: readonly OpenChallenge[], cap = 3): { rows: OpenChallenge[]; seeAll: boolean } {
  const action = needsActionRows(rows);
  return { rows: action.slice(0, cap), seeAll: action.length > cap };
}

export function todayVisibleRows(rows: readonly OpenChallenge[]): OpenChallenge[] {
  return needsActionRows(rows);
}

export function showNotAcceptedPill(row: Pick<OpenChallenge, 'pendingAcceptance' | 'statusKey'>): boolean {
  return row.pendingAcceptance === true || row.statusKey === 'waiting_to_accept';
}

export function opponentDisplayName(person: Pick<OpenOpponent, 'displayName' | 'username'>): string {
  const display = person.displayName?.trim();
  if (display) return display;
  const username = person.username?.trim();
  return username || 'Someone';
}

export function formatOpponentNames(opponents: readonly OpenOpponent[]): string {
  if (opponents.length === 0) return '';
  if (opponents.length === 1) return opponentDisplayName(opponents[0]);
  const first = opponentDisplayName(opponents[0]);
  const second = opponentDisplayName(opponents[1]);
  if (opponents.length === 2) return `${first}, ${second}`;
  return `${first}, ${second} +${opponents.length - 2}`;
}

export function avatarName(row: OpenChallenge): string {
  if (row.opponents?.[0]) return opponentDisplayName(row.opponents[0]);
  return row.primaryOpponentDisplayName || row.people.find((p) => !p.isMe)?.displayName || row.people.find((p) => !p.isMe)?.username || 'Someone';
}

export function recordIsEmpty(rec: MyChallengeRecord | null): boolean {
  if (!rec) return true;
  return rec.wins + rec.ties + rec.losses + rec.forfeits + rec.cancelled + rec.expired === 0 && rec.friends.length === 0;
}
