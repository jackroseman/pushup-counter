import React from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { useBackend } from '../../backend/BackendProvider';
import { useIdentity } from '../../backend/IdentityProvider';
import { EmptyState, color } from '../../ui';

/**
 * Compete needs an account with a username. Without a session the account gate
 * sends the person to sign in; this shows a spinner until that happens.
 */
export function CompeteGate({ children, onProfile }: { children: React.ReactNode; onProfile: () => void }) {
  const { session } = useBackend();
  const { profile, profileError } = useIdentity();
  if (!session) return <ActivityIndicator style={styles.loading} color={color.secondary} />;
  if (profile === undefined) {
    if (profileError) return <EmptyState icon="info" title="Couldn't load your account" message={profileError} />;
    return <ActivityIndicator style={styles.loading} color={color.secondary} />;
  }
  if (profile === null) {
    return (
      <EmptyState
        icon="person"
        title="Pick a username"
        message="Friends find you by your username."
        actionTitle="Pick a username"
        onAction={onProfile}
      />
    );
  }
  return <>{children}</>;
}

const styles = StyleSheet.create({ loading: { marginTop: 48 } });
