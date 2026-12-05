import type { SupabaseClient } from '@supabase/supabase-js';
import {
  parseCelebration,
  parseServerProgress,
  type Celebration,
  type GoalChoice,
  type PendingSet,
  type ServerEnrollment,
  type ServerProgress,
} from '../progress';

export const PROGRESS_CACHE_KEY = 'progress.v2';

export interface ProgressCacheStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

/** The Today and You numbers, with the sets still waiting to upload folded in by the database. */
export async function fetchMyProgress(client: SupabaseClient, pending: readonly PendingSet[]): Promise<ServerProgress> {
  const { data, error } = await client.rpc('my_progress_v2', { p_pending: pending });
  if (error) throw new Error(error.message);
  const doc = parseServerProgress(data);
  if (!doc) throw new Error('Progress came back in an unexpected shape.');
  return doc;
}

/** Which badge a set earns, decided by the database from the numbers with and without that set. */
export async function fetchSetCelebration(client: SupabaseClient, setId: string, pending: readonly PendingSet[]): Promise<Celebration | null> {
  const { data, error } = await client.rpc('my_set_celebration', { p_set_id: setId, p_pending: pending });
  if (error) throw new Error(error.message);
  return parseCelebration(data);
}

export async function enrollGoal(client: SupabaseClient, choice: GoalChoice): Promise<ServerEnrollment | null> {
  const p = 'programId' in choice ? { programId: choice.programId } : { customDailyReps: choice.customDailyReps };
  const { data, error } = await client.rpc('enroll_goal', { p });
  if (error) throw new Error(error.message);
  const row = data && typeof data === 'object' ? (data as ServerEnrollment) : null;
  return row && typeof row.id === 'string' ? row : null;
}

/** The last numbers the server gave this account, so Today and You are not blank when the phone is offline. */
export async function loadProgressCache(store: ProgressCacheStore, userId: string): Promise<ServerProgress | null> {
  try {
    const raw = await store.getItem(PROGRESS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { userId?: unknown; doc?: unknown };
    return parsed.userId === userId ? parseServerProgress(parsed.doc) : null;
  } catch {
    return null;
  }
}

export async function saveProgressCache(store: ProgressCacheStore, userId: string, doc: ServerProgress): Promise<void> {
  await store.setItem(PROGRESS_CACHE_KEY, JSON.stringify({ userId, doc }));
}
