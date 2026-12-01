import { battleClockText, battleEndReason, sessionClockTick, type BattleRules } from '../src/battles/battleClock';
import { idleWarning, lastCountedAtAfterRep, singleFlight, type IdleRule } from '../src/session/idleEnd';

const idle: IdleRule = { warnAfterS: 3, countdownS: 5 };
const go = 1_000_000;
const timed: BattleRules = { format: 'timed', durationS: 60, capS: 600 };
const maxReps: BattleRules = { format: 'max_reps', durationS: null, capS: 600 };

describe('idle warning', () => {
  it('does not start before the first counted rep, even long after Go', () => {
    expect(idleWarning({ rule: idle, now: go + 30_000, lastCountedAt: null })).toEqual({ phase: 'off' });
    expect(sessionClockTick({ now: go + 30_000, goAt: go, lastCountedAt: null, idle }).autoEnd).toBeNull();
    expect(sessionClockTick({ now: go + 30_000, goAt: go, lastCountedAt: null, idle, battle: maxReps }).autoEnd).toBeNull();
  });

  it('stays quiet for 3 seconds after a counted rep', () => {
    const last = go + 10_000;
    expect(idleWarning({ rule: idle, now: last + 2_999, lastCountedAt: last })).toEqual({ phase: 'off' });
    expect(sessionClockTick({ now: last + 2_999, goAt: go, lastCountedAt: last, idle }).autoEnd).toBeNull();
    expect(sessionClockTick({ now: last + 2_999, goAt: go, lastCountedAt: last, idle }).idleCountdown).toBeNull();
  });

  it('warns from 5 to 1 starting at 3 seconds, and ends at 8 seconds', () => {
    const last = go + 10_000;
    expect(idleWarning({ rule: idle, now: last + 3_000, lastCountedAt: last })).toEqual({ phase: 'countdown', value: 5 });
    expect(idleWarning({ rule: idle, now: last + 3_999, lastCountedAt: last })).toEqual({ phase: 'countdown', value: 5 });
    expect(idleWarning({ rule: idle, now: last + 4_000, lastCountedAt: last })).toEqual({ phase: 'countdown', value: 4 });
    expect(idleWarning({ rule: idle, now: last + 7_000, lastCountedAt: last })).toEqual({ phase: 'countdown', value: 1 });
    expect(idleWarning({ rule: idle, now: last + 7_999, lastCountedAt: last })).toEqual({ phase: 'countdown', value: 1 });
    expect(idleWarning({ rule: idle, now: last + 8_000, lastCountedAt: last })).toEqual({ phase: 'end' });

    const at5 = sessionClockTick({ now: last + 3_000, goAt: go, lastCountedAt: last, idle });
    expect(at5.autoEnd).toBeNull();
    expect(at5.idleCountdown).toBe(5);
    expect(sessionClockTick({ now: last + 8_000, goAt: go, lastCountedAt: last, idle }).autoEnd).toBe('idle');
    expect(sessionClockTick({ now: last + 8_000, goAt: go, lastCountedAt: last, idle }).idleCountdown).toBeNull();
  });

  it('a counted rep cancels the warning and restarts the quiet period', () => {
    const first = go + 10_000;
    expect(idleWarning({ rule: idle, now: first + 5_000, lastCountedAt: first }).phase).toBe('countdown');
    const afterCount = lastCountedAtAfterRep({ prevCount: 17, nextCount: 18, now: first + 5_000, lastCountedAt: first });
    expect(afterCount).toBe(first + 5_000);
    expect(idleWarning({ rule: idle, now: first + 5_000, lastCountedAt: afterCount })).toEqual({ phase: 'off' });
    expect(idleWarning({ rule: idle, now: first + 7_999, lastCountedAt: afterCount })).toEqual({ phase: 'off' });
    expect(sessionClockTick({ now: first + 13_000, goAt: go, lastCountedAt: afterCount, idle }).autoEnd).toBe('idle');
  });

  it('a shallow detected rep does not start or reset the clock', () => {
    expect(lastCountedAtAfterRep({ prevCount: 0, nextCount: 0, now: go + 2_000, lastCountedAt: null })).toBeNull();
    const last = go + 10_000;
    expect(lastCountedAtAfterRep({ prevCount: 17, nextCount: 17, now: last + 5_000, lastCountedAt: last })).toBe(last);
    expect(sessionClockTick({ now: last + 8_000, goAt: go, lastCountedAt: last, idle }).autoEnd).toBe('idle');
  });
});

describe('max-reps and timed clocks', () => {
  it('uses the same 3-plus-5 idle rule for max-reps and still ends at the cap', () => {
    const last = go + 10_000;
    expect(battleEndReason(maxReps, last + 7_999, go, last, idle)).toBeNull();
    expect(battleEndReason(maxReps, last + 8_000, go, last, idle)).toBe('idle');
    expect(sessionClockTick({ now: last + 3_000, goAt: go, lastCountedAt: last, idle, battle: maxReps }).idleCountdown).toBe(5);
    expect(battleClockText(maxReps, last + 12_000, go)).toBe('');
    expect(battleEndReason(maxReps, go + 600_000, go, go + 599_000, idle)).toBe('cap');
    expect(battleEndReason(maxReps, go + 30_000, go, null, idle)).toBeNull();
  });

  it('ends timed attempts only at the duration and never shows the idle countdown', () => {
    expect(battleEndReason(timed, go + 59_999, go, null, idle)).toBeNull();
    expect(battleEndReason(timed, go + 60_000, go, null, idle)).toBe('time_up');
    expect(battleClockText(timed, go + 500, go)).toBe('1:00');
    expect(battleClockText(timed, go + 50_500, go)).toBe('0:10');
    const stopped = sessionClockTick({ now: go + 20_000, goAt: go, lastCountedAt: go + 1_000, idle, battle: timed });
    expect(stopped.autoEnd).toBeNull();
    expect(stopped.idleCountdown).toBeNull();
    expect(stopped.battleClock).toBe('0:40');
  });
});

describe('single-flight finish', () => {
  it('does not start a second save while the first is in flight', async () => {
    let starts = 0;
    const slot: { current: Promise<string> | null } = { current: null };
    const start = () => {
      starts += 1;
      return Promise.resolve(`save-${starts}`);
    };
    const first = singleFlight(slot, start);
    const second = singleFlight(slot, start);
    expect(first).toBe(second);
    expect(await first).toBe('save-1');
    expect(starts).toBe(1);
  });
});
