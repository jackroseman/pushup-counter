import bundled from './detectorConfig.json';

/** 1-based position of a rep in a set. Never 0-based. */
export type RepNumber = number & { readonly __brand: 'RepNumber' };

export function isRepNumber(n: unknown): n is RepNumber {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1;
}

export function parseRepNumber(n: unknown): RepNumber | null {
  return isRepNumber(n) ? n : null;
}

export function repNumber(n: unknown): RepNumber {
  const parsed = parseRepNumber(n);
  if (parsed === null) {
    throw new Error(`expected a 1-based rep number, got ${String(n)}`);
  }
  return parsed;
}

/** Depth grade from the detector (or the same scale recomputed in judgeSet). */
export type DetectorGrade = 'full' | 'good' | 'shallow';

/** Grades that can count when no plausibility check fails. */
export type CountedQuality = 'full' | 'good';

/** Alias for DetectorGrade, kept for existing imports. */
export type RepQuality = DetectorGrade;

export type SetTracker = 'face_distance' | 'upper_body_pose';

export interface Rep {
  index: RepNumber;
  timestamp: number;
  /** The detector's grade from depth alone. Whether the rep counts is judgeSet's call (counting.ts). */
  quality: DetectorGrade;
  bottomDistance: number | null;
  topDistance: number | null;
  rangeOfMotion: number | null;
  depthRatio: number | null;
  /** Face tracking dropped out at the bottom of the rep (common: face too close to the camera). */
  faceLostAtBottom: boolean;

  // ---- Timing (added in v2; absent on sets saved by older versions) ----
  startedAt?: number | null;
  bottomAt?: number | null;
  descentMs?: number | null;
  ascentMs?: number | null;
  intervalMs?: number | null;
  /**
   * Counted through a tracking gap: the face was heading down when tracking dropped and came
   * back at the top, but no tracked sample reached the count depth (added in detector v3).
   */
  depthInferred?: boolean;

  /** Pose sets: deepest shoulder-to-wrist drop ratio in the rep. */
  bottomDepthRatio?: number | null;
  /** Pose sets: smallest elbow angle seen, degrees. Null when elbows were not visible. */
  minElbowAngle?: number | null;
  /** Pose sets: head dropped without a matching shoulder drop. */
  headBob?: boolean;
  /** Pose sets: wrists or shoulders left the frame at the bottom. */
  poseLostAtBottom?: boolean;
}

export interface Calibration {
  topDistance: number;
}

export interface PoseCalibration {
  topSpan: number;
  topElbowAngle: number | null;
  topHeadHeight: number;
}

export interface DetectorConfig {
  minRepIntervalMs: number;
  /**
   * Bottom of the depth scale. Face sets: the face-anchor distance a full rep reaches.
   * Pose sets: 0, because the drop ratio is measured against the calibrated top span.
   */
  floorDistance: number;
  fullRatio: number;
  goodRatio: number;
  minCountRatio: number;
  /** depthRatio <= this counts as "at the top" (a rep starts when you leave it and ends when you return). */
  topZoneRatio: number;
  smoothingWindow: number;
  /**
   * A rep can count through a tracking gap that lasted at least this long, ms. Gap rules are
   * part of the detector algorithm: bump DETECTOR_ALGORITHM_VERSION when they change.
   */
  minGapMs: number;
  /** A longer tracking gap never counts a rep by itself, ms. */
  maxGapMs: number;
  /** Pose: elbows must flex at least this many degrees from the calibrated top when visible. */
  minElbowFlexDeg?: number;
  /** Pose: a head drop this large, without a matching shoulder drop, is a head bob. */
  headBobDrop?: number;
  /** Pose: Vision confidence floor for a joint to count as visible. */
  jointConfidence?: number;
}

/**
 * The counting settings bundled with the app, from detectorConfig.json. CI checks them against the
 * newest detector_configs row the migrations add, so the phone and the server count with the same
 * numbers. Change both together and bump algorithmVersion when the detector's behavior changes.
 */
export const DETECTOR_ALGORITHM_VERSION: number = bundled.algorithmVersion;

export const DEFAULT_CONFIG: DetectorConfig = {
  minRepIntervalMs: bundled.minRepIntervalMs,
  floorDistance: bundled.floorDistance,
  fullRatio: bundled.fullRatio,
  goodRatio: bundled.goodRatio,
  minCountRatio: bundled.minCountRatio,
  topZoneRatio: bundled.topZoneRatio,
  smoothingWindow: bundled.smoothingWindow,
  minGapMs: bundled.minGapMs,
  maxGapMs: bundled.maxGapMs,
  minElbowFlexDeg: bundled.minElbowFlexDeg,
  headBobDrop: bundled.headBobDrop,
  jointConfidence: bundled.jointConfidence,
};

/** Published Face ID config (algorithm version 4). Old sets keep scoring with these numbers. */
export const FACE_V4_CONFIG: DetectorConfig = {
  minRepIntervalMs: 400,
  floorDistance: 0.178,
  fullRatio: 0.9,
  goodRatio: 0.7,
  minCountRatio: 0.4,
  topZoneRatio: 0.25,
  smoothingWindow: 3,
  minGapMs: 200,
  maxGapMs: 2500,
};

export function distanceForRatio(top: number, ratio: number, floorDistance: number = DEFAULT_CONFIG.floorDistance): number {
  return top - ratio * (top - floorDistance);
}
