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

export function rangeChart(records: readonly SetRow[], range: SetRange, nowMs: number, timeZone: string, server?: ServerCounts | null): RangeChart {
  const today = localDate(nowMs, timeZone);
  const perDay = new Map<string, number>();
  for (const r of records) {
    const d = localDate(r.startedAt, timeZone);
    perDay.set(d, (perDay.get(d) ?? 0) + repsOf(r, server));
  }
  const state = (key: string, current: string): BarState => (key === current ? 'current' : key < current ? 'past' : 'future');
  let bars: RangeChart['bars'];
  let label: string;
  if (range === 'week') {
    const start = weekStart(today);
    bars = WEEKDAY_LETTERS.map((l, i) => {
      const d = addCalendarDays(start, i);
      return { key: d, label: l, name: weekdayName(d), value: perDay.get(d) ?? 0, state: state(d, today) };
    });
    label = 'This week';
  } else if (range === 'month') {
    const start = monthStart(today);
    const days = calendarDaysBetween(start, addMonths(start, 1));
    bars = Array.from({ length: days }, (_, i) => {
      const d = addCalendarDays(start, i);
      const n = i + 1;
      return { key: d, label: n === 1 || n % 7 === 1 ? String(n) : '', name: formatShortDate(d, timeZone, nowMs), value: perDay.get(d) ?? 0, state: state(d, today) };
    });
    label = 'This month';
  } else {
    const year = today.slice(0, 4);
    const month = today.slice(0, 7);
    bars = MONTH_LETTERS.map((l, i) => {
      const key = `${year}-${String(i + 1).padStart(2, '0')}`;
      let value = 0;
      for (const [d, n] of perDay) if (d.startsWith(key)) value += n;
      return { key, label: l, name: MONTH_NAMES[i], value, state: state(key, month) };
    });
    label = 'This year';
  }
  return { total: bars.reduce((n, b) => n + b.value, 0), label, bars };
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
