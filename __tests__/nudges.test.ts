import {
  DEFAULT_NUDGE_PREFS,
  NUDGE_KEY,
  decideNudgeSync,
  loadNudges,
  prefsFromServer,
  sanitizeNudges,
  saveNudges,
} from '../src/progress/nudges';
import { KeyValueStore } from '../src/storage/history';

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

describe('nudge prefs on the phone', () => {
  it('stores the same fields as the server, under pushupcounter.nudges.v1', async () => {
    const kv = new MemoryKV();
    expect(await loadNudges(kv)).toEqual(DEFAULT_NUDGE_PREFS);
    const edited = { ...DEFAULT_NUDGE_PREFS, dailyNudge: false, nudgeLocalTime: '07:30', quietStart: '22:00', quietEnd: '07:00' };
    await saveNudges(kv, edited);
    expect(kv.data.get(NUDGE_KEY)).toContain('"dailyNudge":false');
    expect(await loadNudges(kv)).toEqual(edited);
  });

  it('drops unknown and broken values back to the defaults', () => {
    expect(sanitizeNudges({ dailyNudge: false, nudgeLocalTime: '25:00', quietStart: '9:00', recapWeekday: 9, extra: true }).nudgeLocalTime).toBe('18:00');
    expect(sanitizeNudges({ dailyNudge: false, quietStart: '9:00' }).quietStart).toBe('21:00');
    expect(sanitizeNudges(null)).toEqual(DEFAULT_NUDGE_PREFS);
  });
});

describe('nudge sync and clocks', () => {
  const local = { ...DEFAULT_NUDGE_PREFS, nudgeLocalTime: '07:30' };
  const server = { ...DEFAULT_NUDGE_PREFS, dailyNudge: false, nudgeLocalTime: '19:00' };

  it('uploads the phone prefs only when the account has no row', () => {
    const first = decideNudgeSync({ userId: 'a', local, server: null, sync: null });
    expect(first.action).toEqual({ type: 'upload', prefs: local });
    expect(first.next.settled).toBe(false);
    const again = decideNudgeSync({ userId: 'a', local, server: null, sync: { userId: 'a', settled: true } });
    expect(again.action.type).toBe('none');
  });

  it('keeps the server row, including over another account stored on this phone', () => {
    const kept = decideNudgeSync({ userId: 'a', local, server, sync: null });
    expect(kept.action).toEqual({ type: 'adopt', prefs: server });
    const switched = decideNudgeSync({ userId: 'b', local, server: null, sync: { userId: 'a', settled: true } });
    expect(switched.action).toEqual({ type: 'adopt', prefs: DEFAULT_NUDGE_PREFS });
    expect(switched.next).toEqual({ userId: 'b', settled: true });
  });

  it('reads a Postgres time', () => {
    expect(prefsFromServer({
      daily_nudge: true,
      pass_ping: false,
      weekly_recap: true,
      quiet_start: '21:00:00',
      quiet_end: '08:00:00',
      nudge_local_time: '18:00:00',
      recap_weekday: 7,
      recap_local_time: '18:00:00',
    })).toMatchObject({ passPing: false, nudgeLocalTime: '18:00', quietStart: '21:00' });
    expect(prefsFromServer(null)).toBeNull();
  });

});
