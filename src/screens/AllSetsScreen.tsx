import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { RangeChartCard, useChartSelection } from '../components/RangeChartCard';

import type { RepTotalsByRange } from '../backend/repTotalsClient';
import { DayGroup, SetRange, chartFromTotals, groupByDay, rangeChart } from '../progress/allSets';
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
  totals = null,
}: {
  records: SessionRecord[] | null;
  now: number;
  timeZone: string;
  server?: ServerCounts | null;
  onOpen: (r: SessionRecord) => void;
  onStart: () => void;
  initialRange?: SetRange;
  /** The database's chart totals; without them the chart is drawn from the sets saved on this phone. */
  totals?: RepTotalsByRange | null;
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
  const chart = totals ? chartFromTotals(totals[range], now, timeZone) : rangeChart(records, range, now, timeZone, server);
  const days = groupByDay(records, now, timeZone, server);
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
      <View onTouchStart={selection.clearOnOutsideTouch}>
        <RangeChartCard chart={chart} range={range} onRange={setRange} selection={selection} />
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
