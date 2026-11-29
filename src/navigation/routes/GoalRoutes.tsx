import React, { useEffect, useLayoutEffect, useState } from 'react';

import { GoalSheet } from '../../screens/GoalSheet';
import { ProfileSetupScreen, useProfileForm } from '../../screens/ProfileSetupScreen';
import { deviceTimeZone } from '../../backend/profile';
import { localDate } from '../../progress';
import { useAppState } from '../appState';
import { Frame } from '../frame';
import { header } from '../headerOptions';
import { useDiscardGuard, useSaveHeader } from '../draft';
import type { Props } from '../types';
import { personName } from '../../battles/model';
import { usePendingInvite } from '../../invites/pending';
import { finish, presentAccountScreen, resolveAccountScreen } from './OnboardingRoutes';

export function GoalRoute({ navigation }: Props<'GoalSetup'>) {
  const { enrollments, saveChoice } = useAppState();
  const [today] = useState(() => localDate(Date.now(), deviceTimeZone()));
  return (
    <Frame kind="header">
      <GoalSheet enrollments={enrollments} today={today} onSave={saveChoice} onClose={() => navigation.goBack()} />
    </Frame>
  );
}

/** Username screen. First time: required Continue, no Back. Editing: a draft with a native Save button and the Discard prompt. */
export function ProfileSetupRoute({ navigation }: Props<'ProfileSetup'>) {
  const invite = usePendingInvite();
  const [leaving, setLeaving] = useState(false);
  const form = useProfileForm({ onDone: () => setLeaving(true) });
  const leave = useDiscardGuard(navigation, form.editing && form.dirty && !leaving);

  useLayoutEffect(() => {
    if (form.editing) navigation.setOptions(header('Edit profile'));
    else navigation.setOptions({ gestureEnabled: false, headerShown: false });
  }, [form.editing, navigation]);

  useEffect(() => {
    if (form.editing) return undefined;
    return navigation.addListener('beforeRemove', (e) => {
      if (!leaving) e.preventDefault();
    });
  }, [form.editing, leaving, navigation]);

  useEffect(() => {
    if (!leaving) return;
    if (form.editing) {
      leave();
      return;
    }
    void resolveAccountScreen({ signedIn: true, hasProfile: true }).then((screen) => {
      if (screen === 'ready') finish(navigation);
      else presentAccountScreen(navigation, screen);
    });
  }, [leaving, form.editing, leave, navigation]);

  useSaveHeader(navigation, { canSave: form.editing && form.canSave, saving: form.saving, onSave: form.save });
  return (
    <Frame kind={form.editing ? 'header' : 'bare'}>
      <ProfileSetupScreen form={form} invitedBy={invite?.inviter ? personName(invite.inviter) : null} />
    </Frame>
  );
}
