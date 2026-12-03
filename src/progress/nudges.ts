import { KeyValueStore } from '../storage/history';

/** Same fields as notification_prefs. No row on the server means these defaults. */
export interface NudgePrefs {
  dailyNudge: boolean;
  passPing: boolean;
  weeklyRecap: boolean;
  quietStart: string;
  quietEnd: string;
  nudgeLocalTime: string;
  recapWeekday: number;
  recapLocalTime: string;
}

export const NUDGE_KEY = 'pushupcounter.nudges.v1';

export const DEFAULT_NUDGE_PREFS: NudgePrefs = {
  dailyNudge: true,
  passPing: true,
  weeklyRecap: true,
  quietStart: '21:00',
  quietEnd: '08:00',
  nudgeLocalTime: '18:00',
  recapWeekday: 7,
  recapLocalTime: '18:00',
};

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

export function sanitizeNudges(raw: unknown): NudgePrefs {
  const out: NudgePrefs = { ...DEFAULT_NUDGE_PREFS };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const row = raw as Record<string, unknown>;
  if (typeof row.dailyNudge === 'boolean') out.dailyNudge = row.dailyNudge;
  if (typeof row.passPing === 'boolean') out.passPing = row.passPing;
  if (typeof row.weeklyRecap === 'boolean') out.weeklyRecap = row.weeklyRecap;
  if (typeof row.quietStart === 'string' && CLOCK.test(row.quietStart)) out.quietStart = row.quietStart;
  if (typeof row.quietEnd === 'string' && CLOCK.test(row.quietEnd)) out.quietEnd = row.quietEnd;
  if (typeof row.nudgeLocalTime === 'string' && CLOCK.test(row.nudgeLocalTime)) out.nudgeLocalTime = row.nudgeLocalTime;
  if (typeof row.recapLocalTime === 'string' && CLOCK.test(row.recapLocalTime)) out.recapLocalTime = row.recapLocalTime;
  if (typeof row.recapWeekday === 'number' && Number.isInteger(row.recapWeekday) && row.recapWeekday >= 1 && row.recapWeekday <= 7) {
    out.recapWeekday = row.recapWeekday;
  }
  return out;
}

export async function loadNudges(kv: KeyValueStore): Promise<NudgePrefs> {
  try {
    const raw = await kv.getItem(NUDGE_KEY);
    return raw ? sanitizeNudges(JSON.parse(raw)) : { ...DEFAULT_NUDGE_PREFS };
  } catch {
    return { ...DEFAULT_NUDGE_PREFS };
  }
}

export async function saveNudges(kv: KeyValueStore, prefs: NudgePrefs): Promise<void> {
  await kv.setItem(NUDGE_KEY, JSON.stringify(sanitizeNudges(prefs)));
}

export const NUDGE_SYNC_KEY = 'pushupcounter.nudgeSync.v1';
/** Older builds scheduled the daily reminder on the phone. These two let this build clear what they left. */
export const NUDGE_FIRED_KEY = 'pushupcounter.nudges.fired.v1';
export const DAILY_NUDGE_ID = 'daily-nudge';

export interface NudgeSyncState {
  userId: string;
  settled: boolean;
}

export type NudgeSyncAction =
  | { type: 'none' }
  | { type: 'adopt'; prefs: NudgePrefs }
  | { type: 'upload'; prefs: NudgePrefs };

function clockOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = value.match(/^([01]\d|2[0-3]):([0-5]\d)/);
  return match ? `${match[1]}:${match[2]}` : null;
}

export function prefsFromServer(raw: unknown): NudgePrefs | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const quietStart = clockOf(row.quiet_start);
  const quietEnd = clockOf(row.quiet_end);
  const nudgeLocalTime = clockOf(row.nudge_local_time);
  const recapLocalTime = clockOf(row.recap_local_time);
  const weekday = typeof row.recap_weekday === 'number' ? row.recap_weekday : Number(row.recap_weekday);
  if (!quietStart || !quietEnd || !nudgeLocalTime || !recapLocalTime) return null;
  if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) return null;
  if (typeof row.daily_nudge !== 'boolean' || typeof row.pass_ping !== 'boolean' || typeof row.weekly_recap !== 'boolean') return null;
  return {
    dailyNudge: row.daily_nudge,
    passPing: row.pass_ping,
    weeklyRecap: row.weekly_recap,
    quietStart,
    quietEnd,
    nudgeLocalTime,
    recapWeekday: weekday,
    recapLocalTime,
  };
}

export function sanitizeNudgeSync(raw: unknown): NudgeSyncState | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as { userId?: unknown; settled?: unknown };
  if (typeof row.userId !== 'string' || row.userId.length === 0) return null;
  return { userId: row.userId, settled: row.settled === true };
}

/**
 * Same rule as goals. A server row wins. The phone uploads its prefs only
 * when this account has no row and this sign-in has not settled. Another
 * account's prefs on this phone are not uploaded onto a new account.
 */
export function decideNudgeSync(input: {
  userId: string;
  local: NudgePrefs;
  server: NudgePrefs | null;
  sync: NudgeSyncState | null;
}): { action: NudgeSyncAction; next: NudgeSyncState } {
  if (input.server) {
    return { action: { type: 'adopt', prefs: input.server }, next: { userId: input.userId, settled: true } };
  }
  if (input.sync && input.sync.userId !== input.userId) {
    return { action: { type: 'adopt', prefs: { ...DEFAULT_NUDGE_PREFS } }, next: { userId: input.userId, settled: true } };
  }
  const sync = input.sync ?? { userId: input.userId, settled: false };
  if (!sync.settled) {
    return { action: { type: 'upload', prefs: sanitizeNudges(input.local) }, next: { userId: input.userId, settled: false } };
  }
  return { action: { type: 'none' }, next: { userId: input.userId, settled: true } };
}
