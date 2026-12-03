import React, { useEffect, useState } from 'react';
import { Alert } from 'react-native';

import { SetDetailsScreen } from '../../screens/SetDetailsScreen';
import { SetEndedScreen } from '../../screens/SetEndedScreen';
import { SummaryScreen } from '../../screens/SummaryScreen';
import { useBackend } from '../../backend/BackendProvider';
import { useIdentity } from '../../backend/IdentityProvider';
import { summaryChallengeOffer } from '../../battles/challengeFromSet';
import { historyStore } from '../../session/useSession';
import { fetchMyProgress, fetchSetCelebration } from '../../backend/progressClient';
import { loadSyncState } from '../../backend/sync';
import { supabase } from '../../backend/supabase';
import { Celebration, pendingSets, phoneCount } from '../../progress';
import { TodayCard, todayCard } from '../../progress/summaryModel';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAppState } from '../appState';
import { Frame } from '../frame';
import type { Props } from '../types';

export function SummaryRoute({ navigation, route }: Props<'Summary'>) {
  const { remote } = useAppState();
  const { session, appSettings } = useBackend();
  const { deleteSet } = useIdentity();
  const record = route.params.record;
  const fromHistory = route.params.from === 'history';
  const [today, setToday] = useState<TodayCard | null>(null);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const userId = session?.user.id ?? null;
  const doc = remote.doc;
  useEffect(() => {
    if (fromHistory || !supabase || !userId) return;
    const client = supabase;
    let cancelled = false;
    // The database works out the Today card and the badge from every set, including this one if it has not uploaded yet.
    (async () => {
      const [rows, sync] = await Promise.all([historyStore.load(), loadSyncState(AsyncStorage)]);
      const records = rows.some((r) => r.id === record.id) ? rows : [record, ...rows];
      const pending = pendingSets(records, sync, userId);
      const [progress, badge] = await Promise.all([fetchMyProgress(client, pending), fetchSetCelebration(client, record.id, pending)]);
      if (cancelled) return;
      setToday(todayCard(progress));
      setCelebration(badge);
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [record, fromHistory, userId]);

  if (fromHistory) {
    return (
      <Frame kind="bare">
        <SetDetailsScreen
          record={record}
          serverCount={doc?.setCounts[record.id] ?? null}
          onBack={() => navigation.goBack()}
          onDelete={() => {
            deleteSet(record)
              .then((r) => {
                if (!r.ok) return Alert.alert("Can't delete this set", 'Sets played in a challenge stay in that challenge.');
                if (navigation.canGoBack()) navigation.goBack();
              })
              .catch(() => Alert.alert("Couldn't delete this set", 'Try again.'));
          }}
        />
      </Frame>
    );
  }
  if (record.endReason === 'tilt') {
    return (
      <Frame kind="bare">
        <SetEndedScreen reps={phoneCount(record)} onAgain={() => navigation.replace('Session')} onDone={() => navigation.popToTop()} />
      </Frame>
    );
  }
  return (
    <Frame kind="bare">
      <SummaryScreen
        record={record}
        today={today}
        celebration={celebration}
        onDone={() => navigation.popToTop()}
        onDetails={() => navigation.push('Summary', { record, from: 'history' })}
        onChallenge={
          record.reps.length > 0
            ? () =>
                navigation.navigate('NewBattle', {
                  fromSet: record,
                  offer: summaryChallengeOffer(record, {
                    timedDurationsS: appSettings.asyncBattleDefaults.timedDurationsS,
                    claimMaxAgeS: appSettings.asyncBattleDefaults.claimSetMaxAgeS,
                  }),
                })
            : undefined
        }
      />
    </Frame>
  );
}
