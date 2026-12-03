import { buildNotification } from '../supabase/functions/_shared/notificationContent';
import {
  backupValue,
  failedSetsMessage,
  clockLabel,
  clockToDate,
  dateToClock,
  goalValue,
  quietHoursLabel,
  reminderPreview,
} from '../src/progress/settingsView';

describe('Settings values (frame 29, E15)', () => {
  it('formats reminder and quiet-hours times as in the mockup', () => {
    expect(clockLabel('18:00')).toBe('6:00 PM');
    expect(clockLabel('00:05')).toBe('12:05 AM');
    expect(clockLabel('12:30')).toBe('12:30 PM');
    expect(quietHoursLabel('21:00', '08:00')).toBe('9 PM – 8 AM');
    expect(quietHoursLabel('21:30', '07:00')).toBe('9:30 PM – 7 AM');
  });

  it('round-trips the time picker value', () => {
    for (const hhmm of ['00:00', '06:05', '18:00', '23:55']) expect(dateToClock(clockToDate(hhmm, new Date(2026, 10, 25)))).toBe(hhmm);
  });

  it('Daily goal reads "50 a day", or null (Not set, E15) with no goal today', () => {
    expect(goalValue({ target: 50, rest: false })).toBe('50 a day');
    expect(goalValue({ target: 1200, rest: false })).toBe('1,200 a day');
    expect(goalValue({ target: null, rest: false })).toBeNull();
    expect(goalValue({ target: 0, rest: true })).toBe('Rest day');
    expect(goalValue(null)).toBeNull();
  });

  it('the reminder preview matches the reminder the server sends', () => {
    const server = buildNotification({ id: 1, user_id: 'u', kind: 'daily_nudge', challenge_id: null, facts: { nudge: { target: 50, reps: 0, rest: false } } })!;
    expect(reminderPreview(50)).toEqual({ title: server.title, body: server.body });
  });

  it('Sets backed up: all, waiting, backing up, or failed (failed comes first)', () => {
    expect(backupValue({ waiting: 0, failed: 0 }, false)).toBe('All');
    expect(backupValue({ waiting: 2, failed: 0 }, false)).toBe('2 waiting');
    expect(backupValue({ waiting: 2, failed: 0 }, true)).toBe('Backing up');
    expect(backupValue({ waiting: 2, failed: 1 }, false)).toBe('1 failed');
    expect(backupValue({ waiting: 0, failed: 3 }, true)).toBe('3 failed');
    expect(backupValue(null, false)).toBe('');
  });

  it('tells the person which sets failed and why, in the server\'s words', () => {
    const when = (ms: number) => `day ${ms}`;
    expect(failedSetsMessage([{ startedAt: 5, repCount: 1, message: 'This set is longer than 2 hours, so it can\'t be counted.' }], when)).toEqual({
      title: '1 set could not be saved',
      message: "day 5, 1 rep: This set is longer than 2 hours, so it can't be counted.\nThey stay on this phone's list but don't count toward your totals.",
    });
    const many = failedSetsMessage(
      [1, 2, 3, 4, 5].map((n) => ({ startedAt: null, repCount: null, message: `m${n}` })),
      when,
    );
    expect(many.title).toBe('5 sets could not be saved');
    expect(many.message).toBe("m1\nm2\nm3\nAnd 2 more.\nThey stay on this phone's list but don't count toward your totals.");
  });
});
