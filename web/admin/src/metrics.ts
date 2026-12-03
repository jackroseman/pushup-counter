// What the admin functions return, and a strict reader for each. The page shows these numbers as given:
// it never adds, averages or estimates. A reply that does not have the expected shape is an error, not a guess.

export class ParseError extends Error {}

type Obj = Readonly<Record<string, unknown>>;

function isObj(value: unknown): value is Obj {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function obj(value: unknown, what: string): Obj {
  if (!isObj(value)) throw new ParseError(`${what}: expected an object`);
  return value;
}

function count(o: Obj, key: string): number {
  const v = o[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new ParseError(`${key}: expected a number`);
  return v;
}

function countOrNull(o: Obj, key: string): number | null {
  const v = o[key];
  if (v === null || v === undefined) return null;
  return count(o, key);
}

function text(o: Obj, key: string): string {
  const v = o[key];
  if (typeof v !== 'string') throw new ParseError(`${key}: expected text`);
  return v;
}

function textOr(o: Obj, key: string, fallback: string): string {
  const v = o[key];
  return typeof v === 'string' ? v : fallback;
}

function list(o: Obj, key: string): readonly Obj[] {
  const v = o[key];
  if (!Array.isArray(v)) throw new ParseError(`${key}: expected a list`);
  return v.map((item: unknown) => obj(item, key));
}

export type Overview = {
  readonly asOf: string;
  readonly totalUsers: number;
  readonly newUsers: number;
  readonly activeToday: number;
  readonly activeWeek: number;
  readonly activeMonth: number;
  readonly sets: number;
  readonly reps: number;
  readonly setsToday: number;
  readonly repsToday: number;
};

export function parseOverview(raw: unknown): Overview {
  const o = obj(raw, 'overview');
  return {
    asOf: text(o, 'as_of'),
    totalUsers: count(o, 'total_users'),
    newUsers: count(o, 'new_users'),
    activeToday: count(o, 'active_today'),
    activeWeek: count(o, 'active_week'),
    activeMonth: count(o, 'active_month'),
    sets: count(o, 'sets'),
    reps: count(o, 'reps'),
    setsToday: count(o, 'sets_today'),
    repsToday: count(o, 'reps_today'),
  };
}

export type DailyRow = { readonly day: string; readonly activeUsers: number; readonly sets: number; readonly reps: number; readonly newUsers: number };

export function parseDaily(raw: unknown): readonly DailyRow[] {
  return list(obj(raw, 'daily'), 'rows').map((r) => ({
    day: text(r, 'day'),
    activeUsers: count(r, 'active_users'),
    sets: count(r, 'sets'),
    reps: count(r, 'reps'),
    newUsers: count(r, 'new_users'),
  }));
}

export type RetentionStep = { readonly eligible: number; readonly retained: number; readonly percent: number | null };
export type Cohort = { readonly signupDay: string; readonly size: number; readonly day1: number | null; readonly day7: number | null; readonly day30: number | null };
export type Retention = { readonly day1: RetentionStep; readonly day7: RetentionStep; readonly day30: RetentionStep; readonly cohorts: readonly Cohort[] };

function step(o: Obj, key: string): RetentionStep {
  const s = obj(o[key], key);
  return { eligible: count(s, 'eligible'), retained: count(s, 'retained'), percent: countOrNull(s, 'percent') };
}

export function parseRetention(raw: unknown): Retention {
  const o = obj(raw, 'retention');
  return {
    day1: step(o, 'day1'),
    day7: step(o, 'day7'),
    day30: step(o, 'day30'),
    cohorts: list(o, 'cohorts').map((c) => ({
      signupDay: text(c, 'signup_day'),
      size: count(c, 'size'),
      day1: countOrNull(c, 'day1'),
      day7: countOrNull(c, 'day7'),
      day30: countOrNull(c, 'day30'),
    })),
  };
}

export type Challenges = {
  readonly created: number;
  readonly completed: number;
  readonly invitesSent: number;
  readonly invitesAccepted: number;
  readonly acceptancePercent: number | null;
  readonly averageParticipants: number | null;
};

export function parseChallenges(raw: unknown): Challenges {
  const o = obj(raw, 'challenges');
  return {
    created: count(o, 'created'),
    completed: count(o, 'completed'),
    invitesSent: count(o, 'invites_sent'),
    invitesAccepted: count(o, 'invites_accepted'),
    acceptancePercent: countOrNull(o, 'acceptance_percent'),
    averageParticipants: countOrNull(o, 'average_participants'),
  };
}

export type Notifications = { readonly totalUsers: number; readonly pushOn: number; readonly pushOff: number; readonly percentOn: number | null };

export function parseNotifications(raw: unknown): Notifications {
  const o = obj(raw, 'notifications');
  return { totalUsers: count(o, 'total_users'), pushOn: count(o, 'push_on'), pushOff: count(o, 'push_off'), percentOn: countOrNull(o, 'percent_on') };
}

export type SyncHealth = {
  readonly accepted: number;
  readonly firstTryPercent: number | null;
  readonly averageAttempts: number | null;
  readonly waitMedianSeconds: number | null;
  readonly waitSlowestSeconds: number | null;
  readonly arrivedOver1h: number;
  readonly rejected: number;
  readonly rejectedOpen: number;
  readonly rejectedByReason: readonly { readonly reason: string; readonly sets: number }[];
  readonly byAppVersion: readonly { readonly appVersion: string; readonly accepted: number; readonly rejected: number }[];
};

export function parseSyncHealth(raw: unknown): SyncHealth {
  const o = obj(raw, 'sync health');
  return {
    accepted: count(o, 'accepted'),
    firstTryPercent: countOrNull(o, 'first_try_percent'),
    averageAttempts: countOrNull(o, 'average_attempts'),
    waitMedianSeconds: countOrNull(o, 'wait_median_s'),
    waitSlowestSeconds: countOrNull(o, 'wait_slowest_s'),
    arrivedOver1h: count(o, 'arrived_over_1h'),
    rejected: count(o, 'rejected'),
    rejectedOpen: count(o, 'rejected_open'),
    rejectedByReason: list(o, 'rejected_by_reason').map((r) => ({ reason: textOr(r, 'reason', 'unknown'), sets: count(r, 'sets') })),
    byAppVersion: list(o, 'by_app_version').map((r) => ({ appVersion: textOr(r, 'app_version', 'unknown'), accepted: count(r, 'accepted'), rejected: count(r, 'rejected') })),
  };
}
