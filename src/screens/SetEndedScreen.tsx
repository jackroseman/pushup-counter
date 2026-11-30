import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, FadeIn, Icon, Text, color, gutter, type, space, radius } from '../ui';

export const PHONE_MOVED = 'Your phone moved.';

export function SetEndedScreen({ reps, onAgain, onDone }: { reps: number; onAgain: () => void; onDone: () => void }) {
  return (
    <View style={styles.container}>
      <FadeIn style={styles.center} rise={8}>
        <View style={styles.icon}>
          <Icon name="phone" size={28} />
        </View>
        <Text variant="title1" align="center" style={styles.title} accessibilityRole="header">
          Set ended
        </Text>
        <Text variant="subhead" align="center" style={styles.sub}>
          {PHONE_MOVED}
        </Text>
        <Text variant="hero" size={96} style={styles.count} accessibilityLabel={`${reps} reps`}>
          {String(reps)}
        </Text>
        <Text variant="footnote" weight="500" style={styles.reps}>
          reps
        </Text>
      </FadeIn>
      <Button title="Start another set" onPress={onAgain} />
      <Button title="Done" kind="plain" onPress={onDone} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: gutter + 4, paddingBottom: space.inset, backgroundColor: color.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', marginTop: -space.lg },
  icon: {
    width: 68,
    height: 68,
    borderRadius: radius.sheet,
    borderWidth: 1.5,
    borderColor: color.tertiary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { marginTop: space.xl },
  sub: { marginTop: space.xs, fontSize: type.body.fontSize, lineHeight: type.body.lineHeight },
  count: { marginTop: space.display },
  reps: { marginTop: space.xs },
});
