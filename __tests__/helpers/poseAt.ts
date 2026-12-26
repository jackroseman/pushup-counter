import type { JointPoint, PoseSample } from '../../src/core';

const joint = (x: number, y: number, confidence = 0.95): JointPoint => ({ x, y, confidence });

export interface PosePoseOptions {
  drop?: number;
  elbowFlex?: number;
  headDrop?: number;
  headShiftX?: number;
  wrists?: boolean;
  shoulders?: boolean;
  elbows?: boolean;
  confidence?: number;
}

/** Synthetic upper-body sample. `drop` 0 is the top, 1 is a full collapse of the span. */
export function poseAt(t: number, o: PosePoseOptions = {}): PoseSample {
  const drop = o.drop ?? 0;
  const conf = o.confidence ?? 0.95;
  const topShoulder = 0.62;
  const wristY = 0.28;
  const span = topShoulder - wristY;
  const shoulderY = topShoulder - drop * span;
  const flex = o.elbowFlex ?? drop * 80;
  const bend = flex / 500;
  const midY = (shoulderY + wristY) / 2;
  const headY = 0.74 - (o.headDrop ?? drop * 0.08);
  return {
    t,
    nose: joint(0.5 + (o.headShiftX ?? 0), headY, conf),
    leftShoulder: o.shoulders === false ? joint(0.38, shoulderY, 0.05) : joint(0.38, shoulderY, conf),
    rightShoulder: o.shoulders === false ? joint(0.62, shoulderY, 0.05) : joint(0.62, shoulderY, conf),
    leftElbow: o.elbows === false ? null : joint(0.36 - bend, midY, conf),
    rightElbow: o.elbows === false ? null : joint(0.64 + bend, midY, conf),
    leftWrist: o.wrists === false ? joint(0.34, wristY, 0.05) : joint(0.34, wristY, conf),
    rightWrist: o.wrists === false ? joint(0.66, wristY, 0.05) : joint(0.66, wristY, conf),
  };
}
