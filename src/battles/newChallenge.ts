import type { AsyncBattleDefaults, StreakLengths, TeamTargets } from '../backend/appSettings';
import type { ChallengeKind } from './model';

export interface RematchDefaults {
  kind: ChallengeKind;
  durationS?: number | null;
  deadlineHours?: number;
  durationDays?: 1 | 7 | 14 | 30;
  streakDays?: number;
  targetReps?: number;
  friendIds: string[];
  kindLabel?: string;
  lengthLabel?: string | null;
}

export interface NewChallengeForm {
  kind: ChallengeKind;
  durationS: number | null;
  deadlineHours: number;
  durationDays: 1 | 7 | 14 | 30;
  streakDays: number;
  targetReps: number;
  friendIds: string[];
}

export const KIND_TILES: { kind: ChallengeKind; title: string; line: string }[] = [
  { kind: 'best_set', title: 'Best set', line: 'One set, most reps' },
  { kind: 'total', title: 'Most reps', line: 'Total over the length' },
  { kind: 'streak', title: 'Streak', line: 'Hit your goal every day' },
  { kind: 'team', title: 'Team', line: 'Reach a goal together' },
];

export interface LengthOption {
  key: string;
  label: string;
}

export function hoursLabel(h: number): string {
  if (h === 168) return '1 week';
  if (h % 24 === 0) return h === 24 ? '1 day' : `${h / 24} days`;
  return h === 1 ? '1 hour' : `${h} hours`;
}

const DURATIONS: { key: '1' | '7' | '14' | '30'; label: string; days: 1 | 7 | 14 | 30 }[] = [
  { key: '1', label: '1 day', days: 1 },
  { key: '7', label: '7 days', days: 7 },
  { key: '14', label: '14 days', days: 14 },
  { key: '30', label: '30 days', days: 30 },
];

/** The Length segments for a kind. Values come from app settings, so they can change without a release. */
export function lengthOptions(kind: ChallengeKind, s: { battle: AsyncBattleDefaults; streak: StreakLengths }): LengthOption[] {
  if (kind === 'best_set') {
    const hours = [...new Set([...s.battle.deadlineOptionsHours, s.battle.deadlineHours])]
      .filter((h) => h <= s.battle.maxDeadlineHours)
      .sort((a, b) => a - b);
    return hours.map((h) => ({ key: String(h), label: hoursLabel(h) }));
  }
  if (kind === 'streak') return s.streak.optionsDays.map((d) => ({ key: String(d), label: `${d} days` }));
  return DURATIONS.map((w) => ({ key: w.key, label: w.label }));
}

export function lengthKey(form: NewChallengeForm): string {
  if (form.kind === 'best_set') return String(form.deadlineHours);
  if (form.kind === 'streak') return String(form.streakDays);
  return String(form.durationDays);
}

export function withLength(form: NewChallengeForm, key: string): NewChallengeForm {
  if (form.kind === 'best_set') return { ...form, deadlineHours: Number(key) };
  if (form.kind === 'streak') return { ...form, streakDays: Number(key) };
  return { ...form, durationDays: Number(key) as NewChallengeForm['durationDays'] };
}

export function timeLimitLabel(durationS: number | null): string {
  if (!durationS) return 'No limit';
  return durationS % 60 === 0 && durationS >= 120 ? `${durationS / 60} min` : `${durationS} s`;
}

export function initialForm(
  s: { battle: AsyncBattleDefaults; streak: StreakLengths; team: TeamTargets },
  offer?: { kind: ChallengeKind; durationS?: number | null; durationDays?: 1 | 7 | 14 | 30 },
  friendIds?: string[],
  setTimerS?: number | null,
): NewChallengeForm {
  const kind = offer?.kind ?? 'best_set';
  const durationS =
    offer?.kind === 'best_set' ? (offer.durationS ?? null) : setTimerS !== undefined ? setTimerS : (s.battle.timedDurationsS[0] ?? null);
  return {
    kind,
    durationS,
    deadlineHours: s.battle.deadlineHours,
    durationDays: offer?.durationDays ?? 7,
    streakDays: s.streak.optionsDays[0] ?? s.streak.minDays,
    targetReps: s.team.defaultTarget,
    friendIds: friendIds ?? [],
  };
}

export function formFromRematch(
  s: { battle: AsyncBattleDefaults; streak: StreakLengths; team: TeamTargets },
  d: RematchDefaults,
): NewChallengeForm {
  return {
    kind: d.kind,
    durationS: d.kind === 'best_set' ? (d.durationS ?? null) : (s.battle.timedDurationsS[0] ?? null),
    deadlineHours: d.deadlineHours ?? s.battle.deadlineHours,
    durationDays: d.durationDays ?? 7,
    streakDays: d.streakDays ?? s.streak.optionsDays[0] ?? s.streak.minDays,
    targetReps: d.targetReps ?? s.team.defaultTarget,
    friendIds: [...d.friendIds],
  };
}

export function withKind(form: NewChallengeForm, kind: ChallengeKind, team: TeamTargets): NewChallengeForm {
  if (kind === form.kind) return form;
  return { ...form, kind, durationDays: kind === 'team' || kind === 'total' ? form.durationDays || 7 : form.durationDays };
}

export function newChallengePayload(form: NewChallengeForm) {
  return {
    kind: form.kind,
    durationS: form.kind === 'best_set' ? (form.durationS ?? undefined) : undefined,
    deadlineHours: form.kind === 'best_set' ? form.deadlineHours : undefined,
    durationDays: form.kind === 'total' || form.kind === 'team' ? form.durationDays : undefined,
    streakDays: form.kind === 'streak' ? form.streakDays : undefined,
    targetReps: form.kind === 'team' ? form.targetReps : undefined,
    friendIds: [...form.friendIds],
    inviteLink: false,
  };
}

export function canSend(form: NewChallengeForm): boolean {
  return form.friendIds.length > 0;
}
