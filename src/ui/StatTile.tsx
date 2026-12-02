import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';

import { Card } from './Card';
import { Text } from './Text';
import { space } from './tokens';

export function StatTile({
  label,
  value,
  caption,
  size = 34,
  align = 'left',
  compact,
  style,
}: {
  label: string;
  value: string;
  caption?: string;
  size?: number;
  align?: 'left' | 'center';
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Card
      padding={compact ? 12 : 14}
      style={[{ flex: 1, alignItems: align === 'center' ? 'center' : 'flex-start' }, style]}
    >
      <Text variant="footnote" weight="500" accessible accessibilityLabel={`${label}: ${value}${caption ? ` ${caption}` : ''}`}>
        {label}
      </Text>
      <Text variant="hero" size={size} style={{ marginTop: size >= 34 ? 8 : 6 }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {caption ? (
        <Text variant="caption" weight="400" style={{ marginTop: space.xxs }}>
          {caption}
        </Text>
      ) : null}
    </Card>
  );
}
