import React, { useEffect, useState } from 'react';

import { SessionScreen } from '../../screens/SessionScreen';
import { useBackend } from '../../backend/BackendProvider';
import { deviceTimeZone } from '../../backend/profile';
import { challengeCount } from '../../progress/counted';
import { historyStore } from '../../session/useSession';
import { nextSetNumber } from '../../session/sessionView';
import { useAppState } from '../appState';
import { Frame } from '../frame';
import type { Props } from '../types';

export function SessionRoute({ navigation, route }: Props<'Session'>) {
  const { settings } = useAppState();
  const { appSettings } = useBackend();
  const battle = route.params?.battle;
  const [setNumber, setSetNumber] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    historyStore
      .load()
      .then((rows) => {
        if (!cancelled) setSetNumber(nextSetNumber(rows.map((r) => r.startedAt), Date.now(), deviceTimeZone()));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <Frame kind="bare">
    <SessionScreen
      settings={settings}
      battle={battle}
      idle={{ warnAfterS: appSettings.setIdleWarnAfterS, countdownS: appSettings.setIdleCountdownS }}
      setNumber={setNumber}
      onFinished={(record) => {
        if (!battle) return navigation.replace('Summary', { record, from: 'session' });
        navigation.replace('Battle', {
          challengeId: battle.battleId,
          justPlayed: {
            reps: record.reps.length,
            counted: challengeCount(record, battle.format === 'timed' ? battle.durationS : null),
            ...(record.endReason === 'tilt' ? { phoneMoved: true } : {}),
          },
        });
      }}
      onCancel={() => navigation.goBack()}
      // Replace, not push: the set (camera, countdown) stops while reading, and Try it starts a
      // new one. Not on a challenge attempt: Try it would start a plain set instead.
      onHowItWorks={battle ? undefined : () => navigation.replace('HowItWorks')}
    />
    </Frame>
  );
}
