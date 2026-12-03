import { buildYou, nextMilestone } from '../src/progress/you';
import type { ProgressModel } from '../src/progress';

const ZONE = 'America/New_York';
const NOW = Date.parse('2026-11-25T16:30:00-05:00');
const at = (iso: string) => Date.parse(iso);

const badges = (lifetime: number) =>
  [1000, 10_000, 100_000].map((milestone) => ({
    milestone,
    earnedOn: lifetime >= milestone ? '2026-11-10' : null,
    remaining: lifetime >= milestone ? null : milestone - lifetime,
  }));

function view(partial: Partial<ProgressModel> = {}): ProgressModel {
  return {
    empty: false,
    day: [],
    week: [],
    month: [],
    lifetime: [],
    bestSet: { reps: 34, date: '2026-11-25' },
    bestDay: { reps: 82, date: '2026-11-09' },
    bestWeek: null,
    bestMonth: null,
    longestStreak: 19,
    streakIsNow: false,
    badges: badges(1371),
    program: { status: 'in_progress', name: '50 a day', detail: '' },
    historyNote: null,
    ...partial,
  };
}

describe('You model (frame 14, E5, E6)', () => {
  it('frame 14: records row and next milestone', () => {
    const m = buildYou({ view: view(), lifetimeReps: 1371, setCount: 60, hasGoal: true, nowMs: NOW, timeZone: ZONE });
    expect(m.empty).toBe(false);
    expect(m.tiles).toEqual([
      { label: 'Lifetime', value: '1,371', caption: 'reps' },
      { label: 'Best set', value: '34', caption: 'Nov 25' },
      { label: 'Best day', value: '82', caption: 'Nov 9' },
      { label: 'Streak', value: '19', caption: 'days' },
    ]);
    expect(m.milestone).toEqual({ label: 'Next milestone', current: 1371, target: 10_000, progress: 0.1371 });
    expect(m.showGoalRow).toBe(false);
  });

  it('captions Best set and Best day with a date, never a weekday, and adds the year only when it is not this year', () => {
    const m = buildYou({
      view: view({ bestSet: { reps: 36, date: '2025-11-16' }, bestDay: { reps: 97, date: '2026-11-14' } }),
      lifetimeReps: 1371,
      setCount: 60,
      hasGoal: true,
      nowMs: NOW,
      timeZone: ZONE,
    });
    expect(m.tiles[1].caption).toBe('Nov 16, 2025');
    expect(m.tiles[2].caption).toBe('Nov 14');
  });

  it('says 1 day, not 1 days', () => {
    const m = buildYou({ view: view({ longestStreak: 1 }), lifetimeReps: 10, setCount: 1, hasGoal: true, nowMs: NOW, timeZone: ZONE });
    expect(m.tiles[3]).toEqual({ label: 'Streak', value: '1', caption: 'day' });
  });

  it('E6: no goal swaps the streak tile for Sets and the milestone for the goal row', () => {
    const m = buildYou({ view: view({ bestDay: { reps: 26, date: '2026-11-25' } }), lifetimeReps: 64, setCount: 4, hasGoal: false, nowMs: NOW, timeZone: ZONE });
    expect(m.noGoal).toBe(true);
    expect(m.tiles[3]).toEqual({ label: 'Sets', value: '4', caption: 'all time' });
    expect(m.tiles[2].caption).toBe('Nov 25');
    expect(m.milestone).toBeNull();
    expect(m.showGoalRow).toBe(true);
  });

  it('E5: no sets shows one card and the first milestone at 0, with or without a goal', () => {
    for (const hasGoal of [true, false]) {
      const m = buildYou({
        view: view({ empty: true, bestSet: null, bestDay: null, longestStreak: 0, badges: badges(0) }),
        lifetimeReps: 0,
        setCount: 0,
        hasGoal,
        nowMs: NOW,
        timeZone: ZONE,
      });
      expect(m.empty).toBe(true);
      expect(m.showGoalRow).toBe(false);
      expect(m.milestone).toEqual({ label: 'First milestone', current: 0, target: 1000, progress: 0 });
    }
  });

  it('hides the milestone once every milestone is reached', () => {
    expect(nextMilestone(badges(150_000), 150_000)).toBeNull();
    expect(nextMilestone(badges(999), 999)?.label).toBe('First milestone');
    expect(nextMilestone(badges(1000), 1000)).toEqual({ label: 'Next milestone', current: 1000, target: 10_000, progress: 0.1 });
  });
});
