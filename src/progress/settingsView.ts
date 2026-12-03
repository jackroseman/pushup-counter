import { formatCount } from './format';

export function clockLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, '0')} ${period}`;
}

/** `21:00` → `9 PM`, `21:30` → `9:30 PM` (the Settings quiet hours value). */
export function shortClockLabel(hhmm: string): string {
  const full = clockLabel(hhmm);
  return full.replace(':00 ', ' ');
}

export function quietHoursLabel(start: string, end: string): string {
  return `${shortClockLabel(start)} – ${shortClockLabel(end)}`;
}

export function clockToDate(hhmm: string, base: Date = new Date()): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(base.getTime());
  d.setHours(Number.isFinite(h) ? h : 0, Number.isFinite(m) ? m : 0, 0, 0);
  return d;
}

export function dateToClock(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** Today's daily goal for Settings: `50 a day`, `Rest day`, or null when no goal covers today. */
export function goalValue(goal: { target: number | null; rest: boolean } | null): string | null {
  if (!goal || goal.target == null) return null;
  if (goal.rest || goal.target <= 0) return 'Rest day';
  return `${formatCount(goal.target)} a day`;
}

/**
 * The "Sets backed up" row (RFC 0013). Sets wait in the outbox until the server has them; a set the
 * server refused stays flagged until the person dismisses it. Refused sets come first because they need a look.
 */
export function backupValue(status: { waiting: number; failed: number } | null, running: boolean): string {
  if (!status) return '';
  if (status.failed > 0) return `${formatCount(status.failed)} failed`;
  if (running) return 'Backing up';
  if (status.waiting > 0) return `${formatCount(status.waiting)} waiting`;
  return 'All';
}

/** What tapping the row does when the server refused sets: the date, rep count and the server's reason for each. */
export function failedSetsMessage(
  rejections: readonly { startedAt: number | null; repCount: number | null; message: string }[],
  formatWhen: (ms: number) => string,
): { title: string; message: string } {
  const shown = rejections.slice(0, 3);
  const lines = shown.map((r) => {
    const parts = [r.startedAt !== null ? formatWhen(r.startedAt) : null, r.repCount !== null ? `${r.repCount} ${r.repCount === 1 ? 'rep' : 'reps'}` : null].filter(Boolean);
    return `${parts.join(', ')}${parts.length ? ': ' : ''}${r.message}`;
  });
  if (rejections.length > shown.length) lines.push(`And ${rejections.length - shown.length} more.`);
  return {
    title: rejections.length === 1 ? '1 set could not be saved' : `${rejections.length} sets could not be saved`,
    message: `${lines.join('\n')}\nThey stay on this phone's list but don't count toward your totals.`,
  };
}

/**
 * What the daily reminder says (the Daily reminder preview). Same text as the on-phone reminder in
 * RootNavigator and the server `daily_nudge` push (tests keep them equal).
 */
export function reminderPreview(target: number): { title: string; body: string } {
  return { title: 'Today', body: `No push-ups yet today. Your goal is ${target}.` };
}
