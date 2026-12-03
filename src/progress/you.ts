import { formatCount, formatShortDate } from './format';
import type { ServerProgress, ServerRecord } from './remote';

export interface YouTile {
  label: string;
  value: string;
  caption: string;
}

export interface YouMilestone {
  label: 'First milestone' | 'Next milestone';
  current: number;
  target: number;
  progress: number;
}

export interface YouModel {
  empty: boolean;
  noGoal: boolean;
  tiles: YouTile[];
  milestone: YouMilestone | null;
  showGoalRow: boolean;
}

function recordCaption(record: ServerRecord | null, nowMs: number, timeZone: string): string {
  return record ? formatShortDate(record.date, timeZone, nowMs) : '';
}

/** Lays out what my_progress_v2 decided. Nothing here adds, ranks or compares reps. */
export function buildYou(input: { doc: ServerProgress; nowMs: number; timeZone: string }): YouModel {
  const { doc, nowMs, timeZone } = input;
  const empty = doc.setCount === 0;
  const noGoal = doc.target == null;
  const best = doc.records.bestSet;
  const bestDay = doc.records.bestDay;
  const tiles: YouTile[] = [
    { label: 'Lifetime', value: formatCount(doc.lifetimeReps), caption: 'reps' },
    { label: 'Best set', value: best ? formatCount(best.reps) : '0', caption: recordCaption(best, nowMs, timeZone) },
    { label: 'Best day', value: bestDay ? formatCount(bestDay.reps) : '0', caption: recordCaption(bestDay, nowMs, timeZone) },
    noGoal
      ? { label: 'Sets', value: formatCount(doc.setCount), caption: 'all time' }
      : { label: 'Streak', value: formatCount(doc.longestStreak), caption: doc.longestStreak === 1 ? 'day' : 'days' },
  ];
  const next = doc.nextMilestone;
  return {
    empty,
    noGoal,
    tiles,
    milestone:
      next && !(noGoal && !empty)
        ? { label: next.earnedAny ? 'Next milestone' : 'First milestone', current: next.current, target: next.target, progress: next.target > 0 ? next.current / next.target : 0 }
        : null,
    showGoalRow: noGoal && !empty,
  };
}
