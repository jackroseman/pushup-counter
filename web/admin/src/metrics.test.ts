import { describe, expect, it } from 'vitest';
import { SAMPLE } from './fixtures';
import { formatCell, formatCount, formatDay, formatPercent, formatSeconds } from './format';
import { ParseError, parseChallenges, parseDaily, parseNotifications, parseOverview, parseRetention, parseSyncHealth } from './metrics';
import { signInFailedInUrl } from './authRedirect';

describe('readers', () => {
  it('read every sample reply', () => {
    expect(parseOverview(SAMPLE.overview).totalUsers).toBe(1234);
    expect(parseDaily(SAMPLE.daily)).toHaveLength(3);
    expect(parseSyncHealth(SAMPLE.sync_health).firstTryPercent).toBe(89.7);
    expect(parseRetention(SAMPLE.retention).day30.percent).toBeNull();
    expect(parseRetention(SAMPLE.retention).cohorts[0]?.day7).toBeNull();
    expect(parseChallenges(SAMPLE.challenges).acceptancePercent).toBe(77.5);
    expect(parseNotifications(SAMPLE.notifications).pushOn).toBe(800);
  });
  it('keep a missing optional number as null, not zero', () => {
    expect(parseChallenges({ ...SAMPLE.challenges, average_participants: null }).averageParticipants).toBeNull();
    expect(parseNotifications({ ...SAMPLE.notifications, percent_on: null }).percentOn).toBeNull();
  });
  it('reject a reply with the wrong shape instead of guessing', () => {
    expect(() => parseOverview(null)).toThrow(ParseError);
    expect(() => parseOverview({ ...SAMPLE.overview, total_users: '12' })).toThrow(ParseError);
    expect(() => parseOverview({ ...SAMPLE.overview, as_of: undefined })).toThrow(ParseError);
    expect(() => parseDaily({ rows: 'nope' })).toThrow(ParseError);
    expect(() => parseDaily({ rows: [{ day: '2026-12-01' }] })).toThrow(ParseError);
    expect(() => parseRetention({ ...SAMPLE.retention, day1: [] })).toThrow(ParseError);
  });
});

describe('formatting', () => {
  it('formats display only', () => {
    expect(formatCount(1234567)).toBe('1,234,567');
    expect(formatPercent(41)).toBe('41%');
    expect(formatPercent(null)).toBe('—');
    expect(formatCell(null)).toBe('—');
    expect(formatSeconds(42)).toBe('42 s');
    expect(formatSeconds(720)).toBe('12 min');
    expect(formatSeconds(7200)).toBe('2 h');
    expect(formatSeconds(null)).toBe('—');
  });
  it('shows a calendar day the same in every time zone', () => {
    expect(formatDay('2026-12-03')).toBe('Dec 3');
    expect(formatDay('2026-01-01')).toBe('Jan 1');
    expect(formatDay('not a day')).toBe('not a day');
  });
});

describe('signInFailedInUrl', () => {
  it('sees an error in the query or the fragment, and nothing else', () => {
    expect(signInFailedInUrl('?error=access_denied&error_description=cancelled', '')).toBe(true);
    expect(signInFailedInUrl('', '#error=server_error&error_code=500')).toBe(true);
    expect(signInFailedInUrl('?code=abc', '')).toBe(false);
    expect(signInFailedInUrl('', '')).toBe(false);
  });
});
