import { ActionSheetIOS, Alert, Platform } from 'react-native';

import type { PersonUi } from '../../battles/personMenu';

/** The native sheet and alert the person menu uses. Apple's own controls, no custom UI. */
export const nativePersonUi: PersonUi = {
  sheet: ({ title, message, options, cancelLabel }) =>
    new Promise((resolve) => {
      if (Platform.OS === 'ios') {
        const destructive = options.flatMap((o, i) => (o.destructive ? [i] : []));
        ActionSheetIOS.showActionSheetWithOptions(
          {
            title,
            message,
            options: [...options.map((o) => o.label), cancelLabel],
            cancelButtonIndex: options.length,
            destructiveButtonIndex: destructive.length ? destructive : undefined,
          },
          (index) => resolve(index === options.length ? null : index),
        );
        return;
      }
      Alert.alert(
        title,
        message,
        [
          ...options.map((o, i) => ({ text: o.label, style: o.destructive ? ('destructive' as const) : ('default' as const), onPress: () => resolve(i) })),
          { text: cancelLabel, style: 'cancel' as const, onPress: () => resolve(null) },
        ],
        { cancelable: true, onDismiss: () => resolve(null) },
      );
    }),
  alert: (title, message, buttons) =>
    new Promise((resolve) => {
      Alert.alert(
        title,
        message,
        buttons.map((b, i) => ({ text: b.text, style: b.style, onPress: () => resolve(i) })),
        { cancelable: false },
      );
    }),
};
