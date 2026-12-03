import { useCallback, useEffect, useState } from 'react';
import { DeniedError, SessionEndedError } from './api';
import type { AdminApi, AdminFunction } from './api';
import { COPY } from './copy';
import { Dashboard } from './Dashboard';
import { parseChallenges, parseDaily, parseNotifications, parseOverview, parseRetention, parseSyncHealth } from './metrics';
import { LOADING } from './sections';
import type { AdminEnvironment, Load, MetricKey, RangeDays } from './sections';
import { Page, Spinner } from './Shell';

type AppProps = {
  /** Null when this build was not given a backend. */
  readonly api: AdminApi | null;
  readonly environment: AdminEnvironment;
  /** True when Apple or Supabase sent the person back with an error, such as cancelling. */
  readonly signInFailedOnArrival: boolean;
};

type Screen = 'checking' | 'signed-out' | 'signed-in' | 'denied';

export function App({ api, environment, signInFailedOnArrival }: AppProps) {
  if (!api) {
    return (
      <Page environment={environment}>
        <Centered>
          <p className="state">{COPY.notConnected}</p>
        </Centered>
      </Page>
    );
  }
  return <Connected api={api} environment={environment} signInFailedOnArrival={signInFailedOnArrival} />;
}

function Connected({ api, environment, signInFailedOnArrival }: AppProps & { readonly api: AdminApi }) {
  const [screen, setScreen] = useState<Screen>('checking');
  const [signInFailed, setSignInFailed] = useState(signInFailedOnArrival);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    let alive = true;
    api.hasSession().then(
      (has) => { if (alive) setScreen(has ? 'signed-in' : 'signed-out'); },
      () => { if (alive) setScreen('signed-out'); },
    );
    const stop = api.onSessionEnded(() => { setScreen('signed-out'); });
    return () => {
      alive = false;
      stop();
    };
  }, [api]);

  const signIn = () => {
    setSignInFailed(false);
    setSigningIn(true);
    api.signInWithApple().catch(() => { setSignInFailed(true); }).finally(() => { setSigningIn(false); });
  };
  const signOut = () => {
    api.signOut().catch(() => undefined).finally(() => { setScreen('signed-out'); });
  };
  const onDenied = useCallback(() => { setScreen('denied'); }, []);
  const onEnded = useCallback(() => { setScreen('signed-out'); }, []);

  switch (screen) {
    case 'checking':
      return (
        <Page environment={environment}>
          <Centered>
            <p className="state" role="status">
              <Spinner />
              {COPY.loading}
            </p>
          </Centered>
        </Page>
      );
    case 'signed-out':
      return (
        <Page environment={environment}>
          <Centered>
            <button type="button" className="apple" onClick={signIn} disabled={signingIn}>
              <AppleMark />
              {COPY.signIn}
            </button>
            {signInFailed ? <p role="alert" className="state">{COPY.signInFailed}</p> : null}
          </Centered>
        </Page>
      );
    case 'denied':
      return (
        <Page environment={environment} onSignOut={signOut}>
          <Centered>
            <h1 className="title">{COPY.noAccess}</h1>
            <p className="state">{COPY.noAccessBody}</p>
          </Centered>
        </Page>
      );
    case 'signed-in':
      return <SignedIn api={api} environment={environment} onDenied={onDenied} onEnded={onEnded} onSignOut={signOut} />;
  }
}

function SignedIn({ api, environment, onDenied, onEnded, onSignOut }: { readonly api: AdminApi; readonly environment: AdminEnvironment; readonly onDenied: () => void; readonly onEnded: () => void; readonly onSignOut: () => void }) {
  const [range, setRange] = useState<RangeDays>(30);
  // Keyed by range, so changing it starts every section over in its loading state.
  return <Loaded key={range} api={api} environment={environment} range={range} onRange={setRange} onDenied={onDenied} onEnded={onEnded} onSignOut={onSignOut} />;
}

function Loaded({ api, environment, range, onRange, onDenied, onEnded, onSignOut }: { readonly api: AdminApi; readonly environment: AdminEnvironment; readonly range: RangeDays; readonly onRange: (next: RangeDays) => void; readonly onDenied: () => void; readonly onEnded: () => void; readonly onSignOut: () => void }) {
  const overview = useLoad(api, 'overview', range, parseOverview, onDenied, onEnded);
  const daily = useLoad(api, 'daily', range, parseDaily, onDenied, onEnded);
  const syncHealth = useLoad(api, 'sync_health', range, parseSyncHealth, onDenied, onEnded);
  const retention = useLoad(api, 'retention', range, parseRetention, onDenied, onEnded);
  const challenges = useLoad(api, 'challenges', range, parseChallenges, onDenied, onEnded);
  const notifications = useLoad(api, 'notifications', range, parseNotifications, onDenied, onEnded);
  const retry: Record<MetricKey, () => void> = {
    overview: overview[1],
    daily: daily[1],
    syncHealth: syncHealth[1],
    retention: retention[1],
    challenges: challenges[1],
    notifications: notifications[1],
  };
  return (
    <Dashboard
      environment={environment}
      metrics={{ overview: overview[0], daily: daily[0], syncHealth: syncHealth[0], retention: retention[0], challenges: challenges[0], notifications: notifications[0] }}
      range={range}
      onRange={onRange}
      onRetry={(key) => { retry[key](); }}
      onSignOut={onSignOut}
    />
  );
}

/** Loads one section. A refusal sends the whole page to "No access"; an ended session sends it to sign-in. */
function useLoad<T>(api: AdminApi, fn: AdminFunction, days: RangeDays, parse: (raw: unknown) => T, onDenied: () => void, onEnded: () => void): readonly [Load<T>, () => void] {
  const [state, setState] = useState<Load<T>>(LOADING);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    api.call(fn, days).then(parse).then(
      (data) => { if (alive) setState({ kind: 'ready', data }); },
      (error: unknown) => {
        if (!alive) return;
        if (error instanceof DeniedError) onDenied();
        else if (error instanceof SessionEndedError) onEnded();
        else setState({ kind: 'error' });
      },
    );
    return () => { alive = false; };
  }, [api, fn, days, parse, attempt, onDenied, onEnded]);
  const retry = () => {
    setState(LOADING);
    setAttempt((n) => n + 1);
  };
  return [state, retry];
}

function Centered({ children }: { readonly children: React.ReactNode }) {
  return <div className="centered">{children}</div>;
}

function AppleMark() {
  return (
    <svg width="17" height="20" viewBox="0 0 17 21" aria-hidden="true">
      <path d="M14.1 11.1c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2.1-.9-3.4-.9C3.5 5.3 1.9 6.3 1 7.9c-1.9 3.2-.5 8 1.3 10.6.9 1.3 1.9 2.7 3.3 2.6 1.3-.1 1.8-.8 3.4-.8s2 .8 3.4.8c1.4 0 2.3-1.3 3.2-2.6 1-1.5 1.4-2.9 1.4-3-.1 0-2.9-1.1-2.9-4.4zM11.5 3.3c.7-.9 1.2-2 1.1-3.3-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.2 1.1.1 2.3-.6 3-1.5z" fill="#000" />
    </svg>
  );
}
