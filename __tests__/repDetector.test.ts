import { RepDetector, Rep } from '../src/core';

// Scale: top 0.5 m down to the shared 0.178 m anchor bottom, so ratio r sits at 0.5 - 0.322 r.
// Full >= 0.90 (0.21 m), Good >= 0.70 (0.27 m), count >= 0.40 (0.37 m), top zone <= 0.25 (0.42 m).
const TOP = 0.5;
const cal = { topDistance: TOP };
const DT = 33;

/** Feed a face-distance trajectory at ~30 Hz starting at t0; returns completed reps and end time. */
function feedFace(det: RepDetector, distances: (number | null)[], t0: number, dtMs = DT): { reps: Rep[]; t: number } {
  const reps: Rep[] = [];
  let t = t0;
  for (const d of distances) {
    const r = det.onFaceDistance(d, d !== null, t);
    if (r) reps.push(r);
    t += dtMs;
  }
  return { reps, t };
}

function ramp(from: number, to: number, steps: number): number[] {
  return Array.from({ length: steps }, (_, i) => from + ((to - from) * (i + 1)) / steps);
}

const hold = (d: number, n: number) => Array(n).fill(d);
const pushup = (bottom: number, down = 12, up = 12) => [...ramp(TOP, bottom, down), ...hold(bottom, 3), ...ramp(bottom, TOP, up)];

describe('RepDetector - depth counting (the only mode)', () => {
  it('counts and scores reps from face distance alone', () => {
    const det = new RepDetector({}, cal);
    let t = 0;
    const all: Rep[] = [];
    for (const bottom of [0.19, 0.24, 0.34, 0.4]) {
      const r = feedFace(det, [...hold(TOP, 5), ...pushup(bottom)], t);
      all.push(...r.reps);
      t = r.t;
    }
    // ratios ~0.96 full, ~0.81 good, ~0.50 shallow, ~0.31 too shallow -> not counted
    expect(all.map((r) => r.quality)).toEqual(['full', 'good', 'shallow']);
    expect(det.count).toBe(3);
  });

  it('requires calibration', () => {
    const det = new RepDetector();
    const { reps } = feedFace(det, pushup(0.15), 0);
    expect(reps).toHaveLength(0);
  });

  it('records rep timing: descent, ascent, interval', () => {
    const det = new RepDetector({}, cal);
    let { t } = feedFace(det, hold(TOP, 5), 0);
    const r1 = feedFace(det, pushup(0.15, 15, 10), t);
    ({ t } = r1);
    ({ t } = feedFace(det, hold(TOP, 10), t));
    const r2 = feedFace(det, pushup(0.15, 15, 10), t);
    const [a] = r1.reps;
    const [b] = r2.reps;
    expect(a.intervalMs).toBeNull();
    // ~15 samples down (+ smoothing lag), ~10 up
    expect(a.descentMs!).toBeGreaterThan(400);
    expect(a.descentMs!).toBeLessThan(700);
    expect(a.ascentMs!).toBeGreaterThan(250);
    expect(a.ascentMs!).toBeLessThan(600);
    expect(a.startedAt!).toBeLessThan(a.bottomAt!);
    expect(b.intervalMs).toBe(b.timestamp - a.timestamp);
    expect(b.intervalMs!).toBeGreaterThan(1000);
  });

  it('debounces reps closer than minRepIntervalMs', () => {
    const det = new RepDetector({ minRepIntervalMs: 2000 }, cal);
    let { t } = feedFace(det, hold(TOP, 3), 0);
    const r1 = feedFace(det, pushup(0.15, 5, 5), t);
    const r2 = feedFace(det, pushup(0.15, 5, 5), r1.t);
    expect(r1.reps).toHaveLength(1);
    expect(r2.reps).toHaveLength(0);
  });

  it('median smoothing rejects a single-sample spike', () => {
    const det = new RepDetector({}, cal);
    const { reps } = feedFace(det, [0.5, 0.5, 0.5, 0.45, 0.05, 0.44, 0.3, 0.2, 0.2, 0.2, ...ramp(0.2, 0.5, 10)], 0);
    expect(reps).toHaveLength(1);
    expect(reps[0].bottomDistance).toBeCloseTo(0.2, 2);
  });
});

describe('RepDetector - no rep without a descent (#99)', () => {
  it('a face that stays in the top zone never counts a rep, however long the set', () => {
    const det = new RepDetector({}, cal);
    const jitter = Array.from({ length: 300 }, (_, i) => TOP - (i % 7) * 0.004); // within 3 cm of the top
    const { reps } = feedFace(det, jitter, 0);
    expect(reps).toHaveLength(0);
  });

  it('losing the face at the top and finding it at the top counts nothing', () => {
    const det = new RepDetector({}, cal);
    let { t } = feedFace(det, hold(TOP, 10), 0);
    for (let i = 0; i < 5; i++) {
      ({ t } = feedFace(det, Array<number | null>(20).fill(null), t)); // 660 ms gap, like a chest over the phone
      ({ t } = feedFace(det, hold(TOP, 10), t));
    }
    expect(det.count).toBe(0);
  });

  it('losing the face at the bottom still counts once if deep enough', () => {
    const det = new RepDetector({}, cal);
    let { t } = feedFace(det, [...hold(TOP, 3), ...ramp(TOP, 0.24, 10)], 0); // ratio ~0.77 -> good
    ({ t } = feedFace(det, [null, null, null, null], t));
    const { reps } = feedFace(det, ramp(0.3, TOP, 10), t);
    expect(reps).toHaveLength(1);
    expect(reps[0].quality).toBe('good');
    expect(reps[0].faceLostAtBottom).toBe(true);
  });

  it('reset clears everything', () => {
    const det = new RepDetector({}, cal);
    feedFace(det, [...hold(TOP, 3), ...pushup(0.15)], 0);
    expect(det.count).toBe(1);
    det.reset();
    expect(det.count).toBe(0);
    expect(det.reps).toHaveLength(0);
  });
});

/** One untracked sample, as the native module sends at the start of a gap, then nothing. */
function gap(det: RepDetector, t: number, ms: number): number {
  det.onFaceDistance(null, false, t);
  return t + ms;
}

describe('RepDetector - tracking gaps', () => {
  it('counts a rep whose face was lost early on the way down and came back at the top (Good, inferred)', () => {
    const det = new RepDetector({}, cal);
    let { t } = feedFace(det, [...hold(TOP, 5), ...ramp(TOP, 0.42, 3), ...ramp(0.42, 0.4, 2)], 0); // ~31% deep
    t = gap(det, t, 500);
    const { reps } = feedFace(det, hold(TOP, 3), t);
    expect(reps).toHaveLength(1);
    expect(reps[0].depthInferred).toBe(true);
    expect(reps[0].faceLostAtBottom).toBe(true);
    expect(reps[0].quality).toBe('good');
    // The recorded bottom is the deepest tracked distance, not a guess.
    expect(reps[0].bottomDistance!).toBeGreaterThan(0.37);
  });

  it('a loss near the phone after a clean descent is a normal bottom and can grade Full', () => {
    const det = new RepDetector({}, cal);
    let { t } = feedFace(det, [...hold(TOP, 5), ...ramp(TOP, 0.19, 10)], 0);
    t = gap(det, t, 600);
    const { reps } = feedFace(det, hold(TOP, 3), t);
    expect(reps).toHaveLength(1);
    expect(reps[0].depthInferred).toBe(false);
    expect(reps[0].faceLostAtBottom).toBe(true);
    expect(reps[0].quality).toBe('full');
  });

  it('losing the face in the top zone never starts a rep', () => {
    const det = new RepDetector({}, cal);
    let { t } = feedFace(det, hold(TOP, 10), 0);
    t = gap(det, t, 1000);
    feedFace(det, hold(TOP, 5), t);
    expect(det.count).toBe(0);
  });

  it('a gap longer than maxGapMs does not count a rep', () => {
    const det = new RepDetector({}, cal);
    let { t } = feedFace(det, [...hold(TOP, 5), ...ramp(TOP, 0.4, 5)], 0);
    t = gap(det, t, 2600);
    feedFace(det, hold(TOP, 3), t);
    expect(det.count).toBe(0);
  });

  it('a gap shorter than minGapMs does not count a rep', () => {
    const det = new RepDetector({}, cal);
    let { t } = feedFace(det, [...hold(TOP, 5), ...ramp(TOP, 0.4, 5)], 0);
    t = gap(det, t, 100);
    feedFace(det, hold(TOP, 3), t);
    expect(det.count).toBe(0);
  });

  it('losing the face while moving away from the camera does not count', () => {
    const det = new RepDetector({}, cal);
    // Tracked shallow dip (~31%), then the face heads back up and is lost on the way.
    let { t } = feedFace(det, [...hold(TOP, 5), ...ramp(TOP, 0.4, 6), ...ramp(0.4, 0.41, 3)], 0);
    t = gap(det, t, 500);
    feedFace(det, hold(TOP, 3), t);
    expect(det.count).toBe(0);
  });

  it('a fully tracked shallow dip does not count', () => {
    const det = new RepDetector({}, cal);
    feedFace(det, [...hold(TOP, 5), ...ramp(TOP, 0.45, 8), ...ramp(0.45, TOP, 8)], 0); // ~16%
    expect(det.count).toBe(0);
  });

  it('a raw sample past the count line counts even if the median lags it before the gap', () => {
    const det = new RepDetector({}, cal);
    // Smoothed tops out at 0.38 (below the count line); the last raw sample is 0.30 (~62%).
    let { t } = feedFace(det, [...hold(TOP, 5), 0.44, 0.38, 0.3], 0);
    t = gap(det, t, 500);
    const { reps } = feedFace(det, hold(TOP, 3), t);
    expect(reps).toHaveLength(1);
    expect(reps[0].depthInferred).toBe(false);
  });

  it('found again while still deep, then up to the top: counts once', () => {
    const det = new RepDetector({}, cal);
    let { t } = feedFace(det, [...hold(TOP, 5), ...ramp(TOP, 0.4, 5)], 0);
    t = gap(det, t, 700);
    const { reps } = feedFace(det, [...hold(0.3, 3), ...ramp(0.3, TOP, 8), ...hold(TOP, 5)], t);
    expect(reps).toHaveLength(1);
    expect(det.count).toBe(1);
    expect(reps[0].depthInferred).toBe(false);
  });

  it('a new descent after the gap cancels the bridge (shallow dip, no rep)', () => {
    const det = new RepDetector({}, cal);
    let { t } = feedFace(det, [...hold(TOP, 5), ...ramp(TOP, 0.4, 5)], 0);
    t = gap(det, t, 500);
    // Back at 0.41 m, then down again to 0.38 m (still shallow), then up.
    feedFace(det, [0.41, 0.41, ...ramp(0.41, 0.38, 3), ...ramp(0.38, TOP, 6), ...hold(TOP, 3)], t);
    expect(det.count).toBe(0);
  });

  it('two fast reps through gaps both count; two closer than the debounce count once', () => {
    const fast = (det: RepDetector, t0: number) => {
      let { t } = feedFace(det, [...ramp(TOP, 0.4, 4)], t0);
      t = gap(det, t, 300);
      return feedFace(det, hold(TOP, 2), t);
    };
    const det = new RepDetector({}, cal);
    let { t } = feedFace(det, hold(TOP, 5), 0);
    const a = fast(det, t);
    ({ t } = feedFace(det, hold(TOP, 4), a.t));
    const b = fast(det, t);
    expect(a.reps.length + b.reps.length).toBe(2);
    expect([...a.reps, ...b.reps].every((r) => r.depthInferred)).toBe(true);

    const slow = new RepDetector({ minRepIntervalMs: 2000 }, cal);
    ({ t } = feedFace(slow, hold(TOP, 5), 0));
    const c = fast(slow, t);
    const d = fast(slow, c.t);
    expect(c.reps.length + d.reps.length).toBe(1);
  });
});
