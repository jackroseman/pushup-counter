import { HOWTO_KEY } from '../src/progress/howto';
import {
  GOAL_SEEN_KEY,
  ONBOARDED_KEY,
  loadAccountFlags,
  loadOnboarded,
  markGoalSeen,
  markOnboarded,
  nextAccountScreen,
  type AccountGateInput,
} from '../src/progress/onboarding';
import { DEFAULT_PROGRAM, goalSummary, programBars, programCards } from '../src/ui/models/goal';
import { PROGRAMS, type GoalEnrollment } from '../src/progress';

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      data.set(k, v);
    },
  };
}

const fresh: AccountGateInput = {
  onboarded: false,
  howToSeen: false,
  setCount: 0,
  goalSeen: false,
  signedIn: false,
  hasProfile: false,
};

describe('account gate', () => {
  it('no session: Welcome on a fresh install, Sign in to continue after the app has been used', () => {
    expect(nextAccountScreen(fresh)).toBe('welcome');
    expect(nextAccountScreen({ ...fresh, onboarded: true })).toBe('continue');
    expect(nextAccountScreen({ ...fresh, howToSeen: true })).toBe('continue');
    expect(nextAccountScreen({ ...fresh, setCount: 3 })).toBe('continue');
  });

  it('session without a username always goes to the username screen, with no skip', () => {
    expect(nextAccountScreen({ ...fresh, signedIn: true, hasProfile: false })).toBe('username');
    expect(nextAccountScreen({ ...fresh, signedIn: true, hasProfile: false, onboarded: true, setCount: 5 })).toBe('username');
    expect(nextAccountScreen({ ...fresh, signedIn: true, hasProfile: false, goalSeen: true })).toBe('username');
  });

  it('session with a username: remaining first-run screens, or Today once the app has been used', () => {
    expect(nextAccountScreen({ ...fresh, signedIn: true, hasProfile: true })).toBe('goal');
    expect(nextAccountScreen({ ...fresh, signedIn: true, hasProfile: true, goalSeen: true })).toBe('howto');
    expect(nextAccountScreen({ ...fresh, signedIn: true, hasProfile: true, onboarded: true })).toBe('ready');
    expect(nextAccountScreen({ ...fresh, signedIn: true, hasProfile: true, howToSeen: true })).toBe('ready');
    expect(nextAccountScreen({ ...fresh, signedIn: true, hasProfile: true, setCount: 2 })).toBe('ready');
  });

  it('reads onboarded, How it works, and goal-seen flags, and writes them', async () => {
    const kv = memory({ [HOWTO_KEY]: '1' });
    expect(await loadOnboarded(kv)).toEqual({ onboarded: false, howToSeen: true });
    expect(await loadAccountFlags(kv)).toEqual({ onboarded: false, howToSeen: true, goalSeen: false });
    await markGoalSeen(kv);
    expect(kv.data.get(GOAL_SEEN_KEY)).toBe('1');
    expect(await loadAccountFlags(kv)).toEqual({ onboarded: false, howToSeen: true, goalSeen: true });
    await markOnboarded(kv);
    expect(kv.data.get(ONBOARDED_KEY)).toBe('1');
    expect(await loadAccountFlags(kv)).toEqual({ onboarded: true, howToSeen: true, goalSeen: true });
  });

  it('unreadable storage never traps anyone in first-run onboarding', async () => {
    const broken = { getItem: async () => Promise.reject(new Error('x')), setItem: async () => {} };
    const stored = await loadAccountFlags(broken);
    expect(stored).toEqual({ onboarded: true, howToSeen: true, goalSeen: true });
    expect(nextAccountScreen({ ...stored, setCount: 0, signedIn: false, hasProfile: false })).toBe('continue');
    expect(nextAccountScreen({ ...stored, setCount: 0, signedIn: true, hasProfile: true })).toBe('ready');
  });
});

describe('goal picker (frame 2)', () => {
  it('has the three programs with the mockup copy, and picks the middle one', () => {
    expect(programCards().map((c) => [c.title, c.summary, c.length])).toEqual([
      ['First 20 in a row', 'Build to 20 reps in one set', '4 weeks'],
      ['50 a day', 'Work up to 50 reps a day', '4 weeks'],
      ['100 a day', 'Reach 100 reps a day', '30 days'],
    ]);
    expect(DEFAULT_PROGRAM).toBe(programCards()[1].id);
  });
  it('draws one bar per week, scaled to the top week', () => {
    const fifty = PROGRAMS.find((p) => p.id === 'fifty_a_day')!;
    expect(programBars(fifty).map((b) => b.height)).toEqual([0.4, 0.6, 0.8, 1]);
    expect(programBars(fifty, 3).map((b) => b.current)).toEqual([false, false, true, false]);
  });
});

describe('goal sheet (frame 5)', () => {
  const enr = (extra: Partial<GoalEnrollment>): GoalEnrollment[] => [
    { id: 'e', programId: null, customDailyReps: null, startedOn: '2026-11-09', endedOn: null, recordedTimeZone: 'America/New_York', ...extra },
  ];
  it('no goal: nothing to summarize (the sheet opens on the picker)', () => {
    expect(goalSummary([], '2026-11-25')).toBeNull();
    expect(goalSummary(enr({ programId: 'fifty_a_day', endedOn: '2026-11-20' }), '2026-11-25')).toBeNull();
  });
  it('a program: week N of M, the current week lit, and today\'s number', () => {
    expect(goalSummary(enr({ programId: 'fifty_a_day' }), '2026-11-25')).toEqual({
      kind: 'program',
      programId: 'fifty_a_day',
      title: '50 a day',
      detail: 'Week 3 of 4',
      bars: [
        { height: 0.4, current: false },
        { height: 0.6, current: false },
        { height: 0.8, current: true },
        { height: 1, current: false },
      ],
      dailyTarget: 40,
    });
  });
  it('a program with Sundays off says so', () => {
    expect(goalSummary(enr({ programId: 'first_20' }), '2026-11-10')?.detail).toBe('Week 1 of 4 · Sundays off');
  });
  it('after the last week', () => {
    const s = goalSummary(enr({ programId: 'fifty_a_day', startedOn: '2026-10-01' }), '2026-11-25');
    expect(s).toMatchObject({ detail: 'Program done', dailyTarget: 50 });
    expect(s?.kind === 'program' && s.bars.some((b) => b.current)).toBe(false);
  });
  it('a custom number', () => {
    expect(goalSummary(enr({ customDailyReps: 35 }), '2026-11-25')).toEqual({ kind: 'custom', title: '35 a day', detail: 'Every day', dailyTarget: 35 });
  });
});
