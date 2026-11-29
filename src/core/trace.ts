/**
 * A recorded face-distance trace: [msSinceSetStart, distanceMeters | null] pairs.
 * null = face not tracked during that bucket. Stored with each set (~10 Hz). Every bucket of a
 * tracking gap is written as null, so a gap's length is visible in the trace.
 */
export type TracePoint = [number, number | null];

export interface TraceRecorderOptions {
  /** Bucket size in ms (100 ms = 10 Hz). */
  bucketMs: number;
  /** When exceeded, the trace is halved in resolution so very long sets stay small. */
  maxPoints: number;
}

export const DEFAULT_TRACE_OPTIONS: TraceRecorderOptions = { bucketMs: 100, maxPoints: 3000 };

const round4 = (v: number) => Math.round(v * 10000) / 10000;

/** Downsamples ~30 Hz face-distance samples into fixed-size buckets (mean of tracked samples). */
export class TraceRecorder {
  private recorded: TracePoint[] = [];
  private bucketMs: number;
  private bucket = -1;
  private sum = 0;
  private n = 0;
  /** The last sample was untracked (the native module sends one, then nothing until the face is back). */
  private lost = false;
  private samples = 0;

  constructor(
    private readonly startAt: number,
    private readonly options: TraceRecorderOptions = DEFAULT_TRACE_OPTIONS
  ) {
    this.bucketMs = options.bucketMs;
  }

  get resolutionMs(): number {
    return this.bucketMs;
  }

  add(distance: number | null, timestamp: number): void {
    const t = timestamp - this.startAt;
    if (t < 0) return;
    const b = Math.floor(t / this.bucketMs);
    if (b !== this.bucket) {
      this.flush();
      if (this.lost) this.fillGap(t);
      this.bucket = Math.floor(t / this.bucketMs);
    }
    this.samples += 1;
    const tracked = distance !== null && Number.isFinite(distance) && distance > 0;
    this.lost = !tracked;
    if (tracked) {
      this.sum += distance;
      this.n += 1;
    }
  }

  /**
   * Face samples received per second between the set start and endAt (tracked and untracked).
   * Null when there is too little to measure.
   */
  sampleHz(endAt: number): number | null {
    const seconds = (endAt - this.startAt) / 1000;
    if (!(seconds >= 1) || this.samples === 0) return null;
    return Math.round((this.samples / seconds) * 10) / 10;
  }

  /** The trace so far, including the open bucket, without closing it (for judging reps live). */
  snapshot(): TracePoint[] {
    if (this.bucket < 0) return this.recorded.slice();
    return [...this.recorded, [this.bucket * this.bucketMs, this.n ? round4(this.sum / this.n) : null]];
  }

  /** Returns the trace so far (including the open bucket). */
  finish(): TracePoint[] {
    this.flush();
    return this.recorded.slice();
  }

  private flush(): void {
    if (this.bucket < 0) return;
    this.recorded.push([this.bucket * this.bucketMs, this.n ? round4(this.sum / this.n) : null]);
    this.bucket = -1;
    this.sum = 0;
    this.n = 0;
    if (this.recorded.length > this.options.maxPoints) this.decimate();
  }

  /** Writes null for each untracked bucket between the last point and the bucket holding t. */
  private fillGap(t: number): void {
    for (;;) {
      const last = this.recorded[this.recorded.length - 1];
      if (!last) return;
      const next = last[0] + this.bucketMs;
      if (next >= Math.floor(t / this.bucketMs) * this.bucketMs) return;
      this.recorded.push([next, null]);
      if (this.recorded.length > this.options.maxPoints) this.decimate();
    }
  }

  private decimate(): void {
    const out: TracePoint[] = [];
    for (let i = 0; i < this.recorded.length; i += 2) {
      const a = this.recorded[i];
      const b = this.recorded[i + 1];
      const vals = [a[1], b?.[1]].filter((v): v is number => v !== null && v !== undefined);
      out.push([a[0], vals.length ? round4(vals.reduce((x, y) => x + y, 0) / vals.length) : null]);
    }
    this.recorded = out;
    this.bucketMs *= 2;
  }
}
