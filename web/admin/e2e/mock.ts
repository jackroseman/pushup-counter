import type { Page, Route } from '@playwright/test';
import { SAMPLE } from '../src/fixtures';

// The network is mocked here, in tests only. The shipped page has no test switches: it is built with the
// staging project URL and a placeholder key, and these routes answer in place of Supabase.
export const SUPABASE = 'https://qkfdkeoijboazztnliob.supabase.co';
const STORAGE_KEY = 'sb-qkfdkeoijboazztnliob-auth-token';

const SESSION = {
  access_token: 'mock-access-token',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: 4102444800,
  refresh_token: 'mock-refresh-token',
  user: { id: '00000000-0000-4000-8000-000000000000', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
};

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

function isSampleKey(name: string): name is keyof typeof SAMPLE {
  return name in SAMPLE;
}

export type Replies = Partial<Record<keyof typeof SAMPLE, { status: number; body: unknown }>>;

export type Seen = { rpc: { fn: string; days: unknown; profile: string | undefined; authorization: string | undefined }[]; authorize: URL[]; hosts: Set<string> };

export async function mockBackend(page: Page, opts: { signedIn: boolean; replies?: Replies }): Promise<Seen> {
  const seen: Seen = { rpc: [], authorize: [], hosts: new Set() };
  if (opts.signedIn) {
    await page.addInitScript(([key, value]) => { window.localStorage.setItem(key, value); }, [STORAGE_KEY, JSON.stringify(SESSION)] as const);
  }
  page.on('request', (request) => { seen.hosts.add(new URL(request.url()).host); });
  await page.route(`${SUPABASE}/**`, async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const rpc = /^\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname);
    if (rpc?.[1]) {
      const fn = rpc[1];
      const headers = request.headers();
      const body: unknown = request.postDataJSON();
      const days = typeof body === 'object' && body !== null && 'p_days' in body ? body.p_days : undefined;
      seen.rpc.push({ fn, days, profile: headers['content-profile'], authorization: headers['authorization'] });
      if (!isSampleKey(fn)) return route.fulfill({ status: 404, headers: CORS, body: '{}' });
      const reply = opts.replies?.[fn] ?? { status: 200, body: SAMPLE[fn] };
      return route.fulfill({ status: reply.status, contentType: 'application/json', headers: CORS, body: JSON.stringify(reply.body) });
    }
    if (url.pathname === '/auth/v1/authorize') {
      seen.authorize.push(url);
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Apple sign-in (mock)</p>' });
    }
    if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers: CORS });
    return route.fulfill({ status: 404, headers: CORS, body: '{}' });
  });
  return seen;
}

export const DENIED = { status: 403, body: { code: '42501', message: 'not allowed', details: null, hint: null } };
export const BROKEN = { status: 500, body: { code: 'XX000', message: 'boom', details: null, hint: null } };
