import React from 'react';
import { StyleSheet, View } from 'react-native';

import { color, space, radius } from '../../ui/tokens';
import type { GoalBar } from '../../ui/models/goal';

export function GoalBars({ bars, lit, height = 44, width = 8 }: { bars: readonly GoalBar[]; lit?: boolean; height?: number; width?: number }) {
  return (
    <View style={[styles.row, { height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {bars.map((b, i) => (
        <View
          key={i}
          style={[styles.bar, { width, height: Math.max(4, Math.round(b.height * height)), backgroundColor: lit || b.current ? color.label : color.graphite }]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: space.xxs },
  bar: { borderRadius: radius.hair },
});
