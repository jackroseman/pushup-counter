import {
  AlertIO,
  AlertRow,
  DEFAULT_FROM,
  buildAlertEmail,
  drainReportAlerts,
  isDrainRequest,
  parseAlertRows,
  readReportAlertConfig,
} from '../supabase/functions/_shared/reportAlert';

const row = (over: Partial<AlertRow> = {}): AlertRow => ({
  id: 7,
  created_at: '2026-12-02T01:12:45.123+00:00',
  reason: 'harassment',
  reason_label: 'Harassment or bullying',
  context: 'profile',
  reporter_username: 'rep_a',
  reported_username: 'target_b',
  reported_display_name: 'Bad Name',
  other_open_reports: 0,
  ...over,
});
const CONFIG = { apiKey: 'key', to: 'owner@example.com', from: DEFAULT_FROM };
const env = (vars: Record<string, string>) => (name: string) => vars[name];

describe('readReportAlertConfig', () => {
  it('needs both the key and the recipient', () => {
    expect(readReportAlertConfig(env({}))).toBeNull();
    expect(readReportAlertConfig(env({ RESEND_API_KEY: 'k' }))).toBeNull();
    expect(readReportAlertConfig(env({ REPORT_ALERT_EMAIL: 'owner@example.com' }))).toBeNull();
  });

  it('treats blank values and a malformed recipient as not set', () => {
    expect(readReportAlertConfig(env({ RESEND_API_KEY: ' ', REPORT_ALERT_EMAIL: 'owner@example.com' }))).toBeNull();
    expect(readReportAlertConfig(env({ RESEND_API_KEY: 'k', REPORT_ALERT_EMAIL: 'not an email' }))).toBeNull();
  });

  it('defaults the sender to the Resend test sender and accepts an override', () => {
    expect(readReportAlertConfig(env({ RESEND_API_KEY: 'k', REPORT_ALERT_EMAIL: 'owner@example.com' }))).toEqual({
      apiKey: 'k',
      to: 'owner@example.com',
      from: DEFAULT_FROM,
    });
    expect(
      readReportAlertConfig(env({ RESEND_API_KEY: 'k', REPORT_ALERT_EMAIL: 'owner@example.com', REPORT_ALERT_FROM: 'Alerts <a@example.com>' }))?.from,
    ).toBe('Alerts <a@example.com>');
  });
});

describe('parseAlertRows', () => {
  it('keeps good rows and drops malformed ones', () => {
    const rows = parseAlertRows([row(), { id: 'x' }, null, { id: 9, reported_username: 'someone' }, 'nope']);
    expect(rows.map((r) => r.id)).toEqual([7, 9]);
    expect(rows[1]).toMatchObject({ reason_label: 'Other', reporter_username: '(unknown)', other_open_reports: 0 });
    expect(parseAlertRows(null)).toEqual([]);
  });
});

describe('buildAlertEmail', () => {
  it('says what, where, who, and how to review', () => {
    const { subject, text } = buildAlertEmail(row({ other_open_reports: 2 }));
    expect(subject).toBe('Rep Royale report: Harassment or bullying');
    expect(text).toContain('New report #7');
    expect(text).toContain('Reason: Harassment or bullying');
    expect(text).toContain("Where: a friend's profile");
    expect(text).toContain('Reported: @target_b (display name: Bad Name)');
    expect(text).toContain('Reported by: @rep_a');
    expect(text).toContain('Sent: 2026-12-02 01:12 UTC');
    expect(text).toContain('Other open reports about this person: 2');
    expect(text).toContain("private.resolve_report(7, 'dismiss' | 'reset_name' | 'remove', 'note')");
  });

  it('leaves out the display name and the other-reports line when there are none', () => {
    const { text } = buildAlertEmail(row({ reported_display_name: null }));
    expect(text).toContain('Reported: @target_b\n');
    expect(text).not.toContain('display name');
    expect(text).not.toContain('Other open reports');
  });

  it('keeps a name from adding lines to the email', () => {
    const { text } = buildAlertEmail(row({ reported_display_name: 'x\nReason: nothing to see' }));
    expect(text.split('\n').filter((l) => l.startsWith('Reason:'))).toHaveLength(1);
  });
});

function setup(statuses: Array<number | Error>, rows: AlertRow[]) {
  const sends: Array<{ to: string; subject: string }> = [];
  const pauses: number[] = [];
  const settled: Array<[number[], number[]]> = [];
  let leases = 0;
  let i = 0;
  const io: AlertIO = {
    async send(m) {
      sends.push({ to: m.to, subject: m.subject });
      const s = statuses[i++] ?? 200;
      if (s instanceof Error) throw s;
      return { status: s };
    },
    async pause(ms) {
      pauses.push(ms);
    },
  };
  const ops = {
    async lease() {
      leases += 1;
      return rows;
    },
    async settle(sent: number[], failed: number[]) {
      settled.push([sent, failed]);
    },
  };
  return { io, ops, sends, pauses, settled, leases: () => leases };
}

describe('drainReportAlerts', () => {
  it('does nothing and leases nothing while the secrets are missing', async () => {
    const s = setup([], [row()]);
    expect(await drainReportAlerts({ config: null, io: s.io, ops: s.ops })).toEqual({ configured: false });
    expect(s.leases()).toBe(0);
    expect(s.sends).toHaveLength(0);
    expect(s.settled).toHaveLength(0);
  });

  it('emails each report to the configured recipient and settles them as sent', async () => {
    const s = setup([200, 200], [row({ id: 1 }), row({ id: 2 })]);
    expect(await drainReportAlerts({ config: CONFIG, io: s.io, ops: s.ops })).toEqual({ configured: true, sent: 2, failed: 0 });
    expect(s.sends.map((m) => m.to)).toEqual(['owner@example.com', 'owner@example.com']);
    expect(s.settled).toEqual([[[1, 2], []]]);
    expect(s.pauses).toHaveLength(1);
  });

  it('settles a failed or thrown send as failed so it retries later', async () => {
    const s = setup([500, new Error('network'), 200], [row({ id: 1 }), row({ id: 2 }), row({ id: 3 })]);
    expect(await drainReportAlerts({ config: CONFIG, io: s.io, ops: s.ops })).toEqual({ configured: true, sent: 1, failed: 2 });
    expect(s.settled).toEqual([[[3], [1, 2]]]);
  });

  it('stops at a quota error and leaves the rest to retry later', async () => {
    const s = setup([200, 429], [row({ id: 1 }), row({ id: 2 }), row({ id: 3 }), row({ id: 4 })]);
    expect(await drainReportAlerts({ config: CONFIG, io: s.io, ops: s.ops })).toEqual({ configured: true, sent: 1, failed: 3 });
    expect(s.sends).toHaveLength(2);
    expect(s.settled).toEqual([[[1], [2, 3, 4]]]);
  });

  it('settles nothing when nothing is due', async () => {
    const s = setup([], []);
    expect(await drainReportAlerts({ config: CONFIG, io: s.io, ops: s.ops })).toEqual({ configured: true, sent: 0, failed: 0 });
    expect(s.settled).toHaveLength(0);
  });
});

describe('isDrainRequest', () => {
  it('accepts only { drain: true }', () => {
    expect(isDrainRequest({ drain: true })).toBe(true);
    expect(isDrainRequest({ drain: 'yes' })).toBe(false);
    expect(isDrainRequest({})).toBe(false);
    expect(isDrainRequest(null)).toBe(false);
  });
});
