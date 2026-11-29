import { Host, Picker, Text } from '@expo/ui/swift-ui';
import {
  createModifier,
  environment,
  pickerStyle,
  tag,
} from '@expo/ui/swift-ui/modifiers';
import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';

import { maxDynamicTypeSize } from './dynamicType';
import { color } from './tokens';

export type SegmentedOption<K extends string> = { key: K; label: string };

/** Native segmented control (SwiftUI `Picker` with segmented style on iOS). */
export function Segmented<K extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: readonly SegmentedOption<K>[];
  value: K;
  onChange: (key: K) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const selectedIndex = Math.max(0, options.findIndex((o) => o.key === value));
  return (
    <Host matchContents={{ vertical: true }} style={style} ignoreSafeArea="all" modifiers={[maxDynamicTypeSize]}>
      <Picker
        selection={selectedIndex}
        onSelectionChange={(index) => {
          const option = options[index];
          if (option) onChange(option.key);
        }}
        modifiers={[
          pickerStyle('segmented'),
          createModifier('selectedSegmentTintColor', { color: color.fill.segmentOn }),
          environment('colorScheme', 'dark'),
        ]}
        label=""
      >
        {options.map((option, index) => (
          <Text key={option.key} modifiers={[tag(index)]}>
            {option.label}
          </Text>
        ))}
      </Picker>
    </Host>
  );
}
