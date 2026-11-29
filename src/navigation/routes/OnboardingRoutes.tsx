import React, { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { WelcomeScreen } from '../../screens/onboarding/WelcomeScreen';
import { GoalPickScreen } from '../../screens/onboarding/GoalPickScreen';
import { HowItWorksScreen } from '../../screens/onboarding/HowItWorksScreen';
import { useBackend } from '../../backend/BackendProvider';
import { useIdentity } from '../../backend/IdentityProvider';
import { signInWithApple } from '../../backend/auth';
import { historyStore } from '../../session/useSession';
import { faceTrackingSupported } from '../../sensors';
import {
  loadAccountFlags,
  markGoalSeen,
  markOnboarded,
  nextAccountScreen,
  type AccountScreen,
} from '../../progress/onboarding';
import { useAppState } from '../appState';
import { personName } from '../../battles/model';
import { pendingInvite, usePendingInvite } from '../../invites/pending';
import { Frame } from '../frame';
import type { Props, RootStackParamList } from '../types';

/** Once the gate has landed on Today, don't re-check until sign-out. */
let settled = false;

/** Challenge invite token to reopen after username and remaining onboarding. */
let heldChallengeToken: string | null = null;

export function holdChallengeInvite(token: string | null): void {
  heldChallengeToken = token;
}

type StackNav = NativeStackNavigationProp<RootStackParamList>;

type Finisher = {
  reset: (state: { index: number; routes: { name: keyof RootStackParamList; params?: RootStackParamList[keyof RootStackParamList] }[] }) => void;
};

/** Routes a signed-out person may stay on (challenge preview). Friend invites go through Welcome. */
const ALLOW_SIGNED_OUT = new Set(['Welcome', 'Invite']);
/** Routes allowed while signed in with no username yet. */
const ALLOW_NO_PROFILE = new Set(['ProfileSetup', 'Invite']);

export function resetAccountGate(): void {
  settled = false;
}

export async function resolveAccountScreen(input: { signedIn: boolean; hasProfile: boolean }): Promise<AccountScreen> {
  const [flags, setCount] = await Promise.all([
    loadAccountFlags(AsyncStorage),
    historyStore
      .load()
      .then((rows) => rows.length)
      .catch(() => 0),
  ]);
  return nextAccountScreen({ ...flags, setCount, signedIn: input.signedIn, hasProfile: input.hasProfile });
}

export function presentAccountScreen(navigation: Finisher, screen: AccountScreen): void {
  if (screen === 'ready') return;
  if (screen === 'welcome') navigation.reset({ index: 0, routes: [{ name: 'Welcome', params: { mode: 'firstRun' } }] });
  else if (screen === 'continue') navigation.reset({ index: 0, routes: [{ name: 'Welcome', params: { mode: 'continue' } }] });
  else if (screen === 'username') navigation.reset({ index: 0, routes: [{ name: 'ProfileSetup' }] });
  else if (screen === 'goal') navigation.reset({ index: 0, routes: [{ name: 'GoalPick' }] });
  else if (screen === 'howto') navigation.reset({ index: 0, routes: [{ name: 'HowItWorks', params: { onboarding: true } }] });
}

/** Send a signed-out person back to Welcome or Sign in to continue. */
export async function resetToSignIn(navigation: Finisher): Promise<void> {
  resetAccountGate();
  const screen = await resolveAccountScreen({ signedIn: false, hasProfile: false });
  presentAccountScreen(navigation, screen);
}

/**
 * Mark first run done and land on Today (optionally with a set open on top). If an invite
 * link opened the app, its Add friend sheet opens over Today instead (invite frame b8).
 */
export function finish(navigation: Finisher, thenSet = false): void {
  settled = true;
  markOnboarded(AsyncStorage).catch(() => {});
  const invite = pendingInvite.get();
  const challenge = heldChallengeToken;
  if (invite) navigation.reset({ index: 1, routes: [{ name: 'Main' }, { name: 'FriendInvite', params: { code: invite.code } }] });
  else if (challenge) navigation.reset({ index: 1, routes: [{ name: 'Main' }, { name: 'Invite', params: { token: challenge } }] });
  else navigation.reset(thenSet ? { index: 1, routes: [{ name: 'Main' }, { name: 'Session' }] } : { index: 0, routes: [{ name: 'Main' }] });
}

function currentRouteName(navigation: { getState?: () => { routes: { name: string }[]; index: number } | undefined }): string | undefined {
  const state = navigation.getState?.();
  if (!state || state.index == null) return undefined;
  return state.routes[state.index]?.name;
}

/**
 * Session and username gate. Returns false while it's checking so Today stays blank instead
 * of flashing. Sign-out reopens the gate and returns to the sign-in screen.
 */
export function useAccountGate(navigation: StackNav): boolean {
  const { session } = useBackend();
  const { profile } = useIdentity();
  const [ready, setReady] = useState(settled);

  const run = useCallback(() => {
    let alive = true;
    const signedIn = !!session;
    if (session && profile === undefined) {
      return () => {
        alive = false;
      };
    }
    const hasProfile = !!profile;
    resolveAccountScreen({ signedIn, hasProfile }).then((screen) => {
      if (!alive) return;
      const route = currentRouteName(navigation);
      if (screen === 'ready') {
        settled = true;
        setReady(true);
        return;
      }
      settled = false;
      const allowed =
        (!signedIn && ALLOW_SIGNED_OUT.has(route ?? '')) ||
        (signedIn && !hasProfile && ALLOW_NO_PROFILE.has(route ?? '')) ||
        route === targetRoute(screen);
      if (!allowed) presentAccountScreen(navigation, screen);
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [navigation, session, profile]);

  useEffect(() => {
    if (settled && session && profile) return undefined;
    return run();
  }, [run, session, profile]);

  return session && profile === undefined ? false : ready;
}

function targetRoute(screen: AccountScreen): keyof RootStackParamList {
  switch (screen) {
    case 'welcome':
    case 'continue':
      return 'Welcome';
    case 'username':
      return 'ProfileSetup';
    case 'goal':
      return 'GoalPick';
    case 'howto':
      return 'HowItWorks';
    case 'ready':
      return 'Main';
  }
}

/**
 * Blank-until-ready flag for Today. The root AccountGateHost does the actual redirect.
 */
export function useOnboardingGate(): boolean {
  const { session } = useBackend();
  const { profile } = useIdentity();
  const knownReady = !!(settled && session && profile);
  const profileLoading = !!(session && profile === undefined);
  const [ready, setReady] = useState(settled);

  useEffect(() => {
    if (knownReady || profileLoading) return undefined;
    let alive = true;
    void resolveAccountScreen({ signedIn: !!session, hasProfile: !!profile }).then((screen) => {
      if (!alive) return;
      if (screen === 'ready') {
        settled = true;
        setReady(true);
      } else {
        settled = false;
        setReady(false);
      }
    });
    return () => {
      alive = false;
    };
  }, [session, profile, knownReady, profileLoading]);

  if (profileLoading) return false;
  if (knownReady) return true;
  return ready;
}

/** Blank-screen host inside the navigation container so sign-out is caught on any tab. */
export function AccountGateHost() {
  const navigation = useNavigation<StackNav>();
  useAccountGate(navigation);
  return null;
}

export function WelcomeRoute({ navigation, route }: Props<'Welcome'>) {
  const invite = usePendingInvite();
  const { session } = useBackend();
  const { profile } = useIdentity();
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const paramMode = route.params?.mode;
  const [detectedMode, setDetectedMode] = useState<'firstRun' | 'continue' | null>(null);

  useEffect(() => {
    if (paramMode) return undefined;
    let alive = true;
    void resolveAccountScreen({ signedIn: false, hasProfile: false }).then((screen) => {
      if (alive) setDetectedMode(screen === 'continue' ? 'continue' : 'firstRun');
    });
    return () => {
      alive = false;
    };
  }, [paramMode]);

  const mode = paramMode ?? detectedMode ?? 'firstRun';

  useEffect(() => {
    if (!session || signingIn) return;
    if (profile === undefined) return;
    if (profile === null) {
      navigation.reset({ index: 0, routes: [{ name: 'ProfileSetup' }] });
      return;
    }
    resolveAccountScreen({ signedIn: true, hasProfile: true }).then((screen) => {
      if (screen === 'ready') finish(navigation);
      else presentAccountScreen(navigation, screen);
    });
  }, [session, profile, signingIn, navigation]);

  return (
    <Frame kind="bare">
      <WelcomeScreen
        mode={mode}
        error={error}
        invitedBy={invite?.inviter ? personName(invite.inviter) : null}
        onSignIn={async () => {
          if (signingIn) return;
          setError(null);
          setSigningIn(true);
          const r = await signInWithApple();
          setSigningIn(false);
          if (r.ok) {
            // The session/profile effect advances to username, goal, or Today.
          } else if (!r.cancelled) setError(r.message ?? 'Sign-in failed.');
        }}
      />
    </Frame>
  );
}

export function GoalPickRoute({ navigation }: Props<'GoalPick'>) {
  const { saveChoice } = useAppState();
  const [saving, setSaving] = useState(false);
  return (
    <Frame kind="bare">
      <GoalPickScreen
        saving={saving}
        onBack={undefined}
        onSkip={() => finish(navigation)}
        onContinue={(choice) => {
          setSaving(true);
          void saveChoice(choice)
            .then(() => markGoalSeen(AsyncStorage))
            .finally(() => {
              setSaving(false);
              navigation.navigate('HowItWorks', { onboarding: true });
            });
        }}
      />
    </Frame>
  );
}

export function HowItWorksRoute({ navigation, route }: Props<'HowItWorks'>) {
  const onboarding = !!route.params?.onboarding;
  return (
    <Frame kind="bare">
      <HowItWorksScreen
        step={onboarding ? 3 : null}
        canTry={faceTrackingSupported()}
        onBack={() => navigation.goBack()}
        onTry={() => (onboarding ? finish(navigation, true) : navigation.replace('Session'))}
        onLater={() => (onboarding ? finish(navigation) : navigation.goBack())}
      />
    </Frame>
  );
}
