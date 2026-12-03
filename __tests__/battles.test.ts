import {
  battleTitle,
  streakDayCount,
  creatorAttemptCue,
  Friend,
  friendlyError,
  groupFriends,
  inviteShareMessage,
  inviteUrl,
  personName,
  scoreLabel,
  timeLeft,
} from '../src/battles/model';
import { repNumber } from '../src/core';
import { challengeCount } from '../src/progress/counted';
import type { Rep } from '../src/core/types';

const NOW = Date.parse('2026-11-01T12:00:00Z');
const iso = (msFromNow: number) => new Date(NOW + msFromNow).toISOString();
const H = 3600_000;

describe('battle model', () => {
  it('names kinds and streak lengths', () => {
    expect(battleTitle({ kind: 'total', windowUnit: 'week', durationS: null })).toBe('Most reps this week');
    expect(battleTitle({ kind: 'best_set', durationS: 60 })).toBe('Best set · 60 s');
    expect(battleTitle({ kind: 'total', windowUnit: 'custom', durationS: null })).toBe('Most reps');
    expect(battleTitle({ kind: 'streak', durationS: null, startsAt: '2026-11-02T00:00:00Z', endsAt: '2026-11-16T00:00:00Z' })).toBe('Streak · 14 days');
    expect(battleTitle({ kind: 'team', durationS: null, targetReps: 500 })).toBe('Team · 500');
    expect(streakDayCount({ startsAt: '2026-11-02T00:00:00Z', endsAt: '2026-11-09T00:00:00Z' })).toBe(7);
  });

  it('formats time left and scores', () => {
    expect(timeLeft(iso(30_000), NOW)).toBe('under a minute left');
    expect(timeLeft(iso(12 * 60_000), NOW)).toBe('12 m left');
    expect(timeLeft(iso(72 * H), NOW)).toBe('3 days left');
    expect(timeLeft(iso(-1), NOW)).toBe('ended');
    expect(timeLeft(null, NOW)).toBe('');
    expect(scoreLabel({ attemptsUsed: 0, validReps: null, metricValue: null }, 'rep_count')).toBe('-');
    expect(scoreLabel({ attemptsUsed: 1, validReps: 0, metricValue: 0 }, 'rep_count')).toBe('0');
    expect(scoreLabel({ attemptsUsed: 1, validReps: 9, metricValue: 71.6 }, 'form_score')).toBe('72');
  });

  it('builds invite links: custom scheme now, web domain once configured', () => {
    const t = 'a'.repeat(32);
    expect(inviteUrl(t, { scheme: 'pushupcounter', webBaseUrl: null })).toBe(`pushupcounter://invite/${t}`);
    expect(inviteUrl(t, { scheme: 'pushupcounter', webBaseUrl: 'https://pushup.example.app' })).toBe(`https://pushup.example.app/b/${t}`);
    expect(inviteShareMessage({ kind: 'best_set', durationS: 60 }, 'Jack', 'pushupcounter://invite/x')).toMatch(/Jack challenged you: Best set · 60 s.*pushupcounter:\/\/invite\/x/);
    expect(inviteShareMessage({ kind: 'total', windowUnit: 'week', durationS: null }, 'Jack', 'pushupcounter://invite/x')).toMatch(/Most reps this week/);
  });

  it('names people and groups friends', () => {
    expect(personName({ username: 'jack', displayName: ' ' })).toBe('@jack');
    expect(personName({ username: 'jack', displayName: 'Jack R' })).toBe('Jack R');
    expect(personName(null)).toBe('Someone');
    const f = (username: string, relation: Friend['relation']): Friend => ({ userId: username, username, displayName: null, relation });
    const g = groupFriends([f('zed', 'friend'), f('amy', 'friend'), f('bob', 'incoming'), f('cat', 'outgoing'), f('dan', 'blocked')]);
    expect(g.friends.map((x) => x.username)).toEqual(['amy', 'zed']);
    expect(g.incoming.map((x) => x.username)).toEqual(['bob']);
    expect(g.outgoing.map((x) => x.username)).toEqual(['cat']);
    expect(g.blocked.map((x) => x.username)).toEqual(['dan']);
  });

  it('does not celebrate a claimed set until the server has it', () => {
    const base = { attemptsUsed: 0, uploadPending: false, canPlay: true };
    expect(creatorAttemptCue({ ...base, promptAttempt: true })).toEqual({ showClaimed: false, showPrompt: true });
    expect(creatorAttemptCue({ ...base, justPlayed: true })).toEqual({ showClaimed: false, showPrompt: true });
    expect(creatorAttemptCue({ ...base, justPlayed: true, attemptsUsed: 1 })).toEqual({ showClaimed: true, showPrompt: false });
    expect(creatorAttemptCue({ ...base, justPlayed: true, uploadPending: true })).toEqual({ showClaimed: true, showPrompt: false });
    expect(creatorAttemptCue({ ...base, promptAttempt: true, canPlay: false })).toEqual({ showClaimed: false, showPrompt: false });
  });

  it('turns server errors into plain messages', () => {
    expect(friendlyError('a streak face-off needs a goal')).toBe('Set a daily goal first.');
    expect(friendlyError('not friends')).toMatch(/only challenge friends/);
    expect(friendlyError('set is not recent enough to use')).toMatch(/too old/);
    expect(friendlyError('timed battle duration must match the set timer')).toMatch(/same timer/);
    expect(friendlyError('invite expired')).toMatch(/expired/);
    expect(friendlyError('that is you')).toBe("That's you!");
    expect(friendlyError('TypeError: Network request failed')).toMatch(/connection/);
    expect(friendlyError('weird')).toBe('weird');
    expect(friendlyError(undefined)).toBe('Something went wrong.');
    expect(friendlyError('permission denied for function my_challenges')).toBe("Couldn't load this. Try again.");
    expect(friendlyError('JWT expired')).toBe("Couldn't load this. Try again.");
    expect(friendlyError('invalid jwt')).toBe("Couldn't load this. Try again.");
  });
});


describe('counted reps (what the battle will count)', () => {
  const rep = (i: number, quality: Rep['quality'], t: number): Rep => ({
    index: repNumber(i),
    timestamp: t,
    quality,
    bottomDistance: 0.15,
    topDistance: 0.5,
    rangeOfMotion: 0.35,
    depthRatio: 0.8,
    faceLostAtBottom: false,
  });
  const attempt = (reps: Rep[]) => ({ startedAt: 0, endedAt: 62_000, reps, calibratedTopDistance: null });
  it('counts Full and Good reps but never Shallow ones', () => {
    const reps = [rep(1, 'full', 1000), rep(2, 'good', 2000), rep(3, 'shallow', 3000), rep(4, 'full', 4000)];
    expect(challengeCount(attempt(reps), null)).toBe(3);
  });
  it('only counts reps inside a timed battle', () => {
    const reps = [rep(1, 'full', 59_000), rep(2, 'full', 60_000), rep(3, 'full', 61_000)];
    expect(challengeCount(attempt(reps), 60)).toBe(2);
  });
  it('drops a rep the server would refuse (faster than the detector allows)', () => {
    const reps = [rep(1, 'full', 1000), rep(2, 'full', 1200), rep(3, 'full', 3000)];
    expect(challengeCount({ ...attempt(reps), version: 2, calibratedTopDistance: 0.5 }, null)).toBe(2);
  });
});
