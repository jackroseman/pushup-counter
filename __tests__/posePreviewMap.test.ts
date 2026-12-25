import { previewPointFromVision } from '../src/core';

describe('previewPointFromVision', () => {
  const buffer = { width: 480, height: 640 };
  const bounds = { width: 360, height: 380 };

  it('puts a Vision top-center point near the top of the preview', () => {
    const p = previewPointFromVision(0.5, 0.9, buffer, bounds)!;
    expect(p.x).toBeCloseTo(180, 5);
    expect(p.y).toBeLessThan(bounds.height / 2);
  });

  it('puts a Vision bottom point near the bottom of the preview', () => {
    const p = previewPointFromVision(0.5, 0.1, buffer, bounds)!;
    expect(p.y).toBeGreaterThan(bounds.height / 2);
  });

  it('keeps left and right on the same sides as the mirrored selfie preview', () => {
    const left = previewPointFromVision(0.2, 0.5, buffer, bounds)!;
    const right = previewPointFromVision(0.8, 0.5, buffer, bounds)!;
    expect(left.x).toBeLessThan(right.x);
  });

  it('crops the overflowing axis equally under resizeAspectFill', () => {
    // 480x640 into 360x380: scale = max(360/480, 380/640) = 0.75, drawn 360x480, y overflow 50 each side.
    const top = previewPointFromVision(0.5, 1, buffer, bounds)!;
    const bottom = previewPointFromVision(0.5, 0, buffer, bounds)!;
    expect(top.y).toBeCloseTo(-50, 5);
    expect(bottom.y).toBeCloseTo(430, 5);
  });
});
