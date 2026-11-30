import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

import { Text } from './Text';

export const TAB_HEADER_TOP = 8;
export const TAB_HEADER_ROW = 44;

export function TabHeader({
  title,
  subtitle,
  right,
  style,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.wrap, style]}>
      <View style={styles.row}>
        <Text variant="largeTitle" accessibilityRole="header" numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
      {subtitle ? (
        <Text variant="subhead" style={styles.subtitle}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: TAB_HEADER_TOP },
  row: { minHeight: TAB_HEADER_ROW, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { flexShrink: 1 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  subtitle: { marginTop: 2 },
});
