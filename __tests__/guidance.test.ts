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

describe('CalibrationGuide', () => {
  it('locks after a steady top hold', () => {
    const g = new CalibrationGuide();
    let snap = g.add(poseAt(0));
    for (let t = 33; t <= 2100; t += 33) snap = g.add(poseAt(t));
    expect(snap.result?.ok).toBe(true);
    expect(g.locked).toBe(true);
  });
});
