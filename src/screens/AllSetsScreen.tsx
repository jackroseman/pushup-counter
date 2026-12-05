import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { RangeChartCard, useChartSelection } from '../components/RangeChartCard';

import { type RepTotalsState } from '../progress/useRepTotals';
import { DayGroup, SetRange, chartFromTotals, groupByDay } from '../progress/allSets';
import type { ServerCounts } from '../progress/counted';
import { SessionRecord } from '../storage/history';
import { EmptyState, Icon, ListGroup, Pill, SectionHeader, Text, color, gutter, space } from '../ui';

function Day({ group, onOpen }: { group: DayGroup<SessionRecord>; onOpen: (r: SessionRecord) => void }) {
  return (
    <>
      <SectionHeader title={group.label} action={String(group.total)} />
      <ListGroup>
        {group.rows.map((row) => (
          <Pressable
            key={row.record.id}
            onPress={() => onOpen(row.record)}
            accessibilityRole="button"
            accessibilityLabel={`${row.reps} reps at ${row.time}${row.best ? ', best set' : ''}`}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <Text variant="hero" size={20} style={styles.reps} adjustsFontSizeToFit numberOfLines={1}>
              {String(row.reps)}
            </Text>
            <Text variant="subhead" style={styles.time}>
              {row.time}
            </Text>
            {row.best ? <Pill label="Best" size="small" /> : null}
            <Icon name="chev" size={13} color={color.tertiary} />
          </Pressable>
        ))}
      </ListGroup>
    </>
  );
}

export function AllSetsScreen({
  records,
  now,
  timeZone,
  server = null,
  onOpen,
  onStart,
  initialRange = 'week',
  rep = { status: 'signedOut' },
}: {
  records: SessionRecord[] | null;
  now: number;
  timeZone: string;
  server?: ServerCounts | null;
  onOpen: (r: SessionRecord) => void;
  onStart: () => void;
  initialRange?: SetRange;
  /** The database's chart totals. The chart never draws from the sets saved on this phone; signed out, it isn't shown. */
  rep?: RepTotalsState & { reload?: () => void };
}) {
  const [range, setRange] = useState<SetRange>(initialRange);
  const selection = useChartSelection(range);
  if (records === null) return <View style={styles.container} />;
  if (records.length === 0) {
    return (
      <View style={styles.container}>
        <EmptyState
          icon="chart"
          title="No sets yet"
          message="Every set you do shows up here."
          actionTitle="Start a set"
          actionIcon="play"
          onAction={onStart}
          top={170}
        />
      </View>
    );
  }
  const days = groupByDay(records, now, timeZone, server);
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
      <View onTouchStart={selection.clearOnOutsideTouch}>
        {rep.status !== 'signedOut' ? (
          <RangeChartCard
            chart={rep.status === 'ready' ? chartFromTotals(rep.totals[range], now, timeZone) : null}
            state={rep.status === 'ready' ? 'ready' : rep.status}
            onRetry={rep.reload}
            range={range}
            onRange={setRange}
            selection={selection}
          />
        ) : null}
        {days.map((g) => (
          <Day key={g.date} group={g} onOpen={onOpen} />
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.bg, paddingHorizontal: gutter },
  scroll: { paddingBottom: space.xxl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 48,
    paddingHorizontal: space.md,
  },
  pressed: { backgroundColor: color.fill.pressed },
  reps: { width: 40 },
  time: { flex: 1 },
});
