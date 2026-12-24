import type { Battle } from '../battles/model';
import { personName } from '../battles/model';
import type { GuideSnapshot } from '../core';
import { localDate } from '../progress/calendar';

export function clockText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Counting header elapsed time from the set's go timestamp. */
export function setElapsedMs(goAt: number | null, now: number): number {
  if (goAt == null || !Number.isFinite(goAt) || !Number.isFinite(now)) return 0;
  return Math.max(0, now - goAt);
}

export function countingTitle({
  setNumber,
  elapsedMs,
  battleClock,
  isBattle,
}: {
  setNumber: number | null;
  elapsedMs: number;
  battleClock?: string;
  isBattle?: boolean;
}): string {
  const time = clockText(elapsedMs);
  if (isBattle) return battleClock ? `Challenge · ${battleClock}` : `Challenge · ${time}`;
  return setNumber ? `Set ${setNumber} · ${time}` : time;
}

export function nextSetNumber(startedAts: readonly number[], nowMs: number, timeZone: string): number {
  const today = localDate(nowMs, timeZone);
  return startedAts.filter((t) => localDate(t, timeZone) === today).length + 1;
}

export function toBeatLine(battle: Pick<Battle, 'participants'> | undefined, count: number): string | null {
  if (!battle) return null;
  let rival: Battle['participants'][number] | null = null;
  for (const p of battle.participants) {
    if (p.isMe || p.validReps == null || p.validReps <= 0) continue;
    if (!rival || p.validReps > (rival.validReps ?? 0)) rival = p;
  }
  if (!rival) return null;
  const need = (rival.validReps ?? 0) + 1 - count;
  if (need <= 0) return null;
  return `${need} to beat ${personName(rival)}`;
}

export function countdownProgress(value: number | null, total: number): number {
  if (value === null || total <= 0) return 0;
  return Math.max(0, Math.min(1, value / total));
}

/** Seconds left in a wall-clock countdown. 3, then 2, then 1, then 0 when the hold is over. */
export function countdownLeft(startedAt: number, now: number, totalS: number): number {
  if (!Number.isFinite(startedAt) || !Number.isFinite(now) || totalS <= 0) return 0;
  const elapsed = Math.max(0, now - startedAt);
  if (elapsed >= totalS * 1000) return 0;
  return Math.max(1, totalS - Math.floor(elapsed / 1000));
}

export const TOP_POSITION_LINE = 'Hold still with your arms straight.';

export function framingView(guide: GuideSnapshot | null): {
  shoulders: boolean;
  wrists: boolean;
  ready: boolean;
  progress: number;
  line: string;
} {
  if (!guide) return { shoulders: false, wrists: false, ready: false, progress: 0, line: TOP_POSITION_LINE };
  const { pose } = guide;
  return {
    shoulders: pose.shoulders === 'ok',
    wrists: pose.wrists === 'ok',
    ready: pose.ok,
    progress: Math.max(0, Math.min(1, guide.progress)),
    line: pose.ok ? TOP_POSITION_LINE : guide.message,
  };
}

export function missingJointStatus(kind: 'wrists' | 'shoulders' | 'head' | 'pose' | null): string | null {
  if (kind === 'wrists') return "Can't see your wrists";
  if (kind === 'shoulders') return "Can't see your shoulders";
  if (kind === 'head' || kind === 'pose') return "Can't see your upper body";
  return null;
}
