import {
  BACKOFF_MS,
  backoffDelay,
  createOutbox,
  MAX_BATCH,
  OUTBOX_KEY,
  sanitizeEntries,
  type DeleteEntry,
  type Outcome,
  type SetEntry,
  type Transport,
} from '../src/outbox/outbox';
import { classifyFailure, supabaseTransport } from '../src/outbox/transport';
import { discardLegacyUploads, LEGACY_DONE_KEY } from '../src/outbox/legacy';
import { HISTORY_KEY, type KeyValueStore } from '../src/storage/history';

class MemoryKV implements KeyValueStore {
  data = new Map<string, string>();
  failWrites = false;
  async getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  async setItem(k: string, v: string) {
    if (this.failWrites) throw new Error('disk full');
    this.data.set(k, v);
  }
  async removeItem(k: string) {
    this.data.delete(k);
  }
}

const HOUR = 3_600_000;
const accepted = (entries: { clientSetId: string }[]): Outcome => ({ kind: 'answered', results: entries.map((e) => ({ id: e.clientSetId, status: 'accepted' as const })) });

/** A transport the test steers: each call goes to the next scripted reply, or accepts everything. */
function fakeTransport() {
  const calls: { ids: string[]; challenge: boolean; payloads: Record<string, unknown>[] }[] = [];
  const deletes: string[] = [];
  const script: ((entries: SetEntry[], challenge: boolean) => Outcome | Promise<Outcome>)[] = [];
  let deleteReply: (e: DeleteEntry) => Outcome = (e) => accepted([e]);
  const transport: Transport = {
    async sendSets(entries, challenge) {
      calls.push({ ids: entries.map((e) => e.clientSetId), challenge, payloads: entries.map((e) => e.payload) });
      const next = script.shift();
      return next ? next(entries, challenge) : accepted(entries);
    },
    async sendDelete(entry) {
      deletes.push(entry.clientSetId);
      return deleteReply(entry);
    },
  };
  return { transport, calls, deletes, script, setDeleteReply: (f: (e: DeleteEntry) => Outcome) => (deleteReply = f) };
}

function setup(opts: { kv?: MemoryKV; transport?: Transport; start?: number } = {}) {
  const kv = opts.kv ?? new MemoryKV();
  const clock = { t: opts.start ?? 1_700_000_000_000 };
  const fake = fakeTransport();
  const outbox = createOutbox({ kv, transport: opts.transport ?? fake.transport, now: () => clock.t, random: () => 0 });
  return { kv, clock, fake, outbox };
}
const queue = (outbox: ReturnType<typeof createOutbox>, id: string, extra: Record<string, unknown> = {}) =>
  outbox.enqueue({ clientSetId: id, userId: 'u1', payload: { id, reps: [1] }, ...extra });
const ids = async (outbox: ReturnType<typeof createOutbox>) => (await outbox.snapshot()).entries.map((e) => e.clientSetId);
const only = async (outbox: ReturnType<typeof createOutbox>) => (await outbox.snapshot()).entries[0];

describe('outbox: a set stays until the server answers', () => {
  it('survives an app restart: a new outbox on the same storage still holds and sends the set', async () => {
    const a = setup();
    await queue(a.outbox, 's1');
    const b = setup({ kv: a.kv, start: a.clock.t });
    expect(await ids(b.outbox)).toEqual(['s1']);
    const r = await b.outbox.flush('u1', 'launch');
    expect(r.removed).toBe(1);
    expect(b.fake.calls.map((c) => c.ids)).toEqual([['s1']]);
    expect(await ids(b.outbox)).toEqual([]);
  });

  it('a kill between "server accepted" and "entry removed" only costs a duplicate send', async () => {
    const a = setup();
    await queue(a.outbox, 's1');
    // The server accepts, then the phone cannot write the removal (killed, disk trouble).
    a.fake.script.push((entries) => {
      a.kv.failWrites = true;
      return accepted(entries);
    });
    await expect(a.outbox.flush('u1', 'launch')).rejects.toThrow('disk full');
    a.kv.failWrites = false;
    expect(await ids(a.outbox)).toEqual(['s1']);

    const b = setup({ kv: a.kv, start: a.clock.t });
    b.fake.script.push((entries) => ({ kind: 'answered', results: entries.map((e) => ({ id: e.clientSetId, status: 'duplicate' as const })) }));
    const r = await b.outbox.flush('u1', 'launch');
    expect(r.removed).toBe(1);
    expect(await ids(b.outbox)).toEqual([]);
  });

  it('never gives up on a transient failure: 100 failed tries later the set is still queued, then it is delivered', async () => {
    const s = setup();
    await queue(s.outbox, 's1');
    for (let i = 0; i < 100; i++) {
      s.fake.script.push(() => ({ kind: 'server', error: 'boom' }));
      const r = await s.outbox.flush('u1', 'timer');
      expect(r.removed).toBe(0);
      expect(r.nextAttemptAt).not.toBeNull();
      s.clock.t = r.nextAttemptAt as number;
    }
    const e = await only(s.outbox);
    expect(e.attempts).toBe(100);
    expect(e.nextAttemptAt - s.clock.t).toBe(0);
    const r = await s.outbox.flush('u1', 'timer');
    expect(r.removed).toBe(1);
    expect(await ids(s.outbox)).toEqual([]);
  });

  it('the wait between tries grows 5 s, 30 s, 2 min, 10 min, 1 h, 6 h and stays at 6 h, with up to 20% jitter', () => {
    expect(BACKOFF_MS).toEqual([5_000, 30_000, 120_000, 600_000, HOUR, 6 * HOUR]);
    expect([1, 2, 3, 4, 5, 6, 7, 50].map((n) => backoffDelay(n, () => 0))).toEqual([5_000, 30_000, 120_000, 600_000, HOUR, 6 * HOUR, 6 * HOUR, 6 * HOUR]);
    expect([1, 6, 50].map((n) => backoffDelay(n, () => 1))).toEqual([4_000, 4.8 * HOUR, 4.8 * HOUR]);
    expect(backoffDelay(0, () => 0)).toBe(5_000);
  });

  it('actual waits follow the schedule after each failed try', async () => {
    const s = setup();
    await queue(s.outbox, 's1');
    const waits: number[] = [];
    for (let i = 0; i < 7; i++) {
      s.fake.script.push(() => ({ kind: 'server', error: 'boom' }));
      const r = await s.outbox.flush('u1', 'timer');
      waits.push((r.nextAttemptAt as number) - s.clock.t);
      s.clock.t = r.nextAttemptAt as number;
    }
    expect(waits).toEqual([5_000, 30_000, 120_000, 600_000, HOUR, 6 * HOUR, 6 * HOUR]);
  });

  it('a lost network counts as a failed try and says it is offline', async () => {
    const s = setup();
    await queue(s.outbox, 's1');
    s.fake.script.push(() => ({ kind: 'network', error: 'Network request failed' }));
    const r = await s.outbox.flush('u1', 'launch');
    expect(r).toMatchObject({ removed: 0, offline: true, paused: null });
    expect((await only(s.outbox)).attempts).toBe(1);
  });

  it('a transport that throws is treated as a lost network, never as an answer', async () => {
    const s = setup({ transport: { sendSets: async () => { throw new Error('socket closed'); }, sendDelete: async () => accepted([{ clientSetId: 'x' }]) } });
    await queue(s.outbox, 's1');
    const r = await s.outbox.flush('u1', 'launch');
    expect(r).toMatchObject({ removed: 0, offline: true });
    expect(await ids(s.outbox)).toEqual(['s1']);
  });

  it('an expired session pauses sending without counting a try, and a refresh resumes it', async () => {
    const s = setup();
    await queue(s.outbox, 's1');
    s.fake.script.push(() => ({ kind: 'auth', error: 'JWT expired' }));
    const paused = await s.outbox.flush('u1', 'launch');
    expect(paused).toMatchObject({ paused: 'auth', removed: 0 });
    expect(await only(s.outbox)).toMatchObject({ attempts: 0 });
    const resumed = await s.outbox.flush('u1', 'token');
    expect(resumed).toMatchObject({ removed: 1, paused: null });
  });

  it('one failing set does not hold the others back: the call is split and only the bad one waits', async () => {
    const s = setup();
    await queue(s.outbox, 'bad');
    await queue(s.outbox, 'good');
    s.fake.script.push(() => ({ kind: 'server', error: 'poison' })); // the two together
    s.fake.script.push(() => ({ kind: 'server', error: 'poison' })); // 'bad' alone
    // 'good' alone falls through to the default: accepted
    const r = await s.outbox.flush('u1', 'launch');
    expect(r.removed).toBe(1);
    expect(s.fake.calls.map((c) => c.ids)).toEqual([['bad', 'good'], ['bad'], ['good']]);
    expect(await ids(s.outbox)).toEqual(['bad']);
    expect((await only(s.outbox)).attempts).toBe(1);
  });

  it('every definitive answer removes the entry; a refusal is reported with the server\'s reason', async () => {
    const s = setup();
    for (const id of ['acc', 'dup', 'del', 'rej']) await queue(s.outbox, id);
    s.fake.script.push(() => ({
      kind: 'answered',
      results: [
        { id: 'acc', status: 'accepted' },
        { id: 'dup', status: 'duplicate' },
        { id: 'del', status: 'deleted' },
        { id: 'rej', status: 'rejected', reasonCode: 'too_long', message: 'This set is longer than 2 hours, so it can\'t be counted.' },
      ],
    }));
    const r = await s.outbox.flush('u1', 'launch');
    expect(r.removed).toBe(4);
    expect(r.rejected).toEqual([{ id: 'rej', status: 'rejected', reasonCode: 'too_long', message: 'This set is longer than 2 hours, so it can\'t be counted.' }]);
    expect(await ids(s.outbox)).toEqual([]);
  });

  it('a set the server did not mention stays queued with a later try, it is never dropped', async () => {
    const s = setup();
    await queue(s.outbox, 'a');
    await queue(s.outbox, 'b');
    s.fake.script.push(() => ({ kind: 'answered', results: [{ id: 'a', status: 'accepted' }] }));
    const r = await s.outbox.flush('u1', 'launch');
    expect(r.removed).toBe(1);
    expect(await only(s.outbox)).toMatchObject({ clientSetId: 'b', attempts: 1 });
  });

  it('a wake-up other than the timer makes waiting sets due now; the timer respects the wait', async () => {
    const s = setup();
    await queue(s.outbox, 's1');
    s.fake.script.push(() => ({ kind: 'server', error: 'boom' }));
    await s.outbox.flush('u1', 'launch');
    const calls = s.fake.calls.length;
    await s.outbox.flush('u1', 'timer');
    expect(s.fake.calls.length).toBe(calls); // still waiting
    s.clock.t += 1000; // well before the 5 s wait ends
    const r = await s.outbox.flush('u1', 'network');
    expect(r.removed).toBe(1);
    expect(s.fake.calls.length).toBe(calls + 1);
  });

  it('a set queued again while the first copy is in flight is not removed by the answer to the first', async () => {
    const s = setup();
    await queue(s.outbox, 's1');
    s.fake.script.push(async (entries) => {
      s.clock.t += 10; // the new copy gets a later queue time
      await s.outbox.enqueue({ clientSetId: 's1', userId: 'u1', payload: { id: 's1', linked: true }, challengeId: 'c1' });
      return accepted(entries);
    });
    s.fake.script.push(() => ({ kind: 'server', error: 'boom' })); // the new copy's own send
    await s.outbox.flush('u1', 'launch');
    const e = await only(s.outbox);
    expect(s.fake.calls.map((c) => c.ids)).toEqual([['s1'], ['s1']]);
    expect(e).toMatchObject({ clientSetId: 's1', challengeId: 'c1' });
  });

  it('sends the queue time and the number of this try with each set', async () => {
    const s = setup();
    await queue(s.outbox, 's1', { queuedAt: 123 });
    s.fake.script.push(() => ({ kind: 'server', error: 'boom' }));
    await s.outbox.flush('u1', 'launch');
    await s.outbox.flush('u1', 'network');
    expect(s.fake.calls.map((c) => [c.payloads[0].queuedAt, c.payloads[0].attempts])).toEqual([[123, 1], [123, 2]]);
  });

  it('sends solo and challenge sets in separate calls, oldest first, at most 20 at a time', async () => {
    const s = setup();
    for (let i = 0; i < MAX_BATCH + 5; i++) {
      s.clock.t += 1;
      await queue(s.outbox, `solo-${i}`);
    }
    s.clock.t += 1;
    await queue(s.outbox, 'chal-1', { challengeId: 'c1' });
    await s.outbox.flush('u1', 'launch');
    expect(s.fake.calls.map((c) => [c.challenge, c.ids.length])).toEqual([[false, 20], [false, 5], [true, 1]]);
    expect(s.fake.calls[0].ids[0]).toBe('solo-0');
    expect(await ids(s.outbox)).toEqual([]);
  });

  it('only sends what belongs to the signed-in account; a set from before sign-in goes to the next account', async () => {
    const s = setup();
    await queue(s.outbox, 'theirs', { userId: 'u2' });
    await queue(s.outbox, 'unclaimed', { userId: null });
    await queue(s.outbox, 'mine');
    const r = await s.outbox.flush('u1', 'launch');
    expect(r.removed).toBe(2);
    expect(await ids(s.outbox)).toEqual(['theirs']);
    expect((await s.outbox.flush(null, 'launch')).sent).toBe(0);
  });

  it('a failed write is reported to the caller, so the person can be told the set was not saved', async () => {
    const s = setup();
    s.kv.failWrites = true;
    await expect(queue(s.outbox, 's1')).rejects.toThrow('disk full');
    s.kv.failWrites = false;
    expect(await ids(s.outbox)).toEqual([]);
  });

  it('writes from several places at once do not lose entries', async () => {
    const s = setup();
    await Promise.all(Array.from({ length: 10 }, (_, i) => queue(s.outbox, `s${i}`)));
    expect((await ids(s.outbox)).sort()).toEqual(Array.from({ length: 10 }, (_, i) => `s${i}`).sort());
  });

  it('a wake-up during a run makes it run once more, and a second caller shares the run', async () => {
    const s = setup();
    await queue(s.outbox, 'a');
    let release: () => void = () => {};
    s.fake.script.push(
      (entries) =>
        new Promise((resolve) => {
          release = () => resolve(accepted(entries));
        }),
    );
    const first = s.outbox.flush('u1', 'launch');
    await new Promise((r) => setTimeout(r, 0));
    await queue(s.outbox, 'b');
    const second = s.outbox.flush('u1', 'enqueue');
    release();
    await Promise.all([first, second]);
    expect(s.fake.calls.map((c) => c.ids)).toEqual([['a'], ['b']]);
    expect(await ids(s.outbox)).toEqual([]);
  });

  it('keeps and reads back a valid list, and ignores damaged storage without throwing', async () => {
    const s = setup();
    await s.kv.setItem(OUTBOX_KEY, '{nope');
    expect(await ids(s.outbox)).toEqual([]);
    expect(
      sanitizeEntries([
        { kind: 'set', clientSetId: 'ok', payload: { id: 'ok' }, attempts: 'x', queuedAt: 5 },
        { kind: 'set', clientSetId: '', payload: {} },
        { kind: 'set', clientSetId: 'nopayload' },
        { kind: 'delete', clientSetId: 'd', userId: 'u1' },
        'junk',
      ]).map((e) => [e.kind, e.clientSetId, e.attempts]),
    ).toEqual([['set', 'ok', 0], ['delete', 'd', 0]]);
  });
});

describe('outbox: deleting a set', () => {
  it('a delete drops a set still waiting and is sent before sets', async () => {
    const s = setup();
    await queue(s.outbox, 'gone');
    await queue(s.outbox, 'stay');
    await s.outbox.enqueueDelete('gone', 'u1');
    expect((await s.outbox.snapshot()).entries.map((e) => `${e.kind}:${e.clientSetId}`)).toEqual(['set:stay', 'delete:gone']);
    await s.outbox.flush('u1', 'launch');
    expect(s.fake.deletes).toEqual(['gone']);
    expect(s.fake.calls.map((c) => c.ids)).toEqual([['stay']]);
    expect(await ids(s.outbox)).toEqual([]);
  });

  it('offline, the delete stays queued and is sent when the network is back', async () => {
    const s = setup();
    await s.outbox.enqueueDelete('gone', 'u1');
    s.fake.setDeleteReply(() => ({ kind: 'network', error: 'offline' }));
    const r = await s.outbox.flush('u1', 'launch');
    expect(r).toMatchObject({ offline: true, removed: 0 });
    expect(await ids(s.outbox)).toEqual(['gone']);
    s.fake.setDeleteReply((e) => accepted([e]));
    await s.outbox.flush('u1', 'network');
    expect(await ids(s.outbox)).toEqual([]);
  });
});

describe('outbox transport', () => {
  it('labels a failure: expired session, no network, or a server problem', () => {
    expect(classifyFailure({ status: 401, message: 'x' })).toBe('auth');
    expect(classifyFailure({ status: 400, code: 'PGRST301', message: 'JWT expired' })).toBe('auth');
    expect(classifyFailure({ status: 400, message: 'not signed in' })).toBe('auth');
    expect(classifyFailure({ status: 0, message: 'TypeError: Failed to fetch' })).toBe('network');
    expect(classifyFailure({ message: 'x' })).toBe('network');
    expect(classifyFailure({ status: 500, code: '57014', message: 'canceling statement' })).toBe('server');
  });

  const entry = (extra: Partial<SetEntry> = {}): SetEntry => ({ kind: 'set', clientSetId: 's1', userId: 'u1', queuedAt: 1, attempts: 1, nextAttemptAt: 1, payload: { id: 's1', deviceId: null }, ...extra });

  it('solo sets go to submit_sets with the device filled in, and the per-set answers come back', async () => {
    const rpc = jest.fn(async () => ({ data: [{ id: 's1', status: 'accepted' }], error: null, status: 200 }));
    const t = supabaseTransport(() => ({ rpc }) as never, () => 'dev-1');
    const out = await t.sendSets([entry()], false);
    expect(rpc).toHaveBeenCalledWith('submit_sets', { p: [{ id: 's1', deviceId: 'dev-1' }] });
    expect(out).toEqual({ kind: 'answered', results: [{ id: 's1', status: 'accepted' }] });
  });

  it('challenge sets go through the submit-set function, keeping their challenge', async () => {
    const invoke = jest.fn(async () => ({ data: { results: [{ id: 's1', status: 'rejected', reasonCode: 'challenge_closed', message: 'm' }] }, error: null }));
    const t = supabaseTransport(() => ({ functions: { invoke } }) as never, () => null);
    const out = await t.sendSets([entry({ challengeId: 'c1' })], true);
    expect(invoke).toHaveBeenCalledWith('submit-set', { body: { entries: [{ id: 's1', deviceId: null, challengeId: 'c1' }] } });
    expect(out).toMatchObject({ kind: 'answered' });
  });

  it('turns a rejected call into auth, network or server, never into an answer', async () => {
    const mk = (res: unknown) => supabaseTransport(() => ({ rpc: async () => res }) as never, () => null);
    expect(await mk({ data: null, error: { message: 'JWT expired', code: 'PGRST301' }, status: 401 }).sendSets([entry()], false)).toMatchObject({ kind: 'auth' });
    expect(await mk({ data: null, error: { message: 'Failed to fetch' }, status: 0 }).sendSets([entry()], false)).toMatchObject({ kind: 'network' });
    expect(await mk({ data: null, error: { message: 'lock timeout', code: '55P03' }, status: 500 }).sendSets([entry()], false)).toMatchObject({ kind: 'server' });
    expect(await mk({ data: 'not a list', error: null, status: 200 }).sendSets([entry()], false)).toMatchObject({ kind: 'server' });
  });

  it('no client means no session', async () => {
    const t = supabaseTransport(() => null, () => null);
    expect(await t.sendSets([entry()], false)).toMatchObject({ kind: 'auth' });
  });

  it('a delete the server will never take is treated as done; trouble with the call is not', async () => {
    const del = (res: unknown) => supabaseTransport(() => ({ rpc: async () => res }) as never, () => null).sendDelete({ kind: 'delete', clientSetId: 'd', userId: 'u1', queuedAt: 1, attempts: 0, nextAttemptAt: 1 });
    expect(await del({ error: null, status: 200 })).toMatchObject({ kind: 'answered' });
    expect(await del({ error: { code: '22023', message: 'x' }, status: 400 })).toMatchObject({ kind: 'answered' });
    expect(await del({ error: { code: '', message: 'Failed to fetch' }, status: 0 })).toMatchObject({ kind: 'network' });
  });
});

describe('discarding old unsent sets on the first launch with the outbox', () => {
  const rec = (id: string, extra: Record<string, unknown> = {}) => ({ id, startedAt: 1, endedAt: 2, reps: [], ...extra });

  it('keeps sets the server confirmed and challenge sets, drops the rest, removes the old records, and runs once', async () => {
    const kv = new MemoryKV();
    await kv.setItem(HISTORY_KEY, JSON.stringify([rec('sent'), rec('unsent'), rec('chal-ok', { challengeId: 'c1' }), rec('chal-stuck', { challengeId: 'c2' })]));
    await kv.setItem('sync.v1', JSON.stringify({ userId: 'u1', uploaded: ['sent'], rejected: ['unsent'] }));
    await kv.setItem('battleUploads.v1', JSON.stringify({ pending: [{ challengeId: 'c2', payload: { id: 'chal-stuck' } }], failed: [] }));
    expect(await discardLegacyUploads(kv)).toBe(2);
    expect(JSON.parse((await kv.getItem(HISTORY_KEY)) as string).map((r: { id: string }) => r.id)).toEqual(['sent', 'chal-ok']);
    expect(await kv.getItem('sync.v1')).toBeNull();
    expect(await kv.getItem('battleUploads.v1')).toBeNull();
    expect(await kv.getItem(LEGACY_DONE_KEY)).toBe('1');

    // New sets recorded after that are untouched by a second launch.
    await kv.setItem(HISTORY_KEY, JSON.stringify([rec('new')]));
    expect(await discardLegacyUploads(kv)).toBe(0);
    expect(JSON.parse((await kv.getItem(HISTORY_KEY)) as string)).toHaveLength(1);
  });

  it('a fresh install with nothing stored discards nothing', async () => {
    const kv = new MemoryKV();
    expect(await discardLegacyUploads(kv)).toBe(0);
  });
});

describe('outbox: onChange only when the queue changes', () => {
  it('an empty flush emits no change, so a load subscribed to onChange cannot loop', async () => {
    const s = setup();
    let changes = 0;
    let loads = 0;
    // The old ChallengesView pattern: load flushes the outbox, and onChange reloads.
    const load = async () => {
      loads += 1;
      if (loads > 20) return;
      await s.outbox.flush('u1', 'manual');
    };
    s.outbox.onChange(() => {
      changes += 1;
      void load();
    });
    await load();
    expect(loads).toBe(1);
    expect(changes).toBe(0);
    expect(await ids(s.outbox)).toEqual([]);
  });

  it('a flush that actually changes the queue still notifies listeners', async () => {
    const s = setup();
    let changes = 0;
    s.outbox.onChange(() => {
      changes += 1;
    });
    await queue(s.outbox, 's1');
    expect(changes).toBe(1);
    await s.outbox.flush('u1', 'launch');
    expect(changes).toBe(2);
    expect(await ids(s.outbox)).toEqual([]);
  });
});
