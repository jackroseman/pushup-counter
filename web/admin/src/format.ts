// Display formatting only. Nothing here changes what a number means.

const COUNT = new Intl.NumberFormat('en-US');
const DECIMAL = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const DASH = '—';

export function formatCount(value: number): string {
  return COUNT.format(value);
}

/** A number the backend rounded already, such as 42.5 percent or 1.3 attempts. */
export function formatDecimal(value: number | null): string {
  return value === null ? DASH : DECIMAL.format(value);
}

export function formatPercent(value: number | null): string {
  return value === null ? DASH : `${DECIMAL.format(value)}%`;
}

/** Seconds as a plain unit: "45 s", "12 min", "3.5 h". */
export function formatSeconds(value: number | null): string {
  if (value === null) return DASH;
  if (value < 60) return `${COUNT.format(value)} s`;
  if (value < 3600) return `${COUNT.format(Math.round(value / 60))} min`;
  return `${DECIMAL.format(value / 3600)} h`;
}

/** "2026-12-03" as "Dec 3". Read as a calendar date, so the viewer's time zone cannot move it. */
export function formatDay(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  if (!match) return day;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** A retention cell: the backend gives null while that day has not finished for the cohort. */
export function formatCell(value: number | null): string {
  return value === null ? DASH : COUNT.format(value);
}
