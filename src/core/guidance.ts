import {
  CalibrationOptions,
  DEFAULT_POSE_CALIBRATION_OPTIONS,
  PoseCalibrationResult,
  PoseCalibrator,
} from './calibration';
import {
  DEFAULT_JOINT_CONFIDENCE,
  elbowAngles,
  missingJoints,
  poseConfidence,
  poseUsable,
  shoulderWristSpan,
  wristsVisible,
  shouldersVisible,
  type PoseSample,
} from './pose';

/**
 * Calibration guidance for upper-body pose: shoulders and wrists in frame, arms straight,
 * enough light, then a hold-still tracker that records the top span.
 */

export type CheckState = 'ok' | 'bad' | 'unknown';
export type GuidanceHint =
  | 'find-pose'
  | 'need-light'
  | 'missing-shoulders'
  | 'missing-wrists'
  | 'straighten-arms'
  | 'too-close'
  | 'too-far'
  | null;

export interface PoseGuidance {
  pose: CheckState;
  shoulders: CheckState;
  wrists: CheckState;
  light: CheckState;
  arms: CheckState;
  ok: boolean;
  hint: GuidanceHint;
  message: string;
  span: number | null;
}

export const HINT_MESSAGES: Record<Exclude<GuidanceHint, null>, string> = {
  'find-pose': 'Keep your head, shoulders, and arms in view',
  'need-light': 'Need more light. Turn on a light so the camera can see you.',
  'missing-shoulders': "Can't see your shoulders. Step back so your arms are in view.",
  'missing-wrists': "Can't see your wrists. Step back so your arms are in view.",
  'straighten-arms': 'Hold still with your arms straight.',
  'too-close': 'Step back so your arms are in view.',
  'too-far': 'Move closer so your arms are in view.',
};

const DIM_CONFIDENCE = 0.18;
const STRAIGHT_ARM_DEG = 145;

export function evaluatePose(s: PoseSample | null, floor = DEFAULT_JOINT_CONFIDENCE): PoseGuidance {
  if (!s) {
    return {
      pose: 'bad',
      shoulders: 'unknown',
      wrists: 'unknown',
      light: 'unknown',
      arms: 'unknown',
      ok: false,
      hint: 'find-pose',
      message: HINT_MESSAGES['find-pose'],
      span: null,
    };
  }

  const conf = poseConfidence(s);
  const light: CheckState = conf < DIM_CONFIDENCE ? 'bad' : 'ok';
  if (light === 'bad') {
    return {
      pose: 'bad',
      shoulders: shouldersVisible(s, floor) ? 'ok' : 'bad',
      wrists: wristsVisible(s, floor) ? 'ok' : 'bad',
      light,
      arms: 'unknown',
      ok: false,
      hint: 'need-light',
      message: HINT_MESSAGES['need-light'],
      span: null,
    };
  }

  const missing = missingJoints(s, floor);
  const shoulders: CheckState = shouldersVisible(s, floor) ? 'ok' : 'bad';
  const wrists: CheckState = wristsVisible(s, floor) ? 'ok' : 'bad';
  if (missing === 'shoulders' || missing === 'pose' || missing === 'head') {
    const hint: GuidanceHint = missing === 'shoulders' ? 'missing-shoulders' : 'find-pose';
    return {
      pose: 'bad',
      shoulders,
      wrists,
      light,
      arms: 'unknown',
      ok: false,
      hint,
      message: HINT_MESSAGES[hint],
      span: null,
    };
  }
  if (missing === 'wrists') {
    return {
      pose: 'ok',
      shoulders,
      wrists,
      light,
      arms: 'unknown',
      ok: false,
      hint: 'missing-wrists',
      message: HINT_MESSAGES['missing-wrists'],
      span: null,
    };
  }

  const elbows = elbowAngles(s, floor);
  const arms: CheckState = elbows.min === null || elbows.min >= STRAIGHT_ARM_DEG ? 'ok' : 'bad';
  const span = shoulderWristSpan(s, floor);
  const hint: GuidanceHint = arms === 'bad' ? 'straighten-arms' : span === null ? 'find-pose' : null;
  return {
    pose: poseUsable(s, floor) ? 'ok' : 'bad',
    shoulders,
    wrists,
    light,
    arms,
    ok: hint === null,
    hint,
    message: hint ? HINT_MESSAGES[hint] : 'Hold still with your arms straight.',
    span,
  };
}

export interface StabilityOptions {
  holdMs: number;
  maxStdDev: number;
  maxGapMs: number;
  minSamplesForStd: number;
}

export const DEFAULT_STABILITY_OPTIONS: StabilityOptions = {
  holdMs: 2000,
  maxStdDev: 0.02,
  maxGapMs: 400,
  minSamplesForStd: 5,
};

export type HoldResetReason = 'moved' | 'pose' | 'lost' | 'gap';

export interface HoldUpdate {
  holding: boolean;
  progress: number;
  done: boolean;
  reset: HoldResetReason | null;
  stdDev: number | null;
}

function std(values: number[]): number {
  const m = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((a, b) => a + (b - m) * (b - m), 0) / values.length);
}

export class HoldTracker {
  private start: number | null = null;
  private lastT: number | null = null;
  private hold: { t: number; d: number }[] = [];

  constructor(private readonly o: StabilityOptions = DEFAULT_STABILITY_OPTIONS) {}

  get samples(): number[] {
    return this.hold.map((s) => s.d);
  }

  reset(): void {
    this.start = null;
    this.lastT = null;
    this.hold = [];
  }

  add(t: number, distance: number, poseOk: boolean, tracked = true): HoldUpdate {
    const wasHolding = this.start !== null;
    if (!poseOk || !tracked) {
      this.reset();
      return { holding: false, progress: 0, done: false, reset: wasHolding ? (tracked ? 'pose' : 'lost') : null, stdDev: null };
    }
    let reset: HoldResetReason | null = null;
    if (wasHolding && this.lastT !== null && t - this.lastT > this.o.maxGapMs) {
      this.reset();
      reset = 'gap';
    }
    if (this.start === null) this.start = t;
    this.lastT = t;
    this.hold.push({ t, d: distance });

    let sd: number | null = null;
    if (this.hold.length >= this.o.minSamplesForStd) {
      sd = std(this.hold.map((s) => s.d));
      if (sd > this.o.maxStdDev) {
        this.start = t;
        this.hold = [{ t, d: distance }];
        return { holding: true, progress: 0, done: false, reset: 'moved', stdDev: sd };
      }
    }
    const progress = Math.min(1, (t - this.start) / this.o.holdMs);
    return { holding: true, progress, done: progress >= 1, reset, stdDev: sd };
  }
}

export interface GuideSnapshot {
  pose: PoseGuidance;
  progress: number;
  holding: boolean;
  lastReset: HoldResetReason | 'rejected' | null;
  message: string;
  result: Extract<PoseCalibrationResult, { ok: true }> | null;
  joints: PoseSample | null;
}

export const RESET_MESSAGES: Record<HoldResetReason | 'rejected', string> = {
  moved: 'You moved. Hold still, starting again',
  pose: 'Lost position. Get back to the top',
  lost: "Can't see your upper body. Step back so your arms are in view.",
  gap: 'Tracking hiccup. Hold still, starting again',
  rejected: 'Not steady enough. Hold still, starting again',
};

export class CalibrationGuide {
  private readonly hold: HoldTracker;
  private lastReset: GuideSnapshot['lastReset'] = null;
  private result: GuideSnapshot['result'] = null;
  private lastPose: PoseGuidance = evaluatePose(null);
  private lastJoints: PoseSample | null = null;
  private held: PoseSample[] = [];

  constructor(
    stability: StabilityOptions = DEFAULT_STABILITY_OPTIONS,
    private readonly calibration: CalibrationOptions = DEFAULT_POSE_CALIBRATION_OPTIONS,
  ) {
    this.hold = new HoldTracker(stability);
  }

  get locked(): boolean {
    return this.result !== null;
  }

  add(s: PoseSample): GuideSnapshot {
    if (this.result) return this.snapshot(1, false);
    this.lastJoints = s;
    const pose = this.withDistance(evaluatePose(s));
    this.lastPose = pose;
    const tracked = poseUsable(s) && pose.span !== null;
    const u = this.hold.add(s.t, pose.span ?? 0, pose.ok, tracked);
    if (u.reset) this.lastReset = u.reset;
    else if (u.progress >= 0.25) this.lastReset = null;

    if (u.holding && tracked) this.held.push(s);
    if (!u.holding) this.held = [];

    if (u.done) {
      const cal = new PoseCalibrator(this.calibration);
      for (const sample of this.held) cal.add(sample);
      const r = cal.finish();
      if (r.ok) {
        this.result = r;
        return this.snapshot(1, false);
      }
      this.hold.reset();
      this.held = [];
      this.lastReset = 'rejected';
      return this.snapshot(0, false);
    }
    return this.snapshot(u.progress, u.holding);
  }

  /** Hold only while the top span is inside the calibration range, so a close-up cannot fill and then reject. */
  private withDistance(pose: PoseGuidance): PoseGuidance {
    if (!pose.ok || pose.span === null) return pose;
    if (pose.span > this.calibration.maxDistance) {
      return { ...pose, ok: false, hint: 'too-close', message: HINT_MESSAGES['too-close'] };
    }
    if (pose.span < this.calibration.minDistance) {
      return { ...pose, ok: false, hint: 'too-far', message: HINT_MESSAGES['too-far'] };
    }
    return pose;
  }

  private snapshot(progress: number, holding: boolean): GuideSnapshot {
    const pose = this.lastPose;
    let message = pose.message;
    if (this.result) message = 'Hold the top position.';
    else if (pose.ok && this.lastReset && progress < 0.25) message = RESET_MESSAGES[this.lastReset];
    else if (pose.ok) message = 'Hold still with your arms straight.';
    return { pose, progress, holding, lastReset: this.lastReset, message, result: this.result, joints: this.lastJoints };
  }
}
