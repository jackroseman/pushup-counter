import { clockText, countdownLeft, countdownProgress, countingTitle, framingView, missingJointStatus, nextSetNumber, setElapsedMs, toBeatLine, TOP_POSITION_LINE } from '../src/session/sessionView';
import type { Battle } from '../src/battles/model';
import type { GuideSnapshot } from '../src/core';

const p = (o: Partial<Battle['participants'][number]>) =>
  ({ userId: 'u', username: null, displayName: null, status: 'accepted', isMe: false, attemptsUsed: 0, validReps: null, metricValue: null, avgDepthPct: null, tempoScore: null, rank: null, isWinner: false, ...o }) as Battle['participants'][number];

describe('sessionView', () => {
  it('formats the set clock', () => {
    expect(clockText(0)).toBe('0:00');
    expect(clockText(41_900)).toBe('0:41');
    expect(clockText(72_000)).toBe('1:12');
    expect(clockText(-5)).toBe('0:00');
  });

  it('titles the counting screen', () => {
    expect(countingTitle({ setNumber: 4, elapsedMs: 41_000 })).toBe('Set 4 · 0:41');
    expect(countingTitle({ setNumber: null, elapsedMs: 5_000 })).toBe('0:05');
    expect(countingTitle({ setNumber: 2, elapsedMs: 5_000, isBattle: true, battleClock: '0:55' })).toBe('Challenge · 0:55');
    expect(countingTitle({ setNumber: 2, elapsedMs: 5_000, isBattle: true, battleClock: '' })).toBe('Challenge · 0:05');
  });

  it('starts the set clock at go, not from leftover setup time', () => {
    const goAt = 1_000_000;
    expect(setElapsedMs(null, goAt + 6_000)).toBe(0);
    expect(setElapsedMs(goAt, goAt)).toBe(0);
    expect(countingTitle({ setNumber: 1, elapsedMs: setElapsedMs(goAt, goAt) })).toBe('Set 1 · 0:00');
    expect(countingTitle({ setNumber: 1, elapsedMs: setElapsedMs(goAt, goAt + 6_000) })).toBe('Set 1 · 0:06');
  });

  it("numbers today's sets in the phone's zone", () => {
    const zone = 'America/New_York';
    const now = Date.parse('2026-11-25T15:00:00-05:00');
    const sets = [Date.parse('2026-11-25T07:05:00-05:00'), Date.parse('2026-11-25T09:30:00-05:00'), Date.parse('2026-11-24T23:30:00-05:00')];
    expect(nextSetNumber(sets, now, zone)).toBe(3);
    expect(nextSetNumber([], now, zone)).toBe(1);
  });

  it('says how many reps beat the best other player', () => {
    const battle = {
      participants: [
        p({ isMe: true, validReps: 60 }),
        p({ displayName: 'Brett', validReps: 47 }),
        p({ username: 'jack', validReps: 30 }),
        p({ displayName: 'Nobody', validReps: null }),
      ],
    };
    expect(toBeatLine(battle, 17)).toBe('31 to beat Brett');
    expect(toBeatLine(battle, 47)).toBe('1 to beat Brett');
    expect(toBeatLine(battle, 48)).toBeNull();
    expect(toBeatLine({ participants: [p({ isMe: true, validReps: 10 }), p({ username: 'jack', validReps: 0 })] }, 3)).toBeNull();
    expect(toBeatLine(undefined, 3)).toBeNull();
  });

  it('fills the 3-2-1 ring by seconds left', () => {
    expect(countdownProgress(3, 3)).toBe(1);
    expect(countdownProgress(2, 3)).toBeCloseTo(2 / 3);
    expect(countdownProgress(null, 3)).toBe(0);
  });

  it('keeps Ready on a wall clock for the full three seconds', () => {
    const start = 1_000_000;
    expect(countdownLeft(start, start, 3)).toBe(3);
    expect(countdownLeft(start, start + 999, 3)).toBe(3);
    expect(countdownLeft(start, start + 1000, 3)).toBe(2);
    expect(countdownLeft(start, start + 2000, 3)).toBe(1);
    expect(countdownLeft(start, start + 2999, 3)).toBe(1);
    expect(countdownLeft(start, start + 3000, 3)).toBe(0);
  });

  it('shows the plain line when the pose is right and the hint otherwise', () => {
    expect(framingView(null)).toEqual({ shoulders: false, wrists: false, ready: false, progress: 0, line: TOP_POSITION_LINE });
    const guide = (ok: boolean, wrists: 'ok' | 'bad', message: string, progress = 0.5) =>
      ({ pose: { ok, shoulders: 'ok', wrists }, progress, message, holding: ok, lastReset: null, result: null }) as unknown as GuideSnapshot;
    expect(framingView(guide(true, 'ok', 'Hold still'))).toEqual({ shoulders: true, wrists: true, ready: true, progress: 0.5, line: TOP_POSITION_LINE });
    expect(framingView(guide(false, 'bad', "Can't see your wrists. Step back so your arms are in view.", 0))).toMatchObject({
      wrists: false,
      ready: false,
      line: "Can't see your wrists. Step back so your arms are in view.",
    });
  });

  it('names missing joints for the live chart', () => {
    expect(missingJointStatus('wrists')).toBe("Can't see your wrists");
    expect(missingJointStatus('shoulders')).toBe("Can't see your shoulders");
  });
});
