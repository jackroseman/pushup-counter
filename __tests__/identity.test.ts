import { KeyValueStore, SessionRecord } from '../src/storage/history';
import { repNumber, summarize } from '../src/core';
import {
  displayNameError,
  normalizeUsername,
  profileErrorResult,
  suggestUsername,
  syncProfileTimeZone,
  usernameError,
  USERNAME_RE,
  type Profile,
} from '../src/backend/profile';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getInstallationId, INSTALLATION_ID_KEY, newInstallationId } from '../src/backend/installation';
import {
  EMPTY_SYNC_STATE,
  isDeletedSetError,
  isPermanentError,
  loadSyncState,
  queueSetDelete,
  sanitizeSyncState,
  saveSyncState,
  skipReason,
  SyncBackend,
  syncSets,
  syncStatus,
  SYNC_STATE_KEY,
  toSetPayload,
} from '../src/backend/sync';
import { DETECTOR_ALGORITHM_VERSION, traceResolution } from '../src/core';
import { deleteSet } from '../src/backend/setDelete';
import { notifyHistoryChanged, onHistoryChanged } from '../src/backend/syncEvents';

class MemoryKV implements KeyValueStore {
  data = new Map<string, string>();
  async getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  async setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  async removeItem(k: string) {
    this.data.delete(k);
  }
}

const T0 = 1_700_000_000_000;
const record = (id: string, startedAt: number, reps = 3, extra: Partial<SessionRecord> = {}): SessionRecord => {
  const r = Array.from({ length: reps }, (_, i) => ({
    index: repNumber(i + 1),
    timestamp: startedAt + 1000 * (i + 1),
    startedAt: startedAt + 1000 * i + 100,
    bottomAt: startedAt + 1000 * i + 500,
    quality: 'full' as const,
    bottomDistance: 0.15,
    topDistance: 0.5,
    rangeOfMotion: 0.35,
    depthRatio: 0.83,
    faceLostAtBottom: false,
  }));
  return {
    id,
    startedAt,
    endedAt: startedAt + 1000 * (reps + 1),
    summary: summarize(r, startedAt, startedAt + 1000 * (reps + 1)),
    reps: r,
    calibratedTopDistance: 0.5,
    depthTracking: true,
    version: 2,
    trace: [
      [0, 0.5],
      [100, 0.4],
      [200, null],
    ],
    ...extra,
  };
};
const ctx = { deviceId: 'dev-1', appVersion: '1.2.0', updateId: null };

describe('profile helpers', () => {
  it('normalizes and validates usernames like the database', () => {
    expect(normalizeUsername('  Jack Roseman ')).toBe('jack_roseman');
    expect(usernameError('ab')).toMatch(/3/);
    expect(usernameError('a'.repeat(21))).toMatch(/20/);
    expect(usernameError('jack-r')).toMatch(/Letters/);
    expect(usernameError('jack_r1')).toBeNull();
  });

  it('suggests a valid username', () => {
    const s = suggestUsername('Jäck Röseman', () => 0.5);
    expect(s).toBe('jackroseman_550');
    expect(USERNAME_RE.test(s)).toBe(true);
    expect(suggestUsername(null, () => 0)).toBe('athlete_100');
    expect(USERNAME_RE.test(suggestUsername('A Very Long Name Indeed Yes', () => 0.999))).toBe(true);
  });

  it('limits display names and maps save errors', () => {
    expect(displayNameError('x'.repeat(41))).not.toBeNull();
    expect(displayNameError('  Jack  ')).toBeNull();
    expect(profileErrorResult({ code: '23505', message: 'dup' })).toMatchObject({ ok: false, reason: 'taken' });
    expect(profileErrorResult({ code: '23514', message: 'check' })).toMatchObject({ ok: false, reason: 'invalid' });
    expect(profileErrorResult({ message: 'offline' })).toMatchObject({ ok: false, reason: 'error', message: 'offline' });
  });
});

describe('profile time zone', () => {
  const profile: Profile = { id: 'user-1', username: 'ada', displayName: 'Ada', timeZone: 'UTC' };

  function clientFor(fail = false) {
    const updates: string[] = [];
    const client = {
      from: () => ({
        update: (patch: { time_zone: string }) => {
          updates.push(patch.time_zone);
          return {
            eq: () => ({
              select: () => ({
                single: async () =>
                  fail
                    ? { data: null, error: { message: 'offline' } }
                    : { data: { id: profile.id, username: profile.username, display_name: profile.displayName, time_zone: patch.time_zone }, error: null },
              }),
            }),
          };
        },
      }),
    };
    return { client: client as unknown as SupabaseClient, updates };
  }

  it('writes the phone zone when the profile zone differs', async () => {
    const { client, updates } = clientFor();
    const next = await syncProfileTimeZone(client, profile, 'America/New_York');
    expect(updates).toEqual(['America/New_York']);
    expect(next.timeZone).toBe('America/New_York');
  });

  it('leaves the profile alone when the zone already matches or the write fails', async () => {
    const same = clientFor();
    expect(await syncProfileTimeZone(same.client, profile, 'UTC')).toBe(profile);
    expect(same.updates).toEqual([]);
    const failed = clientFor(true);
    expect(await syncProfileTimeZone(failed.client, profile, 'Europe/Paris')).toBe(profile);
  });
});

describe('installation id', () => {
  it('is created once and reused', async () => {
    const kv = new MemoryKV();
    const a = await getInstallationId(kv);
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(await getInstallationId(kv)).toBe(a);
    kv.data.set(INSTALLATION_ID_KEY, 'garbage');
    expect(await getInstallationId(kv)).not.toBe('garbage');
    expect(newInstallationId(() => 0)).toBe('0'.repeat(32));
  });
});

describe('set payload', () => {
  it('maps a v2 record with detector config and trace', () => {
    const p = toSetPayload(record('s1', T0), ctx);
    expect(p).toMatchObject({ id: 's1', startedAt: T0, version: 2, deviceId: 'dev-1', appVersion: '1.2.0', calibratedTopDistance: 0.5 });
    expect((p.detectorConfig as { algorithmVersion: number }).algorithmVersion).toBe(DETECTOR_ALGORITHM_VERSION);
    expect(p.trace).toEqual([
      [0, 0.5],
      [100, 0.4],
      [200, null],
    ]);
    expect(p.traceResolutionMs).toBe(100);
    expect((p.reps as unknown[]).length).toBe(3);
  });

  it('sends the set zone, and the phone zone when an older set has none', () => {
    expect(toSetPayload(record('s1', T0, 2, { timeZone: 'Asia/Tokyo' }), ctx).timeZone).toBe('Asia/Tokyo');
    const fallback = toSetPayload(record('s1', T0), ctx).timeZone;
    expect(typeof fallback).toBe('string');
    expect(fallback).not.toBe('');
  });

  it('sends why the set ended, only when known', () => {
    expect(toSetPayload(record('s1', T0, 2, { endReason: 'tilt' }), ctx).endReason).toBe('tilt');
    expect(toSetPayload(record('s1', T0, 2, { endReason: 'user' }), ctx).endReason).toBe('user');
    expect('endReason' in toSetPayload(record('s1', T0), ctx)).toBe(false);
  });

  it('sends gap-counted reps and the face sample rate, only when in range', () => {
    const r = record('s4', T0, 2, { faceSampleHz: 28.4 });
    r.reps[1] = { ...r.reps[1], depthInferred: true };
    const p = toSetPayload(r, ctx);
    expect(p.faceSampleHz).toBe(28.4);
    const flags = (p.reps as Record<string, unknown>[]).map((x) => x.depthInferred);
    expect(flags[1]).toBe(true);
    expect(flags.filter((f) => f === true)).toHaveLength(1);
    expect('faceSampleHz' in toSetPayload(record('s5', T0, 2, { faceSampleHz: 500 }), ctx)).toBe(false);
    expect('faceSampleHz' in toSetPayload(record('s6', T0), ctx)).toBe(false);
  });

  it('sends legacy v1 records without detector config', () => {
    const p = toSetPayload(record('old', T0, 2, { version: undefined, trace: undefined }), ctx);
    expect(p.version).toBe(1);
    expect(p.detectorConfig).toBeUndefined();
    expect(p.trace).toBeUndefined();
  });

  it('nulls out-of-range sensor values instead of failing the set', () => {
    const r = record('s2', T0, 2, { calibratedTopDistance: 3 });
    r.reps[0] = { ...r.reps[0], bottomDistance: 0.6, topDistance: 0.5, bottomAt: T0 + 5000, startedAt: -1 };
    r.reps[1] = { ...r.reps[1], bottomDistance: 0, topDistance: 7 };
    const reps = toSetPayload(r, ctx).reps as Record<string, unknown>[];
    expect(reps[0]).toMatchObject({ bottomDistance: null, topDistance: 0.5, bottomAt: null, startedAt: null });
    expect(reps[1]).toMatchObject({ bottomDistance: null, topDistance: null });
    expect(toSetPayload(r, ctx).calibratedTopDistance).toBeNull();
  });

  it('drops reps before the set started and caps the trace', () => {
    const r = record('s3', T0, 2);
    r.reps[0] = { ...r.reps[0], timestamp: T0 - 1 };
    r.trace = Array.from({ length: 4000 }, (_, i) => [i * 100, 0.4] as [number, number]);
    const p = toSetPayload(r, ctx);
    expect((p.reps as unknown[]).length).toBe(1);
    expect((p.trace as unknown[]).length).toBe(3001);
  });

  it('measures trace resolution', () => {
    expect(traceResolution([])).toBe(100);
    expect(
      traceResolution([
        [0, 1],
        [200, 1],
        [400, 1],
      ]),
    ).toBe(200);
  });

  it('skips sets the server would reject', () => {
    expect(skipReason(record('a', T0))).toBeNull();
    expect(skipReason(record('b', T0, 0))).toBe('no reps');
    expect(skipReason({ ...record('c', T0), endedAt: T0 - 1 })).toBe('bad times');
    expect(skipReason({ ...record('d', T0), endedAt: T0 + 3 * 3600_000 })).toMatch(/2 hours/);
    expect(skipReason({ ...record('e', T0), battleId: '11111111-1111-4111-8111-111111111111' })).toMatch(/challenge/);
  });

  it('classifies errors', () => {
    expect(isPermanentError({ code: '23514' })).toBe(true);
    expect(isPermanentError({ code: '22023' })).toBe(true);
    expect(isPermanentError({ code: 'PGRST301' })).toBe(false);
    expect(isPermanentError({})).toBe(false);
    expect(isDeletedSetError({ code: '22023', message: 'set was deleted' })).toBe(true);
    expect(isDeletedSetError({ code: '22023', message: 'invalid parameter' })).toBe(false);
  });
});

function fakeBackend(remote: string[] = []) {
  const calls: string[] = [];
  const deletes: string[] = [];
  const failOn = new Map<string, { code?: string; message: string }>();
  let listCalls = 0;
  const backend: SyncBackend = {
    submitSet: async (p) => {
      calls.push(p.id as string);
      const error = failOn.get(p.id as string) ?? null;
      if (!error && !remote.includes(p.id as string)) remote.push(p.id as string);
      return { error };
    },
    deleteSet: async (_userId, id) => {
      deletes.push(id);
      return { error: failOn.get(`delete:${id}`) ?? null };
    },
    listUploadedIds: async () => {
      listCalls++;
      return remote;
    },
    listDeletedIds: async () => [],
  };
  return { backend, calls, deletes, failOn, listCalls: () => listCalls };
}

describe('syncSets', () => {
  const history = [record('new', T0 + 2000_000), record('old', T0), record('empty', T0 + 1000, 0), record('mid', T0 + 1000_000)];

  it('checks the server, uploads oldest first, then does nothing', async () => {
    const kv = new MemoryKV();
    const f = fakeBackend(['mid']);
    const r = await syncSets({ backend: f.backend, kv, userId: 'u1', history, ctx });
    expect(f.calls).toEqual(['old', 'new']);
    expect(r).toMatchObject({ uploaded: 2, rejected: 0, pending: 0, error: null });
    expect(syncStatus(history, r.state)).toEqual({ eligible: 3, backedUp: 3, rejected: 0 });

    const again = await syncSets({ backend: f.backend, kv, userId: 'u1', history, ctx });
    expect(again.uploaded).toBe(0);
    expect(f.calls).toHaveLength(2);
    expect(f.listCalls()).toBe(2);
  });

  it('uploads again a set the phone remembers uploading but the server no longer has', async () => {
    const kv = new MemoryKV();
    const f = fakeBackend();
    await syncSets({ backend: f.backend, kv, userId: 'u1', history, ctx });
    expect(f.calls).toEqual(['old', 'mid', 'new']);
    // The server lost 'mid' and 'new' (for example it was restored from a copy); only 'old' is still there.
    const lost = fakeBackend(['old']);
    const r = await syncSets({ backend: lost.backend, kv, userId: 'u1', history, ctx });
    expect(lost.calls).toEqual(['mid', 'new']);
    expect(r).toMatchObject({ uploaded: 2, pending: 0, error: null });
  });

  it('marks bad data as rejected and stops on network errors', async () => {
    const kv = new MemoryKV();
    const f = fakeBackend();
    f.failOn.set('old', { code: '23514', message: 'check' });
    f.failOn.set('mid', { message: 'Network request failed' });
    const r = await syncSets({ backend: f.backend, kv, userId: 'u1', history, ctx });
    expect(f.calls).toEqual(['old', 'mid']);
    expect(r).toMatchObject({ uploaded: 0, rejected: 1, pending: 2, error: 'Network request failed' });

    f.failOn.delete('mid');
    const r2 = await syncSets({ backend: f.backend, kv, userId: 'u1', history, ctx });
    expect(f.calls).toEqual(['old', 'mid', 'mid', 'new']);
    expect(r2).toMatchObject({ uploaded: 2, pending: 0 });
    expect(syncStatus(history, r2.state)).toEqual({ eligible: 3, backedUp: 2, rejected: 1 });
  });

  it('starts over for a different account', async () => {
    const kv = new MemoryKV();
    await syncSets({ backend: fakeBackend().backend, kv, userId: 'u1', history, ctx });
    const f2 = fakeBackend();
    const r = await syncSets({ backend: f2.backend, kv, userId: 'u2', history, ctx });
    expect(f2.calls).toEqual(['old', 'mid', 'new']);
    expect(r.state.userId).toBe('u2');
  });

  it('retries reconciliation when listing fails', async () => {
    const kv = new MemoryKV();
    const backend: SyncBackend = {
      submitSet: jest.fn(),
      deleteSet: jest.fn(),
      listUploadedIds: async () => {
        throw new Error('offline');
      },
      listDeletedIds: async () => [],
    };
    const r = await syncSets({ backend, kv, userId: 'u1', history, ctx });
    expect(r.error).toBe('offline');
    expect(backend.submitSet).not.toHaveBeenCalled();
    expect((await loadSyncState(kv)).reconciled).toBe(false);
  });

  it('survives corrupt saved state', async () => {
    const kv = new MemoryKV();
    kv.data.set(SYNC_STATE_KEY, '{nope');
    expect((await loadSyncState(kv)).uploaded).toEqual([]);
    expect(sanitizeSyncState({ userId: 3, uploaded: ['a', 1], reconciled: 'yes' })).toEqual({
      userId: null,
      uploaded: ['a'],
      rejected: [],
      reconciled: false,
      deleting: [],
    });
  });

  it('deletes queued sets before uploading, and keeps the queue when offline', async () => {
    const kv = new MemoryKV();
    const f = fakeBackend();
    await syncSets({ backend: f.backend, kv, userId: 'u1', history, ctx });
    // 'mid' deleted on the phone: gone from history, queued for the backup.
    await queueSetDelete(kv, 'mid', 'u1');
    const left = history.filter((r) => r.id !== 'mid');
    f.failOn.set('delete:mid', { message: 'Network request failed' });
    const offline = await syncSets({ backend: f.backend, kv, userId: 'u1', history: left, ctx });
    expect(offline).toMatchObject({ deleted: 0, error: 'Network request failed' });
    expect((await loadSyncState(kv)).deleting).toEqual(['mid']);

    f.failOn.delete('delete:mid');
    const online = await syncSets({ backend: f.backend, kv, userId: 'u1', history: left, ctx });
    expect(online).toMatchObject({ deleted: 1, uploaded: 0, error: null });
    expect(f.deletes).toEqual(['mid', 'mid']);
    expect(online.state.deleting).toEqual([]);
    expect(online.state.uploaded).not.toContain('mid');
    expect(f.calls.filter((id) => id === 'mid')).toHaveLength(1);
  });

  it('drops tombstoned sets on this phone and never uploads them', async () => {
    const kv = new MemoryKV();
    const f = fakeBackend();
    const dropped: string[] = [];
    f.backend.listDeletedIds = async () => ['old'];
    const r = await syncSets({
      backend: f.backend,
      kv,
      userId: 'u1',
      history,
      ctx,
      dropLocal: async (ids) => {
        dropped.push(...ids);
      },
    });
    expect(dropped).toEqual(['old']);
    expect(r).toMatchObject({ dropped: 1, uploaded: 2, error: null });
    expect(f.calls).toEqual(['mid', 'new']);
    expect(r.state.uploaded).not.toContain('old');
  });

  it('does not upload when the tombstone list cannot be fetched', async () => {
    const kv = new MemoryKV();
    const backend: SyncBackend = {
      submitSet: jest.fn(),
      deleteSet: jest.fn(),
      listUploadedIds: async () => [],
      listDeletedIds: async () => {
        throw new Error('offline');
      },
    };
    const r = await syncSets({ backend, kv, userId: 'u1', history, ctx });
    expect(r.error).toBe('offline');
    expect(backend.submitSet).not.toHaveBeenCalled();
  });

  it('drops a set the server refuses as already deleted', async () => {
    const kv = new MemoryKV();
    const f = fakeBackend();
    f.failOn.set('old', { code: '22023', message: 'set was deleted' });
    const dropped: string[] = [];
    const r = await syncSets({
      backend: f.backend,
      kv,
      userId: 'u1',
      history,
      ctx,
      dropLocal: async (ids) => {
        dropped.push(...ids);
      },
    });
    expect(dropped).toEqual(['old']);
    expect(r).toMatchObject({ dropped: 1, uploaded: 2, rejected: 0, error: null });
    expect(f.calls).toEqual(['old', 'mid', 'new']);
    expect(r.state.rejected).not.toContain('old');
    expect(r.state.uploaded).not.toContain('old');
  });
});

describe('queueSetDelete', () => {
  it('queues for the signed-in account, once', async () => {
    const kv = new MemoryKV();
    await queueSetDelete(kv, 'a', 'u1');
    const s = await queueSetDelete(kv, 'a', 'u1');
    expect(s).toMatchObject({ userId: 'u1', deleting: ['a'] });
  });

  it('signed out: queues only sets the last account backed up', async () => {
    const kv = new MemoryKV();
    expect((await queueSetDelete(kv, 'a', null)).deleting).toEqual([]);
    await saveSyncState(kv, { ...EMPTY_SYNC_STATE, userId: 'u1', uploaded: ['a'] });
    expect(await queueSetDelete(kv, 'b', null)).toMatchObject({ deleting: [] });
    expect(await queueSetDelete(kv, 'a', null)).toMatchObject({ deleting: ['a'], uploaded: [] });
  });
});

describe('deleteSet', () => {
  const rec = (o = {}) => ({ ...record('s1', T0), ...o });
  it('removes the set here and queues the backup copy', async () => {
    const kv = new MemoryKV();
    const removed: string[] = [];
    const r = await deleteSet({ record: rec(), userId: 'u1', kv, removeLocal: async (id) => removed.push(id), inChallenge: async () => false });
    expect(r).toEqual({ ok: true });
    expect(removed).toEqual(['s1']);
    expect((await loadSyncState(kv)).deleting).toEqual(['s1']);
  });

  it('keeps challenge sets, on the phone and on the server', async () => {
    const kv = new MemoryKV();
    const removeLocal = jest.fn(async () => {});
    expect(await deleteSet({ record: rec({ challengeId: 'c1' }), userId: 'u1', kv, removeLocal, inChallenge: null })).toEqual({ ok: false, reason: 'challenge' });
    expect(await deleteSet({ record: rec(), userId: 'u1', kv, removeLocal, inChallenge: async () => true })).toEqual({ ok: false, reason: 'challenge' });
    expect(removeLocal).not.toHaveBeenCalled();
    expect((await loadSyncState(kv)).deleting).toEqual([]);
  });

  it('offline: deletes here and leaves the server delete queued', async () => {
    const kv = new MemoryKV();
    const r = await deleteSet({
      record: rec(),
      userId: 'u1',
      kv,
      removeLocal: async () => {},
      inChallenge: async () => {
        throw new Error('offline');
      },
    });
    expect(r).toEqual({ ok: true });
    expect((await loadSyncState(kv)).deleting).toEqual(['s1']);
  });
});

describe('history change events', () => {
  it('notifies listeners and isolates failures', () => {
    const seen: number[] = [];
    const off1 = onHistoryChanged(() => {
      throw new Error('boom');
    });
    const off2 = onHistoryChanged(() => seen.push(1));
    notifyHistoryChanged();
    off2();
    notifyHistoryChanged();
    off1();
    expect(seen).toEqual([1]);
  });
});
