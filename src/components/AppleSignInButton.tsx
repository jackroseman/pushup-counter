import React, { useEffect, useState } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';

import { isAppleSignInAvailable } from '../backend/auth';
import { Text } from '../ui';

/** Apple's native Sign in with Apple button, or a short unavailable line. */
export function AppleSignInButton({
  onPress,
  style,
}: {
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const [available, setAvailable] = useState<boolean | null>(null);
  useEffect(() => {
    isAppleSignInAvailable().then(setAvailable);
  }, []);
  if (available === false) {
    return (
      <Text variant="subhead" align="center" style={styles.unavailable}>
        Sign in with Apple isn't available here.
      </Text>
    );
  }
  if (available === null) return null;
  return (
    <AppleAuthentication.AppleAuthenticationButton
      buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
      buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
      cornerRadius={28}
      style={[styles.apple, style]}
      onPress={onPress}
    />
  );
}

const styles = StyleSheet.create({
  apple: { height: 56, alignSelf: 'stretch' },
  unavailable: { marginTop: 8 },
});
