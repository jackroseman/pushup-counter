import { loadProgressCache, saveProgressCache } from '../src/backend/progressClient';
import { parseCelebration, parseServerProgress } from '../src/progress/remote';
import { phoneCount } from '../src/progress/counted';
import { pendingSets } from '../src/progress/pending';
import { EMPTY_SYNC_STATE, type SyncState } from '../src/backend/sync';
import type { SessionRecord } from '../src/storage/history';

const raw = () => ({
  timeZone: 'America/New_York',
  today: '2026-11-25',
  todayReps: 12,
  todaySetCount: 1,
  setCount: 3,
  target: 50,
  rest: false,
  goalMet: false,
  nextTarget: 50,
  newestSetAway: false,
  currentStreak: 2,
  longestStreak: 5,
  lifetimeReps: '120',
  nextMilestone: { current: 120, target: 1000, earnedAny: false },
  records: { bestSet: { reps: 30, date: '2026-11-20' }, bestDay: null, bestWeek: null, bestMonth: null },
  weekStrip: [{ date: '2026-11-23', reps: 50, target: 50, isToday: false, state: 'done' }, { date: 'x', state: 'done' }, { date: '2026-11-24', state: 'odd' }],
  recentSets: [{ clientSetId: 'a', startedAt: 5, reps: 12, isBest: false }, { clientSetId: 7 }],
  setCounts: { a: 12, b: 'nope' },
  program: { status: 'in_progress', name: '50 a day', detail: 'Day 3' },
  enrollments: [{ id: 'g', programId: null, customDailyReps: 50, startedOn: '2026-11-01', endedOn: null, recordedTimeZone: 'UTC' }, { id: 'bad' }],
});

class MemoryKV {
  data = new Map<string, string>();
  async getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  async setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

const rec = (id: string, extra: Partial<SessionRecord> = {}) =>
  ({ id, startedAt: 1_000, endedAt: 2_000, reps: [{ quality: 'full' }], summary: {}, ...extra }) as unknown as SessionRecord;

describe('reading my_progress_v2', () => {
  it('keeps good rows, drops broken ones, and reads numbers sent as text', () => {
    const doc = parseServerProgress(raw())!;
    expect(doc.lifetimeReps).toBe(120);
    expect(doc.weekStrip).toHaveLength(1);
    expect(doc.recentSets.map((r) => r.clientSetId)).toEqual(['a']);
    expect(doc.setCounts).toEqual({ a: 12 });
    expect(doc.enrollments.map((e) => e.id)).toEqual(['g']);
    expect(doc.nextMilestone).toEqual({ current: 120, target: 1000, earnedAny: false });
  });

  it('refuses a document missing a part the screens need', () => {
    expect(parseServerProgress(null)).toBeNull();
    expect(parseServerProgress({ ...raw(), weekStrip: undefined })).toBeNull();
    expect(parseServerProgress({ ...raw(), setCounts: undefined })).toBeNull();
    expect(parseServerProgress({ ...raw(), today: 'soon' })).toBeNull();
  });

  it('reads a celebration and ignores unknown kinds', () => {
    expect(parseCelebration({ kind: 'best_set', value: '34', goalMet: true })).toEqual({ kind: 'best_set', value: 34, goalMet: true });
    expect(parseCelebration({ kind: 'first_set' })).toEqual({ kind: 'first_set' });
    expect(parseCelebration({ kind: 'made_up' })).toBeNull();
    expect(parseCelebration(null)).toBeNull();
  });
});

describe('sets sent as pending', () => {
  const sync = (extra: Partial<SyncState>): SyncState => ({ ...EMPTY_SYNC_STATE, userId: 'u1', ...extra });

  it('sends sets the server may not have, with the phone count and zone', () => {
    const record = rec('a', { timeZone: 'Europe/Paris' } as Partial<SessionRecord>);
    expect(pendingSets([record], sync({}), 'u1')).toEqual([{ clientSetId: 'a', startedAt: 1_000, countedReps: phoneCount(record), timeZone: 'Europe/Paris' }]);
  });

  it('leaves out uploaded, rejected and deleting sets', () => {
    const out = pendingSets([rec('a'), rec('b'), rec('c'), rec('d')], sync({ uploaded: ['a'], rejected: ['b'], deleting: ['c'] }), 'u1');
    expect(out.map((p) => p.clientSetId)).toEqual(['d']);
  });

  it('ignores another account\'s upload record', () => {
    expect(pendingSets([rec('a')], sync({ userId: 'u2', uploaded: ['a'] }), 'u1')).toHaveLength(1);
  });

  it('leaves out sets that never upload: challenge, empty, bad times, over 2 hours', () => {
    const out = pendingSets(
      [
        rec('chal', { challengeId: 'c1' } as Partial<SessionRecord>),
        rec('none', { reps: [] }),
        rec('bad', { endedAt: 10 }),
        rec('long', { endedAt: 1_000 + 3 * 3_600_000 }),
        rec('ok'),
      ],
      sync({}),
      'u1',
    );
    expect(out.map((p) => p.clientSetId)).toEqual(['ok']);
  });
});

describe('last numbers kept for offline', () => {
  it('returns the saved document only for the same account', async () => {
    const kv = new MemoryKV();
    const doc = parseServerProgress(raw())!;
    await saveProgressCache(kv, 'u1', doc);
    expect(await loadProgressCache(kv, 'u1')).toEqual(doc);
    expect(await loadProgressCache(kv, 'u2')).toBeNull();
  });

  it('treats a broken cache as empty', async () => {
    const kv = new MemoryKV();
    kv.data.set('progress.v2', '{nope');
    expect(await loadProgressCache(kv, 'u1')).toBeNull();
  });
});
