import type { Profile } from './profile';

/** Published identity profile state. Signed-out is always `unknown`. */
export type ProfileStatus =
  | { kind: 'unknown' }
  | { kind: 'needsUsername' }
  | { kind: 'ready'; profile: Profile };

export const unknownProfile = { kind: 'unknown' } as const satisfies ProfileStatus;

/**
 * Map the fetch tri-state onto the published union. No user id forces `unknown`,
 * matching the previous `userId ? profile : undefined` behavior.
 */
export function profileStatus(userId: string | null, fetched: Profile | null | undefined): ProfileStatus {
  if (!userId || fetched === undefined) return { kind: 'unknown' };
  if (fetched === null) return { kind: 'needsUsername' };
  return { kind: 'ready', profile: fetched };
}

export function readyProfile(status: ProfileStatus): Profile | undefined {
  return status.kind === 'ready' ? status.profile : undefined;
}

export function isReadyProfile(status: ProfileStatus): status is { kind: 'ready'; profile: Profile } {
  return status.kind === 'ready';
}
