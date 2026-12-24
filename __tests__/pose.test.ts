import { carryPoseJoints, poseUsable, shoulderWristSpan } from '../src/core';
import { poseAt } from './helpers/poseAt';

describe('shoulderWristSpan', () => {
  it('keeps a tiny positive span at a collapsed bottom instead of dropping the sample', () => {
    const bottom = poseAt(0, { drop: 1 });
    expect(poseUsable(bottom)).toBe(true);
    expect(shoulderWristSpan(bottom)).toBe(0.005);
  });
});

describe('carryPoseJoints', () => {
  it('fills a brief shoulder dropout from the last confident sample', () => {
    const top = poseAt(0);
    const dipped = poseAt(100, { drop: 0.9, shoulders: false });
    expect(poseUsable(dipped)).toBe(false);
    const carried = carryPoseJoints(top, dipped);
    expect(poseUsable(carried)).toBe(true);
    expect(carried.leftShoulder?.confidence).toBeGreaterThanOrEqual(0.3);
    expect(shoulderWristSpan(carried)).not.toBeNull();
  });

  it('does not carry joints after the hold window', () => {
    const top = poseAt(0);
    const late = poseAt(500, { drop: 0.9, shoulders: false });
    expect(poseUsable(carryPoseJoints(top, late))).toBe(false);
  });
});
