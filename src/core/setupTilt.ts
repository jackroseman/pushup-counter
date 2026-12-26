/**
 * Propped-phone check. Record gravity at setup, then trip when the phone leaves that
 * orientation by more than the trip angle, held for the trip time. Floor vibration still
 * cannot end a set: only the gravity direction is used.
 */

import { DEFAULT_TILT_OPTIONS, type GravitySample, type TiltOptions } from './tilt';

/**
 * Setup uses the same phone-moved trip as the set. The ready hold is longer so a brief
 * pause while the phone is still in hand does not open the camera.
 */
export const SETUP_TILT_OPTIONS: TiltOptions = {
  ...DEFAULT_TILT_OPTIONS,
  readyHoldMs: 2000,
};

const DEG = 180 / Math.PI;

export interface SetupTiltSnapshot {
  readyProgress: number;
  ready: boolean;
  tripped: boolean;
  deltaDeg: number | null;
}

function norm(g: { x: number; y: number; z: number }): number {
  return Math.sqrt(g.x * g.x + g.y * g.y + g.z * g.z);
}

export function gravityAngleDeg(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number | null {
  const na = norm(a);
  const nb = norm(b);
  if (na < 0.2 || nb < 0.2) return null;
  const dot = (a.x * b.x + a.y * b.y + a.z * b.z) / (na * nb);
  return Math.acos(Math.max(-1, Math.min(1, dot))) * DEG;
}

export class SetupTiltMonitor {
  private lastT: number | null = null;
  private stableSince: number | null = null;
  private lastG: { x: number; y: number; z: number } | null = null;
  private setup: { x: number; y: number; z: number } | null = null;
  private tiltedSince: number | null = null;
  private snap: SetupTiltSnapshot = SetupTiltMonitor.empty();

  constructor(private readonly o: TiltOptions = SETUP_TILT_OPTIONS) {}

  private static empty(): SetupTiltSnapshot {
    return { readyProgress: 0, ready: false, tripped: false, deltaDeg: null };
  }

  get snapshot(): SetupTiltSnapshot {
    return this.snap;
  }

  get setupGravity(): { x: number; y: number; z: number } | null {
    return this.setup;
  }

  reset(): void {
    this.lastT = null;
    this.stableSince = null;
    this.lastG = null;
    this.setup = null;
    this.tiltedSince = null;
    this.snap = SetupTiltMonitor.empty();
  }

  /** Hold the current orientation as the setup pose without waiting. */
  lock(g: { x: number; y: number; z: number }): void {
    this.setup = { x: g.x, y: g.y, z: g.z };
    this.snap = { ...this.snap, ready: true, readyProgress: 1, tripped: false, deltaDeg: 0 };
  }

  add(s: GravitySample): SetupTiltSnapshot {
    if (![s.x, s.y, s.z, s.t].every(Number.isFinite) || norm(s) < 0.2) return this.snap;

    if (this.lastT !== null && (s.t - this.lastT > this.o.maxGapMs || s.t < this.lastT)) {
      this.stableSince = null;
      this.tiltedSince = null;
    }
    this.lastT = s.t;

    if (!this.setup) {
      const moved = this.lastG ? (gravityAngleDeg(this.lastG, s) ?? 99) > this.o.readyMaxDeg : false;
      this.lastG = { x: s.x, y: s.y, z: s.z };
      if (moved) this.stableSince = s.t;
      else this.stableSince ??= s.t;
      const readyProgress =
        this.stableSince === null ? 0 : this.o.readyHoldMs <= 0 ? 1 : Math.min(1, (s.t - this.stableSince) / this.o.readyHoldMs);
      const ready = readyProgress >= 1;
      if (ready) this.setup = { x: s.x, y: s.y, z: s.z };
      this.snap = { readyProgress, ready, tripped: false, deltaDeg: 0 };
      return this.snap;
    }

    const delta = gravityAngleDeg(this.setup, s);
    this.lastG = { x: s.x, y: s.y, z: s.z };
    if (delta !== null && delta > this.o.tripMinDeg) this.tiltedSince ??= s.t;
    else this.tiltedSince = null;
    const tripped = this.snap.tripped || (this.tiltedSince !== null && s.t - this.tiltedSince >= this.o.tripHoldMs);
    this.snap = { readyProgress: 1, ready: true, tripped, deltaDeg: delta };
    return this.snap;
  }
}
