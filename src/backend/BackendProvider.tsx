import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { AppSettings, DEFAULT_APP_SETTINGS, fetchAppSettings, SettingsSource } from './appSettings';
import { shouldReloadAfterAuthEvent } from './session';
import { supabase } from './supabase';

export interface BackendState {
  configured: boolean;
  session: Session | null;
  /** False until the first getSession() finishes (or this build has no backend). */
  sessionReady: boolean;
  /** Bumps when a saved session is restored, signed in, or refreshed. */
  authEpoch: number;
  appSettings: AppSettings;
}

const BackendContext = createContext<BackendState>({
  configured: false,
  session: null,
  sessionReady: !backendConfigured(),
  authEpoch: 0,
  appSettings: DEFAULT_APP_SETTINGS,
});

function backendConfigured(): boolean {
  return supabase !== null;
}

export function BackendProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionReady, setSessionReady] = useState(!backendConfigured());
  const [authEpoch, setAuthEpoch] = useState(0);
  const [appSettings, setAppSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      setSessionReady(true);
      if (data.session) setAuthEpoch((n) => n + 1);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (shouldReloadAfterAuthEvent(event)) setAuthEpoch((n) => n + 1);
    });
    fetchAppSettings(supabase as unknown as SettingsSource).then((s) => alive && setAppSettings(s));
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return (
    <BackendContext.Provider
      value={{ configured: backendConfigured(), session, sessionReady, authEpoch, appSettings }}
    >
      {children}
    </BackendContext.Provider>
  );
}

export const useBackend = () => useContext(BackendContext);
