import { isRepNumber, parseRepNumber, repNumber } from '../src/core';

describe('RepNumber', () => {
  it('accepts integer 1 and up', () => {
    expect(parseRepNumber(1)).toBe(1);
    expect(parseRepNumber(12)).toBe(12);
    expect(isRepNumber(1)).toBe(true);
    expect(repNumber(3)).toBe(3);
  });

  it('rejects 0, negatives, non-integers, and non-numbers at the boundary', () => {
    for (const bad of [0, -1, 1.5, NaN, Infinity, '1', null, undefined]) {
      expect(parseRepNumber(bad)).toBeNull();
      expect(isRepNumber(bad)).toBe(false);
    }
    expect(() => repNumber(0)).toThrow(/1-based/);
  });
});
