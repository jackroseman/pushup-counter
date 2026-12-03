import type { GoalChoice, GoalEnrollment } from './goals';
import type { ProgramId } from './programs';

export const REFRESH_FAILED = "Couldn't refresh.";

export type CelebrationKind =
  | 'first_set'
  | 'milestone'
  | 'longest_streak'
  | 'best_set'
  | 'best_day'
  | 'best_week'
  | 'best_month'
  | 'goal_met'
  | 'set_marker';

/** The badge a set earns, decided by the database (my_set_celebration). */
export interface Celebration {
  kind: CelebrationKind;
  value?: number;
  goalMet?: boolean;
}

export interface ServerEnrollment {
  id: string;
  programId: ProgramId | null;
  customDailyReps: number | null;
  startedOn: string;
  endedOn: string | null;
  recordedTimeZone: string;
}

export type WeekStripState = 'done' | 'rest' | 'partial' | 'empty';

export interface WeekStripDay {
  date: string;
  reps: number;
  target: number | null;
  isToday: boolean;
  state: WeekStripState;
}

export interface ServerRecord {
  reps: number;
  date: string;
}

export interface ServerRecentSet {
  clientSetId: string;
  startedAt: number;
  reps: number;
  isBest: boolean;
}

export interface ServerProgress {
  timeZone: string;
  today: string;
  todayReps: number;
  todaySetCount: number;
  setCount: number;
  target: number | null;
  rest: boolean;
  goalMet: boolean;
  nextTarget: number | null;
  newestSetAway: boolean;
  currentStreak: number;
  longestStreak: number;
  lifetimeReps: number;
  nextMilestone: { current: number; target: number; earnedAny: boolean } | null;
  records: {
    bestSet: ServerRecord | null;
    bestDay: ServerRecord | null;
    bestWeek: ServerRecord | null;
    bestMonth: ServerRecord | null;
  };
  weekStrip: WeekStripDay[];
  recentSets: ServerRecentSet[];
  /** Counted reps of every stored set, by the id the phone gave it. */
  setCounts: Record<string, number>;
  program: { status: 'not_started' | 'in_progress' | 'complete'; name: string; detail: string };
  enrollments: ServerEnrollment[];
}

const DATE = /^\d{4}-\d{2}-\d{2}/;

function asDate(value: unknown): string | null {
  if (typeof value !== 'string' || !DATE.test(value)) return null;
  return value.slice(0, 10);
}

function asInt(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value !== '' ? Number(value) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function asProgram(value: unknown): ProgramId | null {
  return value === 'first_20' || value === 'fifty_a_day' || value === 'hundred_in_30' ? value : null;
}

function recordOf(value: unknown): ServerRecord | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as { reps?: unknown; date?: unknown };
  const reps = asInt(row.reps);
  const date = asDate(row.date);
  if (reps == null || date == null) return null;
  return { reps, date };
}

function enrollmentFrom(raw: unknown): ServerEnrollment | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const id = typeof row.id === 'string' ? row.id : null;
  const startedOn = asDate(row.startedOn);
  const recordedTimeZone = typeof row.recordedTimeZone === 'string' ? row.recordedTimeZone : null;
  const programId = row.programId == null ? null : asProgram(row.programId);
  const custom = asInt(row.customDailyReps);
  if (!id || !startedOn || !recordedTimeZone) return null;
  if ((programId == null) === (custom == null)) return null;
  return { id, programId, customDailyReps: custom, startedOn, endedOn: row.endedOn == null ? null : asDate(row.endedOn), recordedTimeZone };
}

function weekDayFrom(raw: unknown): WeekStripDay | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const date = asDate(row.date);
  const state = row.state;
  if (!date || (state !== 'done' && state !== 'rest' && state !== 'partial' && state !== 'empty')) return null;
  return { date, reps: asInt(row.reps) ?? 0, target: row.target == null ? null : asInt(row.target), isToday: row.isToday === true, state };
}

/** Reads my_progress_v2. A document that is missing a part the screens need is refused, not guessed at. */
export function parseServerProgress(raw: unknown): ServerProgress | null {
  if (!raw || typeof raw !== 'object') return null;
  const doc = raw as Record<string, unknown>;
  const today = asDate(doc.today);
  const timeZone = typeof doc.timeZone === 'string' ? doc.timeZone : null;
  const records = doc.records as Record<string, unknown> | undefined;
  const program = doc.program as ServerProgress['program'] | undefined;
  if (!today || !timeZone || !records || !program) return null;
  if (!Array.isArray(doc.enrollments) || !Array.isArray(doc.weekStrip) || !Array.isArray(doc.recentSets)) return null;
  if (!doc.setCounts || typeof doc.setCounts !== 'object') return null;

  const next = doc.nextMilestone as { current?: unknown; target?: unknown; earnedAny?: unknown } | null | undefined;
  const nextTarget = next ? asInt(next.target) : null;
  const nextCurrent = next ? asInt(next.current) : null;
  const setCounts: Record<string, number> = {};
  for (const [id, reps] of Object.entries(doc.setCounts as Record<string, unknown>)) {
    const n = asInt(reps);
    if (n != null) setCounts[id] = n;
  }
  const recentSets: ServerRecentSet[] = [];
  for (const item of doc.recentSets) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const startedAt = asInt(row.startedAt);
    const reps = asInt(row.reps);
    if (typeof row.clientSetId !== 'string' || startedAt == null || reps == null) continue;
    recentSets.push({ clientSetId: row.clientSetId, startedAt, reps, isBest: row.isBest === true });
  }
  return {
    timeZone,
    today,
    todayReps: asInt(doc.todayReps) ?? 0,
    todaySetCount: asInt(doc.todaySetCount) ?? 0,
    setCount: asInt(doc.setCount) ?? 0,
    target: doc.target == null ? null : asInt(doc.target),
    rest: doc.rest === true,
    goalMet: doc.goalMet === true,
    nextTarget: doc.nextTarget == null ? null : asInt(doc.nextTarget),
    newestSetAway: doc.newestSetAway === true,
    currentStreak: asInt(doc.currentStreak) ?? 0,
    longestStreak: asInt(doc.longestStreak) ?? 0,
    lifetimeReps: asInt(doc.lifetimeReps) ?? 0,
    nextMilestone: nextTarget != null && nextCurrent != null ? { current: nextCurrent, target: nextTarget, earnedAny: next?.earnedAny === true } : null,
    records: {
      bestSet: recordOf(records.bestSet),
      bestDay: recordOf(records.bestDay),
      bestWeek: recordOf(records.bestWeek),
      bestMonth: recordOf(records.bestMonth),
    },
    weekStrip: doc.weekStrip.map(weekDayFrom).filter((d): d is WeekStripDay => d !== null),
    recentSets,
    setCounts,
    program: {
      status: program.status === 'complete' || program.status === 'in_progress' ? program.status : 'not_started',
      name: typeof program.name === 'string' ? program.name : 'Program',
      detail: typeof program.detail === 'string' ? program.detail : 'Not started',
    },
    enrollments: doc.enrollments.map(enrollmentFrom).filter((e): e is ServerEnrollment => e !== null),
  };
}

const KINDS: readonly CelebrationKind[] = [
  'first_set',
  'milestone',
  'longest_streak',
  'best_set',
  'best_day',
  'best_week',
  'best_month',
  'goal_met',
  'set_marker',
];

export function parseCelebration(raw: unknown): Celebration | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as { kind?: unknown; value?: unknown; goalMet?: unknown };
  const kind = KINDS.find((k) => k === row.kind);
  if (!kind) return null;
  const value = asInt(row.value);
  return { kind, ...(value != null ? { value } : {}), ...(row.goalMet === true ? { goalMet: true } : {}) };
}

export function enrollmentsFromServer(rows: readonly ServerEnrollment[]): GoalEnrollment[] {
  return rows.map((row) => ({ ...row }));
}

export type { GoalChoice };
