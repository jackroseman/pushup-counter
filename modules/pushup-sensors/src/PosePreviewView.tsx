import { requireNativeView } from 'expo';
import * as React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { PosePreviewViewProps } from './PushupSensors.types';

let NativeView: React.ComponentType<PosePreviewViewProps> | null = null;
try {
  NativeView = requireNativeView<PosePreviewViewProps>('PushupSensors');
} catch {
  NativeView = null;
}

/** Live front-camera preview with the pose overlay. Needs a development build. */
export function PosePreviewView(props: PosePreviewViewProps) {
  if (!NativeView) {
    return (
      <View style={[styles.fallback, props.style]}>
        <Text style={styles.text}>The camera preview needs the iPhone app.</Text>
      </View>
    );
  }
  return <NativeView {...props} />;
}

const styles = StyleSheet.create({
  fallback: { backgroundColor: '#0A0A0C', alignItems: 'center', justifyContent: 'center' },
  text: { color: 'rgba(235,235,245,0.6)', fontSize: 15, textAlign: 'center', paddingHorizontal: 16 },
});
