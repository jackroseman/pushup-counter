export interface IdleRule {
  warnAfterS: number;
  countdownS: number;
}

export type IdleWarning = { phase: 'off' } | { phase: 'countdown'; value: number } | { phase: 'end' };

/** Shared 3-second quiet period plus 5-second countdown, used by ordinary sets and max-reps. */
export function idleWarning(input: { rule: IdleRule; now: number; lastCountedAt: number | null }): IdleWarning {
  if (input.lastCountedAt == null) return { phase: 'off' };
  const since = input.now - input.lastCountedAt;
  const warnMs = input.rule.warnAfterS * 1000;
  const endMs = warnMs + input.rule.countdownS * 1000;
  if (since < warnMs) return { phase: 'off' };
  if (since >= endMs) return { phase: 'end' };
  return { phase: 'countdown', value: Math.max(1, Math.ceil((endMs - since) / 1000)) };
}

/** Only a counted rep (the live count going up) starts or resets the idle clock. */
export function lastCountedAtAfterRep(input: {
  prevCount: number;
  nextCount: number;
  now: number;
  lastCountedAt: number | null;
}): number | null {
  return input.nextCount > input.prevCount ? input.now : input.lastCountedAt;
}

/** Start a job once; later callers share the same promise. */
export function singleFlight<T>(slot: { current: Promise<T> | null }, start: () => Promise<T>): Promise<T> {
  if (!slot.current) slot.current = start();
  return slot.current;
}
