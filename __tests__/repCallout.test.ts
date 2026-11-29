import { repCallout } from '../src/session/repCallout';

describe('repCallout (Count out loud)', () => {
  it('says the new count for a rep that counts, with the grade when it is not Full', () => {
    expect(repCallout({ quality: 'full', counts: true }, 4, true)).toBe('4');
    expect(repCallout({ quality: 'good', counts: true }, 5, true)).toBe('5, good');
  });

  it('says only "shallow" for a Shallow rep, which does not count', () => {
    expect(repCallout({ quality: 'shallow', counts: false }, 5, true)).toBe('shallow');
  });

  it('says nothing for a rep that fails a check, or with no grade', () => {
    expect(repCallout({ quality: 'full', counts: false }, 5, true)).toBeNull();
    expect(repCallout({ quality: null, counts: false }, 5, true)).toBeNull();
    expect(repCallout(null, 5, true)).toBeNull();
  });

  it('says nothing with Count out loud off', () => {
    expect(repCallout({ quality: 'full', counts: true }, 4, false)).toBeNull();
    expect(repCallout({ quality: 'shallow', counts: false }, 5, false)).toBeNull();
  });
});
