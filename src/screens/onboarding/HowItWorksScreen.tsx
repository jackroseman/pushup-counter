import React from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';

import { Button, Card, Icon, type IconName, Text, space, radius } from '../../ui';
import { color, gutter } from '../../ui/tokens';
import { OnboardingBar } from './OnboardingBar';

const STEPS: { icon: IconName; title: string; detail: string }[] = [
  { icon: 'phone', title: 'Prop your phone up', detail: 'About 3 to 4 feet away, facing you or at an angle.' },
  { icon: 'face', title: 'Get into position', detail: 'Keep your head, shoulders, and arms in view.' },
  { icon: 'speaker', title: 'Listen for each rep', detail: 'A sound plays when a rep counts, so you never need to look.' },
];

export function HowItWorksScreen({
  step,
  onBack,
  onTry,
  onLater,
  canTry,
}: {
  step: number | null;
  onBack: () => void;
  onTry: () => void;
  onLater: () => void;
  canTry: boolean;
}) {
  return (
    <View style={styles.root}>
      <View style={styles.pad}>
        <OnboardingBar step={step} onBack={onBack} />
      </View>
      <ScrollView style={styles.flex} contentContainerStyle={styles.pad}>
        <Text variant="title1" accessibilityRole="header" style={styles.title}>
          How it works
        </Text>
        {STEPS.map((s, i) => (
          <View key={s.title} style={styles.step} accessible accessibilityLabel={`Step ${i + 1}. ${s.title}. ${s.detail}`}>
            <View style={styles.tile}>
              <Icon name={s.icon} size={26} />
            </View>
            <View style={styles.grow}>
              <Text variant="caption" weight="600">
                {`STEP ${i + 1}`}
              </Text>
              <Text variant="headline" style={styles.gap}>
                {s.title}
              </Text>
              <Text variant="subhead" style={styles.gap}>
                {s.detail}
              </Text>
            </View>
          </View>
        ))}
        <Card padding={0} style={styles.art}>
          <Image source={require('../../../assets/setup-illustration.jpg')} style={styles.artImage} resizeMode="cover" accessibilityIgnoresInvertColors />
        </Card>
      </ScrollView>
      <View style={[styles.pad, styles.footer]}>
        {canTry ? <Button title="Try a set" onPress={onTry} /> : null}
        <Button title="Maybe later" kind="plain" onPress={onLater} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  pad: { paddingHorizontal: gutter },
  title: { marginTop: space.inset },
  step: { flexDirection: 'row', gap: space.md, marginTop: space.mid, alignItems: 'flex-start' },
  tile: { width: 52, height: 52, borderRadius: radius.list, backgroundColor: color.elevated, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1, minWidth: 0 },
  gap: { marginTop: space.hair },
  art: { marginTop: space[30], height: 150, overflow: 'hidden' },
  artImage: { width: '100%', height: '100%' },
  footer: { paddingTop: space.xs, paddingBottom: space.tight },
});
