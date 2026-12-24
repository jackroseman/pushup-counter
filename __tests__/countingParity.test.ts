import counting from '../supabase/tests/fixtures/counting.json';
import poseCounting from '../supabase/tests/fixtures/pose-counting.json';
import { DEFAULT_CONFIG, DETECTOR_ALGORITHM_VERSION, Rep, judgeRecord, storedSet, traceResolution, type TracePoint } from '../src/core';
import bundled from '../src/core/detectorConfig.json';
import { challengeCount } from '../src/progress/counted';

// RFC 0002 phase 2: the phone's copy of the counted-rep rule (judgeSet) gives the same grade,
// reason and counted flag as the database (rep_metrics) for every fixture rep. supabase/tests
// runs the same file through submit_set, so a change to one copy alone fails CI.

type Case = {
  name: string;
  challenge: boolean;
  durationS?: number;
  challengeCounted?: number;
  expected: { index: number; quality: string | null; reason: string | null; counts: boolean }[];
  set: {
    startedAt: number;
    endedAt: number;
    version: number;
    calibratedTopDistance?: number | null;
    calibratedTopSpan?: number | null;
    calibratedElbowAngle?: number | null;
    tracker?: string;
    reps: unknown[];
    trace: TracePoint[];
    traceResolutionMs?: number;
  };
};
const allCases = [...(counting.cases as unknown as Case[]), ...(poseCounting.cases as unknown as Case[])];

const recordOf = (c: Case) => ({
  startedAt: c.set.startedAt,
  endedAt: c.set.endedAt,
  version: c.set.version,
  calibratedTopDistance: (c.set as { calibratedTopDistance?: number | null }).calibratedTopDistance ?? null,
  calibratedTopSpan: (c.set as { calibratedTopSpan?: number | null }).calibratedTopSpan ?? null,
  calibratedElbowAngle: (c.set as { calibratedElbowAngle?: number | null }).calibratedElbowAngle ?? null,
  tracker: ((c.set as { tracker?: string }).tracker === 'upper_body_pose' ? 'upper_body_pose' : 'face_distance') as
    | 'face_distance'
    | 'upper_body_pose',
  reps: c.set.reps as unknown as Rep[],
  trace: c.set.trace as TracePoint[],
});

describe('counting parity fixtures (phone = database)', () => {
  it.each(allCases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const verdicts = judgeRecord(recordOf(c), { challenge: c.challenge });
    expect(verdicts.map(({ index, quality, reason, counts }) => ({ index, quality, reason, counts }))).toEqual(c.expected);
    if (c.challenge) expect(challengeCount(recordOf(c), c.durationS ?? null)).toBe(c.challengeCounted);
  });

  it('uploads the trace resolution the database stores', () => {
    for (const c of allCases) {
      const trace = c.set.trace as TracePoint[];
      if (trace.length) expect(traceResolution(trace)).toBe((c.set as { traceResolutionMs?: number }).traceResolutionMs);
    }
  });

  it('covers every reason the phone can check, Shallow, a gap rep, a timed challenge and a version 1 set', () => {
    const all = allCases.flatMap((c) => c.expected);
    const reasons = new Set(all.map((v) => v.reason));
    for (const r of ['faster_than_detector_allows', 'rep_too_short', 'after_set_end', 'bottom_above_top', 'below_count_threshold', 'inferred_without_gap', 'not_in_trace', 'head_bob', 'missing_pose_at_bottom', 'elbows_disagree'])
      expect(reasons).toContain(r);
    expect(all.some((v) => v.quality === 'shallow' && v.reason === null)).toBe(true);
    expect((counting.cases as unknown as Case[]).some((c) => c.set.reps.some((r) => (r as { depthInferred?: boolean }).depthInferred) && c.expected.some((v) => v.counts))).toBe(true);
    expect((counting.cases as unknown as Case[]).some((c) => c.challenge && c.durationS)).toBe(true);
    expect((counting.cases as unknown as Case[]).some((c) => c.set.version === 1)).toBe(true);
    expect(allCases.some((c) => c.set.tracker === 'upper_body_pose')).toBe(true);
  });
});

describe('the counted-rep rule (decisions)', () => {
  const rule = (counting.cases as Case[]).find((c) => c.name.startsWith('One rep per rule'))!;
  const byIndex = (i: number) => judgeRecord(recordOf(rule))[i - 1];

  it('never counts a rep with no descent (#99): bottom above the top, or no bottom at all', () => {
    expect(byIndex(2)).toMatchObject({ counts: false, reason: 'bottom_above_top' });
    expect(byIndex(3)).toMatchObject({ counts: false, quality: null });
  });

  it('counts a gap rep as Good only when the trace shows the gap (Q1)', () => {
    expect(byIndex(7)).toMatchObject({ quality: 'good', counts: true });
    expect(byIndex(8)).toMatchObject({ quality: 'good', counts: false, reason: 'inferred_without_gap' });
  });

  it('does not count Shallow; counts Good and Full', () => {
    expect(byIndex(6)).toMatchObject({ quality: 'shallow', reason: null, counts: false });
    expect(byIndex(10)).toMatchObject({ quality: 'good', counts: true });
    expect(byIndex(1)).toMatchObject({ quality: 'full', counts: true });
  });

  it('skips the after-the-end check while the set is still running', () => {
    const live = judgeRecord({ ...recordOf(rule), endedAt: null });
    expect(live[11]).toMatchObject({ quality: 'full', reason: null, counts: true });
  });

  it('scores older saved sets with the current rule, not the grade saved with them', () => {
    const r = recordOf(rule);
    const relabeled = { ...r, reps: r.reps.map((rep) => ({ ...rep, quality: 'full' as const })) };
    expect(judgeRecord(relabeled)).toEqual(judgeRecord(r));
  });

  it('stores distances as float4 like the database', () => {
    const s = storedSet({ ...recordOf(rule), reps: [{ ...(rule.set.reps[0] as Rep), bottomDistance: 0.1 }] });
    expect(s.reps[0].bottomDistance).toBe(Math.fround(0.1));
  });

  it('a counted verdict always has a good or full grade and no reason', () => {
    for (const v of judgeRecord(recordOf(rule), { challenge: true })) {
      if (v.counts) {
        expect(v.reason).toBeNull();
        expect(v.quality === 'full' || v.quality === 'good').toBe(true);
      }
    }
  });
});

describe('bundled counting settings', () => {
  it('are the detector config the app uploads (CI checks them against the newest detector_configs row)', () => {
    expect(DETECTOR_ALGORITHM_VERSION).toBe(bundled.algorithmVersion);
    const { algorithmVersion: _v, ...rest } = bundled;
    expect(DEFAULT_CONFIG).toEqual(rest);
    expect(DEFAULT_CONFIG).not.toHaveProperty('proximityImpliesFull');
    expect(DEFAULT_CONFIG).not.toHaveProperty('minNearDurationMs');
  });
});
