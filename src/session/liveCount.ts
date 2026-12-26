import { countOf, judgeRecord, type Rep, type RepQuality, type RepVerdict, type TracePoint } from '../core';

export const RECORD_VERSION = 2;

export interface LiveCount {
  count: number;
  latest: RepVerdict | null;
  /** The pill under the counter: the grade of a rep that counted, or Shallow; null keeps the last one. */
  shown: RepQuality | null;
}

/**
 * The live count after a rep completes: the set so far, judged the way the server will judge it
 * (judgeSet), except the after-the-end check, which needs the end. Pure.
 */
export function liveCount(set: {
  startedAt: number;
  reps: readonly Rep[];
  calibratedTop: number | null;
  calibratedElbowAngle?: number | null;
  trace: readonly TracePoint[];
  challenge: boolean;
}): LiveCount {
  const verdicts = judgeRecord(
    {
      startedAt: set.startedAt,
      endedAt: null,
      reps: set.reps,
      calibratedTopDistance: set.calibratedTop,
      calibratedTopSpan: set.calibratedTop,
      calibratedElbowAngle: set.calibratedElbowAngle ?? null,
      tracker: 'upper_body_pose',
      version: RECORD_VERSION,
      trace: set.trace,
    },
    { challenge: set.challenge },
  );
  const last = set.reps[set.reps.length - 1];
  const latest = last ? (verdicts.find((v) => v.index === last.index) ?? null) : null;
  const shown = latest && (latest.counts || latest.quality === 'shallow') ? latest.quality : null;
  return { count: countOf(verdicts), latest, shown };
}
