/**
 * Upper-body pose helpers. Joints are Vision-normalized 0...1 with origin at the bottom-left
 * of the camera image. Counting uses the shoulder-to-wrist vertical span, elbow angle, and
 * head height. Pure TypeScript so Jest can drive the same traces the phone records.
 */

export const JOINT_NAMES = [
  'nose',
  'leftShoulder',
  'rightShoulder',
  'leftElbow',
  'rightElbow',
  'leftWrist',
  'rightWrist',
] as const;

export type JointName = (typeof JOINT_NAMES)[number];

export interface JointPoint {
  x: number;
  y: number;
  confidence: number;
}

export type PoseJoints = Partial<Record<JointName, JointPoint | null>>;

export interface PoseSample extends PoseJoints {
  t: number;
}

export const DEFAULT_JOINT_CONFIDENCE = 0.3;

const finiteJoint = (j: JointPoint | null | undefined, floor: number): j is JointPoint =>
  !!j && Number.isFinite(j.x) && Number.isFinite(j.y) && Number.isFinite(j.confidence) && j.confidence >= floor;

export function jointOk(j: JointPoint | null | undefined, floor = DEFAULT_JOINT_CONFIDENCE): boolean {
  return finiteJoint(j, floor);
}

export function meanY(points: readonly JointPoint[]): number | null {
  if (!points.length) return null;
  return points.reduce((s, p) => s + p.y, 0) / points.length;
}

/** Both shoulders and both wrists meet the confidence floor, and the head is present. */
export function poseUsable(sample: PoseSample, floor = DEFAULT_JOINT_CONFIDENCE): boolean {
  return (
    jointOk(sample.nose, floor) &&
    jointOk(sample.leftShoulder, floor) &&
    jointOk(sample.rightShoulder, floor) &&
    jointOk(sample.leftWrist, floor) &&
    jointOk(sample.rightWrist, floor)
  );
}

export function shouldersVisible(sample: PoseSample, floor = DEFAULT_JOINT_CONFIDENCE): boolean {
  return jointOk(sample.leftShoulder, floor) && jointOk(sample.rightShoulder, floor);
}

export function wristsVisible(sample: PoseSample, floor = DEFAULT_JOINT_CONFIDENCE): boolean {
  return jointOk(sample.leftWrist, floor) && jointOk(sample.rightWrist, floor);
}

export function elbowsVisible(sample: PoseSample, floor = DEFAULT_JOINT_CONFIDENCE): boolean {
  return jointOk(sample.leftElbow, floor) && jointOk(sample.rightElbow, floor);
}

/** Mean pose confidence of the joints required to count. */
export function poseConfidence(sample: PoseSample): number {
  const joints = [sample.nose, sample.leftShoulder, sample.rightShoulder, sample.leftWrist, sample.rightWrist];
  const vals = joints.map((j) => (j && Number.isFinite(j.confidence) ? j.confidence : 0));
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

/**
 * Shoulder-to-wrist vertical span in normalized image height. Vision y grows upward, so a
 * plank top has shoulders above the wrists and a positive span. The span shrinks as the
 * chest drops toward the hands.
 */
export function shoulderWristSpan(sample: PoseSample, floor = DEFAULT_JOINT_CONFIDENCE): number | null {
  if (!poseUsable(sample, floor)) return null;
  const shoulders = meanY([sample.leftShoulder!, sample.rightShoulder!]);
  const wrists = meanY([sample.leftWrist!, sample.rightWrist!]);
  if (shoulders === null || wrists === null) return null;
  const span = shoulders - wrists;
  // A deep bottom can collapse the vertical span. Keep a tiny positive span so the
  // sample still counts as tracked depth instead of a lost pose.
  return span > 0.005 ? span : 0.005;
}

export const POSE_CARRY_MS = 400;

const CARRY_JOINTS: JointName[] = [
  'nose',
  'leftShoulder',
  'rightShoulder',
  'leftElbow',
  'rightElbow',
  'leftWrist',
  'rightWrist',
];

/**
 * Fill a brief joint dropout from the last confident sample. Floor push-ups often lose
 * shoulder confidence for a few frames at the bottom; dropping those frames cuts the
 * depth chart and grades the rep shallow.
 */
export function carryPoseJoints(
  previous: PoseSample | null,
  sample: PoseSample,
  floor = DEFAULT_JOINT_CONFIDENCE,
  maxAgeMs = POSE_CARRY_MS,
): PoseSample {
  if (!previous || sample.t - previous.t > maxAgeMs || sample.t < previous.t) return sample;
  const next: PoseSample = { ...sample };
  let carried = false;
  for (const name of CARRY_JOINTS) {
    if (jointOk(sample[name], floor)) continue;
    const held = previous[name];
    if (!jointOk(held, floor)) continue;
    next[name] = held;
    carried = true;
  }
  return carried ? next : sample;
}

/**
 * Carry brief dropouts, then remember only a genuine usable observation.
 * Storing a carried sample would refresh its timestamp every frame and keep
 * stale joints alive forever after the user leaves the frame.
 */
export function advancePoseCarry(
  lastGood: PoseSample | null,
  raw: PoseSample,
  floor = DEFAULT_JOINT_CONFIDENCE,
  maxAgeMs = POSE_CARRY_MS,
): { sample: PoseSample; lastGood: PoseSample | null } {
  const sample = carryPoseJoints(lastGood, raw, floor, maxAgeMs);
  return { sample, lastGood: poseUsable(raw, floor) ? raw : lastGood };
}

export function headHeight(sample: PoseSample, floor = DEFAULT_JOINT_CONFIDENCE): number | null {
  return jointOk(sample.nose, floor) ? sample.nose!.y : null;
}

export function shoulderHeight(sample: PoseSample, floor = DEFAULT_JOINT_CONFIDENCE): number | null {
  if (!shouldersVisible(sample, floor)) return null;
  return meanY([sample.leftShoulder!, sample.rightShoulder!]);
}

/** Interior angle at `b` in degrees, 180 = straight. */
export function angleDeg(a: JointPoint, b: JointPoint, c: JointPoint): number {
  const abx = a.x - b.x;
  const aby = a.y - b.y;
  const cbx = c.x - b.x;
  const cby = c.y - b.y;
  const den = Math.hypot(abx, aby) * Math.hypot(cbx, cby);
  if (!(den > 1e-9)) return 180;
  const cos = Math.max(-1, Math.min(1, (abx * cbx + aby * cby) / den));
  return (Math.acos(cos) * 180) / Math.PI;
}

export function elbowAngles(
  sample: PoseSample,
  floor = DEFAULT_JOINT_CONFIDENCE,
): { left: number | null; right: number | null; min: number | null } {
  const left =
    jointOk(sample.leftShoulder, floor) && jointOk(sample.leftElbow, floor) && jointOk(sample.leftWrist, floor)
      ? angleDeg(sample.leftShoulder!, sample.leftElbow!, sample.leftWrist!)
      : null;
  const right =
    jointOk(sample.rightShoulder, floor) && jointOk(sample.rightElbow, floor) && jointOk(sample.rightWrist, floor)
      ? angleDeg(sample.rightShoulder!, sample.rightElbow!, sample.rightWrist!)
      : null;
  const both = [left, right].filter((v): v is number => v !== null);
  return { left, right, min: both.length ? Math.min(...both) : null };
}

export type MissingJoints = 'wrists' | 'shoulders' | 'head' | 'pose' | null;

export function missingJoints(sample: PoseSample | null, floor = DEFAULT_JOINT_CONFIDENCE): MissingJoints {
  if (!sample) return 'pose';
  if (!jointOk(sample.nose, floor) && !shouldersVisible(sample, floor) && !wristsVisible(sample, floor)) return 'pose';
  if (!shouldersVisible(sample, floor)) return 'shoulders';
  if (!wristsVisible(sample, floor)) return 'wrists';
  if (!jointOk(sample.nose, floor)) return 'head';
  return null;
}
