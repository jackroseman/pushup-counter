import { isReadyProfile, profileStatus, readyProfile, unknownProfile } from '../src/backend/profileStatus';
import type { Profile } from '../src/backend/profile';

const ready: Profile = { id: 'u1', username: 'sunny', displayName: 'Sunny', timeZone: 'America/New_York' };

describe('profileStatus', () => {
  it('is unknown when there is no user, even if a fetched row is sitting around', () => {
    expect(profileStatus(null, ready)).toEqual(unknownProfile);
    expect(profileStatus(null, null)).toEqual({ kind: 'unknown' });
    expect(profileStatus(null, undefined)).toEqual({ kind: 'unknown' });
  });

  it('is unknown while a signed-in fetch has not finished', () => {
    expect(profileStatus('u1', undefined)).toEqual({ kind: 'unknown' });
  });

  it('is needsUsername when signed in with no profile row', () => {
    expect(profileStatus('u1', null)).toEqual({ kind: 'needsUsername' });
  });

  it('is ready with the profile when the row exists', () => {
    const status = profileStatus('u1', ready);
    expect(status).toEqual({ kind: 'ready', profile: ready });
    expect(isReadyProfile(status)).toBe(true);
    expect(readyProfile(status)).toBe(ready);
  });

  it('readyProfile is undefined until the profile is ready', () => {
    expect(readyProfile({ kind: 'unknown' })).toBeUndefined();
    expect(readyProfile({ kind: 'needsUsername' })).toBeUndefined();
  });
});
