import { PoseCalibrator, Rep, RepDetector, advancePoseCarry, poseDropRatio, shoulderWristSpan } from '../src/core';
import { poseAt } from './helpers/poseAt';

const DT = 33;
const cal = (() => {
  const c = new PoseCalibrator();
  for (let i = 0; i < 20; i++) c.add(poseAt(i * DT));
  const r = c.finish();
  if (!r.ok) throw new Error('calibration failed');
  return r.calibration;
})();

function feed(det: RepDetector, samples: ReturnType<typeof poseAt>[]): Rep[] {
  const reps: Rep[] = [];
  for (const s of samples) {
    const r = det.onPose(s);
    if (r) reps.push(r);
  }
  return reps;
}

function ramp(from: number, to: number, steps: number, t0: number, extra: Parameters<typeof poseAt>[1] = {}): ReturnType<typeof poseAt>[] {
  return Array.from({ length: steps }, (_, i) => poseAt(t0 + (i + 1) * DT, { ...extra, drop: from + ((to - from) * (i + 1)) / steps }));
}

const hold = (drop: number, n: number, t0: number, extra: Parameters<typeof poseAt>[1] = {}) =>
  Array.from({ length: n }, (_, i) => poseAt(t0 + i * DT, { ...extra, drop }));

function pushup(bottom: number, t0: number, extra: Parameters<typeof poseAt>[1] = {}, down = 12, up = 12) {
  return [...ramp(0, bottom, down, t0, extra), ...hold(bottom, 3, t0 + down * DT, extra), ...ramp(bottom, 0, up, t0 + (down + 3) * DT, extra)];
}

describe('RepDetector - pose counting', () => {
  it('counts a clean front-view rep from the shoulder-to-wrist drop', () => {
    const det = new RepDetector({}, cal);
    const reps = feed(det, [...hold(0, 5, 0), ...pushup(0.98, 5 * DT)]);
    expect(reps).toHaveLength(1);
    expect(reps[0].quality).toBe('full');
  });

  it('counts a 45° rep from the vertical drop alone', () => {
    const det = new RepDetector({}, cal);
    const reps = feed(det, [...hold(0, 5, 0), ...pushup(0.75, 5 * DT, { elbowFlex: 50 })]);
    expect(reps).toHaveLength(1);
    expect(reps[0].quality).toBe('full');
  });

  it('does not count a shallow dip under the count line', () => {
    const det = new RepDetector({}, cal);
    const reps = feed(det, [...hold(0, 5, 0), ...pushup(0.15, 5 * DT)]);
    expect(reps).toHaveLength(0);
  });

  it('grades a dip between the count line and Good as Shallow', () => {
    const det = new RepDetector({}, cal);
    const reps = feed(det, [...hold(0, 5, 0), ...pushup(0.26, 5 * DT)]);
    expect(reps).toHaveLength(1);
    expect(reps[0].quality).toBe('shallow');
  });

  it('grades a real full push-up drop of about 35% as Good', () => {
    const det = new RepDetector({}, cal);
    const reps = feed(det, [...hold(0, 5, 0), ...pushup(0.35, 5 * DT)]);
    expect(reps).toHaveLength(1);
    expect(reps[0].quality).toBe('good');
  });

  it('does not count a head bob with no shoulder drop', () => {
    const det = new RepDetector({}, cal);
    const samples = [
      ...hold(0, 5, 0),
      ...Array.from({ length: 12 }, (_, i) => poseAt(5 * DT + (i + 1) * DT, { drop: 0.05, headDrop: 0.16, elbowFlex: 0 })),
      ...hold(0, 8, 5 * DT + 13 * DT),
    ];
    const reps = feed(det, samples);
    expect(reps.filter((r) => r.quality === 'full' || r.quality === 'good')).toHaveLength(0);
  });

  it('still counts a full rep when the head slides forward at the bottom', () => {
    const det = new RepDetector({}, cal);
    const down = Array.from({ length: 12 }, (_, i) =>
      poseAt(5 * DT + (i + 1) * DT, { drop: ((i + 1) / 12) * 0.98, headShiftX: 0.08 * ((i + 1) / 12) }),
    );
    const bottom = hold(0.98, 3, 5 * DT + 12 * DT, { headShiftX: 0.08 });
    const up = Array.from({ length: 12 }, (_, i) =>
      poseAt(5 * DT + 15 * DT + (i + 1) * DT, { drop: 0.98 - ((i + 1) / 12) * 0.98, headShiftX: 0.08 * (1 - (i + 1) / 12) }),
    );
    const reps = feed(det, [...hold(0, 5, 0), ...down, ...bottom, ...up]);
    expect(reps).toHaveLength(1);
    expect(reps[0].quality).toBe('full');
  });

  it('counts a full drop even when the nose is missing', () => {
    const det = new RepDetector({}, cal);
    const noNose = (s: ReturnType<typeof poseAt>) => ({ ...s, nose: null });
    const reps = feed(det, [...hold(0, 5, 0), ...pushup(0.98, 5 * DT)].map(noNose));
    expect(reps).toHaveLength(1);
    expect(reps[0].quality).toBe('full');
  });

  it('counts a full drop even when the elbows are missing', () => {
    const det = new RepDetector({}, cal);
    const reps = feed(det, [...hold(0, 5, 0), ...pushup(0.98, 5 * DT, { elbows: false })]);
    expect(reps).toHaveLength(1);
    expect(reps[0].quality).toBe('full');
  });

  it('calibrates from shoulders and wrists when the nose is missing', () => {
    const c = new PoseCalibrator();
    for (let i = 0; i < 20; i++) c.add({ ...poseAt(i * DT), nose: null, leftElbow: null, rightElbow: null });
    const r = c.finish();
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.calibration.topSpan).toBeGreaterThan(0.08);
  });

  it('requires calibration', () => {
    const det = new RepDetector();
    expect(feed(det, pushup(0.95, 0))).toHaveLength(0);
  });

  it('pauses new reps while wrists are missing, then counts after they return', () => {
    const det = new RepDetector({}, cal);
    let t = 0;
    feed(det, hold(0, 5, t));
    t = 5 * DT;
    feed(det, ramp(0, 0.5, 8, t));
    t += 8 * DT;
    const lost = Array.from({ length: 20 }, (_, i) => poseAt(t + i * DT, { drop: 0.9, wrists: false }));
    expect(feed(det, lost)).toHaveLength(0);
    t += 20 * DT;
    const back = feed(det, [...hold(0.9, 3, t), ...ramp(0.9, 0, 12, t + 3 * DT), ...hold(0, 4, t + 15 * DT)]);
    expect(back).toHaveLength(1);
    expect(back[0].quality === 'full' || back[0].quality === 'good').toBe(true);
  });

  it('does not count a new rep when wrists stay missing past the max gap', () => {
    const det = new RepDetector({}, cal);
    let t = 0;
    feed(det, hold(0, 5, t));
    t = 5 * DT;
    feed(det, ramp(0, 0.15, 8, t));
    t += 8 * DT;
    const lostFor = Math.ceil(2600 / DT);
    expect(feed(det, Array.from({ length: lostFor }, (_, i) => poseAt(t + i * DT, { drop: 0.9, wrists: false })))).toHaveLength(0);
    t += lostFor * DT;
    const back = feed(det, [...hold(0, 8, t)]);
    expect(back.filter((r) => r.quality === 'full' || r.quality === 'good')).toHaveLength(0);
  });

  it('keeps a deep bottom when shoulder confidence dips for a few frames', () => {
    const det = new RepDetector({}, cal);
    let last = poseAt(0);
    const push = (sample: ReturnType<typeof poseAt>) => {
      const next = advancePoseCarry(last, sample);
      last = next.lastGood ?? last;
      return det.onPose(next.sample);
    };
    for (const s of hold(0, 5, 0)) push(s);
    const down = ramp(0, 0.95, 12, 5 * DT);
    for (const s of down) push(s);
    const t = down[down.length - 1].t;
    const lost = Array.from({ length: 6 }, (_, i) => poseAt(t + (i + 1) * DT, { drop: 0.95, shoulders: false }));
    for (const s of lost) expect(push(s)).toBeNull();
    const up = ramp(0.95, 0, 12, lost[lost.length - 1].t);
    const reps = [...up, ...hold(0, 4, up[up.length - 1].t + DT)].map(push).filter((r): r is Rep => r !== null);
    expect(reps).toHaveLength(1);
    expect(reps[0].quality === 'full' || reps[0].quality === 'good').toBe(true);
    expect(reps[0].poseLostAtBottom).toBe(false);
  });

  it('counts two reps closer than the debounce as one', () => {
    const det = new RepDetector({ minRepIntervalMs: 2000 }, cal);
    const first = [...hold(0, 5, 0), ...pushup(0.98, 5 * DT)];
    const t1 = first[first.length - 1].t + DT;
    const second = pushup(0.98, t1);
    const reps = feed(det, [...first, ...second]);
    expect(reps).toHaveLength(1);
  });
});

describe('pose drop ratio', () => {
  it('is 0 at the calibrated top and grows as the span shrinks', () => {
    const top = shoulderWristSpan(poseAt(0))!;
    expect(poseDropRatio(top, top)).toBe(0);
    const bottom = shoulderWristSpan(poseAt(0, { drop: 0.9 }))!;
    expect(poseDropRatio(top, bottom)).toBeGreaterThan(0.85);
  });
});
