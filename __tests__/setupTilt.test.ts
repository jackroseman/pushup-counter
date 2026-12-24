import { DEFAULT_TILT_OPTIONS, SETUP_TILT_OPTIONS, SetupTiltMonitor, gravityAngleDeg } from '../src/core';

const propped = { x: 0.05, y: 0.7, z: -0.7 };
const moved = { x: 0.4, y: 0.2, z: -0.9 };

function hold(m: SetupTiltMonitor, g: typeof propped, from: number, to: number, step = 50) {
  let snap = m.snapshot;
  for (let t = from; t <= to; t += step) snap = m.add({ t, ...g });
  return snap;
}

describe('SetupTiltMonitor', () => {
  it('records the setup orientation after a short stable hold', () => {
    const m = new SetupTiltMonitor();
    expect(hold(m, propped, 0, SETUP_TILT_OPTIONS.readyHoldMs - 50).ready).toBe(false);
    const snap = m.add({ t: SETUP_TILT_OPTIONS.readyHoldMs, ...propped });
    expect(snap.ready).toBe(true);
    expect(m.setupGravity).toMatchObject(propped);
  });

  it('does not treat a brief pause as a finished setup', () => {
    const m = new SetupTiltMonitor();
    const snap = hold(m, propped, 0, DEFAULT_TILT_OPTIONS.readyHoldMs);
    expect(snap.ready).toBe(false);
    expect(SETUP_TILT_OPTIONS.readyHoldMs).toBeGreaterThan(DEFAULT_TILT_OPTIONS.readyHoldMs);
  });

  it('trips when the phone leaves the setup tilt for the trip time', () => {
    const m = new SetupTiltMonitor();
    hold(m, propped, 0, SETUP_TILT_OPTIONS.readyHoldMs);
    const start = SETUP_TILT_OPTIONS.readyHoldMs + 20;
    m.add({ t: start, ...moved });
    const snap = m.add({ t: start + DEFAULT_TILT_OPTIONS.tripHoldMs, ...moved });
    expect(snap.tripped).toBe(true);
  });

  it('keeps the phone-moved trip angle and hold', () => {
    expect(SETUP_TILT_OPTIONS.tripMinDeg).toBe(DEFAULT_TILT_OPTIONS.tripMinDeg);
    expect(SETUP_TILT_OPTIONS.tripHoldMs).toBe(DEFAULT_TILT_OPTIONS.tripHoldMs);
    expect(DEFAULT_TILT_OPTIONS).toMatchObject({ tripMinDeg: 15, tripHoldMs: 200 });
  });

  it('does not trip on a one-sample blip', () => {
    const m = new SetupTiltMonitor();
    m.lock(propped);
    m.add({ t: 0, ...moved });
    expect(m.add({ t: 40, ...propped }).tripped).toBe(false);
  });

  it('measures the angle between two gravity vectors', () => {
    expect(gravityAngleDeg(propped, propped)).toBeCloseTo(0, 5);
    expect(gravityAngleDeg(propped, moved)!).toBeGreaterThan(15);
  });
});
