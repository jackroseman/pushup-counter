import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';

import { NotificationOptInBanner } from '../../components/NotificationPrompt';
import { TodayScreen } from '../../screens/TodayScreen';
import { useBackend } from '../../backend/BackendProvider';
import { useIdentity, isReadyProfile } from '../../backend/IdentityProvider';
import { fetchMyLeague, loadLeagueCache, saveLeagueCache, type LeagueBoard } from '../../backend/leagueClient';
import { faceTrackingSupported } from '../../sensors';
import { deviceTimeZone } from '../../backend/profile';
import { supabase } from '../../backend/supabase';
import { api } from '../../battles/api';
import type { OpenChallenge } from '../../battles/openChallenges';
import { rememberBattles } from '../../battles/battleCache';
import type { Battle } from '../../battles/model';
import { REFRESH_FAILED, formatTodaySubtitle, localDate } from '../../progress';
import { buildTodayView } from '../../ui/models/today';
import { useAppState } from '../appState';
import { useOnboardingGate } from './OnboardingRoutes';
import { Frame } from '../frame';
import { EmptyState, color, space } from '../../ui';
import type { TabProps } from '../types';

const TRAVEL_NOTE = "Yesterday's workout stays on yesterday at home.";

export function TodayRoute({ navigation }: TabProps<'Today'>) {
  const { remote, refreshRemote } = useAppState();
  const gateReady = useOnboardingGate();
  const { session } = useBackend();
  const { profile } = useIdentity();
  const userId = session?.user.id ?? null;
  const askedFor = useRef<string | null>(null);
  // Keyed by account: a reply that lands after a sign-out or account switch is never shown.
  const [boardFor, setBoardFor] = useState<{ userId: string; board: LeagueBoard } | null>(null);
  const [battlesFor, setBattlesFor] = useState<{ userId: string; battles: Battle[] } | null>(null);
  const [openFor, setOpenFor] = useState<{ userId: string; rows: OpenChallenge[] } | null>(null);
  const board = userId && boardFor?.userId === userId ? boardFor.board : null;
  const battles = userId && battlesFor?.userId === userId ? battlesFor.battles : null;
  const openRows = userId && openFor?.userId === userId ? openFor.rows : null;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!userId) return;
    loadLeagueCache(AsyncStorage, userId).then((cached) => {
      if (cached) setBoardFor((current) => (current?.userId === userId ? current : { userId, board: cached }));
    });
  }, [userId]);

  const reloadCompete = useCallback(() => {
    if (!supabase || !userId || !isReadyProfile(profile)) return;
    fetchMyLeague(supabase)
      .then((doc) => {
        setBoardFor({ userId, board: doc });
        saveLeagueCache(AsyncStorage, userId, doc).catch(() => {});
      })
      .catch(() => {});
    api.myBattles(supabase).then((r) => {
      if (!r.ok) return;
      const rows = r.data ?? [];
      rememberBattles(rows);
      setBattlesFor({ userId, battles: rows });
    });
    api.myOpenChallenges(supabase).then((r) => {
      if (!r.ok) return;
      setOpenFor({ userId, rows: r.data ?? [] });
    });
  }, [userId, profile]);
  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
      void refreshRemote();
    }, [refreshRemote]),
  );
  useFocusEffect(reloadCompete);
  const focused = useIsFocused();
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') setNow(Date.now());
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (userId && profile.kind === 'needsUsername' && askedFor.current !== userId && navigation.isFocused()) {
      askedFor.current = userId;
      navigation.navigate('ProfileSetup');
    }
  }, [userId, profile, navigation]);

  const zone = deviceTimeZone();
  const doc = remote.doc;
  const today = doc?.today ?? localDate(now, zone);
  // Until the first numbers arrive there is nothing true to show, so the tab stays blank rather than flash a wrong state.
  const view = doc
    ? buildTodayView({
        today,
        reps: doc.todayReps,
        target: doc.target,
        rest: doc.rest,
        goalMet: doc.goalMet,
        currentStreak: doc.currentStreak,
        dayOne: doc.setCount === 0,
        weekStrip: doc.weekStrip,
        meId: userId,
        board,
        battles,
        now,
      })
    : null;
  const banner = remote.status === 'error' ? REFRESH_FAILED : null;

  // Blank only for the moment the first-run check takes, so Today doesn't flash before Welcome.
  if (!gateReady) return <Frame kind="tab">{null}</Frame>;
  if (!view || !doc) {
    return (
      <Frame kind="tab">
        {remote.status === 'error' ? (
          <EmptyState
            icon="info"
            title="Couldn't load this"
            actionTitle="Try again"
            onAction={() => void refreshRemote()}
          />
        ) : (
          <ActivityIndicator style={{ marginTop: space.block }} color={color.secondary} />
        )}
      </Frame>
    );
  }
  return (
    <Frame kind="tab">
      <TodayScreen
        view={view}
        active={focused}
        date={formatTodaySubtitle(now, zone)}
        banner={banner}
        note={doc.newestSetAway ? TRAVEL_NOTE : null}
        depth={faceTrackingSupported()}
        onStart={() => navigation.navigate('Session')}
        onGoal={() => navigation.navigate('GoalSetup')}
        onLeague={() => navigation.navigate('Compete', { segment: 'league' })}
        onChallenge={(challengeId) => navigation.navigate('Battle', { challengeId, battle: battles?.find((b) => b.id === challengeId) })}
        onNewChallenge={() => navigation.navigate('NewBattle')}
        onInvite={() => navigation.navigate('Friends')}
        onHowItWorks={() => navigation.navigate('HowItWorks')}
        onSeeAll={() => navigation.navigate('Compete', { segment: 'challenges' })}
        openRows={doc.setCount === 0 ? null : openRows}
        optInBanner={<NotificationOptInBanner />}
      />
    </Frame>
  );
}
