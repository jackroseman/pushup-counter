import { advancePoseCarry, carryPoseJoints, missingJoints, poseConfidence, poseUsable, shoulderWristSpan, type PoseSample } from '../src/core';
import { poseAt } from './helpers/poseAt';

describe('poseUsable', () => {
  it('needs only both shoulders and both wrists', () => {
    const noHead = { ...poseAt(0), nose: null, leftElbow: null, rightElbow: null };
    expect(poseUsable(noHead)).toBe(true);
    expect(missingJoints(noHead)).toBeNull();
    expect(poseConfidence(noHead)).toBeGreaterThan(0.3);
  });

  it('does not treat a missing nose as a missing joint', () => {
    expect(missingJoints({ ...poseAt(0), nose: null })).toBeNull();
  });
});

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

  it('expires carried shoulders and wrists after 400 ms of genuine misses', () => {
    const held: { lastGood: PoseSample | null } = { lastGood: null };
    const step = (raw: ReturnType<typeof poseAt>) => {
      const next = advancePoseCarry(held.lastGood, raw);
      held.lastGood = next.lastGood;
      return next.sample;
    };

    expect(poseUsable(step(poseAt(0)))).toBe(true);
    expect(held.lastGood?.t).toBe(0);

    // 33 ms frames, matching the live pose rate. Carried samples must not
    // refresh lastGood, or the 400 ms window never ends.
    for (let t = 33; t <= 396; t += 33) {
      const carried = step(poseAt(t, { drop: 0.9, shoulders: false, wrists: false }));
      expect(poseUsable(carried)).toBe(true);
      expect(held.lastGood?.t).toBe(0);
    }

    const expired = step(poseAt(429, { drop: 0.9, shoulders: false, wrists: false }));
    expect(poseUsable(expired)).toBe(false);
    expect(expired.leftShoulder?.confidence).toBeLessThan(0.3);
    expect(expired.leftWrist?.confidence).toBeLessThan(0.3);
    expect(held.lastGood?.t).toBe(0);
  });
});
