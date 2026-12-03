import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { AllSetsScreen } from '../../screens/AllSetsScreen';
import { deviceTimeZone } from '../../backend/profile';
import { useBackend } from '../../backend/BackendProvider';
import { serverCounts } from '../../progress/counted';
import { historyStore } from '../../session/useSession';
import { useRepTotals } from '../../progress/useRepTotals';
import { useAppState } from '../appState';
import type { SessionRecord } from '../../storage/history';
import { Frame } from '../frame';
import type { Props } from '../types';

export function AllSetsRoute({ navigation, route }: Props<'AllSets'>) {
  const { remote } = useAppState();
  const { session } = useBackend();
  const doc = session && remote.status === 'ready' ? remote.doc : null;
  const server = useMemo(() => (doc ? serverCounts(doc.sets) : null), [doc]);
  const [records, setRecords] = useState<SessionRecord[] | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const load = useCallback(() => {
    historyStore.load().then(
      (rows) => {
        setNow(Date.now());
        setRecords(rows);
      },
      () => setRecords([])
    );
  }, []);
  const rep = useRepTotals(session?.user.id ?? null, doc);
  const reloadTotals = rep.reload;
  useEffect(() => navigation.addListener('focus', () => {
    load();
    reloadTotals();
  }), [navigation, load, reloadTotals]);
  return (
    <Frame kind="header">
      <AllSetsScreen
        records={records}
        rep={rep}
        initialRange={route.params?.range}
        now={now}
        timeZone={deviceTimeZone()}
        server={server}
        onOpen={(record) => navigation.navigate('Summary', { record, from: 'history' })}
        onStart={() => navigation.navigate('Session')}
      />
    </Frame>
  );
}
