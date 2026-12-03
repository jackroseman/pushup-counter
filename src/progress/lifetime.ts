import type { ServerProgress } from './remote';

/**
 * Lifetime reps. Signed in, this is the database's number, the same counted reps the Year chart adds up.
 * Sets that are only on the phone are never added on top of it: if they should count, they get uploaded.
 */
export function lifetimeRepsFor(doc: Pick<ServerProgress, 'lifetimeReps'> | null, phoneRepsIfSignedOut: number): number {
  return doc ? doc.lifetimeReps : phoneRepsIfSignedOut;
}
