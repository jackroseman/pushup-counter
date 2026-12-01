import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Button, Icon, Text, color, gutter, space, type, radius } from '../../ui';

export type FriendInviteState =
  | { kind: 'loading' }
  | { kind: 'add'; name: string; username: string; busy?: boolean; error?: string | null }
  | { kind: 'added'; name: string }
  | { kind: 'already'; name: string }
  | { kind: 'own'; name: string }
  | { kind: 'invalid' }
  | { kind: 'error'; message: string };

export type FriendInviteActions = {
  onAdd: () => void;
  onChallenge: () => void;
  onShare: () => void;
  onSearch: () => void;
  onRetry: () => void;
  onClose: () => void;
};

export function FriendInviteSheet({ state, ...a }: { state: FriendInviteState } & FriendInviteActions) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingBottom: Math.max(bottom, space.md) + space.xs }]}>
      <Body state={state} {...a} />
    </View>
  );
}

function Head({ art, title, sub, subLarge }: { art: React.ReactNode; title: string; sub?: string; subLarge?: boolean }) {
  return (
    <>
      <View style={styles.art}>{art}</View>
      <Text variant="title2" align="center" style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {sub ? (
        <Text variant={subLarge ? 'body' : 'subhead'} tone="secondary" align="center" style={subLarge ? styles.subLarge : styles.sub}>
          {sub}
        </Text>
      ) : null}
    </>
  );
}

function Actions({ primary, secondary }: { primary: React.ReactNode; secondary: { title: string; onPress: () => void } }) {
  return (
    <View style={styles.actions}>
      {primary}
      <Button title={secondary.title} kind="plain" onPress={secondary.onPress} style={styles.plain} />
    </View>
  );
}

function Body({ state, ...a }: { state: FriendInviteState } & FriendInviteActions) {
  switch (state.kind) {
    case 'loading':
      return <ActivityIndicator color={color.secondary} style={styles.loading} />;
    case 'add':
      return (
        <>
          <Head art={<Avatar name={state.name} size={76} />} title={`Add ${state.name} as a friend?`} sub={`@${state.username}`} />
          {state.error ? <ErrorLine text={state.error} /> : null}
          <Actions
            primary={<Button title="Add friend" loading={state.busy} onPress={a.onAdd} style={styles.primary} />}
            secondary={{ title: 'Not now', onPress: a.onClose }}
          />
        </>
      );
    case 'added':
      return (
        <>
          <Head
            art={
              <View>
                <Avatar name={state.name} size={76} />
                <View style={styles.badge}>
                  <Icon name="check" size={15} color={color.bg} />
                </View>
              </View>
            }
            title={`You and ${state.name} are friends`}
            sub="You'll see each other in the league."
          />
          <Actions
            primary={<Button title={`Challenge ${state.name}`} onPress={a.onChallenge} style={styles.primary} />}
            secondary={{ title: 'Done', onPress: a.onClose }}
          />
        </>
      );
    case 'already':
      return (
        <>
          <Head art={<Avatar name={state.name} size={76} />} title={`You and ${state.name} are already friends`} />
          <Actions
            primary={<Button title={`Challenge ${state.name}`} onPress={a.onChallenge} style={styles.primary} />}
            secondary={{ title: 'Done', onPress: a.onClose }}
          />
        </>
      );
    case 'own':
      return (
        <>
          <Head art={<Avatar name={state.name} size={76} />} title="This is your invite link" sub="Send it to friends so they can add you." subLarge />
          <Actions
            primary={<Button title="Share link" icon="share" onPress={a.onShare} style={styles.primaryTight} />}
            secondary={{ title: 'Done', onPress: a.onClose }}
          />
        </>
      );
    case 'invalid':
      return (
        <>
          <Head
            art={
              <View style={styles.linkTile}>
                <Icon name="link" size={32} color={color.label} />
              </View>
            }
            title="This link doesn't work"
            sub={'Ask your friend for a new link,\nor find them by username.'}
            subLarge
          />
          <Actions
            primary={<Button title="Search by username" onPress={a.onSearch} style={styles.primaryTight} />}
            secondary={{ title: 'Done', onPress: a.onClose }}
          />
        </>
      );
    case 'error':
      return (
        <>
          <Head
            art={
              <View style={styles.linkTile}>
                <Icon name="link" size={32} color={color.label} />
              </View>
            }
            title="Couldn't open this link"
            sub={state.message}
            subLarge
          />
          <Actions
            primary={<Button title="Try again" onPress={a.onRetry} style={styles.primaryTight} />}
            secondary={{ title: 'Done', onPress: a.onClose }}
          />
        </>
      );
  }
}

function ErrorLine({ text }: { text: string }) {
  return (
    <Text variant="footnote" tone="destructive" align="center" style={styles.error}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: color.surface, paddingHorizontal: gutter, paddingTop: space[33] },
  loading: { marginVertical: space[80] },
  art: { alignItems: 'center' },
  title: { marginTop: space.loose },
  sub: { marginTop: space.xxs },
  subLarge: { marginTop: space.tight, fontSize: type.calloutList.fontSize, lineHeight: type.body.lineHeight },
  actions: { marginTop: 0 },
  primary: { marginTop: space.section },
  primaryTight: { marginTop: space.mid },
  plain: { marginTop: space.xxs },
  badge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    backgroundColor: color.signal,
    borderWidth: 3,
    borderColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkTile: { width: 76, height: 76, borderRadius: radius.well, backgroundColor: color.elevated, alignItems: 'center', justifyContent: 'center' },
  error: { marginTop: space.sm },
});
