import React, { useCallback, useEffect, useState } from 'react';

import { YouScreen } from '../../screens/YouScreen';
import { supabase } from '../../backend/supabase';
import { api } from '../../battles/api';
import type { ChallengeRecordPeriod, MyChallengeRecord } from '../../battles/openChallenges';
import { useBackend } from '../../backend/BackendProvider';
import { useIdentity, isReadyProfile } from '../../backend/IdentityProvider';
import { historyStore } from '../../session/useSession';
import { deviceTimeZone } from '../../backend/profile';
import { REFRESH_FAILED, buildProgress, goalForDate, localDate, mergeWorkouts, serverCounts, setCount, signedInViews, workoutFromRecord } from '../../progress';
import { formatSinceMonth } from '../../progress/format';
import { rangeChart as buildRangeChart, type SetRange } from '../../progress/allSets';
import { buildYou } from '../../progress/you';
import type { SessionRecord } from '../../storage/history';
import { useAppState } from '../appState';
import { Frame } from '../frame';
import type { TabProps } from '../types';
import { useFocusNow } from './useFocusNow';

export function YouRoute({ navigation, route }: TabProps<'You'>) {
  const { enrollments, remote, refreshRemote } = useAppState();
  const { session } = useBackend();
  const { profile } = useIdentity();
  const [records, setRecords] = useState<SessionRecord[]>([]);
  const [challengeRecord, setChallengeRecord] = useState<MyChallengeRecord | null>(null);
  const [range, setRange] = useState<SetRange>('week');
  const [recordPeriods, setRecordPeriods] = useState<ChallengeRecordPeriod[]>([]);
  const [recordPeriod, setRecordPeriod] = useState<ChallengeRecordPeriod | null>(null);
  const segment = route.params?.segment === 'challenges' ? 'challenges' : 'sets';
  const pickPeriod = (list: ChallengeRecordPeriod[], cur: ChallengeRecordPeriod | null) =>
    (cur && list.find((p) => p.key === cur.key)) || list.find((p) => p.isDefault) || list[0] || null;
  const reload = useCallback(() => {
    refreshRemote();
    historyStore
      .load()
      .then(setRecords)
      .catch(() => {});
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
  const today = localDate(nowMs, zone);
  const workouts = records.map(workoutFromRecord);
  const doc = session && remote.doc && remote.status === 'ready' ? remote.doc : null;
  const view = doc ? signedInViews(doc, workouts).progress : buildProgress({ workouts, enrollments, today, timeZone: zone, storedCount: records.length });
  const merged = doc ? mergeWorkouts(doc.sets, workouts).workouts : workouts;
  const server = doc ? serverCounts(doc.sets) : null;
  const lifetimeReps = merged.reduce((sum, w) => sum + w.countedReps, 0);
  const chart = records.length > 0 ? buildRangeChart(records, range, nowMs, zone, server) : null;
  const model = buildYou({
    view,
    lifetimeReps,
    setCount: merged.length,
    hasGoal: goalForDate(enrollments, today) != null,
    recent: records.map((r) => ({ id: r.id, startedAt: r.startedAt, reps: setCount(r, server) })),
    nowMs,
    timeZone: zone,
  });

  const since = session?.user.created_at ? ` · ${formatSinceMonth(session.user.created_at, nowMs, zone)}` : '';
  const identity = session && isReadyProfile(profile) ? { name: profile.profile.displayName || profile.profile.username, line: `@${profile.profile.username}${since}` } : null;
  return (
    <Frame kind="tab">
      <YouScreen
        model={model}
        identity={identity}
        pickUsername={session && profile.kind === 'needsUsername' ? () => navigation.navigate('ProfileSetup') : null}
        banner={session && remote.status === 'error' ? REFRESH_FAILED : null}
        timeZone={zone}
        nowMs={nowMs}
        onSettings={() => navigation.navigate('Settings')}
        onSetGoal={() => navigation.navigate('GoalSetup')}
        onStartSet={() => navigation.navigate('Session')}
        onAllSets={() => navigation.navigate('AllSets')}
        onOpenRange={(r) => navigation.navigate('AllSets', { range: r })}
        rangeChart={chart ? { range, chart, onRange: setRange } : null}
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
        onOpenSet={(id) => {
          const record = records.find((r) => r.id === id);
          if (record) navigation.navigate('Summary', { record, from: 'history' });
        }}
      />
    </Frame>
  );
}
