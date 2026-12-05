import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

import { type RangeChart, type SetRange, barIndexAt, chartReadout } from '../progress/allSets';
import { Card, Icon, Segmented, Text, color, radius, space, type } from '../ui';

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
    markInside: () => {
      insideChart.current = true;
    },
    clearOnOutsideTouch: () => {
      if (!insideChart.current) setPicked(null);
      insideChart.current = false;
    },
  };
}

type Selection = ReturnType<typeof useChartSelection>;

function Bars({ chart, selected, select, markInside }: { chart: RangeChart } & Pick<Selection, 'selected' | 'select' | 'markInside'>) {
  const max = Math.max(1, ...chart.bars.map((b) => b.value));
  const dense = chart.bars.length > 12;
  const width = useRef(0);
  const live = useRef({ chart, selected, select });
  useLayoutEffect(() => {
    live.current = { chart, selected, select };
  });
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
  const onGrant = (e: GestureResponderEvent) => {
    markInside();
    const x = e.nativeEvent.locationX;
    const key = keyAt(x);
    grabbed.current = { key, startX: x, moved: false, wasSelected: key !== null && key === live.current.selected };
    if (key && key !== live.current.selected) live.current.select(key);
  };
  const onMove = (e: GestureResponderEvent) => {
    const g = grabbed.current;
    if (!g) return;
    const x = e.nativeEvent.locationX;
    if (Math.abs(x - g.startX) > TAP_SLOP) g.moved = true;
    const key = keyAt(x);
    if (key && key !== live.current.selected) live.current.select(key);
  };
  const onRelease = () => {
    const g = grabbed.current;
    grabbed.current = null;
    // A tap on the bar that was already selected puts the whole range back.
    if (g && !g.moved && g.wasSelected) live.current.select(null);
  };
  const readout = chartReadout(chart, selected);
  const step = (e: AccessibilityActionEvent) => {
    const i = chart.bars.findIndex((b) => b.key === selected);
    const dir = e.nativeEvent.actionName === 'increment' ? 1 : -1;
    const next = i === -1 ? (dir === 1 ? 0 : chart.bars.length - 1) : Math.min(chart.bars.length - 1, Math.max(0, i + dir));
    select(chart.bars[next].key);
  };

  return (
    <View
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => true}
      onResponderGrant={onGrant}
      onResponderMove={onMove}
      onResponderRelease={onRelease}
      onResponderTerminate={() => {
        grabbed.current = null;
      }}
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
        // Every bar looks the same until one is picked; only the picked bar is bright.
        const base = b.value === 0 ? color.graphite : color.tertiary;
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

/**
 * One card: the Week / Month / Year control, the total and its caption, the bars, and (when `onSeeAll` is
 * given) a "See all sets" row that opens All sets on the selected range.
 */
export function RangeChartCard({
  chart,
  state = 'ready',
  onRetry,
  range,
  onRange,
  selection,
  onSeeAll,
  style,
}: {
  /** Null until the database has answered. */
  chart: RangeChart | null;
  state?: 'ready' | 'loading' | 'error';
  onRetry?: () => void;
  range: SetRange;
  onRange: (r: SetRange) => void;
  selection: Selection;
  onSeeAll?: (range: SetRange) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const shown = state === 'ready' ? chart : null;
  const readout = shown ? chartReadout(shown, selection.selected) : null;
  return (
    <Card padding={0} style={[styles.chartCard, style]}>
      <View style={styles.inner}>
        <Segmented options={RANGES} value={range} onChange={onRange} />
        {shown && readout ? (
          <>
            <View style={styles.chartHead}>
              <Text variant="hero" size={30}>
                {String(readout.total)}
              </Text>
              <Text variant="footnote">{readout.caption}</Text>
            </View>
            <Bars chart={shown} selected={selection.selected} select={selection.select} markInside={selection.markInside} />
          </>
        ) : (
          <View style={styles.placeholder} accessibilityLiveRegion="polite">
            {state === 'error' ? (
              <Pressable onPress={onRetry} accessibilityRole="button" accessibilityLabel="Couldn't load this. Try again.">
                <Text variant="subhead">Couldn't load this. Try again.</Text>
              </Pressable>
            ) : (
              <ActivityIndicator accessibilityLabel="Loading" />
            )}
          </View>
        )}
      </View>
      {onSeeAll ? (
        <Pressable
          onPress={() => onSeeAll(range)}
          accessibilityRole="button"
          accessibilityLabel="See all sets"
          style={({ pressed }) => [styles.seeAll, pressed && styles.pressed]}
        >
          <Text variant="body" style={styles.seeAllText}>
            See all sets
          </Text>
          <Icon name="chev" size={13} color={color.tertiary} />
        </Pressable>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  placeholder: { height: BAR_H + 20 + 40, alignItems: 'center', justifyContent: 'center' },
  chartCard: { marginTop: space.sm, overflow: 'hidden' },
  inner: { paddingHorizontal: space.md, paddingTop: space.md, paddingBottom: space.sm },
  seeAll: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingHorizontal: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.separator,
  },
  seeAllText: { fontSize: type.subhead.fontSize },
  pressed: { backgroundColor: color.fill.pressed },
  chartHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: space.lg,
  },
  bars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: BAR_H + 20,
    marginTop: space.md,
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
