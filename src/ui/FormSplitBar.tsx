import React from 'react';
import { StyleProp, StyleSheet, Text as RNText, View, ViewStyle } from 'react-native';

import { Text } from './Text';
import { color, MAX_FONT_SIZE_MULTIPLIER, space, radius } from './tokens';

export type FormSplit = { full: number; good: number; shallow: number };

export function splitSegments(split: FormSplit) {
  return (
    [
      { key: 'full', count: split.full, color: color.quality.full },
      { key: 'good', count: split.good, color: color.quality.good },
      { key: 'shallow', count: split.shallow, color: color.quality.shallow },
    ] as const
  ).filter((s) => s.count > 0);
}

export function FormSplitBar({ split, style }: { split: FormSplit; style?: StyleProp<ViewStyle> }) {
  const segments = splitSegments(split);
  return (
    <View style={style} accessible accessibilityLabel={`${split.full} full, ${split.good} good, ${split.shallow} too shallow`}>
      <View style={styles.bar}>
        {segments.length ? (
          segments.map((s) => <View key={s.key} style={{ flex: s.count, backgroundColor: s.color }} />)
        ) : (
          <View style={{ flex: 1, backgroundColor: color.graphite }} />
        )}
      </View>
      <View style={styles.legend}>
        <Text variant="footnote">
          <RNText style={[styles.n, { color: color.signal }]} maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}>{split.full}</RNText> full
        </Text>
        <Text variant="footnote">
          <RNText style={styles.n} maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}>{split.good}</RNText> good
        </Text>
        <Text variant="footnote">
          <RNText style={styles.n} maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}>{split.shallow}</RNText> too shallow
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', height: 8, borderRadius: radius.chip, overflow: 'hidden', gap: space.hair },
  legend: { flexDirection: 'row', gap: space.md, marginTop: space.compact },
  n: { color: color.label, fontWeight: '700' },
});
