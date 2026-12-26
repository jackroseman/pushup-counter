import { shouldPlayRepSound } from '../src/session/repCallout';

describe('rep sound', () => {
  it('plays for a counted rep when Rep sound is on', () => {
    expect(shouldPlayRepSound({ counts: true }, true)).toBe(true);
  });

  it('stays silent for a Shallow or failed rep', () => {
    expect(shouldPlayRepSound({ counts: false }, true)).toBe(false);
    expect(shouldPlayRepSound(null, true)).toBe(false);
  });

  it('stays silent when Rep sound is off', () => {
    expect(shouldPlayRepSound({ counts: true }, false)).toBe(false);
  });
});
