import type { ProgramId } from './programs';

/** One goal the person set, as the database stores it. The database decides what each day's target is. */
export interface GoalEnrollment {
  id: string;
  programId: ProgramId | null;
  customDailyReps: number | null;
  startedOn: string;
  endedOn: string | null;
  recordedTimeZone: string;
}

export type GoalChoice = { programId: ProgramId } | { customDailyReps: number };
