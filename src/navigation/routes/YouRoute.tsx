import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';

import { YouScreen } from '../../screens/YouScreen';
import { supabase } from '../../backend/supabase';
import { api } from '../../battles/api';
import type { ChallengeRecordPeriod, MyChallengeRecord } from '../../battles/openChallenges';
import { useBackend } from '../../backend/BackendProvider';
import { useIdentity, isReadyProfile } from '../../backend/IdentityProvider';
import { deviceTimeZone } from '../../backend/profile';
import { REFRESH_FAILED } from '../../progress';
import { formatSinceMonth } from '../../progress/format';
import { chartFromTotals, type SetRange } from '../../progress/allSets';
import { buildYou } from '../../progress/you';
import { useRepTotals } from '../../progress/useRepTotals';
import { useAppState } from '../appState';
import { Frame } from '../frame';
import { EmptyState, color, space } from '../../ui';
import type { TabProps } from '../types';
import { useFocusNow } from './useFocusNow';

export function YouRoute({ navigation, route }: TabProps<'You'>) {
  const { remote, refreshRemote } = useAppState();
  const { session } = useBackend();
  const { profile } = useIdentity();
  const [challengeRecord, setChallengeRecord] = useState<MyChallengeRecord | null>(null);
  const [range, setRange] = useState<SetRange>('week');
  const [recordPeriods, setRecordPeriods] = useState<ChallengeRecordPeriod[]>([]);
  const [recordPeriod, setRecordPeriod] = useState<ChallengeRecordPeriod | null>(null);
  const segment = route.params?.segment === 'challenges' ? 'challenges' : 'sets';
  const pickPeriod = (list: ChallengeRecordPeriod[], cur: ChallengeRecordPeriod | null) =>
    (cur && list.find((p) => p.key === cur.key)) || list.find((p) => p.isDefault) || list[0] || null;
  const reload = useCallback(() => {
    refreshRemote();
    if (supabase) {
      api.challengeRecordPeriods(supabase).then((r) => {
        if (!r.ok) return;
        const list = r.data ?? [];
        setRecordPeriods(list);
        setRecordPeriod((cur) => pickPeriod(list, cur));
      });
    }
  }, [refreshRemote]);
  useEffect(() => {
    reload();
    return navigation.addListener('focus', reload);
  }, [navigation, reload]);
  useEffect(() => {
    if (!supabase || !recordPeriod) return;
    api.myChallengeRecord(supabase, recordPeriod.from ?? undefined, recordPeriod.to).then((r) => {
      if (r.ok) setChallengeRecord(r.data);
    });
  }, [recordPeriod]);
  const zone = deviceTimeZone();
  const nowMs = useFocusNow(navigation);
  const doc = session ? remote.doc : null;
  const rep = useRepTotals(session?.user.id ?? null, doc);
  if (!doc) {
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
  const model = buildYou({ doc, nowMs, timeZone: zone });
  // The chart is the database's answer and nothing else.
  const chart =
    rep.status === 'signedOut'
      ? null
      : { range, chart: rep.status === 'ready' ? chartFromTotals(rep.totals[range], nowMs, zone) : null, state: rep.status, onRetry: rep.reload, onRange: setRange };

  const since = session?.user.created_at ? ` · ${formatSinceMonth(session.user.created_at, nowMs, zone)}` : '';
  const identity = session && isReadyProfile(profile) ? { name: profile.profile.displayName || profile.profile.username, line: `@${profile.profile.username}${since}` } : null;
  return (
    <Frame kind="tab">
      <YouScreen
        model={model}
        identity={identity}
        pickUsername={session && profile.kind === 'needsUsername' ? () => navigation.navigate('ProfileSetup') : null}
        banner={remote.status === 'error' ? REFRESH_FAILED : null}
        timeZone={zone}
        nowMs={nowMs}
        onSettings={() => navigation.navigate('Settings')}
        onSetGoal={() => navigation.navigate('GoalSetup')}
        onStartSet={() => navigation.navigate('Session')}
        onSeeAllSets={(r) => navigation.navigate('AllSets', { range: r })}
        rangeChart={chart}
        segment={segment}
        onSegment={(key) => navigation.setParams({ segment: key })}
        challengeRecord={challengeRecord}
        onOpenChallenge={(id) => navigation.navigate('Battle', { challengeId: id })}
        onOpenFriend={(f) =>
          navigation.navigate('Friend', { friend: { userId: f.userId, username: f.username, displayName: f.displayName, relation: 'friend' } })
        }
        recordPeriods={recordPeriods}
        recordPeriod={recordPeriod}
        onRecordPeriod={setRecordPeriod}
      />
    </Frame>
  );
}
