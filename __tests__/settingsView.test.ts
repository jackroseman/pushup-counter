import { buildNotification } from '../supabase/functions/_shared/notificationContent';
import {
  backupValue,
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

  it('Sets backed up', () => {
    expect(backupValue({ eligible: 12, backedUp: 12 }, false)).toBe('All');
    expect(backupValue({ eligible: 12, backedUp: 10 }, false)).toBe('10 of 12');
    expect(backupValue({ eligible: 0, backedUp: 0 }, false)).toBe('No sets yet');
    expect(backupValue(null, false)).toBe('Not yet');
    expect(backupValue({ eligible: 12, backedUp: 10 }, true)).toBe('Backing up');
  });
});
