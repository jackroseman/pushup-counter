/**
 * The preview's sensor simulator must produce signals the app's real rep counter counts exactly,
 * or recordings would show wrong numbers. Feeds the simulator waveform into RepDetector.
 */
import { PoseCalibrator, RepDetector } from '../../../src/core';
import { DEFAULT_SIM_STATE, POSE_INTERVAL_MS, SimState, completedReps, endOfCurrentRep, gravityFor, poseDropAt, poseSampleAt } from '../simulator/signals';
import { gravityAngleDeg } from '../../../src/core/setupTilt';

function calibrate() {
  const c = new PoseCalibrator();
  for (let t = 0; t < 20 * POSE_INTERVAL_MS; t += POSE_INTERVAL_MS) {
    const s = poseSampleAt(DEFAULT_SIM_STATE, t);
    c.add({ t, ...s });
  }
  const r = c.finish();
  if (!r.ok) throw new Error('preview calibration failed');
  return r.calibration;
}

function countReps(state: SimState, untilMs: number): number {
  const det = new RepDetector({}, calibrate());
  for (let t = 0; t <= untilMs; t += POSE_INTERVAL_MS) {
    const s = poseSampleAt(state, t);
    det.onPose({ t, ...s });
  }
  return det.count;
}

describe('preview sensor simulator', () => {
  it.each([
    [7, 1100],
    [38, 900],
    [5, 2200],
  ])('%i push-ups at %i ms each are counted as exactly that many', (count, periodMs) => {
    const state: SimState = { ...DEFAULT_SIM_STATE, periodMs, repsStartedAt: 1000, repsEndAt: 1000 + count * periodMs };
    const end = 1000 + count * periodMs + 2000;
    expect(completedReps(state, end)).toBe(count);
    expect(countReps(state, end)).toBe(count);
  });

  it('holds at the top while reps are off', () => {
    expect(poseDropAt(DEFAULT_SIM_STATE, 5000)).toBe(0);
    expect(countReps(DEFAULT_SIM_STATE, 10000)).toBe(0);
  });

  it('stopping mid push-up finishes that push-up first', () => {
    const state: SimState = { ...DEFAULT_SIM_STATE, periodMs: 1000, repsStartedAt: 0 };
    state.repsEndAt = endOfCurrentRep(state, 3400);
    expect(state.repsEndAt).toBe(4000);
    expect(countReps(state, 7000)).toBe(4);
  });

  it('records a stable setup orientation and trips after the phone moves', () => {
    const setup = gravityFor('flat');
    const moved = gravityFor('tilt');
    expect(gravityAngleDeg(setup, setup)).toBeCloseTo(0, 5);
    expect(gravityAngleDeg(setup, moved)!).toBeGreaterThan(15);
  });
});
