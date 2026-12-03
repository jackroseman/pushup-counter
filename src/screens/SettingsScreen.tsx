import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { NOTIFICATION_PROMPT_COPY } from '../notifications/prompt';
import { Button, ICON_ROW_INSET, ListGroup, ListRow, SectionHeader, Text, color, gutter, space } from '../ui';

export interface SettingsPings {
  passPing: boolean;
  onPassPing: (value: boolean) => void;
  weeklyRecap: boolean;
  onWeeklyRecap: (value: boolean) => void;
}

export interface SettingsAccount {
  profileValue: string;
  onProfile: () => void;
  onInviteLink?: () => void;
  backupValue: string;
  /** The server refused a set: the value shows in amber. */
  backupAttention: boolean;
  onBackup: () => void;
  onSignOut: () => void;
  onDelete: () => void;
}

/**
 * Settings behind the You gear (frame 29). One icon style, grouped rows, destructive actions at the
 * bottom. With no daily goal (E15) the reminder rows become one "Set a daily goal to get reminders" row.
 */
export function SettingsScreen({
  goalValue,
  onGoal,
  countOutLoud,
  onCountOutLoud,
  notificationsValue,
  onNotifications,
  reminderValue,
  onReminder,
  quietHoursValue,
  onQuietHours,
  pings,
  account,
  message,
  version,
  onPrivacyPolicy,
  onSupport,
  onContactSupport,
}: {
  /** Null = no daily goal (E15). */
  goalValue: string | null;
  onGoal: () => void;
  countOutLoud: boolean;
  onCountOutLoud: (value: boolean) => void;
  notificationsValue: string;
  onNotifications: () => void;
  reminderValue: string;
  onReminder: () => void;
  quietHoursValue: string;
  onQuietHours: () => void;
  pings: SettingsPings | null;
  account: SettingsAccount | null;
  message: string | null;
  version: string | null;
  onPrivacyPolicy: () => void;
  onSupport: () => void;
  onContactSupport: () => void;
}) {
  const hasGoal = goalValue != null;
  return (
    <ScrollView style={styles.root} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <SectionHeader title="Goal" />
      <ListGroup inset={ICON_ROW_INSET}>
        <ListRow icon="target" title="Daily goal" value={goalValue ?? 'Not set'} chevron onPress={onGoal} />
      </ListGroup>

      <SectionHeader title="During a set" />
      <ListGroup inset={ICON_ROW_INSET}>
        <ListRow icon="speaker" title="Count out loud" switchValue={countOutLoud} onSwitchChange={onCountOutLoud} />
      </ListGroup>

      <SectionHeader title="Notifications" />
      <ListGroup inset={ICON_ROW_INSET}>
        <ListRow
          icon="bell"
          title="Notifications"
          subtitle={notificationsValue === 'Off' ? NOTIFICATION_PROMPT_COPY.line : undefined}
          subtitleNumberOfLines={3}
          value={notificationsValue === 'Off' ? undefined : notificationsValue}
          trailing={
            notificationsValue === 'Off' ? (
              <Button title={NOTIFICATION_PROMPT_COPY.bannerTurnOn} kind="tinted" size="small" onPress={onNotifications} />
            ) : undefined
          }
          chevron={notificationsValue !== 'Off'}
          onPress={notificationsValue === 'Off' ? undefined : onNotifications}
        />
        {hasGoal ? <ListRow icon="clock" title="Daily reminder" value={reminderValue} chevron onPress={onReminder} /> : null}
        {hasGoal ? <ListRow icon="moon" title="Quiet hours" value={quietHoursValue} chevron onPress={onQuietHours} /> : null}
        {!hasGoal ? <ListRow icon="clock" title="Set a daily goal to get reminders" chevron onPress={onGoal} /> : null}
        {pings ? (
          <ListRow
            icon="trophy"
            title="Pass ping"
            subtitle="When a friend passes you"
            switchValue={pings.passPing}
            onSwitchChange={pings.onPassPing}
          />
        ) : null}
        {pings ? (
          <ListRow
            icon="calendar"
            title="Sunday recap"
            subtitle="How your week went"
            switchValue={pings.weeklyRecap}
            onSwitchChange={pings.onWeeklyRecap}
          />
        ) : null}
      </ListGroup>

      {account ? (
        <>
          <SectionHeader title="Account" />
          <ListGroup inset={ICON_ROW_INSET}>
            <ListRow icon="person" title="Profile" value={account.profileValue} chevron onPress={account.onProfile} />
            {account.onInviteLink ? <ListRow icon="link" title="Invite link" chevron onPress={account.onInviteLink} /> : null}
            <ListRow icon="check" title="Sets backed up" value={account.backupValue} valueTone={account.backupAttention ? color.amber : undefined} chevron onPress={account.onBackup} />
          </ListGroup>
        </>
      ) : null}

      <SectionHeader title="Support" />
      <ListGroup inset={ICON_ROW_INSET}>
        <ListRow icon="info" title="Privacy Policy" chevron onPress={onPrivacyPolicy} />
        <ListRow icon="link" title="Support" chevron onPress={onSupport} />
        <ListRow icon="info" title="Contact support" chevron onPress={onContactSupport} />
      </ListGroup>

      {account ? (
        <ListGroup style={styles.actions}>
          <ListRow title="Sign out" onPress={account.onSignOut} />
          <ListRow title="Delete account" destructive onPress={account.onDelete} />
        </ListGroup>
      ) : null}

      {message ? (
        <Text variant="footnote" style={styles.message}>
          {message}
        </Text>
      ) : null}
      {version ? (
        <Text variant="caption" align="center" style={styles.version}>
          Version {version}
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  content: { paddingHorizontal: gutter, paddingBottom: space.xxl },
  actions: { marginTop: space.lg },
  message: { marginTop: space.sm, marginHorizontal: space.xxs },
  version: { marginTop: space.xl },
});
