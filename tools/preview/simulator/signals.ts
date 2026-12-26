/**
 * The preview sensor simulator's signal model, as pure functions (no timers, no DOM), so the
 * waveform can be unit-tested against the real rep counter (see ../__tests__).
 *
 * The real app gets two streams from the native PushupSensors module:
 *  - onPose: Vision upper-body joints in 0...1 (~30 Hz)
 *  - onGravity: Core Motion gravity vector in g (~20 Hz)
 * The simulator produces the same events from a small state object the preview driver (or you,
 * from the browser console) changes at any time.
 */

export type SimPhone = 'flat' | 'lean' | 'tilt';

export interface SimJoint {
  x: number;
  y: number;
  confidence: number;
}

export interface SimPose {
  tracked: boolean;
  nose: SimJoint;
  leftShoulder: SimJoint;
  rightShoulder: SimJoint;
  leftElbow: SimJoint;
  rightElbow: SimJoint;
  leftWrist: SimJoint;
  rightWrist: SimJoint;
}

export interface SimState {
  /** Gravity the phone reports. Setup records the current orientation; tilt means the phone moved. */
  phone: SimPhone;
  /** Gravity samples arrive slowly (700 ms apart), so setup never locks. Freezes "Prop your phone up". */
  stalled: boolean;
  /** Whether the camera sees the upper body. false = wrists missing. */
  poseTracked: boolean;
  /** performance.now() when reps started, or null while holding the top position. */
  repsStartedAt: number | null;
  /** performance.now() when the last rep ends (back at the top), or null to keep going. */
  repsEndAt: number | null;
  /** Length of one push-up (top -> bottom -> top) in ms. */
  periodMs: number;
  /** Shoulder-to-wrist drop at the bottom of a simulated rep (0.98 is a Full rep). */
  bottomDrop: number;
}

export const DEFAULT_SIM_STATE: SimState = {
  phone: 'flat',
  stalled: false,
  poseTracked: true,
  repsStartedAt: null,
  repsEndAt: null,
  periodMs: 2200,
  bottomDrop: 0.98,
};

export const POSE_INTERVAL_MS = 33;
export const GRAVITY_INTERVAL_MS = 50;
export const STALLED_GRAVITY_INTERVAL_MS = 700;

const joint = (x: number, y: number, confidence = 0.95): SimJoint => ({ x, y, confidence });

/** Drop ratio at time `nowMs`. A smooth cosine dip per rep, 0 at the top. */
export function poseDropAt(state: SimState, nowMs: number): number {
  const moving = state.repsStartedAt !== null && nowMs > state.repsStartedAt && (state.repsEndAt === null || nowMs < state.repsEndAt);
  if (!moving || state.repsStartedAt === null) return 0;
  const phase = ((nowMs - state.repsStartedAt) % state.periodMs) / state.periodMs;
  return state.bottomDrop * (0.5 - 0.5 * Math.cos(phase * 2 * Math.PI));
}

/** Synthetic upper-body sample matching the phone's pose events. */
export function poseSampleAt(state: SimState, nowMs: number, jitter = 0): SimPose {
  const drop = Math.max(0, poseDropAt(state, nowMs) + jitter);
  const topShoulder = 0.62;
  const wristY = 0.28;
  const span = topShoulder - wristY;
  const shoulderY = topShoulder - drop * span;
  const flex = drop * 80;
  const bend = flex / 500;
  const midY = (shoulderY + wristY) / 2;
  const headY = 0.74 - drop * 0.08;
  const wristConf = state.poseTracked ? 0.95 : 0.05;
  return {
    tracked: state.poseTracked,
    nose: joint(0.5, headY),
    leftShoulder: joint(0.38, shoulderY),
    rightShoulder: joint(0.62, shoulderY),
    leftElbow: joint(0.36 - bend, midY),
    rightElbow: joint(0.64 + bend, midY),
    leftWrist: joint(0.34, wristY, wristConf),
    rightWrist: joint(0.66, wristY, wristConf),
  };
}

/** Reps completed so far by the waveform (each full period is one rep). */
export function completedReps(state: SimState, nowMs: number): number {
  if (state.repsStartedAt === null || nowMs <= state.repsStartedAt) return 0;
  const until = state.repsEndAt === null ? nowMs : Math.min(nowMs, state.repsEndAt);
  return Math.floor((until - state.repsStartedAt + 1e-6) / state.periodMs);
}

/** End time that finishes the push-up in progress at `nowMs` (so stopping never cuts a rep short). */
export function endOfCurrentRep(state: SimState, nowMs: number): number | null {
  if (state.repsStartedAt === null) return null;
  const done = Math.ceil((nowMs - state.repsStartedAt) / state.periodMs);
  return state.repsStartedAt + Math.max(done, 0) * state.periodMs;
}

export function gravityFor(phone: SimPhone): { x: number; y: number; z: number } {
  switch (phone) {
    case 'tilt':
      return { x: 0.38, y: 0.22, z: -0.9 };
    case 'lean':
      return { x: 0.16, y: 0.11, z: -0.98 };
    default:
      return { x: 0.05, y: 0.7, z: -0.7 };
  }
}

export function gravityIntervalMs(state: SimState): number {
  return state.stalled ? STALLED_GRAVITY_INTERVAL_MS : GRAVITY_INTERVAL_MS;
}
