import { useEffect, useMemo } from 'react';
import { Alert, AppState, Linking } from 'react-native';
import * as Application from 'expo-application';

import { APP_STORE_URL, TESTFLIGHT_JOIN_URL } from '../config/site';
import { supabase } from '../backend/supabase';
import { createUpdateGate, fetchUpdateRequired, showUpdateRequired, updateUrl } from './updateRequired';

async function openUpdatePage(): Promise<boolean> {
  const environment = await Application.getAppleStoreEnvironmentAsync().catch(() => null);
  try {
    await Linking.openURL(updateUrl(environment, { testFlight: TESTFLIGHT_JOIN_URL, appStore: APP_STORE_URL }));
    return true;
  } catch {
    return false;
  }
}

/**
 * RFC 0012: asks the database on launch and whenever the app returns to the foreground, and shows the
 * blocking update alert when it says so. Returns `present`, to call when the screen changes.
 */
export function useUpdateRequiredAlert(currentRoute: () => string | undefined): () => void {
  const gate = useMemo(
    () =>
      createUpdateGate({
        fetchRequired: () => fetchUpdateRequired(supabase, Application.nativeApplicationVersion),
        currentRoute,
        show: (onLeft) =>
          showUpdateRequired({
            alert: (title, message, buttons, options) => Alert.alert(title, message, buttons, options),
            openUpdatePage,
            onLeft,
          }),
      }),
    [currentRoute],
  );

  useEffect(() => {
    void gate.check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void gate.check();
    });
    return () => sub.remove();
  }, [gate]);

  return gate.present;
}
