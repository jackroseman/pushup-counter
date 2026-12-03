import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { DeniedError, SessionEndedError } from './api';
import type { AdminApi, AdminFunction } from './api';
import { COPY } from './copy';
import { SAMPLE } from './fixtures';

type Reply = object | Error;
function fakeApi(opts: { session?: boolean; replies?: Partial<Record<AdminFunction, Reply>>; signIn?: () => Promise<void> } = {}) {
  let ended: () => void = () => undefined;
  const signOut = vi.fn(() => Promise.resolve());
  const calls: { fn: AdminFunction; days: number }[] = [];
  const api: AdminApi = {
    hasSession: () => Promise.resolve(opts.session ?? true),
    onSessionEnded: (cb) => { ended = cb; return () => undefined; },
    signInWithApple: opts.signIn ?? (() => new Promise<void>(() => undefined)),
    signOut: signOut,
    call: (fn, days) => {
      calls.push({ fn, days });
      const reply = opts.replies && fn in opts.replies ? opts.replies[fn] : SAMPLE[fn];
      return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
    },
  };
  return { api, signOut, calls, endSession: () => { ended(); } };
}

const renderApp = (api: AdminApi | null, failed = false) => render(<App api={api} environment="staging" signInFailedOnArrival={failed} />);
const card = (title: string) => screen.getByRole('region', { name: title });

describe('signed out', () => {
  it('shows Sign in with Apple, no numbers and no sign-out', async () => {
    renderApp(fakeApi({ session: false }).api);
    expect(await screen.findByRole('button', { name: COPY.signIn })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: COPY.signOut })).not.toBeInTheDocument();
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(screen.getByText('STAGING')).toBeInTheDocument();
  });
  it('starts the Apple sign-in on tap', async () => {
    const signIn = vi.fn(() => new Promise<void>(() => undefined));
    renderApp(fakeApi({ session: false, signIn }).api);
    await userEvent.click(await screen.findByRole('button', { name: COPY.signIn }));
    expect(signIn).toHaveBeenCalledOnce();
  });
  it('says so when starting the sign-in fails, and when it came back cancelled', async () => {
    renderApp(fakeApi({ session: false, signIn: () => Promise.reject(new Error('x')) }).api);
    await userEvent.click(await screen.findByRole('button', { name: COPY.signIn }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't sign in. Try again.");
  });
  it('shows the failure when the person arrives back cancelled', async () => {
    renderApp(fakeApi({ session: false }).api, true);
    expect(await screen.findByRole('alert')).toHaveTextContent(COPY.signInFailed);
  });
  it('treats a failed session check as signed out', async () => {
    const { api } = fakeApi();
    renderApp({ ...api, hasSession: () => Promise.reject(new Error('x')) });
    expect(await screen.findByRole('button', { name: COPY.signIn })).toBeInTheDocument();
  });
});

describe('not connected', () => {
  it('says so and offers nothing to tap', () => {
    renderApp(null);
    expect(screen.getByText(COPY.notConnected)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('signed in as an admin', () => {
  it('shows each number exactly as the backend returned it', async () => {
    renderApp(fakeApi().api);
    await waitFor(() => { expect(within(card('Overview')).getByText('1,234')).toBeInTheDocument(); });
    const overview = within(card('Overview'));
    expect(overview.getByText('Total users').nextSibling).toHaveTextContent('1,234');
    expect(overview.getByText('Reps, last 30 days').nextSibling).toHaveTextContent('65,432');
    expect(within(card('Set sync health')).getByText('89.7%')).toBeInTheDocument();
    expect(within(card('Set sync health')).getByText('2 h')).toBeInTheDocument();
    expect(within(card('Retention')).getByText('41% (41 of 100)')).toBeInTheDocument();
    expect(within(card('Retention')).getByText('25% (20 of 80)')).toBeInTheDocument();
    expect(within(card('Challenges')).getByText('77.5%')).toBeInTheDocument();
    expect(within(card('Notifications')).getByText('64.8%')).toBeInTheDocument();
    expect(within(card('Daily active users')).getByText('Dec 3')).toBeInTheDocument();
  });
  it('shows a dash, never a made-up number, where the backend says not measurable yet', async () => {
    renderApp(fakeApi().api);
    await waitFor(() => { expect(within(card('Retention')).getAllByText('Day 30')[0]?.nextSibling).toHaveTextContent('—'); });
  });
  it('keeps Free-tier usage as not connected and never calls for it', async () => {
    const { api, calls } = fakeApi();
    renderApp(api);
    await screen.findByText(COPY.usageNotConnected);
    expect(calls.map((c) => c.fn).sort()).toEqual(['challenges', 'daily', 'notifications', 'overview', 'retention', 'sync_health']);
  });
  it('shows a spinner per section while loading', async () => {
    const { api } = fakeApi();
    renderApp({ ...api, call: () => new Promise(() => undefined) });
    await waitFor(() => { expect(screen.getAllByRole('status')).toHaveLength(6); });
  });
  it('fails one section on its own and retries only that one', async () => {
    let fail = true;
    const { api, calls } = fakeApi();
    renderApp({ ...api, call: (fn, days) => (fn === 'challenges' && fail ? (calls.push({ fn, days }), Promise.reject(new Error('boom'))) : api.call(fn, days)) });
    expect(await within(await screen.findByRole('region', { name: 'Challenges' })).findByRole('alert')).toHaveTextContent(COPY.error);
    await waitFor(() => { expect(within(card('Overview')).getByText('1,234')).toBeInTheDocument(); });
    fail = false;
    await userEvent.click(within(card('Challenges')).getByRole('button', { name: COPY.retry }));
    expect(await within(card('Challenges')).findByText('77.5%')).toBeInTheDocument();
  });
  it('treats a reply of the wrong shape as a load failure', async () => {
    renderApp(fakeApi({ replies: { notifications: { nope: 1 } } }).api);
    expect(await within(await screen.findByRole('region', { name: 'Notifications' })).findByRole('alert')).toBeInTheDocument();
  });
  it('reloads every section for the new range', async () => {
    const { api, calls } = fakeApi();
    renderApp(api);
    await screen.findByText('Reps today');
    await userEvent.click(screen.getByRole('radio', { name: '7 days' }));
    await waitFor(() => { expect(calls.filter((c) => c.days === 7).map((c) => c.fn).sort()).toEqual(['challenges', 'daily', 'notifications', 'overview', 'retention', 'sync_health']); });
    expect(screen.getByRole('radio', { name: '7 days' })).toHaveAttribute('aria-checked', 'true');
  });
  it('signs out from the top bar', async () => {
    const { api, signOut } = fakeApi();
    renderApp(api);
    await userEvent.click(await screen.findByRole('button', { name: COPY.signOut }));
    expect(await screen.findByRole('button', { name: COPY.signIn })).toBeInTheDocument();
    expect(signOut).toHaveBeenCalledOnce();
  });
  it('goes back to sign-in when the session ends, from the auth listener or a 401', async () => {
    const first = fakeApi();
    const { unmount } = renderApp(first.api);
    await screen.findByText('Reps today');
    first.endSession();
    expect(await screen.findByRole('button', { name: COPY.signIn })).toBeInTheDocument();
    unmount();
    renderApp(fakeApi({ replies: { overview: new SessionEndedError('jwt expired') } }).api);
    expect(await screen.findByRole('button', { name: COPY.signIn })).toBeInTheDocument();
  });
});

describe('signed in but not an admin', () => {
  it('shows only No access and Sign out, with no sections or numbers', async () => {
    const denied = new DeniedError('not allowed');
    renderApp(fakeApi({ replies: { overview: denied, daily: denied, sync_health: denied, retention: denied, challenges: denied, notifications: denied } }).api);
    expect(await screen.findByRole('heading', { name: COPY.noAccess })).toBeInTheDocument();
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(screen.queryByText('Reps today')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: COPY.signOut })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\d/);
  });
  it('denies the whole page when any one call is refused', async () => {
    renderApp(fakeApi({ replies: { retention: new DeniedError('x') } }).api);
    expect(await screen.findByRole('heading', { name: COPY.noAccess })).toBeInTheDocument();
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });
});
