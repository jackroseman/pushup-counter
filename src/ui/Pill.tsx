import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import type { RepQuality } from '../core';
import { Icon, IconName } from './Icon';
import { color, radius, MAX_FONT_SIZE_MULTIPLIER, space, type } from './tokens';

export type PillTone = 'neutral' | 'signal' | 'inverse' | 'graphite' | 'destructive' | 'amber';

export const NOT_ACCEPTED_LABEL = 'Not accepted';

const TONE: Record<PillTone, { bg: string; fg: string; border?: string }> = {
  neutral: { bg: color.fill.pill, fg: color.label },
  signal: { bg: color.fill.signalSoft, fg: color.signal },
  inverse: { bg: color.label, fg: color.bg },
  graphite: { bg: color.graphite, fg: color.label },
  destructive: { bg: color.fill.destructiveSoft, fg: color.label, border: color.fill.destructiveSoftBorder },
  amber: { bg: color.fill.amberSoft, fg: color.amber },
};

const SIZE = {
  small: { height: 22, fontSize: type.micro.fontSize, icon: 10, paddingHorizontal: space.compact },
  tight: { fontSize: type.micro.fontSize, icon: 10, paddingHorizontal: space.tight, paddingVertical: space.hair },
  regular: { height: 26, fontSize: type.footnote.fontSize, icon: 12, paddingHorizontal: space.compact },
  large: { height: 30, fontSize: type.callout.fontSize, icon: 13, paddingHorizontal: space.compact },
  chip: { height: 32, fontSize: type.subhead.fontSize, icon: 15, paddingHorizontal: space.compact },
} as const;

export type PillSize = keyof typeof SIZE;

export function Pill({
  label,
  tone = 'neutral',
  size = 'regular',
  icon,
  style,
}: {
  label: string;
  tone?: PillTone;
  size?: PillSize;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const t = TONE[tone];
  const s = SIZE[size];
  return (
    <View
      style={[
        styles.pill,
        {
          height: 'height' in s ? s.height : undefined,
          paddingHorizontal: s.paddingHorizontal,
          paddingVertical: 'paddingVertical' in s ? s.paddingVertical : undefined,
          backgroundColor: t.bg,
          borderWidth: t.border ? 1 : 0,
          borderColor: t.border ?? 'transparent',
        },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={s.icon} color={t.fg} /> : null}
      <Text
        style={[styles.text, { fontSize: s.fontSize, color: t.fg }]}
        numberOfLines={1}
        maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
      >
        {label}
      </Text>
    </View>
  );
}

export function NotAcceptedPill({ style }: { style?: StyleProp<ViewStyle> }) {
  return <Pill label={NOT_ACCEPTED_LABEL} tone="amber" size="tight" style={style} />;
}

export const QUALITY_LABEL: Record<RepQuality, string> = { full: 'Full', good: 'Good', shallow: 'Too shallow' };
const QUALITY_TONE: Record<RepQuality, PillTone> = { full: 'signal', good: 'neutral', shallow: 'graphite' };

export function QualityPill({ quality, style }: { quality: RepQuality; style?: StyleProp<ViewStyle> }) {
  return <Pill label={QUALITY_LABEL[quality]} tone={QUALITY_TONE[quality]} size="regular" style={[styles.quality, style]} />;
}

export function StreakChip({ days, style }: { days: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View accessible accessibilityLabel={`${days}-day streak`} style={style}>
      <Pill label={String(days)} icon="flame" size="chip" />
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: space[5], borderRadius: radius.capsule },
  text: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  quality: { height: 28 },
});
