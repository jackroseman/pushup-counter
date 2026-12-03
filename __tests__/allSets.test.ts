import { barIndexAt, bestSetId, chartReadout, groupByDay, rangeChart, chartFromTotals, parseRepTotals } from '../src/progress/allSets';
import { repNumber } from '../src/core';

const zone = 'America/New_York';
const now = Date.parse('2026-11-25T16:30:00-05:00'); // Wednesday
const set = (id: string, iso: string, reps: number, shallow = 0) => {
  const startedAt = Date.parse(iso);
  const rep = (i: number, quality: 'full' | 'shallow') => ({ index: repNumber(i + 1), timestamp: startedAt + 1500 * (i + 1), quality, bottomDistance: null, topDistance: null, faceLostAtBottom: false });
  const all = [...Array.from({ length: reps }, (_, i) => rep(i, 'full')), ...Array.from({ length: shallow }, (_, i) => rep(reps + i, 'shallow'))];
  return { id, startedAt, endedAt: startedAt + 1500 * (all.length + 1), reps: all, calibratedTopDistance: null } as never;
};

const sets = [
  set('a', '2026-11-25T09:30:00-05:00', 34),
  set('b', '2026-11-25T07:05:00-05:00', 22),
  set('c', '2026-11-24T18:40:00-05:00', 28),
  set('d', '2026-11-24T12:15:00-05:00', 33),
  set('e', '2026-11-23T07:10:00-05:00', 30),
  set('f', '2026-11-23T06:55:00-05:00', 22),
];

describe('all sets', () => {
  it('groups by day, newest first, with day totals and the best set marked', () => {
    const g = groupByDay(sets, now, zone);
    expect(g.map((d) => [d.label, d.total])).toEqual([
      ['Today', 56],
      ['Yesterday', 61],
      ['Monday', 52],
    ]);
    expect(g[0].rows.map((r) => [r.reps, r.time, r.best])).toEqual([
      [34, '9:30 AM', true],
      [22, '7:05 AM', false],
    ]);
    expect(g.flatMap((d) => d.rows).filter((r) => r.best)).toHaveLength(1);
  });

  it('keeps the earlier set as best on a tie', () => {
    expect(bestSetId([set('new', '2026-11-25T09:00:00-05:00', 30), set('old', '2026-11-20T09:00:00-05:00', 30)])).toBe('old');
    expect(bestSetId([])).toBeNull();
  });

  it('charts this week Monday to Sunday with today highlighted', () => {
    const c = rangeChart(sets, 'week', now, zone);
    expect(c.label).toBe('This week');
    expect(c.total).toBe(169);
    expect(c.bars.map((b) => b.label)).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    expect(c.bars.map((b) => b.value)).toEqual([52, 61, 56, 0, 0, 0, 0]);
    expect(c.bars.map((b) => b.state)).toEqual(['past', 'past', 'current', 'future', 'future', 'future', 'future']);
  });

  it('shows 0 for a quiet week while the list still has older sets', () => {
    const later = Date.parse('2026-12-09T12:00:00-05:00');
    expect(rangeChart(sets, 'week', later, zone).total).toBe(0);
    expect(groupByDay(sets, later, zone)[0].label).toBe('Nov 25');
  });

  it('charts the month by day and the year by month', () => {
    const m = rangeChart(sets, 'month', now, zone);
    expect(m.bars).toHaveLength(30);
    expect(m.total).toBe(169);
    expect(m.bars[24].state).toBe('current');
    const y = rangeChart(sets, 'year', now, zone);
    expect(y.bars).toHaveLength(12);
    expect(y.bars[10]).toMatchObject({ value: 169, state: 'current' });
  });

  it('counts only reps that count, and uses the server number for sets it has', () => {
    const mixed = [set('m', '2026-11-25T09:30:00-05:00', 10, 4), set('n', '2026-11-25T07:05:00-05:00', 6)];
    const [today] = groupByDay(mixed, now, zone);
    expect(today.rows.map((r) => r.reps)).toEqual([10, 6]);
    expect(today.total).toBe(16);
    const server = new Map([['m', 8]]);
    expect(groupByDay(mixed, now, zone, server)[0].total).toBe(14);
    expect(rangeChart(mixed, 'week', now, zone, server).total).toBe(14);
    expect(bestSetId(mixed, new Map([['m', 5]]))).toBe('n');
  });
});

describe('chart selection', () => {
  const week = rangeChart(sets, 'week', now, zone);
  it('reads the whole range until a bar is selected, then that bar', () => {
    expect(chartReadout(week, null)).toEqual({ total: 169, caption: 'This week' });
    expect(chartReadout(week, '2026-11-23')).toEqual({ total: 52, caption: 'Monday' });
    expect(chartReadout(week, '2026-11-24')).toEqual({ total: 61, caption: 'Tuesday' });
    expect(chartReadout(week, '2026-11-26')).toEqual({ total: 0, caption: 'Thursday' });
  });
  it('names month bars by date and year bars by month', () => {
    const month = rangeChart(sets, 'month', now, zone);
    expect(chartReadout(month, '2026-11-24')).toEqual({ total: 61, caption: 'Nov 24' });
    expect(chartReadout(rangeChart(sets, 'year', now, zone), '2026-11')).toEqual({ total: 169, caption: 'November' });
  });
  it('falls back to the range when the selected bar is not in this range', () => {
    expect(chartReadout(week, '2026-11')).toEqual({ total: 169, caption: 'This week' });
  });
  it('maps a touch to the bar under it, none outside the chart', () => {
    expect(barIndexAt(0, 300, 30)).toBe(0);
    expect(barIndexAt(299, 300, 30)).toBe(29);
    expect(barIndexAt(300, 300, 30)).toBe(29);
    expect(barIndexAt(15, 300, 30)).toBe(1);
    expect(barIndexAt(-1, 300, 30)).toBeNull();
    expect(barIndexAt(301, 300, 30)).toBeNull();
    expect(barIndexAt(10, 0, 30)).toBeNull();
  });
  it('labels every seventh day of a month so each label has room to be shown in full', () => {
    const month = rangeChart(sets, 'month', now, zone);
    expect(month.bars.filter((b) => b.label).map((b) => b.label)).toEqual(['1', '8', '15', '22', '29']);
  });
});

describe('chart from the database totals', () => {
  const dec = Date.parse('2026-12-02T20:00:00-05:00');
  const year = { range: 'year' as const, today: '2026-12-02', total: 737, buckets: Array.from({ length: 12 }, (_, i) => ({ key: `2026-${String(i + 1).padStart(2, '0')}`, reps: i === 10 ? 700 : i === 11 ? 37 : 0 })) };

  it('draws the database buckets and shows its total, not a sum of what is on the phone', () => {
    const chart = chartFromTotals(year, dec, zone);
    expect(chart.total).toBe(737);
    expect(chart.label).toBe('This year');
    expect(chart.bars.filter((b) => b.value).map((b) => [b.name, b.value, b.state])).toEqual([
      ['November', 700, 'past'],
      ['December', 37, 'current'],
    ]);
  });
  it('shows a day with no bucket value as 0 and names month days by date', () => {
    const month = { range: 'month' as const, today: '2026-12-02', total: 5, buckets: [{ key: '2026-12-02', reps: 5 }] };
    const chart = chartFromTotals(month, dec, zone);
    expect(chart.bars).toHaveLength(31);
    expect(chartReadout(chart, '2026-12-01')).toEqual({ total: 0, caption: 'Dec 1' });
    expect(chartReadout(chart, '2026-12-02')).toEqual({ total: 5, caption: 'Dec 2' });
  });
  it('accepts the database shape and rejects anything else', () => {
    expect(parseRepTotals({ range: 'week', today: '2026-12-02', total: 3, buckets: [{ key: '2026-11-30', reps: 3 }] })).toEqual({ range: 'week', today: '2026-12-02', total: 3, buckets: [{ key: '2026-11-30', reps: 3 }] });
    expect(parseRepTotals({ range: 'decade', today: 'x', total: 1, buckets: [] })).toBeNull();
    expect(parseRepTotals({ range: 'week', today: 'x', total: 1, buckets: [{ key: 1 }] })).toBeNull();
    expect(parseRepTotals(null)).toBeNull();
  });
});
