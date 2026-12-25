import { CalibrationGuide, HoldTracker, evaluatePose } from '../src/core';
import { poseAt } from './helpers/poseAt';

describe('evaluatePose', () => {
  it('asks for the upper body when nothing is tracked', () => {
    expect(evaluatePose(null).hint).toBe('find-pose');
    expect(evaluatePose(null).ok).toBe(false);
  });

  it('passes a top position with shoulders, wrists, and straight arms', () => {
    const g = evaluatePose(poseAt(0));
    expect(g).toMatchObject({ pose: 'ok', shoulders: 'ok', wrists: 'ok', light: 'ok', ok: true, hint: null });
  });

  it('does not ask for the head when the nose is missing', () => {
    const g = evaluatePose({ ...poseAt(0), nose: null });
    expect(g.ok).toBe(true);
    expect(g.hint).toBeNull();
    expect(g.message).not.toMatch(/head|nose/i);
  });

  it('names missing wrists', () => {
    const g = evaluatePose(poseAt(0, { wrists: false }));
    expect(g.hint).toBe('missing-wrists');
    expect(g.wrists).toBe('bad');
    expect(g.ok).toBe(false);
  });

  it('names missing shoulders', () => {
    expect(evaluatePose(poseAt(0, { shoulders: false })).hint).toBe('missing-shoulders');
  });

  it('asks for light when confidence stays low', () => {
    const g = evaluatePose(poseAt(0, { confidence: 0.1 }));
    expect(g.hint).toBe('need-light');
    expect(g.message).toMatch(/Need more light/);
  });

  it('asks to straighten the arms when elbows are bent', () => {
    expect(evaluatePose(poseAt(0, { drop: 0.6, elbowFlex: 80 })).hint).toBe('straighten-arms');
  });
});

describe('HoldTracker', () => {
  it('completes a steady hold', () => {
    const h = new HoldTracker({ holdMs: 200, maxStdDev: 0.02, maxGapMs: 400, minSamplesForStd: 3 });
    let last = h.add(0, 0.34, true);
    for (let t = 40; t <= 240; t += 40) last = h.add(t, 0.34, true);
    expect(last.done).toBe(true);
  });

  it('resets when the pose is lost', () => {
    const h = new HoldTracker();
    h.add(0, 0.34, true);
    expect(h.add(40, 0.34, false, false).reset).toBe('lost');
  });
});

function closePose(t: number) {
  const s = poseAt(t);
  const joint = (x: number, y: number) => ({ x, y, confidence: 0.95 });
  return {
    ...s,
    nose: joint(0.5, 0.98),
    leftShoulder: joint(0.38, 0.94),
    rightShoulder: joint(0.62, 0.94),
    leftElbow: joint(0.36, 0.5),
    rightElbow: joint(0.64, 0.5),
    leftWrist: joint(0.34, 0.04),
    rightWrist: joint(0.66, 0.04),
  };
}

describe('CalibrationGuide', () => {
  it('locks after a steady top hold', () => {
    const g = new CalibrationGuide();
    let snap = g.add(poseAt(0));
    for (let t = 33; t <= 2100; t += 33) snap = g.add(poseAt(t));
    expect(snap.result?.ok).toBe(true);
    expect(g.locked).toBe(true);
  });

  it('reaches a full hold instead of stopping just under 1', () => {
    const g = new CalibrationGuide();
    let snap = g.add(poseAt(0));
    for (let t = 33; t <= 1960; t += 33) snap = g.add(poseAt(t));
    expect(snap.progress).toBeGreaterThan(0.97);
    expect(snap.progress).toBeLessThan(1);
    expect(snap.result).toBeNull();
    snap = g.add(poseAt(2000));
    expect(snap.progress).toBe(1);
    expect(snap.result?.ok).toBe(true);
    expect(g.locked).toBe(true);
  });

  it('does not fill the hold when the camera is too close to calibrate', () => {
    const g = new CalibrationGuide();
    let snap = g.add(closePose(0));
    for (let t = 33; t <= 2100; t += 33) snap = g.add(closePose(t));
    expect(snap.pose.ok).toBe(false);
    expect(snap.pose.hint).toBe('too-close');
    expect(snap.progress).toBe(0);
    expect(snap.result).toBeNull();
    expect(g.locked).toBe(false);
  });
});
