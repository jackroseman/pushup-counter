import { median } from './scoring';
import { Calibration, PoseCalibration } from './types';
import { elbowAngles, headHeight, poseUsable, shoulderWristSpan, type PoseSample } from './pose';

export interface CalibrationOptions {
  minSamples: number;
  minDistance: number;
  maxDistance: number;
  maxSpread: number;
}

export const DEFAULT_CALIBRATION_OPTIONS: CalibrationOptions = {
  minSamples: 15,
  minDistance: 0.15,
  maxDistance: 1.2,
  maxSpread: 0.05,
};

export const DEFAULT_POSE_CALIBRATION_OPTIONS: CalibrationOptions = {
  minSamples: 15,
  minDistance: 0.08,
  maxDistance: 0.85,
  maxSpread: 0.04,
};

export type CalibrationResult =
  | { ok: true; calibration: Calibration; samples: number }
  | { ok: false; reason: 'not-enough-samples' | 'out-of-range' | 'too-much-movement'; samples: number };

export type PoseCalibrationResult =
  | { ok: true; calibration: PoseCalibration; samples: number }
  | { ok: false; reason: 'not-enough-samples' | 'out-of-range' | 'too-much-movement'; samples: number };

export class Calibrator {
  private samples: number[] = [];

  constructor(private readonly options: CalibrationOptions = DEFAULT_CALIBRATION_OPTIONS) {}

  add(distance: number, tracked: boolean): void {
    if (tracked && Number.isFinite(distance) && distance > 0) this.samples.push(distance);
  }

  get count(): number {
    return this.samples.length;
  }

  finish(): CalibrationResult {
    const n = this.samples.length;
    if (n < this.options.minSamples) return { ok: false, reason: 'not-enough-samples', samples: n };
    const top = median(this.samples);
    if (top < this.options.minDistance || top > this.options.maxDistance) {
      return { ok: false, reason: 'out-of-range', samples: n };
    }
    const mad = median(this.samples.map((d) => Math.abs(d - top)));
    if (mad > this.options.maxSpread) return { ok: false, reason: 'too-much-movement', samples: n };
    return { ok: true, calibration: { topDistance: top }, samples: n };
  }
}

/** Median top span, elbow angles, and head height from a hold at the top of a push-up. */
export class PoseCalibrator {
  private spans: number[] = [];
  private elbows: number[] = [];
  private heads: number[] = [];

  constructor(private readonly options: CalibrationOptions = DEFAULT_POSE_CALIBRATION_OPTIONS) {}

  add(sample: PoseSample): void {
    if (!poseUsable(sample)) return;
    const span = shoulderWristSpan(sample);
    const head = headHeight(sample);
    if (span === null || head === null) return;
    this.spans.push(span);
    this.heads.push(head);
    const elbows = elbowAngles(sample);
    if (elbows.min !== null) this.elbows.push(elbows.min);
  }

  get count(): number {
    return this.spans.length;
  }

  finish(): PoseCalibrationResult {
    const n = this.spans.length;
    if (n < this.options.minSamples) return { ok: false, reason: 'not-enough-samples', samples: n };
    const topSpan = median(this.spans);
    if (topSpan < this.options.minDistance || topSpan > this.options.maxDistance) {
      return { ok: false, reason: 'out-of-range', samples: n };
    }
    const mad = median(this.spans.map((d) => Math.abs(d - topSpan)));
    if (mad > this.options.maxSpread) return { ok: false, reason: 'too-much-movement', samples: n };
    return {
      ok: true,
      calibration: {
        topSpan,
        topElbowAngle: this.elbows.length ? median(this.elbows) : null,
        topHeadHeight: median(this.heads),
      },
      samples: n,
    };
  }
}
