import bundled from './detectorConfig.json';

export type RepQuality = 'full' | 'good' | 'shallow';

export interface Rep {
  index: number;
  timestamp: number;
  /** The detector's grade from depth alone. Whether the rep counts is judgeReps' call (counting.ts). */
  quality: RepQuality;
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
}

export interface Calibration {
  topDistance: number;
}

export interface DetectorConfig {
  minRepIntervalMs: number;
  /**
   * Bottom of the depth scale (meters): the face-anchor distance a full rep reaches. ARKit's
   * face anchor sits behind the face and tracking stops at about 7 in (17.8 cm) for everyone,
   * so that shared, reachable distance is the bottom (RFC 0002).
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
};

export function distanceForRatio(top: number, ratio: number, floorDistance: number = DEFAULT_CONFIG.floorDistance): number {
  return top - ratio * (top - floorDistance);
}
