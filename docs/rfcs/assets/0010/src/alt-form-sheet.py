#!/usr/bin/env python3
"""Local, uncommitted edit used to draw alternative B (a report form sheet) from real UI
components. It replaces the body of LeagueInfoSheet, which already has the app's sheet chrome.
Usage: python3 alt-form-sheet.py   (from the repo root; revert with git checkout -- src)"""
p = 'src/screens/compete/LeagueInfoSheet.tsx'
open(p, 'w').write('''import React from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Icon, ListGroup, ListRow, Text, color, gutter, radius, space, type } from '../../ui';
import { SheetHeader } from '../invite/SheetHeader';

const REASONS = ['Offensive or inappropriate name', 'Harassment or bullying', 'Spam or a fake account', 'Something else'];

export function LeagueInfoSheet({ onClose }: { onClose: () => void }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingBottom: Math.max(bottom, space.md) + space.md }]}>
      <SheetHeader title="Report Brett" onClose={onClose} />
      <Text variant="subhead" tone="secondary" style={styles.line}>
        Why are you reporting this person?
      </Text>
      <ListGroup style={styles.group}>
        {REASONS.map((r, i) => (
          <ListRow key={r} title={r} trailing={i === 1 ? <Icon name="check" size={16} color={color.label} /> : undefined} />
        ))}
      </ListGroup>
      <TextInput
        style={styles.note}
        multiline
        placeholder="Add details (optional)"
        placeholderTextColor={color.tertiary}
        maxLength={300}
      />
      <Button title="Send report" onPress={onClose} style={styles.send} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: color.surface, paddingHorizontal: gutter },
  line: { marginTop: space.md },
  group: { marginTop: space.sm },
  note: {
    marginTop: space.sm,
    minHeight: 88,
    borderRadius: radius.control,
    padding: space.sm,
    backgroundColor: color.elevated,
    color: color.label,
    fontSize: type.body.fontSize,
    textAlignVertical: 'top',
  },
  send: { marginTop: space.md },
});
''')
