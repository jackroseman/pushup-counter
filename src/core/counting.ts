import {
  DEFAULT_CONFIG,
  DetectorConfig,
  DetectorGrade,
  CountedQuality,
  FACE_V4_CONFIG,
  parseRepNumber,
  Rep,
  RepNumber,
  RepQuality,
  SetTracker,
} from './types';
import type { TracePoint } from './trace';

/**
 * Which reps count, decided on the phone the same way the database decides it (rep_metrics).
 * Counting is the one piece of business logic duplicated in the app (RFC 0002, Q6): the live count,
 * the set summary and every list of sets use judgeSet, and shared fixtures run the same cases
 * through this file (Jest) and the database (supabase/tests), so the two cannot drift.
 *
 * A rep counts when its quality is Good or Full and no plausibility check fails. The checks run in
 * the database's order and the first one that fails is the reason.
 */

/** rep_metrics.implausible_reason values the phone can see (excluded_by_review is server-only). */
export type NotCountedReason =
  | 'faster_than_detector_allows'
  | 'rep_too_short'
  | 'after_set_end'
  | 'bottom_above_top'
  | 'below_count_threshold'
  | 'inferred_without_gap'
  | 'not_in_trace'
  | 'head_bob'
  | 'missing_pose_at_bottom'
  | 'elbows_disagree';

export type CountingConfig = Pick<
  DetectorConfig,
  'floorDistance' | 'fullRatio' | 'goodRatio' | 'minCountRatio' | 'minRepIntervalMs' | 'minElbowFlexDeg'
>;

export interface StoredRep {
  index: number;
  completedMs: number;
  startedMs: number | null;
  bottomMs: number | null;
  bottomDistance: number | null;
  faceLostAtBottom: boolean;
  depthInferred: boolean;
  /** Only on sets saved before depth counting (version 1): the grade the app gave then. */
  legacyQuality: RepQuality | null;
  bottomDepthRatio: number | null;
  minElbowAngle: number | null;
  headBob: boolean;
  poseLostAtBottom: boolean;
}

export interface StoredSet {
  reps: StoredRep[];
  calibratedTop: number | null;
  durationMs: number | null;
  trace: { resolutionMs: number; points: TracePoint[] } | null;
  challenge: boolean;
  config: CountingConfig | null;
  tracker: SetTracker;
  calibratedElbowAngle: number | null;
}

export type RepVerdict =
  | {
      index: RepNumber;
      quality: CountedQuality;
      depthRatio: number | null;
      reason: null;
      completedMs: number;
      counts: true;
    }
  | {
      index: RepNumber;
      quality: DetectorGrade | null;
      depthRatio: number | null;
      reason: NotCountedReason | null;
      completedMs: number;
      counts: false;
    };

export interface RecordedSet {
  startedAt: number;
  endedAt?: number | null;
  reps: readonly Rep[];
  calibratedTopDistance: number | null;
  calibratedTopSpan?: number | null;
  calibratedElbowAngle?: number | null;
  tracker?: SetTracker;
  version?: number;
  trace?: readonly TracePoint[];
}

const MAX_TRACE_POINTS = 3001;
const f32 = Math.fround;
const dist = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 2 ? v : null);
const ratio01 = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1.5 ? v : null);
const time = (v: unknown, min: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= min ? v : null);

export interface UploadRep {
  index: number;
  timestamp: number;
  startedAt: number | null;
  bottomAt: number | null;
  bottomDistance: number | null;
  topDistance: number | null;
  faceLostAtBottom: boolean;
  depthInferred: boolean;
  quality: RepQuality;
  bottomDepthRatio: number | null;
  minElbowAngle: number | null;
  headBob: boolean;
  poseLostAtBottom: boolean;
}

export function uploadReps(r: Pick<RecordedSet, 'startedAt' | 'reps' | 'tracker'>): UploadRep[] {
  const pose = r.tracker === 'upper_body_pose';
  return r.reps
    .filter((rep) => Number.isFinite(rep.timestamp) && rep.timestamp >= r.startedAt)
    .map((rep) => {
      let bottom = pose ? ratio01(rep.bottomDepthRatio ?? rep.depthRatio) : dist(rep.bottomDistance);
      const top = pose ? 0 : dist(rep.topDistance);
      if (!pose && bottom !== null && top !== null && bottom > top) bottom = null;
      const completed = rep.timestamp;
      let bottomAt = time(rep.bottomAt, r.startedAt);
      if (bottomAt !== null && bottomAt > completed) bottomAt = null;
      let startedAt = time(rep.startedAt, r.startedAt);
      if (startedAt !== null && startedAt > (bottomAt ?? completed)) startedAt = null;
      return {
        index: rep.index,
        timestamp: completed,
        startedAt,
        bottomAt,
        bottomDistance: pose ? null : bottom,
        topDistance: pose ? null : top,
        faceLostAtBottom: rep.faceLostAtBottom === true,
        depthInferred: rep.depthInferred === true,
        quality: rep.quality,
        bottomDepthRatio: pose ? (typeof bottom === 'number' ? bottom : null) : null,
        minElbowAngle: pose && typeof rep.minElbowAngle === 'number' && Number.isFinite(rep.minElbowAngle) ? rep.minElbowAngle : null,
        headBob: pose && rep.headBob === true,
        poseLostAtBottom: pose && (rep.poseLostAtBottom === true || rep.faceLostAtBottom === true),
      };
    });
}

/** The trace submit_set receives: [ms since start, meters or drop ratio | null], at most 3001 points. */
export function uploadTrace(trace: readonly TracePoint[] | undefined): TracePoint[] {
  return (trace ?? [])
    .filter(([t, d]) => Number.isFinite(t) && t >= 0 && (d === null || Number.isFinite(d)))
    .slice(0, MAX_TRACE_POINTS)
    .map(([t, d]) => [Math.round(t), d] as TracePoint);
}

export function traceResolution(trace: readonly (readonly (number | null)[])[]): number {
  let min = Infinity;
  for (let i = 1; i < trace.length; i++) {
    const d = (trace[i][0] ?? 0) - (trace[i - 1][0] ?? 0);
    if (d > 0 && d < min) min = d;
  }
  return Number.isFinite(min) ? Math.min(10000, Math.max(50, Math.round(min))) : 100;
}

export function uploadTop(top: number | null | undefined): number | null {
  return typeof top === 'number' && top >= 0.15 && top <= 1.2 ? top : null;
}

export function uploadTopSpan(span: number | null | undefined): number | null {
  return typeof span === 'number' && span >= 0.05 && span <= 0.95 ? span : null;
}

/**
 * A saved (or running) set as the database will store it. Pass endedAt null while counting live:
 * the after-the-end check is skipped. Sets saved by the current app are scored with the bundled
 * config (the one uploaded with them); version 1 sets keep the grade they were given.
 */
export function storedSet(r: RecordedSet, opts: { challenge?: boolean; config?: CountingConfig } = {}): StoredSet {
  const version = r.version ?? 1;
  const tracker: SetTracker = r.tracker === 'upper_body_pose' ? 'upper_body_pose' : 'face_distance';
  const at = (v: number | null) => (v === null ? null : Math.round(v - r.startedAt));
  const trace = version >= 2 ? uploadTrace(r.trace) : [];
  const pose = tracker === 'upper_body_pose';
  return {
    reps: uploadReps({ ...r, tracker }).map((rep) => ({
      index: rep.index,
      completedMs: Math.round(rep.timestamp - r.startedAt),
      startedMs: at(rep.startedAt),
      bottomMs: at(rep.bottomAt),
      bottomDistance: pose
        ? rep.bottomDepthRatio === null
          ? null
          : f32(rep.bottomDepthRatio)
        : rep.bottomDistance === null
          ? null
          : f32(rep.bottomDistance),
      faceLostAtBottom: rep.faceLostAtBottom,
      depthInferred: rep.depthInferred,
      legacyQuality: version < 2 ? rep.quality : null,
      bottomDepthRatio: rep.bottomDepthRatio === null ? null : f32(rep.bottomDepthRatio),
      minElbowAngle: rep.minElbowAngle,
      headBob: rep.headBob,
      poseLostAtBottom: rep.poseLostAtBottom,
    })),
    calibratedTop: (() => {
      if (pose) {
        const top = uploadTopSpan(r.calibratedTopSpan ?? r.calibratedTopDistance);
        return top === null ? null : f32(top);
      }
      const top = uploadTop(r.calibratedTopDistance);
      return top === null ? null : f32(top);
    })(),
    durationMs: r.endedAt == null ? null : r.endedAt - r.startedAt,
    trace: trace.length ? { resolutionMs: traceResolution(trace), points: trace } : null,
    challenge: opts.challenge === true,
    config: version >= 2 ? (opts.config ?? (pose ? DEFAULT_CONFIG : FACE_V4_CONFIG)) : null,
    tracker,
    calibratedElbowAngle: pose && typeof r.calibratedElbowAngle === 'number' ? r.calibratedElbowAngle : null,
  };
}

function storedDepthRatio(top: number | null, bottom: number | null, floor: number | null): number | null {
  if (top === null || bottom === null || floor === null || !(top - floor > 0)) return null;
  return Math.max(0, Math.min(1, (top - bottom) / (top - floor)));
}

function poseRatio(bottom: number | null): number | null {
  if (bottom === null) return null;
  return Math.max(0, Math.min(1, bottom));
}

export function judgeSet(set: StoredSet): RepVerdict[] {
  return set.tracker === 'upper_body_pose' ? judgePoseSet(set) : judgeFaceSet(set);
}

function judgeFaceSet(set: StoredSet): RepVerdict[] {
  const cfg = set.config;
  const reps = [...set.reps].sort((a, b) => a.index - b.index);
  const points = set.trace?.points ?? [];
  const window = Math.max(300, 2 * (set.trace?.resolutionMs ?? 0));
  return reps.flatMap((rep, i): RepVerdict[] => {
    const prev = i > 0 ? reps[i - 1] : null;
    const interval = prev ? rep.completedMs - prev.completedMs : null;
    const ratio = storedDepthRatio(set.calibratedTop, rep.bottomDistance, cfg?.floorDistance ?? null);
    let quality: RepQuality | null;
    if (rep.legacyQuality !== null && ratio === null) quality = rep.legacyQuality;
    else if (rep.depthInferred) quality = 'good';
    else if (ratio === null || !cfg) quality = null;
    else quality = ratio >= cfg.fullRatio ? 'full' : ratio >= cfg.goodRatio ? 'good' : 'shallow';

    let reason: NotCountedReason | null = null;
    if (cfg && interval !== null && interval < cfg.minRepIntervalMs) reason = 'faster_than_detector_allows';
    else if (rep.startedMs !== null && rep.completedMs - rep.startedMs < 300) reason = 'rep_too_short';
    else if (set.durationMs !== null && rep.completedMs > set.durationMs + 1000) reason = 'after_set_end';
    else if (rep.bottomDistance !== null && set.calibratedTop !== null && rep.bottomDistance >= set.calibratedTop)
      reason = 'bottom_above_top';
    else if (cfg && ratio !== null && !rep.depthInferred && ratio < cfg.minCountRatio) reason = 'below_count_threshold';
    else if (
      rep.depthInferred &&
      !points.some(([t, d]) => d === null && t >= (rep.startedMs ?? 0) && t <= rep.completedMs)
    )
      reason = 'inferred_without_gap';
    else if (
      set.challenge &&
      rep.bottomMs !== null &&
      rep.bottomDistance !== null &&
      !rep.faceLostAtBottom &&
      !points.some(([t, d]) => d !== null && Math.abs(t - rep.bottomMs!) <= window && f32(d) <= rep.bottomDistance! + 0.03)
    )
      reason = 'not_in_trace';

    const index = parseRepNumber(rep.index);
    if (index === null) return [];
    if (reason === null && (quality === 'good' || quality === 'full')) {
      return [{ index, quality, depthRatio: ratio, reason: null, completedMs: rep.completedMs, counts: true }];
    }
    return [{ index, quality, depthRatio: ratio, reason, completedMs: rep.completedMs, counts: false }];
  });
}

function judgePoseSet(set: StoredSet): RepVerdict[] {
  const cfg = set.config;
  const reps = [...set.reps].sort((a, b) => a.index - b.index);
  const points = set.trace?.points ?? [];
  const window = Math.max(300, 2 * (set.trace?.resolutionMs ?? 0));
  const flexNeed = cfg?.minElbowFlexDeg ?? DEFAULT_CONFIG.minElbowFlexDeg ?? 35;
  return reps.flatMap((rep, i): RepVerdict[] => {
    const prev = i > 0 ? reps[i - 1] : null;
    const interval = prev ? rep.completedMs - prev.completedMs : null;
    const ratio = poseRatio(rep.bottomDepthRatio ?? rep.bottomDistance);
    let quality: RepQuality | null;
    if (rep.depthInferred) quality = 'good';
    else if (ratio === null || !cfg) quality = null;
    else quality = ratio >= cfg.fullRatio ? 'full' : ratio >= cfg.goodRatio ? 'good' : 'shallow';

    let reason: NotCountedReason | null = null;
    if (cfg && interval !== null && interval < cfg.minRepIntervalMs) reason = 'faster_than_detector_allows';
    else if (rep.startedMs !== null && rep.completedMs - rep.startedMs < 300) reason = 'rep_too_short';
    else if (set.durationMs !== null && rep.completedMs > set.durationMs + 1000) reason = 'after_set_end';
    else if (rep.headBob) reason = 'head_bob';
    else if (cfg && ratio !== null && !rep.depthInferred && ratio < cfg.minCountRatio) reason = 'below_count_threshold';
    else if (
      rep.depthInferred &&
      !points.some(([t, d]) => d === null && t >= (rep.startedMs ?? 0) && t <= rep.completedMs)
    )
      reason = 'inferred_without_gap';
    else if (rep.poseLostAtBottom && !rep.depthInferred && (ratio === null || ratio < (cfg?.minCountRatio ?? 0.4)))
      reason = 'missing_pose_at_bottom';
    else if (
      rep.minElbowAngle !== null &&
      set.calibratedElbowAngle !== null &&
      set.calibratedElbowAngle - rep.minElbowAngle < flexNeed &&
      (ratio ?? 0) >= (cfg?.minCountRatio ?? 0.4)
    )
      reason = 'elbows_disagree';
    else if (
      set.challenge &&
      rep.bottomMs !== null &&
      (rep.bottomDepthRatio !== null || rep.bottomDistance !== null) &&
      !rep.poseLostAtBottom &&
      !points.some(
        ([t, d]) =>
          d !== null &&
          Math.abs(t - rep.bottomMs!) <= window &&
          f32(d) + 0.03 >= (rep.bottomDepthRatio ?? rep.bottomDistance)!,
      )
    )
      reason = 'not_in_trace';

    const index = parseRepNumber(rep.index);
    if (index === null) return [];
    if (reason === null && (quality === 'good' || quality === 'full')) {
      return [{ index, quality, depthRatio: ratio, reason: null, completedMs: rep.completedMs, counts: true }];
    }
    return [{ index, quality, depthRatio: ratio, reason, completedMs: rep.completedMs, counts: false }];
  });
}

export function judgeRecord(r: RecordedSet, opts: { challenge?: boolean; config?: CountingConfig } = {}): RepVerdict[] {
  return judgeSet(storedSet(r, opts));
}

export function countOf(verdicts: readonly RepVerdict[]): number {
  return verdicts.reduce((n, v) => n + (v.counts ? 1 : 0), 0);
}
