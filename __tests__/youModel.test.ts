import { buildYou } from '../src/progress/you';
import type { ServerProgress } from '../src/progress/remote';

const ZONE = 'America/New_York';
const NOW = Date.parse('2026-11-25T16:30:00-05:00');
const at = (iso: string) => Date.parse(iso);

function doc(partial: Partial<ServerProgress> = {}): ServerProgress {
  return {
    timeZone: ZONE,
    today: '2026-11-25',
    todayReps: 56,
    todaySetCount: 2,
    setCount: 60,
    target: 50,
    rest: false,
    goalMet: true,
    nextTarget: 50,
    newestSetAway: false,
    currentStreak: 3,
    longestStreak: 19,
    lifetimeReps: 1371,
    nextMilestone: { current: 1371, target: 10_000, earnedAny: true },
    records: { bestSet: { reps: 34, date: '2026-11-25' }, bestDay: { reps: 82, date: '2026-11-09' }, bestWeek: null, bestMonth: null },
    weekStrip: [],
    recentSets: [
      { clientSetId: 'a', startedAt: at('2026-11-25T09:30:00-05:00'), reps: 34, isBest: true },
      { clientSetId: 'b', startedAt: at('2026-11-25T07:05:00-05:00'), reps: 22, isBest: false },
      { clientSetId: 'c', startedAt: at('2026-11-24T18:40:00-05:00'), reps: 28, isBest: false },
    ],
    setCounts: {},
    program: { status: 'in_progress', name: '50 a day', detail: '' },
    enrollments: [],
    ...partial,
  };
}

describe('You layout (frame 14, E5, E6)', () => {
  it('frame 14: records grid with dates and the next milestone', () => {
    const m = buildYou({ doc: doc(), nowMs: NOW, timeZone: ZONE });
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

  it('says 1 day, not 1 days', () => {
    expect(buildYou({ doc: doc({ longestStreak: 1 }), nowMs: NOW, timeZone: ZONE }).tiles[3]).toEqual({ label: 'Streak', value: '1', caption: 'day' });
  });

  it('E6: no goal swaps the streak tile for Sets and the milestone for the goal row', () => {
    const m = buildYou({ doc: doc({ target: null, setCount: 4 }), nowMs: NOW, timeZone: ZONE });
    expect(m.noGoal).toBe(true);
    expect(m.tiles[3]).toEqual({ label: 'Sets', value: '4', caption: 'all time' });
    expect(m.milestone).toBeNull();
    expect(m.showGoalRow).toBe(true);
  });

  it('E5: no sets shows one card and the first milestone at 0, with or without a goal', () => {
    for (const target of [50, null]) {
      const m = buildYou({
        doc: doc({ target, setCount: 0, lifetimeReps: 0, recentSets: [], records: { bestSet: null, bestDay: null, bestWeek: null, bestMonth: null }, nextMilestone: { current: 0, target: 1000, earnedAny: false } }),
        nowMs: NOW,
        timeZone: ZONE,
      });
      expect(m.empty).toBe(true);
      expect(m.showGoalRow).toBe(false);
      expect(m.milestone).toEqual({ label: 'First milestone', current: 0, target: 1000, progress: 0 });
    }
  });

  it('hides the milestone once every milestone is reached', () => {
    expect(buildYou({ doc: doc({ nextMilestone: null }), nowMs: NOW, timeZone: ZONE }).milestone).toBeNull();
  });
});
