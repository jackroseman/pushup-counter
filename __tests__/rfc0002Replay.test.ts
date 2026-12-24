import bottoms from './fixtures/rfc0002-rep-bottoms.json';
import traces from './fixtures/rfc0002-traces.json';
import { FACE_V4_CONFIG, Rep, RepQuality, depthRatio, qualityForRatio } from '../src/core';
import { FaceRepDetector } from './helpers/faceRepDetector';

// RFC 0002: scoring on the face anchor (shared 7.0 in bottom, Full 0.90 / Good 0.70 / count 0.40 /
// top zone 0.25) and counting through tracking gaps, checked against stored staging data.

type Mix = Record<RepQuality, number>;
const PREVIOUS = { floorDistance: 0.08, fullRatio: 0.7, goodRatio: 0.45 };

function mix(sets: { top: number; bottoms: number[] }[], cfg: { floorDistance: number; fullRatio: number; goodRatio: number }): Mix {
  const m: Mix = { full: 0, good: 0, shallow: 0 };
  for (const s of sets) for (const b of s.bottoms) m[qualityForRatio(depthRatio(s.top, b, cfg.floorDistance), cfg)] += 1;
  return m;
}

describe('RFC 0002 scoring on recorded rep bottoms', () => {
  it('uses the shared anchor bottom and the new thresholds', () => {
    expect(FACE_V4_CONFIG).toMatchObject({ floorDistance: 0.178, fullRatio: 0.9, goodRatio: 0.7, minCountRatio: 0.4, topZoneRatio: 0.25 });
  });

  it('grades the 845 staging reps 406 Full / 375 Good / 64 Shallow (previously 360 / 453 / 32)', () => {
    expect(bottoms.staging.reduce((n, s) => n + s.bottoms.length, 0)).toBe(845);
    expect(mix(bottoms.staging, PREVIOUS)).toEqual({ full: 360, good: 453, shallow: 32 });
    expect(mix(bottoms.staging, FACE_V4_CONFIG)).toEqual({ full: 406, good: 375, shallow: 64 });
  });

  it('matches the per-tester mix in the RFC', () => {
    const by = (t: string) => mix(bottoms.staging.filter((s) => s.tester === t), FACE_V4_CONFIG);
    expect(by('T1')).toEqual({ full: 34, good: 101, shallow: 15 });
    expect(by('T2')).toEqual({ full: 8, good: 2, shallow: 0 });
    expect(by('T3')).toEqual({ full: 75, good: 98, shallow: 29 });
    expect(by('T4')).toEqual({ full: 67, good: 33, shallow: 1 });
    expect(by('T5')).toEqual({ full: 1, good: 13, shallow: 18 });
    expect(by('T6')).toEqual({ full: 221, good: 128, shallow: 1 });
  });

  it('keeps the production case studies: 11-rep set 5 Full / 6 Good, 25-rep set 15 Full / 10 Good', () => {
    const study = (name: string) => mix(bottoms.caseStudies.filter((s) => s.name === name), FACE_V4_CONFIG);
    expect(study('T7-11rep')).toEqual({ full: 5, good: 6, shallow: 0 });
    expect(study('T8-25rep')).toEqual({ full: 15, good: 10, shallow: 0 });
    expect(study('T8-5rep')).toEqual({ full: 3, good: 1, shallow: 1 });
  });
});

/**
 * Replays a stored 10 Hz trace as the native module streams it: one untracked sample at the
 * start of a gap, then nothing until the face is back. An approximation of the live ~30 Hz stream.
 */
function replay(set: { top: number; t: number[]; d: (number | null)[] }): Rep[] {
  const det = new FaceRepDetector({}, { topDistance: set.top });
  let prev: { t: number; d: number | null } | null = null;
  set.t.forEach((t, i) => {
    const d = set.d[i];
    if (prev && t - prev.t > 100 && prev.d !== null) det.onFaceDistance(null, false, prev.t + 100);
    det.onFaceDistance(d, d !== null, t);
    prev = { t, d };
  });
  return [...det.reps];
}

const traceSet = (name: string) => {
  const s = traces.sets.find((x) => x.name === name);
  if (!s) throw new Error(`missing fixture ${name}`);
  return s;
};
const completedWithin = (reps: Rep[], fromMs: number, toMs: number) => reps.filter((r) => r.timestamp >= fromMs && r.timestamp <= toMs);
const hasGap = (set: { t: number[]; d: (number | null)[] }, from: number, to: number) =>
  set.t.some((t, i) => t >= from && t <= to && (set.d[i] === null || (i > 0 && t - set.t[i - 1] > 100)));

describe('RFC 0002 replay of stored traces', () => {
  it("counts the #82 reporter's early-loss dips (13.6 s, 3.9 s, 12.0 s)", () => {
    // Each dip: face lost about a third of the way down, back at the top 0.7-2.0 s later.
    expect(completedWithin(replay(traceSet('T5-a')), 13600, 15000)).toHaveLength(1);
    expect(completedWithin(replay(traceSet('T5-b')), 3900, 5000)).toHaveLength(1);
    expect(completedWithin(replay(traceSet('T5-c')), 12000, 14500)).toHaveLength(1);
  });

  it('marks a rep counted through a gap as inferred and Good, and only on a dip with a gap', () => {
    const [rep] = completedWithin(replay(traceSet('T5-a')), 13600, 15000);
    expect(rep.depthInferred).toBe(true);
    expect(rep.quality).toBe('good');
    for (const name of ['T5-a', 'T5-b', 'T5-c']) {
      const set = traceSet(name);
      for (const r of replay(set).filter((x) => x.depthInferred)) expect(hasGap(set, r.startedAt!, r.timestamp)).toBe(true);
    }
  });

  it('control sets count exactly what they counted live', () => {
    for (const name of ['T2-a', 'T4-a', 'T6-a']) {
      const set = traceSet(name);
      const reps = replay(set);
      expect(reps).toHaveLength(set.recordedReps);
      expect(reps.some((r) => r.depthInferred)).toBe(false);
    }
  });
});
