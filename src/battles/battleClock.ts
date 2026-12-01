import { idleWarning, type IdleRule } from '../session/idleEnd';

export interface BattleRules {
  format: 'max_reps' | 'timed';
  durationS: number | null;
  capS: number;
}

export type EndReason = 'time_up' | 'idle' | 'cap';

export function battleEndReason(
  rules: BattleRules,
  now: number,
  goAt: number,
  lastCountedAt: number | null,
  idle: IdleRule,
): EndReason | null {
  const elapsed = now - goAt;
  if (rules.format === 'timed') return elapsed >= (rules.durationS ?? 60) * 1000 ? 'time_up' : null;
  if (elapsed >= rules.capS * 1000) return 'cap';
  return idleWarning({ rule: idle, now, lastCountedAt }).phase === 'end' ? 'idle' : null;
}

export function battleClockText(rules: BattleRules, now: number, goAt: number): string {
  if (rules.format !== 'timed') return '';
  const left = Math.max(0, Math.ceil(((rules.durationS ?? 60) * 1000 - (now - goAt)) / 1000));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

export function sessionClockTick(input: {
  now: number;
  goAt: number;
  lastCountedAt: number | null;
  idle: IdleRule;
  battle?: BattleRules;
}): { autoEnd: EndReason | null; battleClock: string; idleCountdown: number | null } {
  const warning = idleWarning({ rule: input.idle, now: input.now, lastCountedAt: input.lastCountedAt });
  if (input.battle?.format === 'timed') {
    return {
      autoEnd: battleEndReason(input.battle, input.now, input.goAt, input.lastCountedAt, input.idle),
      battleClock: battleClockText(input.battle, input.now, input.goAt),
      idleCountdown: null,
    };
  }
  const autoEnd = input.battle
    ? battleEndReason(input.battle, input.now, input.goAt, input.lastCountedAt, input.idle)
    : warning.phase === 'end'
      ? 'idle'
      : null;
  return {
    autoEnd,
    battleClock: '',
    idleCountdown: autoEnd ? null : warning.phase === 'countdown' ? warning.value : null,
  };
}
