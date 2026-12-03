import { checkBattleEntries, MAX_ENTRIES, statusForDbError, validateBattleSet } from '../supabase/functions/_shared/setValidation';
import { repNumber } from '../src/core';

const BATTLE = '22222222-2222-4222-8222-222222222222';
const cfg = { algorithmVersion: 2, floorDistance: 0.08, fullRatio: 0.7, goodRatio: 0.45, minCountRatio: 0.3, minRepIntervalMs: 400 };
function set(n = 3, extra: Record<string, unknown> = {}) {
  const start = 1_700_000_000_000;
  const reps = Array.from({ length: n }, (_, i) => ({
    index: repNumber(i + 1),
    startedAt: start + 1000 + i * 1500,
    bottomAt: start + 1600 + i * 1500,
    timestamp: start + 2200 + i * 1500,
    bottomDistance: 0.15,
    topDistance: 0.42,
  }));
  return { id: 'local-1', challengeId: BATTLE, version: 2, startedAt: start, endedAt: start + 3000 + n * 1500, reps, trace: [[0, 0.42], [100, 0.4]], detectorConfig: cfg, ...extra };
}

describe('validateBattleSet', () => {
  it('accepts a good set and drops any client userId', () => {
    const r = validateBattleSet(set(3, { userId: 'someone-else' }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.challengeId).toBe(BATTLE);
      expect('userId' in r.payload).toBe(false);
    }
  });

  it('accepts the end reasons, or none', () => {
    expect(validateBattleSet(set(3, { endReason: 'tilt' })).ok).toBe(true);
    expect(validateBattleSet(set(3, { endReason: 'user' })).ok).toBe(true);
    expect(validateBattleSet(set(3)).ok).toBe(true);
  });

  it('accepts a 0-rep attempt without a trace', () => {
    expect(validateBattleSet(set(0, { trace: undefined })).ok).toBe(true);
  });

  it.each([
    ['no challenge id', { challengeId: 'x' }, /challengeId/],
    ['legacy data', { version: 1 }, /data version/],
    ['no detector config', { detectorConfig: undefined }, /detector config/],
    ['too long', { endedAt: 1_700_000_000_000 + 3 * 3600_000 }, /2 hours/],
    ['ends before start', { endedAt: 1 }, /times/],
    ['no trace', { trace: [] }, /depth trace/],
    ['huge trace', { trace: Array.from({ length: 3002 }, (_, i) => [i * 100, 0.4]) }, /3001/],
    ['bad trace point', { trace: [[0, 'x']] }, /trace point/],
    ['unknown end reason', { endReason: 'cheat' }, /endReason/],
  ])('rejects %s', (_label, extra, msg) => {
    const r = validateBattleSet(set(3, extra));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(msg);
  });

  it('rejects non-monotonic reps and reps outside the set', () => {
    const s = set(3);
    s.reps[2].index = repNumber(5);
    expect(validateBattleSet(s)).toMatchObject({ ok: false, error: expect.stringMatching(/indices/) });
    const t = set(3);
    t.reps[2].timestamp = t.reps[1].timestamp - 10;
    t.reps[2].bottomAt = t.reps[2].timestamp - 100;
    t.reps[2].startedAt = t.reps[2].timestamp - 200;
    expect(validateBattleSet(t)).toMatchObject({ ok: false, error: expect.stringMatching(/backwards/) });
    const u = set(3);
    u.reps[2].timestamp = u.endedAt + 5000;
    expect(validateBattleSet(u)).toMatchObject({ ok: false, error: expect.stringMatching(/outside the set/) });
  });

  it('accepts a 1.3.x attempt that still sends the proximity fields (the database ignores them)', () => {
    const old = set(3, { proximityAvailable: true, detectorConfig: { ...cfg, minNearDurationMs: 80, proximityImpliesFull: true } });
    old.reps = old.reps.map((r) => ({ ...r, source: 'depth', proximityTouched: false }));
    expect(validateBattleSet(old).ok).toBe(true);
  });

  it('rejects too many reps and non-objects', () => {
    expect(validateBattleSet(set(2001)).ok).toBe(false);
    expect(validateBattleSet(null).ok).toBe(false);
    expect(validateBattleSet([]).ok).toBe(false);
  });
});

describe('statusForDbError', () => {
  it('maps battle rule violations to 409 and data errors to 400', () => {
    expect(statusForDbError('no attempts left', 'P0001')).toBe(409);
    expect(statusForDbError('battle deadline passed', 'P0001')).toBe(409);
    expect(statusForDbError('not an accepted participant', 'P0001')).toBe(409);
    expect(statusForDbError('set is not recent enough to use', 'P0001')).toBe(409);
    expect(statusForDbError('timed battle duration must match the set timer', 'P0001')).toBe(409);
    expect(statusForDbError('set already in a battle', 'P0001')).toBe(409);
    expect(statusForDbError('only a best-set challenge links a set', 'P0001')).toBe(409);
    expect(statusForDbError('value too long', '22001')).toBe(400);
    expect(statusForDbError('boom')).toBe(500);
  });
});

describe('checkBattleEntries', () => {
  it('checks each entry on its own and keeps the id of a refused one', () => {
    const out = checkBattleEntries([set(3, { id: 'good' }), set(3, { id: 'bad', version: 1 }), 'junk', set(3, { id: 'long', endedAt: 1_700_000_000_000 + 3 * 3600_000 })]);
    expect(out.map((c) => [c.ok, c.index, c.ok ? (c.payload.id as string) : c.id])).toEqual([[true, 0, 'good'], [false, 1, 'bad'], [false, 2, ''], [false, 3, 'long']]);
    expect(MAX_ENTRIES).toBe(20);
  });
});
