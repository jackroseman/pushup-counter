import {
  actionRows,
  formatOpponentNames,
  formatStatusLine,
  showNotAcceptedPill,
  todayActionRows,
  todayVisibleRows,
  waitingRows,
  type OpenChallenge,
  type OpenOpponent,
} from '../src/battles/openChallenges';
import { friendChallengeRows } from '../src/battles/friendsView';
import { countingTitle } from '../src/session/sessionView';

const opponent = (over: Partial<OpenOpponent> & { userId: string }): OpenOpponent => ({
  displayName: over.displayName ?? over.userId[0].toUpperCase() + over.userId.slice(1),
  username: over.username ?? over.userId,
  status: over.status ?? 'accepted',
  ...over,
});

const row = (over: Partial<OpenChallenge>): OpenChallenge => ({
  challengeId: 'c1',
  kind: 'total',
  title: 'Most reps · 30 days',
  status: 'pending',
  myParticipantStatus: 'accepted',
  startsAt: null,
  endsAt: null,
  timeLeftS: 27 * 86400,
  timeLeftAmount: 27,
  timeLeftUnit: 'day',
  canDoPushUps: true,
  needsResponse: false,
  isMyTurn: true,
  needsAction: true,
  turnReason: null,
  ctaType: 'start_set',
  ctaLabel: 'Start a set',
  statusKey: 'waiting_to_accept',
  statusLabel: null,
  sortRank: 1,
  myValidReps: 193,
  leaderUserId: null,
  leaderDisplayName: null,
  leaderReps: null,
  waitingOn: [],
  people: [],
  teamTotal: null,
  teamTarget: null,
  streakDay: null,
  streakLength: null,
  progressFrac: null,
  primaryOpponentUserId: 'jesse',
  primaryOpponentDisplayName: 'Jesse',
  awaitingResult: false,
  durationDays: 30,
  windowUnit: null,
  targetReps: null,
  pendingAcceptance: true,
  pendingInvitees: [{ userId: 'jesse', displayName: 'Jesse' }],
  opponents: [opponent({ userId: 'jesse', displayName: 'Jesse' })],
  inviteExpiresAt: null,
  ...over,
});

describe('opponent names', () => {
  it('formats one, two, and four names, and falls back to username', () => {
    expect(formatOpponentNames([opponent({ userId: 'brett', displayName: 'Brett' })])).toBe('Brett');
    expect(
      formatOpponentNames([
        opponent({ userId: 'brett', displayName: 'Brett' }),
        opponent({ userId: 'lizzy', displayName: 'Lizzy' }),
      ]),
    ).toBe('Brett, Lizzy');
    expect(
      formatOpponentNames([
        opponent({ userId: 'sam', displayName: 'Sam' }),
        opponent({ userId: 'alex', displayName: 'Alex' }),
        opponent({ userId: 'rio', displayName: 'Rio' }),
        opponent({ userId: 'kai', displayName: 'Kai' }),
      ]),
    ).toBe('Sam, Alex +2');
    expect(formatOpponentNames([opponent({ userId: 'jesse', displayName: '  ', username: 'jesse_gold' })])).toBe(
      'jesse_gold',
    );
  });
});

describe('pending rows', () => {
  it('puts a pending Most reps row under Your turn, with the pill and only time left in the status line', () => {
    const pending = row({});
    expect(actionRows([pending]).map((r) => r.challengeId)).toEqual(['c1']);
    expect(waitingRows([pending])).toEqual([]);
    expect(formatStatusLine(pending)).toBe('27 days left');
    expect(formatStatusLine(pending)).not.toContain('You lead');
    expect(showNotAcceptedPill(pending)).toBe(true);
  });

  it('keeps a pending Best set under Waiting after the viewer has already gone', () => {
    const waiting = row({
      challengeId: 'best',
      kind: 'best_set',
      title: 'Best set',
      canDoPushUps: false,
      isMyTurn: false,
      needsAction: false,
      ctaType: 'none',
      ctaLabel: null,
      sortRank: 2,
      myValidReps: 1,
      timeLeftS: 20 * 3600,
      timeLeftAmount: 20,
      timeLeftUnit: 'hour',
    });
    expect(actionRows([waiting])).toEqual([]);
    expect(waitingRows([waiting]).map((r) => r.challengeId)).toEqual(['best']);
    expect(todayVisibleRows([waiting])).toEqual([]);
    expect(showNotAcceptedPill(waiting)).toBe(true);
    expect(formatStatusLine(waiting)).toBe('20 hours left');
  });

  it("caps Today's list at three actionable rows and hides Waiting", () => {
    const invite = row({
      challengeId: 'invite',
      isMyTurn: true,
      needsAction: true,
      needsResponse: true,
      statusKey: 'invited_you',
      sortRank: 0,
      pendingAcceptance: false,
      ctaType: 'accept_decline',
    });
    const action = row({
      challengeId: 'play',
      isMyTurn: true,
      needsAction: true,
      statusKey: 'you_lead',
      statusLabel: 'You lead',
      sortRank: 1,
      pendingAcceptance: false,
      timeLeftAmount: 2,
      timeLeftUnit: 'hour',
    });
    const extra = row({
      challengeId: 'extra',
      isMyTurn: true,
      needsAction: true,
      statusKey: 'start',
      sortRank: 1,
      pendingAcceptance: false,
    });
    const pendingMostReps = row({ challengeId: 'pending' });
    const pendingBestSet = row({
      challengeId: 'best',
      kind: 'best_set',
      title: 'Best set',
      canDoPushUps: false,
      isMyTurn: false,
      needsAction: false,
      ctaType: 'none',
      ctaLabel: null,
      sortRank: 2,
    });
    const waitingOn = row({
      challengeId: 'wait',
      statusKey: 'waiting_on',
      statusLabel: 'Waiting on Jesse',
      pendingAcceptance: false,
      sortRank: 3,
      isMyTurn: false,
      needsAction: false,
    });
    const rows = [invite, action, extra, pendingMostReps, pendingBestSet, waitingOn];
    expect(todayActionRows(rows, 3).rows.map((r) => r.challengeId)).toEqual(['invite', 'play', 'extra']);
    expect(todayActionRows(rows, 3).seeAll).toBe(true);
    expect(todayVisibleRows(rows).map((r) => r.challengeId)).toEqual(['invite', 'play', 'extra', 'pending']);
    expect(todayVisibleRows(rows).some((r) => r.challengeId === 'best' || r.challengeId === 'wait')).toBe(false);
  });

  it('preserves RPC order in friend rows and does not call a pending row Your turn', () => {
    const pending = row({
      challengeId: 'pending',
      people: [
        { userId: 'me', username: 'me', displayName: 'Me', status: 'accepted', isMe: true },
        { userId: 'jesse', username: 'jesse', displayName: 'Jesse', status: 'invited', isMe: false },
      ],
    });
    const play = row({
      challengeId: 'play',
      title: 'Most reps · 1 day',
      isMyTurn: true,
      statusKey: 'you_lead',
      statusLabel: 'You lead',
      pendingAcceptance: false,
      sortRank: 1,
      people: [
        { userId: 'me', username: 'me', displayName: 'Me', status: 'accepted', isMe: true },
        { userId: 'jesse', username: 'jesse', displayName: 'Jesse', status: 'accepted', isMe: false },
      ],
      opponents: [opponent({ userId: 'jesse', displayName: 'Jesse', status: 'accepted' })],
    });
    const group = row({
      challengeId: 'group',
      title: 'Most reps · 7 days',
      isMyTurn: true,
      statusKey: 'you_lead',
      statusLabel: 'You lead',
      pendingAcceptance: false,
      sortRank: 1,
      people: [
        { userId: 'me', username: 'me', displayName: 'Me', status: 'accepted', isMe: true },
        { userId: 'jesse', username: 'jesse', displayName: 'Jesse', status: 'accepted', isMe: false },
        { userId: 'lizzy', username: 'lizzy', displayName: 'Lizzy', status: 'accepted', isMe: false },
      ],
      opponents: [
        opponent({ userId: 'jesse', displayName: 'Jesse', status: 'accepted' }),
        opponent({ userId: 'lizzy', displayName: 'Lizzy', status: 'accepted' }),
      ],
    });
    const open = [play, pending, group];
    expect(friendChallengeRows('jesse', null, Date.parse('2026-11-30T21:18:00Z'), 'America/New_York', open)).toEqual([
      { challengeId: 'play', title: 'Most reps · 1 day', status: 'Your turn', section: 'open', pendingAcceptance: false, opponentLine: null },
      { challengeId: 'pending', title: 'Most reps · 30 days', status: '27 days left', section: 'open', pendingAcceptance: true, opponentLine: null },
      { challengeId: 'group', title: 'Most reps · 7 days', status: 'Your turn', section: 'open', pendingAcceptance: false, opponentLine: 'Lizzy' },
    ]);
  });
});

describe('set bar', () => {
  it('keeps Challenge · 0:42 as the counting title', () => {
    expect(countingTitle({ setNumber: 2, elapsedMs: 42_000, isBattle: true, battleClock: '0:42' })).toBe(
      'Challenge · 0:42',
    );
  });
});
