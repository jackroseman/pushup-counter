import React from 'react';
import { StyleProp, StyleSheet, TextStyle, View, ViewStyle } from 'react-native';

import { NotAcceptedPill } from './Pill';
import { Text, type TextTone } from './Text';
import { space, type TypeVariant } from './tokens';

/** Second line of a challenge row: the Not accepted pill, then the opponent names. The name truncates first. */
export function PendingNamesRow({
  names,
  pending,
  style,
  textStyle,
  textVariant = 'footnote',
  textTone = 'label',
}: {
  names: string;
  pending: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  textVariant?: TypeVariant;
  textTone?: TextTone;
}) {
  if (!names && !pending) return null;
  return (
    <View style={[styles.row, style]}>
      {pending ? <NotAcceptedPill /> : null}
      {names ? (
        <Text variant={textVariant} tone={textTone} numberOfLines={1} style={[styles.name, textStyle]}>
          {names}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.tight, minWidth: 0, alignSelf: 'stretch' },
  name: { flex: 1, minWidth: 0 },
});
