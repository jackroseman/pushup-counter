import { median, poseDropRatio, qualityForRatio } from './scoring';
import {
  DEFAULT_CONFIG,
  DetectorConfig,
  PoseCalibration,
  Rep,
  RepQuality,
  repNumber,
} from './types';
import { poseUsable, shoulderWristSpan, type PoseSample } from './pose';

const DESCENT_MIN = 0.008;
const BRIDGE_DEEPER = 0.03;

/**
 * Pose rep detector. Feed it upper-body samples; a completed rep comes back when the
 * shoulder-to-wrist drop returns to the top. Whether it counts is judgeSet's call.
 *
 * Depth ratio = (top span − current span) / top span.
 */
export class RepDetector {
  private config: DetectorConfig;
  private calibration: PoseCalibration | null;
  private _reps: Rep[] = [];
  private lastRepAt = -Infinity;

  private window: number[] = [];
  private lastSmoothed: number | null = null;
  private lastRatio: number | null = null;
  private raw: number[] = [];
  private lastRawAt: number | null = null;

  private phase: 'top' | 'down' = 'top';
  private lastTopAt: number | null = null;
  private cycleStartAt: number | null = null;
  private cycleMin = Infinity;
  private cycleMinAt: number | null = null;
  private cycleMax = -Infinity;
  private cycleMaxDrop = 0;
  private bottomReached = false;
  private lostAt: number | null = null;
  private lostRatio: number | null = null;
  private lostSpan: [number, number] | null = null;
  private lostSpanRatio: number | null = null;
  private lostDescending = false;
  private bridged = false;
  private bridgedFrom: number | null = null;

  constructor(config: Partial<DetectorConfig> = {}, calibration: PoseCalibration | null = null) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.calibration = calibration;
  }

  get reps(): readonly Rep[] {
    return this._reps;
  }

  get count(): number {
    return this._reps.length;
  }

  get isCalibrated(): boolean {
    return this.calibration !== null;
  }

  get smoothedSpan(): number | null {
    return this.lastSmoothed;
  }

  get smoothedDrop(): number | null {
    return this.lastRatio;
  }

  /** Live counting phase for the Pushup Dev debug readout. */
  get trackingPhase(): 'top' | 'down' | 'lost' {
    if (this.lostAt !== null) return 'lost';
    return this.phase;
  }

  setCalibration(calibration: PoseCalibration | null): void {
    this.calibration = calibration;
    this.phase = 'top';
    this.resetCycle();
  }

  updateConfig(config: Partial<DetectorConfig>): void {
    this.config = { ...this.config, ...config };
  }

  reset(): void {
    this._reps = [];
    this.lastRepAt = -Infinity;
    this.window = [];
    this.lastSmoothed = null;
    this.lastRatio = null;
    this.raw = [];
    this.phase = 'top';
    this.lastTopAt = null;
    this.resetCycle();
  }

  onPose(sample: PoseSample): Rep | null {
    const floor = this.config.jointConfidence ?? 0.3;
    const span = poseUsable(sample, floor) ? shoulderWristSpan(sample, floor) : null;
    const timestamp = sample.t;
    if (span === null) {
      if (this.lostAt === null) this.onLost(timestamp);
      this.window = [];
      this.raw = [];
      return null;
    }

    if (this.lostAt !== null) {
      if (this.phase === 'down') {
        this.lostSpan = [this.lostAt, timestamp];
        this.lostSpanRatio = this.lostRatio;
        const gap = timestamp - this.lostAt;
        if (this.lostDescending && !this.bottomReached && gap >= this.config.minGapMs && gap <= this.config.maxGapMs) {
          this.bridged = true;
          this.bridgedFrom = span;
        }
      }
      this.lostAt = null;
      this.lostDescending = false;
    }

    this.raw.push(span);
    if (this.raw.length > 3) this.raw.shift();
    this.lastRawAt = timestamp;

    this.window.push(span);
    const w = Math.max(1, Math.floor(this.config.smoothingWindow));
    if (this.window.length > w) this.window.splice(0, this.window.length - w);
    const d = median(this.window);
    this.lastSmoothed = d;
    if (d > this.cycleMax && this.phase === 'top') this.cycleMax = d;

    const cal = this.calibration;
    if (!cal) return null;
    const ratio = poseDropRatio(cal.topSpan, d);
    this.lastRatio = ratio;
    const inTopZone = ratio <= this.config.topZoneRatio;

    if (this.phase === 'top') {
      if (inTopZone) {
        this.lastTopAt = timestamp;
        return null;
      }
      this.phase = 'down';
      this.cycleStartAt = this.lastTopAt ?? timestamp;
    }

    if (d < this.cycleMin) {
      this.cycleMin = d;
      this.cycleMinAt = timestamp;
    }
    if (ratio > this.cycleMaxDrop) this.cycleMaxDrop = ratio;
    if (ratio >= this.config.minCountRatio) this.bottomReached = true;
    if (this.bridged && this.bridgedFrom !== null && span < this.bridgedFrom - BRIDGE_DEEPER) {
      this.bridged = false;
      this.bridgedFrom = null;
    }

    if (!inTopZone) return null;

    const counts =
      (this.bottomReached || this.bridged) && timestamp - this.lastRepAt >= this.config.minRepIntervalMs;
    const rep = counts ? this.completeRep(timestamp) : null;
    this.phase = 'top';
    this.lastTopAt = timestamp;
    this.resetCycle();
    this.cycleMax = d;
    return rep;
  }

  private onLost(timestamp: number): void {
    this.lostAt = timestamp;
    const cal = this.calibration;
    const last = this.raw[this.raw.length - 1];
    if (!cal || last === undefined) {
      this.lostRatio = this.lastRatio;
      this.lostDescending = false;
      return;
    }
    const rawRatio = poseDropRatio(cal.topSpan, last);
    const descending = this.raw.length >= 2 && last < this.raw[0] - DESCENT_MIN;
    const leftTop = rawRatio > this.config.topZoneRatio;
    if (this.phase === 'top' && leftTop && descending) {
      this.phase = 'down';
      this.cycleStartAt = this.lastTopAt ?? timestamp;
      this.cycleMin = last;
      this.cycleMinAt = this.lastRawAt;
    }
    if (this.phase !== 'down') {
      this.lostRatio = null;
      this.lostDescending = false;
      return;
    }
    const clean = this.raw.length === 3 && this.raw[0] > this.raw[1] && this.raw[1] > last;
    if (clean) {
      if (last < this.cycleMin) {
        this.cycleMin = last;
        this.cycleMinAt = this.lastRawAt;
      }
      const lostRatio = poseDropRatio(cal.topSpan, last);
      if (lostRatio >= this.config.minCountRatio) this.bottomReached = true;
      if (lostRatio > this.cycleMaxDrop) this.cycleMaxDrop = lostRatio;
    }
    this.lostRatio = Math.max(this.lastRatio ?? 0, rawRatio);
    this.lostDescending = leftTop && descending;
  }

  private completeRep(timestamp: number): Rep {
    const cal = this.calibration!;
    const cfg = this.config;
    const bottom = Number.isFinite(this.cycleMin) ? this.cycleMin : null;
    const trackedRatio = bottom !== null ? poseDropRatio(cal.topSpan, bottom) : this.cycleMaxDrop || null;

    const depthInferred = !this.bottomReached && this.bridged;
    const poseLostAtBottom =
      this.lostSpan !== null && (depthInferred || (this.lostSpanRatio ?? 0) >= cfg.minCountRatio);

    const quality: RepQuality = depthInferred ? 'good' : qualityForRatio(trackedRatio ?? 0, cfg);

    let bottomAt: number | null = this.cycleMinAt;
    if (poseLostAtBottom && this.lostSpan) bottomAt = (this.lostSpan[0] + this.lostSpan[1]) / 2;
    const startedAt = this.cycleStartAt;
    const prev = this._reps[this._reps.length - 1];

    const drop = trackedRatio;
    const rep: Rep = {
      index: repNumber(this._reps.length + 1),
      timestamp,
      quality,
      bottomDistance: drop,
      topDistance: 0,
      rangeOfMotion: drop,
      depthRatio: drop,
      faceLostAtBottom: poseLostAtBottom,
      startedAt,
      bottomAt,
      descentMs: startedAt !== null && bottomAt !== null ? Math.max(0, bottomAt - startedAt) : null,
      ascentMs: bottomAt !== null ? Math.max(0, timestamp - bottomAt) : null,
      intervalMs: prev ? timestamp - prev.timestamp : null,
      depthInferred,
      bottomDepthRatio: drop,
      minElbowAngle: null,
      headBob: false,
      poseLostAtBottom,
    };
    this._reps.push(rep);
    this.lastRepAt = timestamp;
    return rep;
  }

  private resetCycle(): void {
    this.cycleStartAt = null;
    this.cycleMin = Infinity;
    this.cycleMinAt = null;
    this.cycleMax = -Infinity;
    this.cycleMaxDrop = 0;
    this.bottomReached = false;
    this.lostAt = null;
    this.lostRatio = null;
    this.lostSpan = null;
    this.lostSpanRatio = null;
    this.lostDescending = false;
    this.bridged = false;
    this.bridgedFrom = null;
  }
}
