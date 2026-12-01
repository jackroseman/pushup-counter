import React from 'react';
import { StyleSheet, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Text, color, gutter, space, type, radius } from '../../ui';
import { inviteUrl } from '../../invites/links';
import { SheetHeader } from './SheetHeader';
import { shareInviteLink } from './InviteSheet';

export function InviteQrSheet({
  code,
  name,
  username,
  onClose,
}: {
  code: string;
  name: string;
  username: string;
  onClose: () => void;
}) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingBottom: Math.max(bottom, space.md) + space.xs }]}>
      <SheetHeader title="Your QR code" onClose={onClose} />
      <View style={styles.tile} accessible accessibilityRole="image" accessibilityLabel="QR code of your invite link">
        <QRCode value={inviteUrl(code)} size={214} color={color.bg} backgroundColor={color.label} quietZone={0} ecl="M" />
      </View>
      <Text variant="title2" align="center" style={styles.name}>
        {name}
      </Text>
      <Text variant="subhead" tone="secondary" align="center" style={styles.handle}>
        {`@${username}`}
      </Text>
      <Text variant="subhead" tone="secondary" align="center" style={styles.hint}>
        Friends can scan this with their iPhone camera.
      </Text>
      <Button title="Share link" icon="share" kind="gray" onPress={() => shareInviteLink(code)} style={styles.share} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: color.surface, paddingHorizontal: gutter },
  tile: {
    marginTop: space.mid,
    alignSelf: 'center',
    width: 262,
    height: 262,
    borderRadius: radius.avatar,
    backgroundColor: color.label,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { marginTop: space.cozy },
  handle: { marginTop: space.hair },
  hint: { marginTop: space.loose, lineHeight: type.calloutList.lineHeight },
  share: { marginTop: space.mid },
});
