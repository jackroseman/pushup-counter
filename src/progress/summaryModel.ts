import { analyzeSet, type RepQuality, type RepVerdict, type SetAnalysis } from '../core';
import { didntCount, repVerdicts } from './counted';
import type { SessionRecord } from '../storage/history';
import type { Celebration, ServerProgress } from './remote';
import { formatSetDateTime } from './format';

export type BadgeIcon = 'arrowUp' | 'check' | 'flame';

export function setClock(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function setSeconds(record: Pick<SessionRecord, 'startedAt' | 'endedAt'>): number {
  return Math.max(0, (record.endedAt - record.startedAt) / 1000);
}

export function summaryBadge(c: Celebration | null): { label: string; icon: BadgeIcon } | null {
  if (!c) return null;
  switch (c.kind) {
    case 'first_set':
      return { label: 'First set', icon: 'check' };
    case 'best_set':
      return { label: 'New best set', icon: 'arrowUp' };
    case 'best_day':
      return { label: 'New best day', icon: 'arrowUp' };
    case 'best_week':
      return { label: 'New best week', icon: 'arrowUp' };
    case 'best_month':
      return { label: 'New best month', icon: 'arrowUp' };
    case 'longest_streak':
      return { label: 'Longest streak', icon: 'flame' };
    case 'milestone':
      return { label: `${(c.value ?? 0).toLocaleString('en-US')} push-ups`, icon: 'check' };
    case 'set_marker':
      return { label: `${c.value} in one set`, icon: 'check' };
    case 'goal_met':
      return null;
  }
}

export interface TodayCard {
  reps: number;
  target: number | null;
  progress: number | null;
  done: boolean;
  line: string | null;
}

/** The Today card on the summary. The numbers and whether the goal is met come from the database. */
export function todayCard(doc: Pick<ServerProgress, 'todayReps' | 'target' | 'rest' | 'goalMet' | 'currentStreak'>): TodayCard {
  if (doc.target == null) return { reps: doc.todayReps, target: null, progress: null, done: false, line: null };
  if (doc.rest) return { reps: doc.todayReps, target: null, progress: null, done: false, line: 'Rest day' };
  return {
    reps: doc.todayReps,
    target: doc.target,
    progress: doc.target <= 0 ? 1 : Math.min(1, doc.todayReps / doc.target),
    done: doc.goalMet,
    line: doc.goalMet
      ? doc.currentStreak > 0
        ? `Goal done · ${doc.currentStreak}-day streak`
        : 'Goal done'
      : `${doc.target - doc.todayReps} to go`,
  };
}

export function formSplit(reps: readonly { quality: RepQuality | null }[]): { full: number; good: number; shallow: number } {
  const split = { full: 0, good: 0, shallow: 0 };
  for (const r of reps) if (r.quality) split[r.quality] += 1;
  return split;
}

type Why = 'not deep enough' | 'too quick' | "didn't go down" | 'after the set ended' | "couldn't be checked";
const WHY_ORDER: Why[] = ['not deep enough', 'too quick', "didn't go down", 'after the set ended', "couldn't be checked"];

function why(v: RepVerdict): Why {
  switch (v.reason) {
    case 'below_count_threshold':
      return 'not deep enough';
    case 'faster_than_detector_allows':
    case 'rep_too_short':
      return 'too quick';
    case 'bottom_above_top':
    case 'head_bob':
      return "didn't go down";
    case 'after_set_end':
      return 'after the set ended';
    case 'inferred_without_gap':
    case 'not_in_trace':
    case 'missing_pose_at_bottom':
      return "couldn't be checked";
    case 'elbows_disagree':
      return 'not deep enough';
    case null:
      return v.quality === 'shallow' ? 'not deep enough' : "couldn't be checked";
  }
}

export function notCountedLine(verdicts: readonly RepVerdict[]): string | null {
  const missed = verdicts.filter((v) => !v.counts);
  if (!missed.length) return null;
  const by = new Map<Why, number>();
  for (const v of missed) by.set(why(v), (by.get(why(v)) ?? 0) + 1);
  const parts = WHY_ORDER.filter((w) => by.has(w)).map((w) => `${by.get(w)} ${w}`);
  return `${didntCount(missed.length)}: ${parts.join(', ')}.`;
}

export function paceText(a: Pick<SetAnalysis, 'avgIntervalSec'>): string {
  return a.avgIntervalSec === null ? '–' : `${a.avgIntervalSec.toFixed(1)}s`;
}

export function depthCaption(a: Pick<SetAnalysis, 'depthStdPct' | 'depthConsistency'>): string {
  if (a.depthStdPct === null || a.depthConsistency === null) return 'Average depth';
  const word = a.depthConsistency === 'variable' ? 'varied' : 'steady';
  return `Average depth · ±${Math.round(a.depthStdPct)}% ${word}`;
}

export function paceLine(a: Pick<SetAnalysis, 'tempo'>): string {
  if (!a.tempo) return 'Not enough reps to show pace.';
  if (a.tempo.trend === 'slowing') return 'Slower near the end.';
  if (a.tempo.trend === 'speeding-up') return 'Faster near the end.';
  return 'Steady through the set.';
}

export function paceSeries(a: Pick<SetAnalysis, 'intervals'>): number[] {
  return a.intervals.filter((i) => i.value > 0).map((i) => 1 / i.value);
}

export interface SetDetailsModel {
  date: string;
  reps: number;
  time: string;
  pace: string;
  depthPct: string;
  depthCaption: string;
  split: { full: number; good: number; shallow: number };
  notCounted: string | null;
  afterUpload: string | null;
  paceSeries: number[];
  paceLine: string;
}

export function setDetails(record: SessionRecord, serverCount: number | null = null, nowMs: number = Date.now(), timeZone?: string): SetDetailsModel {
  const a = analyzeSet(record.reps, record.startedAt, record.endedAt);
  const verdicts = repVerdicts(record);
  const phone = verdicts.filter((v) => v.counts).length;
  const dropped = serverCount !== null && serverCount < phone ? phone - serverCount : 0;
  return {
    date: formatSetDateTime(record.startedAt, nowMs, timeZone),
    reps: serverCount ?? phone,
    time: setClock(setSeconds(record)),
    pace: paceText(a),
    depthPct: a.avgDepthPct === null ? '–' : `${a.avgDepthPct}%`,
    depthCaption: depthCaption(a),
    split: formSplit(verdicts),
    notCounted: notCountedLine(verdicts),
    afterUpload: dropped ? `${didntCount(dropped)} after upload.` : null,
    paceSeries: paceSeries(a),
    paceLine: paceLine(a),
  };
}
