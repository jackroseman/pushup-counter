/**
 * PREVIEW BUILD ONLY. Replaces modules/pushup-sensors/src/PosePreviewView.tsx on web in the preview
 * build. The browser has no camera, so show the RFC camera still of the upper body.
 */
import * as React from 'react';
import { Image, StyleSheet, View } from 'react-native';

import type { PosePreviewViewProps } from '../../../modules/pushup-sensors/src/PushupSensors.types';

export function PosePreviewView(props: PosePreviewViewProps) {
  return (
    <View style={[styles.fill, props.style]}>
      <Image source={require('../assets/camera-preview.jpg')} style={styles.fill} resizeMode="cover" />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
});
