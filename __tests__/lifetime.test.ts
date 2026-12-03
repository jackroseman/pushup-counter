import { lifetimeRepsFor } from '../src/progress/lifetime';

describe('Lifetime on You', () => {
  it('signed in, is the database number even when the phone holds sets the server does not have', () => {
    // 626 on the server; 111 more reps only on the phone must not be added (the 737 vs 626 report).
    expect(lifetimeRepsFor({ lifetimeReps: 626 }, 737)).toBe(626);
  });
  it('signed out, is whatever the phone has', () => {
    expect(lifetimeRepsFor(null, 111)).toBe(111);
  });
});
