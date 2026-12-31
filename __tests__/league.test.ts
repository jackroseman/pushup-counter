import { loadLeagueCache, parseLeague, saveLeagueCache, type LeagueBoard, type LeagueCacheStore } from '../src/backend/leagueClient';
import {
  CROWN_CAPTION,
  FRIEND_WEEK_SUBTITLE,
  FRIENDS_LEAGUE_COPY,
  NO_FRIENDS,
  formatLeagueNumber,
  rankLeague,
} from '../src/progress/league';

const board = (over: Partial<LeagueBoard> = {}): LeagueBoard => ({
  weekStart: '2026-11-02',
  weekEnd: '2026-11-09',
  timeZone: 'UTC',
  total: [
    { userId: 'me', username: 'me', displayName: null, reps: 50, rank: 2, crownedLastWeek: true },
    { userId: 'friend', username: 'friend', displayName: 'Alex', reps: 80, rank: 1, crownedLastWeek: false },
  ],
  ...over,
});

describe('league ranks', () => {
  it('ranks by reps, high to low', () => {
    const people = [
      { id: 'me', reps: 230 },
      { id: 'friend', reps: 400 },
    ];
    expect(rankLeague(people, (row) => [row.reps]).map((row) => row.id)).toEqual(['friend', 'me']);
  });

  it('ranks ties as 1, 2, 2, 4', () => {
    const ranked = rankLeague(
      [
        { id: 'a', reps: 10 },
        { id: 'b', reps: 30 },
        { id: 'c', reps: 20 },
        { id: 'd', reps: 20 },
      ],
      (row) => [row.reps],
    );
    expect(Object.fromEntries(ranked.map((row) => [row.id, row.rank]))).toEqual({ b: 1, c: 2, d: 2, a: 4 });
  });

  it('formats the row copy', () => {
    expect(formatLeagueNumber(20)).toBe('20');
    expect(formatLeagueNumber(20.5)).toBe('20.5');
    expect(formatLeagueNumber(2000)).toBe('2,000');
    expect(CROWN_CAPTION).toBe('Last week, among your current friends.');
    expect(NO_FRIENDS).toBe("Add a friend to start this week's board.");
    expect(FRIENDS_LEAGUE_COPY.startsWith('Friends are on your weekly league together.')).toBe(true);
    expect(FRIEND_WEEK_SUBTITLE).toBe("This week's league, and your battles together.");
  });
});

describe('league document', () => {
  it('rejects a document that is not aggregates', () => {
    expect(parseLeague(null)).toBeNull();
    expect(parseLeague({})).toBeNull();
    expect(parseLeague({ ...board(), weekStart: 'Monday' })).toBeNull();
    expect(parseLeague({ ...board(), sets: [] })).toBeNull();
    expect(parseLeague({ ...board(), total: [{ userId: 'me', username: 'me', reps: 1, rank: 0, crownedLastWeek: false }] })).toBeNull();
  });

  it('accepts a document with no improvement key, and ignores a leftover one', () => {
    const doc = board();
    expect(parseLeague(doc)).toEqual(doc);
    expect(parseLeague({ ...doc, improvement: [] })).toEqual(doc);
    expect(parseLeague({ ...doc, improvement: null })).toEqual(doc);
    expect('improvement' in (parseLeague(doc) ?? {})).toBe(false);
  });

  it('keeps the last board for this account only', async () => {
    const saved = new Map<string, string>();
    const store: LeagueCacheStore = {
      getItem: async (key) => saved.get(key) ?? null,
      setItem: async (key, value) => {
        saved.set(key, value);
      },
    };
    const doc = board();
    await saveLeagueCache(store, 'account-a', doc);
    expect(await loadLeagueCache(store, 'account-a')).toEqual(doc);
    expect(await loadLeagueCache(store, 'account-b')).toBeNull();
    expect(parseLeague(doc)).toEqual(doc);
  });
});
