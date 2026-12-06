import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DarkTheme, LinkingOptions, NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackNavigationOptions } from '@react-navigation/native-stack';
import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';

import { useBackend } from '../backend/BackendProvider';
import { useIdentity, isReadyProfile, readyProfile } from '../backend/IdentityProvider';
import { DEFAULT_SETTINGS, Settings, loadSettings, saveSettings } from '../storage/settings';
import { historyStore } from '../session/useSession';
import { color } from '../ui/tokens';
import { APP_SCHEME, notificationLink, parseAppLink } from '../backend/linking';
import { personName } from '../battles/model';
import { enrollGoal, fetchMyProgress, loadProgressCache, saveProgressCache } from '../backend/progressClient';
import { fetchNotificationPrefs, saveNotificationPrefs } from '../backend/nudgeClient';
import { onServerSetsChanged } from '../backend/syncEvents';
import { supabase } from '../backend/supabase';
import {
  DAILY_NUDGE_ID,
  DEFAULT_NUDGE_PREFS,
  NUDGE_SYNC_KEY,
  NudgePrefs,
  NudgeSyncState,
  GoalChoice,
  decideNudgeSync,
  enrollmentsFromServer,
  loadNudges,
  pendingSets,
  sanitizeNudgeSync,
  saveNudges,
} from '../progress';
import { LEGACY_KEYS } from '../storage/legacyKeys';
import { outbox } from '../outbox/runner';
import { header } from './headerOptions';
import { AppStateContext, type RemoteProgress } from './appState';
import { getStateFromPath, linkingConfig } from './linkingConfig';
import { MainTabs } from './MainTabs';
import type { RootStackParamList } from './types';
import { SessionRoute } from './routes/SessionRoute';
import { SummaryRoute } from './routes/SummaryRoute';
import { AllSetsRoute } from './routes/AllSetsRoute';
import { DailyReminderRoute, QuietHoursRoute, SettingsRoute } from './routes/SettingsRoute';
import { GoalRoute, ProfileSetupRoute } from './routes/GoalRoutes';
import { AccountGateHost, GoalPickRoute, HowItWorksRoute, WelcomeRoute } from './routes/OnboardingRoutes';
import { BattleRoute, FriendRoute, FriendsRoute, InviteRoute, LeagueInfoRoute, NewBattleRoute } from './routes/ChallengeRoutes';
import { FriendInviteRoute, InviteLinkRoute, InviteQrRoute } from './routes/InviteRoutes';
import { pendingInvite } from '../invites/pending';
import { useUpdateRequiredAlert } from '../updates/useUpdateRequiredAlert';

export type { RootStackParamList, TabParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

let webBaseUrl: string | null = null;

const GOAL_SHEET: NativeStackNavigationOptions = {
  presentation: 'formSheet',
  sheetAllowedDetents: [0.62, 1],
  sheetGrabberVisible: true,
  sheetCornerRadius: 34,
  contentStyle: { backgroundColor: color.surface },
};

const NEW_CHALLENGE_SHEET: NativeStackNavigationOptions = {
  presentation: 'formSheet',
  sheetAllowedDetents: [1],
  sheetGrabberVisible: true,
  sheetCornerRadius: 34,
  contentStyle: { backgroundColor: color.surface },
};

const LEAGUE_INFO_SHEET: NativeStackNavigationOptions = {
  presentation: 'formSheet',
  sheetAllowedDetents: 'fitToContents',
  sheetGrabberVisible: true,
  sheetCornerRadius: 34,
  contentStyle: { backgroundColor: color.surface },
};

const INVITE_SHEET: NativeStackNavigationOptions = {
  presentation: 'formSheet',
  sheetAllowedDetents: 'fitToContents',
  sheetGrabberVisible: true,
  sheetCornerRadius: 34,
  contentStyle: { backgroundColor: color.surface },
};

const normalizeUrl = (url: string | null | undefined): string | null => {
  if (!url) return null;
  const link = parseAppLink(url, webBaseUrl);
  const web = !url.toLowerCase().startsWith(`${APP_SCHEME}://`);
  if (link?.type === 'invite' && web) return `${APP_SCHEME}://invite/${link.token}`;
  if (link?.type === 'friendInvite' && web) return `${APP_SCHEME}://i/${link.code}`;
  return url;
};

const navigationRef = createNavigationContainerRef<RootStackParamList>();
const focusedRouteName = () => (navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined);

const HOLD_INVITE_ON: ReadonlySet<string> = new Set(['FriendInvite', 'Welcome', 'GoalPick', 'HowItWorks', 'ProfileSetup', 'Session', 'GoalSetup']);
const pushUrl = (r: Notifications.NotificationResponse | null | undefined) =>
  r ? notificationLink(r.notification.request.content.data, webBaseUrl) : null;

const linking: LinkingOptions<RootStackParamList> = {
  prefixes: [Linking.createURL('/'), `${APP_SCHEME}://`],
  config: linkingConfig,
  getStateFromPath,
  // Cold start from a link or from tapping one of our pushes (data.url).
  async getInitialURL() {
    const launch = normalizeUrl(await Linking.getInitialURL());
    const fromPush = pushUrl(Notifications.getLastNotificationResponse());
    if (fromPush) Notifications.clearLastNotificationResponse();
    const launchLink = launch ? parseAppLink(launch, webBaseUrl) : null;
    const launchIsBare = !launch || !launchLink || launchLink.type === 'home';
    if (fromPush && launchIsBare) return fromPush;
    return launch;
  },
  subscribe(listener) {
    const links = Linking.addEventListener('url', ({ url }) => {
      const u = normalizeUrl(url);
      if (u) listener(u);
    });
    const taps = Notifications.addNotificationResponseReceivedListener((r) => {
      const u = pushUrl(r);
      Notifications.clearLastNotificationResponse();
      if (u) listener(u);
    });
    return () => {
      links.remove();
      taps.remove();
    };
  },
};

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: color.bg, card: color.bg, text: color.label, primary: color.label },
};

export function RootNavigator() {
  const { appSettings, session } = useBackend();
  const { profile } = useIdentity();
  webBaseUrl = appSettings.inviteLinks.webBaseUrl;

  // An invite held while signing in or picking a username opens again once there is one.
  const hasProfile = !!session && isReadyProfile(profile);
  const resumeInvite = useCallback(() => {
    const invite = pendingInvite.get();
    if (!invite || !hasProfile || !navigationRef.isReady()) return;
    const current = navigationRef.getCurrentRoute()?.name;
    if (!current || HOLD_INVITE_ON.has(current)) return;
    navigationRef.navigate('FriendInvite', { code: invite.code });
  }, [hasProfile]);
  useEffect(resumeInvite, [resumeInvite]);
  const presentUpdateAlert = useUpdateRequiredAlert(focusedRouteName);
  const onNavigationChange = useCallback(() => {
    resumeInvite();
    presentUpdateAlert();
  }, [resumeInvite, presentUpdateAlert]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [nudges, setNudges] = useState<NudgePrefs>(DEFAULT_NUDGE_PREFS);
  const [nudgesReady, setNudgesReady] = useState(false);
  const [savedSets, setSavedSets] = useState(0);
  const [remote, setRemote] = useState<RemoteProgress>({ doc: null, status: 'idle' });
  const refreshGen = useRef(0);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const nudgeSyncRef = useRef<NudgeSyncState | null>(null);
  const nudgeGen = useRef(0);
  const nudgesRef = useRef(nudges);
  nudgesRef.current = nudges;
  const profileRef = useRef(profile);
  profileRef.current = profile;

  useEffect(() => {
    loadSettings(AsyncStorage).then(setSettings);
    // Earlier builds kept a goal and a daily reminder on the phone. The account and the server own both now.
    AsyncStorage.multiRemove([...LEGACY_KEYS]).catch(() => {});
    Notifications.cancelScheduledNotificationAsync(DAILY_NUDGE_ID).catch(() => {});
    loadNudges(AsyncStorage)
      .then((prefs) => {
        setNudges(prefs);
        setNudgesReady(true);
      })
      .catch(() => setNudgesReady(true));
    AsyncStorage.getItem(NUDGE_SYNC_KEY)
      .then((raw) => {
        if (!raw) return;
        nudgeSyncRef.current = sanitizeNudgeSync(JSON.parse(raw));
      })
      .catch(() => {});
  }, []);

  const refreshSavedSets = useCallback(() => {
    historyStore.load().then((h) => setSavedSets(h.length)).catch(() => {});
  }, []);

  const updateSettings = useCallback((s: Settings) => {
    setSettings(s);
    saveSettings(AsyncStorage, s).catch(() => {});
  }, []);

  const updateNudges = useCallback((prefs: NudgePrefs) => {
    nudgeGen.current += 1;
    setNudges(prefs);
    saveNudges(AsyncStorage, prefs).catch(() => {});
    const userId = sessionRef.current?.user.id;
    if (!userId || !readyProfile(profileRef.current) || !supabase) return;
    const settled = { userId, settled: true };
    nudgeSyncRef.current = settled;
    AsyncStorage.setItem(NUDGE_SYNC_KEY, JSON.stringify(settled)).catch(() => {});
    saveNotificationPrefs(supabase, userId, prefs).catch(() => {});
  }, []);

  useEffect(() => {
    const userId = session?.user.id;
    if (!nudgesReady || !userId || !isReadyProfile(profile) || !supabase) return undefined;
    const gen = nudgeGen.current;
    const client = supabase;
    let alive = true;
    fetchNotificationPrefs(client)
      .then(async (server) => {
        if (!alive || gen !== nudgeGen.current) return;
        const decision = decideNudgeSync({
          userId,
          local: nudgesRef.current,
          server,
          sync: nudgeSyncRef.current,
        });
        nudgeSyncRef.current = decision.next;
        await AsyncStorage.setItem(NUDGE_SYNC_KEY, JSON.stringify(decision.next));
        if (!alive || gen !== nudgeGen.current) return;
        if (decision.action.type === 'adopt') {
          setNudges(decision.action.prefs);
          await saveNudges(AsyncStorage, decision.action.prefs);
        } else if (decision.action.type === 'upload') {
          await saveNotificationPrefs(client, userId, decision.action.prefs);
          if (!alive || gen !== nudgeGen.current) return;
          const settled = { userId, settled: true };
          nudgeSyncRef.current = settled;
          await AsyncStorage.setItem(NUDGE_SYNC_KEY, JSON.stringify(settled));
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [nudgesReady, session?.user.id, profile]);

  const refreshRemote = useCallback(async (): Promise<void> => {
    const gen = ++refreshGen.current;
    const userId = sessionRef.current?.user.id ?? null;
    if (!supabase || !userId) {
      setRemote({ doc: null, status: 'idle' });
      return;
    }
    try {
      const waiting = await outbox.snapshot();
      const doc = await fetchMyProgress(supabase, pendingSets(waiting.entries, userId));
      if (gen !== refreshGen.current) return;
      setRemote({ doc, status: 'ready' });
      saveProgressCache(AsyncStorage, userId, doc).catch(() => {});
    } catch {
      if (gen !== refreshGen.current) return;
      setRemote((current) => ({ doc: current.doc, status: 'error' }));
    }
  }, []);

  // A delete reached the backup: Today and You show server totals, so reload them.
  useEffect(() => onServerSetsChanged(() => void refreshRemote()), [refreshRemote]);

  // Each account starts from its own last numbers, then replaces them with fresh ones.
  const userId = session?.user.id ?? null;
  useEffect(() => {
    refreshGen.current += 1;
    setRemote({ doc: null, status: 'idle' });
    if (!userId) return undefined;
    let alive = true;
    loadProgressCache(AsyncStorage, userId).then((cached) => {
      if (alive && cached) setRemote((current) => (current.doc ? current : { doc: cached, status: 'idle' }));
    });
    void refreshRemote();
    return () => {
      alive = false;
    };
  }, [userId, refreshRemote]);

  // The database decides what the goal means. This sends the choice, then reloads the numbers.
  const saveChoice = useCallback(async (choice: GoalChoice): Promise<boolean> => {
    if (!supabase || !sessionRef.current) return false;
    try {
      await enrollGoal(supabase, choice);
    } catch {
      return false;
    }
    await refreshRemote();
    return true;
  }, [refreshRemote]);

  const enrollments = useMemo(() => (remote.doc ? enrollmentsFromServer(remote.doc.enrollments) : []), [remote.doc]);

  const value = useMemo(
    () => ({
      settings,
      updateSettings,
      nudges,
      updateNudges,
      savedSets,
      refreshSavedSets,
      enrollments,
      saveChoice,
      remote,
      refreshRemote,
    }),
    [settings, updateSettings, nudges, updateNudges, savedSets, refreshSavedSets, enrollments, saveChoice, remote, refreshRemote],
  );

  return (
    <AppStateContext.Provider value={value}>
      <NavigationContainer ref={navigationRef} linking={linking} theme={theme} onReady={presentUpdateAlert} onStateChange={onNavigationChange}>
        <AccountGateHost />
        <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }}>
          <Stack.Screen name="Main" component={MainTabs} />
          <Stack.Screen name="Welcome" component={WelcomeRoute} options={{ gestureEnabled: false, animation: 'none' }} />
          <Stack.Screen name="GoalPick" component={GoalPickRoute} />
          <Stack.Screen name="HowItWorks" component={HowItWorksRoute} />
          <Stack.Screen name="GoalSetup" component={GoalRoute} options={GOAL_SHEET} />
          <Stack.Screen name="Session" component={SessionRoute} options={{ gestureEnabled: false }} />
          <Stack.Screen name="Summary" component={SummaryRoute} />
          <Stack.Screen name="AllSets" component={AllSetsRoute} options={header('All sets')} />
          <Stack.Screen name="Settings" component={SettingsRoute} options={header('Settings')} />
          <Stack.Screen name="DailyReminder" component={DailyReminderRoute} options={header('Daily reminder')} />
          <Stack.Screen name="QuietHours" component={QuietHoursRoute} options={header('Quiet hours')} />
          <Stack.Screen name="ProfileSetup" component={ProfileSetupRoute} options={{ gestureEnabled: false }} />
          <Stack.Screen name="Battle" component={BattleRoute} options={header('')} getId={({ params }) => params.challengeId} />
          <Stack.Screen name="NewBattle" component={NewBattleRoute} options={NEW_CHALLENGE_SHEET} />
          <Stack.Screen name="LeagueInfo" component={LeagueInfoRoute} options={LEAGUE_INFO_SHEET} />
          <Stack.Screen name="Friends" component={FriendsRoute} options={header('Friends')} />
          <Stack.Screen name="Friend" component={FriendRoute} options={({ route }) => header(personName(route.params.friend))} getId={({ params }) => params.friend.userId} />
          <Stack.Screen name="Invite" component={InviteRoute} options={header('Challenge invite')} getId={({ params }) => params.token} />
          <Stack.Screen name="InviteLink" component={InviteLinkRoute} options={INVITE_SHEET} />
          <Stack.Screen name="InviteQr" component={InviteQrRoute} options={INVITE_SHEET} />
          <Stack.Screen name="FriendInvite" component={FriendInviteRoute} options={INVITE_SHEET} getId={({ params }) => params.code} />
        </Stack.Navigator>
      </NavigationContainer>
    </AppStateContext.Provider>
  );
}
