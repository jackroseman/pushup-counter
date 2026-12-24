import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { PosePreviewView } from '../../modules/pushup-sensors';
import type { GuideSnapshot } from '../core';
import { Pill, ProgressBar, Text, color, radius, type, space } from '../ui';
import { framingView } from './sessionView';

function Brackets({ ok }: { ok: boolean }) {
  const stroke = ok ? color.signal : color.secondary;
  return (
    <Svg width={220} height={250} viewBox="0 0 220 250" style={styles.brackets} pointerEvents="none">
      <Path
        d="M18 42 V18 H42 M178 18 H202 V42 M18 208 V232 H42 M178 232 H202 V208"
        fill="none"
        stroke={stroke}
        strokeWidth={2.5}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/**
 * Framing card: live upper-body preview with the pose overlay, Shoulders / Wrists pills,
 * title, one plain line, and the hold-still bar.
 */
export function FaceCentering({ guide }: { guide: GuideSnapshot | null }) {
  const v = framingView(guide);
  return (
    <View>
      <View style={styles.card}>
        <View style={StyleSheet.absoluteFill} pointerEvents="none" testID="pose-view">
          <PosePreviewView style={StyleSheet.absoluteFill} />
        </View>
        <Brackets ok={v.ready} />
        <Pill label="Shoulders" tone={v.shoulders ? 'signal' : 'neutral'} icon={v.shoulders ? 'check' : undefined} style={styles.pillLeft} />
        <Pill label="Wrists" tone={v.wrists ? 'signal' : 'neutral'} icon={v.wrists ? 'check' : undefined} style={styles.pillRight} />
      </View>
      <View style={styles.text}>
        <Text variant="title2" align="center">
          Get into the top position
        </Text>
        <Text variant="subhead" align="center" style={styles.line} accessibilityLiveRegion="polite" numberOfLines={2}>
          {v.line}
        </Text>
        <ProgressBar progress={v.progress} fill={color.signal} style={styles.bar} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    height: 380,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: color.separator,
    backgroundColor: color.faceBg,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brackets: { position: 'absolute' },
  pillLeft: { position: 'absolute', top: 14, left: 14 },
  pillRight: { position: 'absolute', top: 14, right: 14 },
  text: { alignItems: 'center', marginTop: space.section },
  line: { marginTop: space.xs, fontSize: type.body.fontSize, lineHeight: type.bodyTall.lineHeight, maxWidth: 300 },
  bar: { width: 200, marginTop: space.loose },
});
