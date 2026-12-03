import React, { useMemo, useRef, useState } from 'react';
import { type AccessibilityActionEvent, type LayoutChangeEvent, PanResponder, Pressable, StyleSheet, View } from 'react-native';

import { type RangeChart, type SetRange, barIndexAt, chartReadout } from '../progress/allSets';
import { Card, Icon, Segmented, Text, color, radius, space } from '../ui';

export const RANGES = [
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'year', label: 'Year' },
] as const;

const BAR_H = 70;
const LABEL_W = 32;
const TAP_SLOP = 6;

/**
 * Selection for a chart: which bar is picked, and a touch handler for the screen around the chart so a
 * touch anywhere else clears it. The chart marks its own touches so they don't clear it.
 */
export function useChartSelection(range: SetRange) {
  const [picked, setPicked] = useState<{ range: SetRange; key: string } | null>(null);
  const insideChart = useRef(false);
  const selected = picked && picked.range === range ? picked.key : null;
  return {
    selected,
    select: (key: string | null) => setPicked(key ? { range, key } : null),
    insideChart,
    clearOnOutsideTouch: () => {
      if (!insideChart.current) setPicked(null);
      insideChart.current = false;
    },
  };
}

type Selection = ReturnType<typeof useChartSelection>;

function Bars({ chart, selected, select, insideChart }: { chart: RangeChart } & Pick<Selection, 'selected' | 'select' | 'insideChart'>) {
  const max = Math.max(1, ...chart.bars.map((b) => b.value));
  const dense = chart.bars.length > 12;
  const width = useRef(0);
  const live = useRef({ chart, selected, select });
  live.current = { chart, selected, select };
  const grabbed = useRef<{
    key: string | null;
    startX: number;
    moved: boolean;
    wasSelected: boolean;
  } | null>(null);

  const keyAt = (x: number) => {
    const { chart: c } = live.current;
    const i = barIndexAt(x, width.current, c.bars.length);
    return i === null ? null : c.bars[i].key;
  };
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => true,
        onPanResponderGrant: (e) => {
          insideChart.current = true;
          const key = keyAt(e.nativeEvent.locationX);
          grabbed.current = {
            key,
            startX: e.nativeEvent.locationX,
            moved: false,
            wasSelected: key !== null && key === live.current.selected,
          };
          if (key && key !== live.current.selected) live.current.select(key);
        },
        onPanResponderMove: (e) => {
          const g = grabbed.current;
          if (!g) return;
          const x = e.nativeEvent.locationX;
          if (Math.abs(x - g.startX) > TAP_SLOP) g.moved = true;
          const key = keyAt(x);
          if (key && key !== live.current.selected) live.current.select(key);
        },
        onPanResponderRelease: () => {
          const g = grabbed.current;
          grabbed.current = null;
          // A tap on the bar that was already selected puts the whole range back.
          if (g && !g.moved && g.wasSelected) live.current.select(null);
        },
        onPanResponderTerminate: () => {
          grabbed.current = null;
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const readout = chartReadout(chart, selected);
  const step = (e: AccessibilityActionEvent) => {
    const i = chart.bars.findIndex((b) => b.key === selected);
    const dir = e.nativeEvent.actionName === 'increment' ? 1 : -1;
    const next = i === -1 ? (dir === 1 ? 0 : chart.bars.length - 1) : Math.min(chart.bars.length - 1, Math.max(0, i + dir));
    select(chart.bars[next].key);
  };

  return (
    <View
      {...responder.panHandlers}
      onLayout={(e: LayoutChangeEvent) => {
        width.current = e.nativeEvent.layout.width;
      }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`${chart.label} chart`}
      accessibilityValue={{
        text: `${readout.caption}, ${readout.total} push-ups`,
      }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={step}
      style={[styles.bars, { gap: dense ? 3 : 10 }]}
    >
      {chart.bars.map((b) => {
        const h = b.value > 0 ? Math.max(4, (b.value / max) * BAR_H) : 3;
        const base = b.value === 0 ? color.graphite : b.state === 'current' ? color.label : color.tertiary;
        const dim = selected !== null && selected !== b.key;
        return (
          <View key={b.key} pointerEvents="none" style={styles.barCol}>
            <View
              style={{
                height: h,
                alignSelf: 'stretch',
                borderRadius: radius.grabber,
                backgroundColor: selected === b.key ? color.label : base,
                opacity: dim ? 0.35 : 1,
              }}
            />
            <View style={styles.labelBox}>
              {b.label ? (
                <Text variant="caption" style={styles.barLabel}>
                  {b.label}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** The Week / Month / Year control, total and bar chart. On Today, `onOpen` makes the total a link to All sets. */
export function RangeChartCard({
  chart,
  range,
  onRange,
  selection,
  onOpen,
  style,
}: {
  chart: RangeChart;
  range: SetRange;
  onRange: (r: SetRange) => void;
  selection: Selection;
  onOpen?: () => void;
  style?: object;
}) {
  const readout = chartReadout(chart, selection.selected);
  const head = (
    <View style={styles.chartHead}>
      <Text variant="hero" size={30}>
        {String(readout.total)}
      </Text>
      <View style={styles.caption}>
        <Text variant="footnote">{readout.caption}</Text>
        {onOpen ? <Icon name="chev" size={13} color={color.tertiary} /> : null}
      </View>
    </View>
  );
  return (
    <View style={style}>
      <Segmented options={RANGES} value={range} onChange={onRange} style={styles.segmented} />
      <Card style={styles.chartCard}>
        {onOpen ? (
          <Pressable
            onPress={onOpen}
            accessibilityRole="button"
            accessibilityLabel={`${readout.total} push-ups, ${readout.caption}`}
            accessibilityHint="Opens all sets"
          >
            {head}
          </Pressable>
        ) : (
          head
        )}
        <Bars chart={chart} selected={selection.selected} select={selection.select} insideChart={selection.insideChart} />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  segmented: { marginTop: space.compact },
  chartCard: { marginTop: space.sm },
  chartHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  caption: { flexDirection: 'row', alignItems: 'center', gap: space.tight },
  bars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: BAR_H + 20,
    marginTop: space.sm,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space.tight,
  },
  // A fixed-width box centred on the bar, so a two-digit day number is never cut to the column width.
  labelBox: { height: 16, alignSelf: 'stretch', alignItems: 'center' },
  barLabel: { position: 'absolute', left: '50%', marginLeft: -LABEL_W / 2, width: LABEL_W, textAlign: 'center' },
});
