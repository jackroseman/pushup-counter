import React from 'react';
import { StyleSheet, View } from 'react-native';

import { AppleSignInButton } from '../../components/AppleSignInButton';
import { Avatar, Text, color, hit, type, space } from '../../ui';
import { gutter, radius } from '../../ui/tokens';
import { BrandMark } from '../today/BrandMark';

export type WelcomeMode = 'firstRun' | 'continue';

export function WelcomeScreen({
  mode = 'firstRun',
  onSignIn,
  error,
  invitedBy,
}: {
  mode?: WelcomeMode;
  onSignIn: () => void;
  error?: string | null;
  invitedBy?: string | null;
}) {
  const firstRun = mode === 'firstRun';
  return (
    <View style={styles.root}>
      <View style={styles.hero}>
        <BrandMark />
        <Text style={styles.name} accessibilityRole="header">
          Rep Royale
        </Text>
        <Text variant="body" tone="secondary" align="center" style={styles.lead}>
          {firstRun ? 'Push-ups every day.\nYour phone counts every rep.' : 'Sign in to continue.'}
        </Text>
        {invitedBy ? (
          <View style={styles.invite}>
            <Avatar name={invitedBy} size={38} />
            <View style={styles.inviteText}>
              <Text variant="subhead" weight="600" tone="label">{`${invitedBy} invited you`}</Text>
              <Text variant="footnote">{`You can add ${invitedBy} after you sign in.`}</Text>
            </View>
          </View>
        ) : null}
      </View>
      <View style={styles.actions}>
        <Text variant="body" tone="secondary" align="center" style={styles.reason}>
          {firstRun
            ? 'Sign in to compete with friends, join challenges, and keep your history on every device.'
            : 'Push-ups already on this phone will be saved to your account.'}
        </Text>
        {error ? (
          <Text variant="footnote" tone="destructive" align="center" style={styles.error}>
            {error}
          </Text>
        ) : null}
        <AppleSignInButton onPress={onSignIn} style={styles.apple} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: gutter + 8 },
  hero: { alignItems: 'center', marginTop: space[150] },
  name: { marginTop: space.sheet, fontSize: type.welcomeMark.fontSize, lineHeight: type.welcomeMark.lineHeight, fontWeight: '800', letterSpacing: type.welcomeMark.letterSpacing },
  lead: { marginTop: space.sm, fontSize: type.lead.fontSize, lineHeight: type.lead.lineHeight },
  actions: { marginTop: 'auto', marginBottom: space.cozy },
  reason: { marginBottom: space.lg, fontSize: type.body.fontSize, lineHeight: type.bodyLoose.lineHeight },
  apple: { marginTop: 0 },
  invite: {
    marginTop: hit,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.sm,
    paddingHorizontal: space.inset,
    borderRadius: radius.card,
    backgroundColor: color.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.separator,
  },
  inviteText: { flex: 1 },
  error: { marginBottom: space.sm },
});
