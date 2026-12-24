import { DEFAULT_TILT_OPTIONS, SetupTiltMonitor, gravityAngleDeg } from '../src/core';

const propped = { x: 0.05, y: 0.7, z: -0.7 };
const moved = { x: 0.4, y: 0.2, z: -0.9 };

describe('SetupTiltMonitor', () => {
  it('records the setup orientation after a short stable hold', () => {
    const m = new SetupTiltMonitor();
    let snap = m.add({ t: 0, ...propped });
    expect(snap.ready).toBe(false);
    snap = m.add({ t: DEFAULT_TILT_OPTIONS.readyHoldMs, ...propped });
    expect(snap.ready).toBe(true);
    expect(m.setupGravity).toMatchObject(propped);
  });

  it('trips when the phone leaves the setup tilt for the trip time', () => {
    const m = new SetupTiltMonitor();
    m.add({ t: 0, ...propped });
    m.add({ t: DEFAULT_TILT_OPTIONS.readyHoldMs, ...propped });
    m.add({ t: DEFAULT_TILT_OPTIONS.readyHoldMs + 20, ...moved });
    const snap = m.add({ t: DEFAULT_TILT_OPTIONS.readyHoldMs + 20 + DEFAULT_TILT_OPTIONS.tripHoldMs, ...moved });
    expect(snap.tripped).toBe(true);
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
