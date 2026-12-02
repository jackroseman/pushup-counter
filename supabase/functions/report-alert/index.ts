// report-alert: emails the reviewer when someone reports a person (#104, RFC 0010).
//   Anyone: { drain: true } -> email every report nobody has been told about yet. The queue is
//     filled by the database (public.report_user), so the worst a caller can do is make queued
//     alerts go out sooner. Called by the app right after a report and by pg_cron
//     (private.wake_report_alert) as a safety net.
// Needs two Edge Function secrets: RESEND_API_KEY and REPORT_ALERT_EMAIL (the address that gets the
// alerts). REPORT_ALERT_FROM is optional (default: Resend's test sender, which only delivers to the
// Resend account's own address). Until both required secrets are set it sends nothing and leaves the
// queue alone. Deployed with --no-verify-jwt by .github/workflows/supabase-deploy.yml.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { parseSecretKeys } from '../_shared/expoPush.ts';
import {
  AlertIO,
  RESEND_URL,
  drainReportAlerts,
  isDrainRequest,
  parseAlertRows,
  readReportAlertConfig,
} from '../_shared/reportAlert.ts';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const secretKeys = parseSecretKeys(Deno.env.get('SUPABASE_SECRET_KEYS'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
const admin = createClient(SUPABASE_URL, secretKeys[0] ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
});
const config = readReportAlertConfig((name) => Deno.env.get(name));

const io: AlertIO = {
  async send(message) {
    if (!config) throw new Error('email not configured');
    const res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: message.from, to: [message.to], subject: message.subject, text: message.text }),
      signal: AbortSignal.timeout(10_000),
    });
    await res.body?.cancel();
    return { status: res.status };
  },
  pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

let registered = false;
async function drain() {
  // Registered even before the secrets exist, so the cron safety net knows where to call.
  if (!registered) {
    const { error } = await admin.rpc('register_report_alert_url', { p_url: `${SUPABASE_URL}/functions/v1/report-alert` });
    registered = !error;
  }
  return drainReportAlerts({
    config,
    io,
    ops: {
      async lease(limit) {
        const { data, error } = await admin.rpc('lease_report_alerts', { p_limit: limit });
        if (error) throw new Error(error.message);
        return parseAlertRows(data);
      },
      async settle(sent, failed) {
        const { error } = await admin.rpc('settle_report_alerts', { p_sent: sent, p_failed: failed });
        if (error) throw new Error(error.message);
      },
    },
  });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  if (!secretKeys.length) return json(500, { error: 'server key missing' });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'invalid JSON' });
  }
  if (!isDrainRequest(body)) return json(400, { error: 'send { drain: true }' });

  try {
    return json(200, await drain());
  } catch (e) {
    return json(500, { error: e instanceof Error ? e.message : 'drain failed' });
  }
});
