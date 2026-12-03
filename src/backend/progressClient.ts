import type { SupabaseClient } from '@supabase/supabase-js';
import { parseServerProgress, type GoalChoice, type ServerEnrollment, type ServerProgress } from '../progress';
import { ensureAuthSession } from './session';

export async function fetchMyProgress(client: SupabaseClient): Promise<ServerProgress> {
  await ensureAuthSession(client);
  const { data, error } = await client.rpc('my_progress');
  if (error) throw new Error(error.message);
  const doc = parseServerProgress(data);
  if (!doc) throw new Error('Progress came back in an unexpected shape.');
  return doc;
}

export async function enrollGoal(client: SupabaseClient, choice: GoalChoice): Promise<ServerEnrollment | null> {
  await ensureAuthSession(client);
  const p = 'programId' in choice ? { programId: choice.programId } : { customDailyReps: choice.customDailyReps };
  const { data, error } = await client.rpc('enroll_goal', { p });
  if (error) throw new Error(error.message);
  const doc = data && typeof data === 'object' ? (data as ServerEnrollment) : null;
  return doc && typeof doc.id === 'string' ? doc : null;
}
