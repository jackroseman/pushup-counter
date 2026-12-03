import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking } from 'react-native';
import * as Application from 'expo-application';
import * as Notifications from 'expo-notifications';

import { SettingsScreen } from '../../screens/SettingsScreen';
import { PRIVACY_POLICY_URL, SUPPORT_URL } from '../../invites/links';
import { DailyReminderScreen, QuietHoursScreen } from '../../screens/DailyReminderScreen';
import { useBackend } from '../../backend/BackendProvider';
import { canCopy, copyText } from '../../invites/native';
import { contactSupport } from '../../support/contact';
import { useIdentity, isReadyProfile } from '../../backend/IdentityProvider';
import { resetToSignIn } from './OnboardingRoutes';
import { backupValue, clockLabel, failedSetsMessage, goalValue, quietHoursLabel, reminderPreview } from '../../progress/settingsView';
import { useAppState } from '../appState';
import { Frame } from '../frame';
import type { Props } from '../types';
import { useDiscardGuard, useSaveHeader } from '../draft';
import { quietDirty, quietDraftOf, reminderDirty, reminderDraftOf } from '../../progress/draft';

type Permission = 'granted' | 'denied' | 'undetermined';

function useNotificationPermission(navigation: Props<'Settings'>['navigation']): [Permission | null, () => void] {
  const [permission, setPermission] = useState<Permission | null>(null);
  const read = useCallback(() => {
    Notifications.getPermissionsAsync()
      .then((p) => setPermission(p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied'))
      .catch(() => setPermission(null));
  }, []);
  useEffect(() => {
    read();
    return navigation.addListener('focus', read);
  }, [navigation, read]);
  return [permission, read];
}

/** Was the Account screen (frame 29, E15). */
export function SettingsRoute({ navigation }: Props<'Settings'>) {
  const { settings, updateSettings, nudges, updateNudges, remote } = useAppState();
  const { session, appSettings } = useBackend();
  const { profile, profileError, refreshProfile, sync, push, signOut, deleteAccount } = useIdentity();
  const [permission, rereadPermission] = useNotificationPermission(navigation);
  const [message, setMessage] = useState<string | null>(null);

  const onNotifications = async () => {
    setMessage(null);
    if (permission === 'undetermined') {
      if (session && isReadyProfile(profile)) {
        const r = await push.enable();
        if (!r.ok && r.message) setMessage(r.message);
      } else {
        await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } }).catch(() => null);
      }
      rereadPermission();
      return;
    }
    Linking.openSettings().catch(() => {});
  };

  const onContactSupport = () =>
    contactSupport({
      email: appSettings.report.supportEmail,
      openUrl: (url) => Linking.openURL(url),
      copy: async (text) => canCopy() && (await copyText(text)),
      alert: (title, text) => Alert.alert(title, text),
    });

  // The server stores why it refused a set; this only shows it. Close dismisses the notice.
  const showFailedSets = () => {
    const shown = [...sync.rejections];
    const { title, message } = failedSetsMessage(shown, (ms) =>
      new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }),
    );
    Alert.alert(title, message, [
      { text: 'Contact support', onPress: onContactSupport },
      { text: 'Close', style: 'cancel', onPress: () => void sync.dismissRejections(shown.map((r) => r.clientSetId)).catch(() => {}) },
    ]);
  };

  const confirmDelete = () =>
    Alert.alert(
      'Delete account?',
      'This permanently deletes your profile, friends, backed-up sets and challenge entries. Sets saved on this phone stay here. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const r = await deleteAccount();
            if (r.ok) void resetToSignIn(navigation);
            else setMessage(r.message ?? 'Could not delete the account. Try again.');
          },
        },
      ],
    );

  const account = session
    ? {
        profileValue: isReadyProfile(profile) ? `@${profile.profile.username}` : profile.kind === 'needsUsername' ? 'Not set' : profileError ? 'Retry' : '',
        onProfile: () => (profile.kind === 'unknown' && profileError ? refreshProfile() : navigation.navigate('ProfileSetup')),
        onInviteLink: isReadyProfile(profile) ? () => navigation.navigate('InviteLink') : undefined,
        backupValue: backupValue(sync.status, sync.running),
        backupAttention: (sync.status?.failed ?? 0) > 0,
        onBackup: () => {
          if (sync.rejections.length > 0) return showFailedSets();
          if (!sync.running) void sync.syncNow();
        },
        onSignOut: () => {
          void signOut().then(() => resetToSignIn(navigation));
        },
        onDelete: confirmDelete,
      }
    : null;

  return (
    <Frame kind="header">
      <SettingsScreen
        goalValue={goalValue(remote.doc)}
        onGoal={() => navigation.navigate('GoalSetup')}
        countOutLoud={settings.countOutLoud}
        onCountOutLoud={(countOutLoud) => updateSettings({ ...settings, countOutLoud })}
        notificationsValue={permission === 'granted' ? 'On' : permission == null ? '' : 'Off'}
        onNotifications={onNotifications}
        reminderValue={nudges.dailyNudge ? clockLabel(nudges.nudgeLocalTime) : 'Off'}
        onReminder={() => navigation.navigate('DailyReminder')}
        quietHoursValue={quietHoursLabel(nudges.quietStart, nudges.quietEnd)}
        onQuietHours={() => navigation.navigate('QuietHours')}
        pings={
          session && isReadyProfile(profile)
            ? {
                passPing: nudges.passPing,
                onPassPing: (passPing) => updateNudges({ ...nudges, passPing }),
                weeklyRecap: nudges.weeklyRecap,
                onWeeklyRecap: (weeklyRecap) => updateNudges({ ...nudges, weeklyRecap }),
              }
            : null
        }
        account={account}
        message={message}
        version={Application.nativeApplicationVersion}
        onPrivacyPolicy={() => {
          setMessage(null);
          Linking.openURL(PRIVACY_POLICY_URL).catch(() => setMessage('Could not open the link. Try again.'));
        }}
        onSupport={() => {
          setMessage(null);
          Linking.openURL(SUPPORT_URL).catch(() => setMessage('Could not open the link. Try again.'));
        }}
        onContactSupport={onContactSupport}
      />
    </Frame>
  );
}

export function DailyReminderRoute({ navigation }: Props<'DailyReminder'>) {
  const { nudges, updateNudges, remote } = useAppState();
  const target = remote.doc?.nextTarget ?? null;
  const [draft, setDraft] = useState(() => reminderDraftOf(nudges));
  const dirty = reminderDirty(reminderDraftOf(nudges), draft);
  const leave = useDiscardGuard(navigation, dirty);
  const save = () => {
    updateNudges({ ...nudges, ...draft });
    leave();
  };
  useSaveHeader(navigation, { canSave: dirty, onSave: save });
  // No goal means no reminder (E15): leave if the goal goes away while this is open.
  useEffect(() => {
    if (remote.doc && goalValue(remote.doc) == null && target == null) leave();
  }, [remote.doc, target, leave]);
  return (
    <Frame kind="header">
      <DailyReminderScreen
        enabled={draft.dailyNudge}
        onEnabled={(dailyNudge) => setDraft((d) => ({ ...d, dailyNudge }))}
        time={draft.nudgeLocalTime}
        onTime={(nudgeLocalTime) => setDraft((d) => ({ ...d, nudgeLocalTime }))}
        preview={target != null ? reminderPreview(target) : null}
      />
    </Frame>
  );
}

/** Settings › Quiet hours. A draft until Save. */
export function QuietHoursRoute({ navigation }: Props<'QuietHours'>) {
  const { nudges, updateNudges } = useAppState();
  const [draft, setDraft] = useState(() => quietDraftOf(nudges));
  const dirty = quietDirty(quietDraftOf(nudges), draft);
  const leave = useDiscardGuard(navigation, dirty);
  const save = () => {
    updateNudges({ ...nudges, ...draft });
    leave();
  };
  useSaveHeader(navigation, { canSave: dirty, onSave: save });
  return (
    <Frame kind="header">
      <QuietHoursScreen
        start={draft.quietStart}
        end={draft.quietEnd}
        onStart={(quietStart) => setDraft((d) => ({ ...d, quietStart }))}
        onEnd={(quietEnd) => setDraft((d) => ({ ...d, quietEnd }))}
      />
    </Frame>
  );
}
