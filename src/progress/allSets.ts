import type { SessionRecord } from '../storage/history';
import { setCount, type ServerCounts } from './counted';
import { addCalendarDays, addMonths, calendarDaysBetween, localDate, monthStart, weekStart, weekdayName } from './calendar';
import { formatClockTime, formatFriendlyDay, formatShortDate } from './format';

type SetRow = Pick<SessionRecord, 'id' | 'startedAt' | 'endedAt' | 'reps' | 'calibratedTopDistance' | 'version' | 'trace' | 'challengeId' | 'battleId'>;

const repsOf = (r: SetRow, server?: ServerCounts | null) => setCount(r, server);

export interface DayGroup<R extends SetRow = SetRow> {
  date: string;
  label: string;
  total: number;
  rows: { record: R; reps: number; time: string; best: boolean }[];
}

export function bestSetId(records: readonly SetRow[], server?: ServerCounts | null): string | null {
  let best: { r: SetRow; n: number } | null = null;
  for (const r of records) {
    const n = repsOf(r, server);
    if (n <= 0) continue;
    if (!best || n > best.n || (n === best.n && r.startedAt < best.r.startedAt)) best = { r, n };
  }
  return best?.r.id ?? null;
}

export function groupByDay<R extends SetRow>(records: readonly R[], nowMs: number, timeZone: string, server?: ServerCounts | null): DayGroup<R>[] {
  const best = bestSetId(records, server);
  const byDate = new Map<string, R[]>();
  for (const r of records) {
    const d = localDate(r.startedAt, timeZone);
    byDate.set(d, [...(byDate.get(d) ?? []), r]);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([date, rows]) => {
      const sorted = [...rows].sort((a, b) => b.startedAt - a.startedAt);
      return {
        date,
        label: formatFriendlyDay(date, nowMs, timeZone),
        total: sorted.reduce((n, r) => n + repsOf(r, server), 0),
        rows: sorted.map((r) => ({ record: r, reps: repsOf(r, server), time: formatClockTime(r.startedAt, timeZone), best: r.id === best })),
      };
    });
}

export type SetRange = 'week' | 'month' | 'year';
export type BarState = 'past' | 'current' | 'future';

export interface RangeChart {
  total: number;
  label: string;
  /** `label` is the short mark under the bar; `name` is what the bar is called when selected and read aloud. */
  bars: { key: string; label: string; name: string; value: number; state: BarState }[];
}

const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH_LETTERS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

/** The database's answer for a range (my_rep_totals): its buckets in the user's zone and the period total. */
export interface RepTotals {
  range: SetRange;
  today: string;
  total: number;
  buckets: { key: string; reps: number }[];
}

export function parseRepTotals(raw: unknown): RepTotals | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  if ((d.range !== 'week' && d.range !== 'month' && d.range !== 'year') || typeof d.today !== 'string' || typeof d.total !== 'number' || !Array.isArray(d.buckets)) return null;
  const buckets = d.buckets.flatMap((b) => (b && typeof b.key === 'string' && typeof b.reps === 'number' ? [{ key: b.key, reps: b.reps }] : []));
  if (buckets.length !== d.buckets.length) return null;
  return { range: d.range, today: d.today, total: d.total, buckets };
}

/** The chart drawn from the database's buckets. The app only adds the marks, names and bar states. */
export function chartFromTotals(totals: RepTotals, nowMs: number, timeZone: string): RangeChart {
  const value = new Map(totals.buckets.map((b) => [b.key, b.reps]));
  return drawChart(totals.range, totals.today, nowMs, timeZone, value, totals.total);
}

/**
 * The same chart worked out on the phone from its own saved sets. Used when signed out or the database
 * can't be reached; signed-in charts come from the database (`chartFromTotals`).
 */
export function rangeChart(records: readonly SetRow[], range: SetRange, nowMs: number, timeZone: string, server?: ServerCounts | null): RangeChart {
  const today = localDate(nowMs, timeZone);
  const value = new Map<string, number>();
  const add = (key: string, n: number) => value.set(key, (value.get(key) ?? 0) + n);
  for (const r of records) {
    const d = localDate(r.startedAt, timeZone);
    const n = repsOf(r, server);
    add(d, n);
    add(d.slice(0, 7), n);
  }
  return drawChart(range, today, nowMs, timeZone, value, null);
}

function drawChart(range: SetRange, today: string, nowMs: number, timeZone: string, value: ReadonlyMap<string, number>, total: number | null): RangeChart {
  const state = (key: string, current: string): BarState => (key === current ? 'current' : key < current ? 'past' : 'future');
  let bars: RangeChart['bars'];
  let label: string;
  if (range === 'week') {
    const start = weekStart(today);
    bars = WEEKDAY_LETTERS.map((l, i) => {
      const d = addCalendarDays(start, i);
      return { key: d, label: l, name: weekdayName(d), value: value.get(d) ?? 0, state: state(d, today) };
    });
    label = 'This week';
  } else if (range === 'month') {
    const start = monthStart(today);
    const days = calendarDaysBetween(start, addMonths(start, 1));
    bars = Array.from({ length: days }, (_, i) => {
      const d = addCalendarDays(start, i);
      const n = i + 1;
      return { key: d, label: n === 1 || n % 7 === 1 ? String(n) : '', name: formatShortDate(d, timeZone, nowMs), value: value.get(d) ?? 0, state: state(d, today) };
    });
    label = 'This month';
  } else {
    const year = today.slice(0, 4);
    const month = today.slice(0, 7);
    bars = MONTH_LETTERS.map((l, i) => {
      const key = `${year}-${String(i + 1).padStart(2, '0')}`;
      return { key, label: l, name: MONTH_NAMES[i], value: value.get(key) ?? 0, state: state(key, month) };
    });
    label = 'This year';
  }
  return { total: total ?? bars.reduce((n, b) => n + b.value, 0), label, bars };
}

/** The number and caption above the chart: the selected bar's, or the whole range's. */
export function chartReadout(chart: RangeChart, selectedKey: string | null): { total: number; caption: string } {
  const bar = selectedKey ? chart.bars.find((b) => b.key === selectedKey) : undefined;
  return bar ? { total: bar.value, caption: bar.name } : { total: chart.total, caption: chart.label };
}

/** Which bar a touch at `x` lands on, with every bar sharing `width` equally. Null outside the chart. */
export function barIndexAt(x: number, width: number, count: number): number | null {
  if (width <= 0 || count <= 0 || x < 0 || x > width) return null;
  return Math.min(count - 1, Math.floor((x / width) * count));
}
