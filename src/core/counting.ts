import { DEFAULT_CONFIG, DetectorConfig, Rep, RepQuality } from './types';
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
  | 'not_in_trace';

export type CountingConfig = Pick<DetectorConfig, 'floorDistance' | 'fullRatio' | 'goodRatio' | 'minCountRatio' | 'minRepIntervalMs'>;

/** A rep as the database stores it: ms since the set start, rounded; distances as float4. */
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
}

export interface StoredSet {
  reps: StoredRep[];
  calibratedTop: number | null;
  /** ended - started, ms. Null while the set is still running. */
  durationMs: number | null;
  trace: { resolutionMs: number; points: TracePoint[] } | null;
  /** A challenge attempt: every rep's bottom must also be in the trace. */
  challenge: boolean;
  /** Null for a version 1 set (no depth scale stored with it). */
  config: CountingConfig | null;
}

export interface RepVerdict {
  index: number;
  quality: RepQuality | null;
  depthRatio: number | null;
  reason: NotCountedReason | null;
  /** Completed this long after the set start, ms (as stored). */
  completedMs: number;
  counts: boolean;
}

/** The fields of a saved set judgeSet needs (a SessionRecord has them). */
export interface RecordedSet {
  startedAt: number;
  endedAt?: number | null;
  reps: readonly Rep[];
  calibratedTopDistance: number | null;
  version?: number;
  trace?: readonly TracePoint[];
}

const MAX_TRACE_POINTS = 3001;
const f32 = Math.fround;
const dist = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 2 ? v : null);
const time = (v: unknown, min: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= min ? v : null);

/** A rep as it is uploaded: out-of-range sensor values become null rather than failing the set. */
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
}

/** The reps submit_set receives for a set (also what judgeSet scores). */
export function uploadReps(r: Pick<RecordedSet, 'startedAt' | 'reps'>): UploadRep[] {
  return r.reps
    .filter((rep) => Number.isFinite(rep.timestamp) && rep.timestamp >= r.startedAt)
    .map((rep) => {
      let bottom = dist(rep.bottomDistance);
      const top = dist(rep.topDistance);
      if (bottom !== null && top !== null && bottom > top) bottom = null;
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
        bottomDistance: bottom,
        topDistance: top,
        faceLostAtBottom: rep.faceLostAtBottom === true,
        depthInferred: rep.depthInferred === true,
        quality: rep.quality,
      };
    });
}

/** The trace submit_set receives: [ms since start, meters | null], at most 3001 points. */
export function uploadTrace(trace: readonly TracePoint[] | undefined): TracePoint[] {
  return (trace ?? [])
    .filter(([t, d]) => Number.isFinite(t) && t >= 0 && (d === null || Number.isFinite(d)))
    .slice(0, MAX_TRACE_POINTS)
    .map(([t, d]) => [Math.round(t), d] as TracePoint);
}

/** Bucket size of a trace (it doubles when long sets are downsampled). */
export function traceResolution(trace: readonly (readonly (number | null)[])[]): number {
  let min = Infinity;
  for (let i = 1; i < trace.length; i++) {
    const d = (trace[i][0] ?? 0) - (trace[i - 1][0] ?? 0);
    if (d > 0 && d < min) min = d;
  }
  return Number.isFinite(min) ? Math.min(10000, Math.max(50, Math.round(min))) : 100;
}

/** The calibrated top submit_set receives (null when out of range). */
export function uploadTop(top: number | null | undefined): number | null {
  return typeof top === 'number' && top >= 0.15 && top <= 1.2 ? top : null;
}

/**
 * A saved (or running) set as the database will store it. Pass endedAt null while counting live:
 * the after-the-end check is skipped. Sets saved by the current app are scored with the bundled
 * config (the one uploaded with them); version 1 sets keep the grade they were given.
 */
export function storedSet(r: RecordedSet, opts: { challenge?: boolean; config?: CountingConfig } = {}): StoredSet {
  const version = r.version ?? 1;
  const at = (v: number | null) => (v === null ? null : Math.round(v - r.startedAt));
  const trace = version >= 2 ? uploadTrace(r.trace) : [];
  return {
    reps: uploadReps(r).map((rep) => ({
      index: rep.index,
      completedMs: Math.round(rep.timestamp - r.startedAt),
      startedMs: at(rep.startedAt),
      bottomMs: at(rep.bottomAt),
      bottomDistance: rep.bottomDistance === null ? null : f32(rep.bottomDistance),
      faceLostAtBottom: rep.faceLostAtBottom,
      depthInferred: rep.depthInferred,
      legacyQuality: version < 2 ? rep.quality : null,
    })),
    calibratedTop: (() => {
      const top = uploadTop(r.calibratedTopDistance);
      return top === null ? null : f32(top);
    })(),
    durationMs: r.endedAt == null ? null : r.endedAt - r.startedAt,
    trace: trace.length ? { resolutionMs: traceResolution(trace), points: trace } : null,
    challenge: opts.challenge === true,
    config: version >= 2 ? (opts.config ?? DEFAULT_CONFIG) : null,
  };
}

/** SQL depth_ratio(): null without a usable scale, otherwise clamped to 0..1. */
function storedDepthRatio(top: number | null, bottom: number | null, floor: number | null): number | null {
  if (top === null || bottom === null || floor === null || !(top - floor > 0)) return null;
  return Math.max(0, Math.min(1, (top - bottom) / (top - floor)));
}

/** Per-rep quality, reason and whether it counts, exactly as rep_metrics computes them. */
export function judgeSet(set: StoredSet): RepVerdict[] {
  const cfg = set.config;
  const reps = [...set.reps].sort((a, b) => a.index - b.index);
  const points = set.trace?.points ?? [];
  const window = Math.max(300, 2 * (set.trace?.resolutionMs ?? 0));
  return reps.map((rep, i) => {
    const prev = i > 0 ? reps[i - 1] : null;
    const interval = prev ? rep.completedMs - prev.completedMs : null;
    // Depth is measured against the set's calibrated top, as in rep_metrics.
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

    const counts = reason === null && (quality === 'good' || quality === 'full');
    return { index: rep.index, quality, depthRatio: ratio, reason, completedMs: rep.completedMs, counts };
  });
}

/** Judges a saved set with the bundled config. */
export function judgeRecord(r: RecordedSet, opts: { challenge?: boolean } = {}): RepVerdict[] {
  return judgeSet(storedSet(r, opts));
}

export function countOf(verdicts: readonly RepVerdict[]): number {
  return verdicts.reduce((n, v) => n + (v.counts ? 1 : 0), 0);
}
