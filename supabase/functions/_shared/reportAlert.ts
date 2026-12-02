// Email alert for a new user report (#104, RFC 0010), with injected I/O so the decisions are
// jest-tested (__tests__/reportAlert.test.ts) and the report-alert Edge Function only wires Deno,
// Supabase and fetch together.
//
// Sent with Resend: https://resend.com/docs/api-reference/emails/send-email
//   POST /emails  { from, to, subject, text }  with  Authorization: Bearer <api key>
// Free plan: 100 emails a day, 3,000 a month, 2 requests a second. Past a quota Resend answers 429.

export const RESEND_URL = 'https://api.resend.com/emails';
/** Resend's shared test sender. It can only send to the address the Resend account was made with. */
export const DEFAULT_FROM = 'Rep Royale <onboarding@resend.dev>';
/** Resend allows 2 requests a second on the free plan. */
export const SEND_GAP_MS = 600;

/** Everything needed to send. The API key and the recipient are secrets; the repo names neither. */
export interface ReportAlertConfig {
  apiKey: string;
  to: string;
  from: string;
}

/**
 * Reads RESEND_API_KEY and REPORT_ALERT_EMAIL (required) and REPORT_ALERT_FROM (optional).
 * null until both required values are set, so nothing is sent and the queue is left alone.
 */
export function readReportAlertConfig(env: (name: string) => string | undefined): ReportAlertConfig | null {
  const apiKey = env('RESEND_API_KEY')?.trim();
  const to = env('REPORT_ALERT_EMAIL')?.trim();
  if (!apiKey || !to || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(to)) return null;
  return { apiKey, to, from: env('REPORT_ALERT_FROM')?.trim() || DEFAULT_FROM };
}

export interface AlertRow {
  id: number;
  created_at: string;
  reason: string;
  reason_label: string;
  context: string;
  reporter_username: string;
  reported_username: string;
  reported_display_name: string | null;
  other_open_reports: number;
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** Keeps well-formed rows from lease_report_alerts. Anything else is dropped. */
export function parseAlertRows(data: unknown): AlertRow[] {
  if (!Array.isArray(data)) return [];
  const rows: AlertRow[] = [];
  for (const r of data) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    const id = Number(o.id);
    const reported = str(o.reported_username);
    if (!Number.isSafeInteger(id) || reported === null) continue;
    rows.push({
      id,
      created_at: str(o.created_at) ?? '',
      reason: str(o.reason) ?? '',
      reason_label: str(o.reason_label) ?? str(o.reason) ?? 'Other',
      context: str(o.context) ?? '',
      reporter_username: str(o.reporter_username) ?? '(unknown)',
      reported_username: reported,
      reported_display_name: str(o.reported_display_name),
      other_open_reports: Number.isFinite(Number(o.other_open_reports)) ? Number(o.other_open_reports) : 0,
    });
  }
  return rows;
}

const WHERE: Record<string, string> = {
  profile: "a friend's profile",
  request: 'a friend request',
  search: 'a search result',
  challenge: 'a challenge',
  invite_link: 'a challenge invite link',
};

/** One line, no control characters, so a name cannot add lines to the email. */
const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim().slice(0, 80);

function utcStamp(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

export interface AlertEmail {
  subject: string;
  text: string;
}

/** The email for one report. It goes only to the reviewer, so it names both people. */
export function buildAlertEmail(row: AlertRow): AlertEmail {
  const lines = [
    `New report #${row.id}`,
    '',
    `Reason: ${oneLine(row.reason_label)}`,
    `Where: ${WHERE[row.context] ?? oneLine(row.context)}`,
    `Reported: @${oneLine(row.reported_username)}${row.reported_display_name ? ` (display name: ${oneLine(row.reported_display_name)})` : ''}`,
    `Reported by: @${oneLine(row.reporter_username)}`,
    `Sent: ${utcStamp(row.created_at)}`,
  ];
  if (row.other_open_reports > 0) {
    lines.push(`Other open reports about this person: ${row.other_open_reports}`);
  }
  lines.push(
    '',
    `Review it in the database: select * from private.report_queue;`,
    `Then: select private.resolve_report(${row.id}, 'dismiss' | 'reset_name' | 'remove', 'note');`,
  );
  return { subject: `Rep Royale report: ${oneLine(row.reason_label)}`, text: lines.join('\n') };
}

export interface AlertIO {
  /** Sends one email. Resolves with the HTTP status Resend answered. */
  send(message: { from: string; to: string; subject: string; text: string }): Promise<{ status: number }>;
  /** Waits between sends to stay under the provider's request rate. */
  pause?(ms: number): Promise<void>;
}

export interface AlertOps {
  lease(limit: number): Promise<AlertRow[]>;
  settle(sent: number[], failed: number[]): Promise<void>;
}

export type AlertDrainResult = { configured: false } | { configured: true; sent: number; failed: number };

/**
 * Emails every due report. Without a key or recipient nothing is leased, so reports wait in the
 * queue until the secrets exist instead of burning retries. A 429 (quota) stops the batch: the
 * rest are settled as failed and retry later with a backoff.
 */
export async function drainReportAlerts(args: {
  config: ReportAlertConfig | null;
  io: AlertIO;
  ops: AlertOps;
  limit?: number;
}): Promise<AlertDrainResult> {
  const { config, io, ops, limit = 20 } = args;
  if (!config) return { configured: false };
  const rows = await ops.lease(limit);
  const sent: number[] = [];
  const failed: number[] = [];
  let stop = false;
  for (const row of rows) {
    if (stop) {
      failed.push(row.id);
      continue;
    }
    if (sent.length + failed.length > 0) await io.pause?.(SEND_GAP_MS);
    try {
      const { status } = await io.send({ from: config.from, to: config.to, ...buildAlertEmail(row) });
      if (status >= 200 && status < 300) sent.push(row.id);
      else {
        failed.push(row.id);
        if (status === 429) stop = true;
      }
    } catch {
      failed.push(row.id);
    }
  }
  if (rows.length) await ops.settle(sent, failed);
  return { configured: true, sent: sent.length, failed: failed.length };
}

/** The body the app and pg_cron send. Anyone can send it: it only makes queued alerts go out sooner. */
export function isDrainRequest(body: unknown): boolean {
  return !!body && typeof body === 'object' && (body as { drain?: unknown }).drain === true;
}
