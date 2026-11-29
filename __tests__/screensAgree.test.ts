import counting from '../supabase/tests/fixtures/counting.json';
import { Rep, summarize, type TracePoint } from '../src/core';
import { buildToday, localDate, mergeWorkouts, setCount, workoutFromRecord } from '../src/progress';
import { groupByDay, rangeChart } from '../src/progress/allSets';
import { phoneCount } from '../src/progress/counted';
import { setDetails } from '../src/progress/summaryModel';
import { liveCount } from '../src/session/liveCount';
import type { SessionRecord } from '../src/storage/history';

// RFC 0002 phase 2: one day of sets shows the same count in the live counter, the set summary,
// Recent, All Sets, Lifetime and Today, and it is the count the database gives (fixtures).

const zone = 'America/New_York';
const real = counting.cases.filter((c) => !c.challenge && c.name.includes('staging copy'));

function recordOf(c: (typeof counting.cases)[number], i: number): SessionRecord {
  const startedAt = Date.parse('2026-11-25T09:00:00-05:00') + i * 3_600_000;
  const shift = startedAt - c.set.startedAt;
  const t = (v: number | null) => (v === null ? null : v + shift);
  const reps = c.set.reps.map((r) => ({ ...r, timestamp: r.timestamp + shift, startedAt: t(r.startedAt), bottomAt: t(r.bottomAt) })) as unknown as Rep[];
  return {
    id: `day-${i}`,
    startedAt,
    endedAt: c.set.endedAt + shift,
    reps,
    summary: summarize(reps, startedAt, c.set.endedAt + shift),
    calibratedTopDistance: c.set.calibratedTopDistance,
    depthTracking: true,
    version: 2,
    trace: c.set.trace as TracePoint[],
    timeZone: zone,
  };
}

/** The live counter at the end of the set: the set judged after each rep, with the trace so far. */
function liveAtEnd(r: SessionRecord): number {
  let count = 0;
  r.reps.forEach((rep, k) => {
    const upTo = rep.timestamp - r.startedAt;
    count = liveCount({
      startedAt: r.startedAt,
      reps: r.reps.slice(0, k + 1),
      calibratedTop: r.calibratedTopDistance,
      trace: (r.trace ?? []).filter(([ms]) => ms <= upTo),
      challenge: false,
    }).count;
  });
  return count;
}

describe('every screen shows the same count for a set', () => {
  const day = real.map(recordOf);
  const expected = real.map((c) => c.expected.filter((v) => v.counts).length);
  const now = Date.parse('2026-11-25T20:00:00-05:00');

  it('live count, set summary, set details and Recent match the database, per set', () => {
    expect(expected).toEqual([18, 10]);
    day.forEach((r, i) => {
      expect(liveAtEnd(r)).toBe(expected[i]);
      expect(phoneCount(r)).toBe(expected[i]);
      expect(setDetails(r, null, now, zone).reps).toBe(expected[i]);
      expect(setCount(r, null)).toBe(expected[i]);
      expect(workoutFromRecord(r).countedReps).toBe(expected[i]);
    });
  });

  it('All Sets, Lifetime and Today add up to the same day total', () => {
    const total = expected.reduce((a, b) => a + b, 0);
    const workouts = day.map(workoutFromRecord);
    expect(groupByDay(day, now, zone)[0].total).toBe(total);
    expect(rangeChart(day, 'week', now, zone).total).toBe(total);
    expect(workouts.reduce((n, w) => n + w.countedReps, 0)).toBe(total);
    expect(buildToday({ workouts, enrollments: [], today: localDate(now, zone), timeZone: zone }).reps).toBe(total);
  });

  it('a set the server has shows the server number everywhere it is listed', () => {
    const server = [{ clientSetId: 'day-1', startedAt: day[1].startedAt, timeZone: zone, countedReps: 9, receivedAt: day[1].endedAt }];
    const counts = new Map([['day-1', 9]]);
    const merged = mergeWorkouts(server, day.map(workoutFromRecord)).workouts;
    expect(merged.reduce((n, w) => n + w.countedReps, 0)).toBe(18 + 9);
    expect(groupByDay(day, now, zone, counts)[0].total).toBe(18 + 9);
    expect(setCount(day[1], counts)).toBe(9);
    expect(setDetails(day[1], 9, now, zone)).toMatchObject({ reps: 9, afterUpload: "1 rep didn't count after upload." });
  });

  it('Shallow reps no longer add to the count (the old live count showed every detected rep)', () => {
    expect(day[1].reps).toHaveLength(17);
    expect(liveAtEnd(day[1])).toBe(10);
  });
});
