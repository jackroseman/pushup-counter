import type { SupabaseClient } from '@supabase/supabase-js';
import { NudgePrefs, prefsFromServer } from '../progress/nudges';
import { ensureAuthSession } from './session';

function rowFrom(userId: string, prefs: NudgePrefs) {
  return {
    user_id: userId,
    daily_nudge: prefs.dailyNudge,
    pass_ping: prefs.passPing,
    weekly_recap: prefs.weeklyRecap,
    quiet_start: prefs.quietStart,
    quiet_end: prefs.quietEnd,
    nudge_local_time: prefs.nudgeLocalTime,
    recap_weekday: prefs.recapWeekday,
    recap_local_time: prefs.recapLocalTime,
  };
}

export async function fetchNotificationPrefs(client: SupabaseClient): Promise<NudgePrefs | null> {
  await ensureAuthSession(client);
  const { data, error } = await client.from('notification_prefs').select('*').maybeSingle();
  if (error) throw new Error(error.message);
  return prefsFromServer(data);
}

export async function saveNotificationPrefs(client: SupabaseClient, userId: string, prefs: NudgePrefs): Promise<void> {
  await ensureAuthSession(client);
  const { error } = await client.from('notification_prefs').upsert(rowFrom(userId, prefs));
  if (error) throw new Error(error.message);
}
