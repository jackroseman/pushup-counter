import { useCallback, useMemo } from 'react';
import { Alert } from 'react-native';

import { useBackend } from '../../backend/BackendProvider';
import { supabase } from '../../backend/supabase';
import { api } from '../../battles/api';
import { friendlyError, personName, type Participant } from '../../battles/model';
import { openPersonMenu, reportContext, type PersonEntry, type PersonUi, type ReportPlan } from '../../battles/personMenu';
import { nativePersonUi } from './personUi';

export interface MenuPerson {
  userId: string;
  username?: string | null;
  displayName?: string | null;
}

export interface PersonMenuOptions {
  /** Set for the challenge and invite entry points, so the report says which challenge. */
  challengeId?: string | null;
  /** The entry point's own actions: Add friend, Ignore, Remove friend. */
  handlers?: Partial<Record<'add' | 'ignore' | 'remove', () => void | Promise<void>>>;
  /** Runs after a block succeeds. Without it a short alert confirms. */
  onBlocked?: () => void | Promise<void>;
}

/** One person menu for every place the app shows someone else (#104). */
export function usePersonMenu(ui: PersonUi = nativePersonUi) {
  const { appSettings } = useBackend();
  const report = appSettings.report;

  const open = useCallback(
    (entry: PersonEntry, person: MenuPerson, options: PersonMenuOptions = {}) => {
      const name = personName(person);
      const plan: ReportPlan = {
        name,
        reasons: report.reasons,
        reviewHours: report.reviewHours,
        async send(reasonKey) {
          if (!supabase) return { ok: false, message: 'network' };
          const r = await api.reportUser(supabase, person.userId, reasonKey, reportContext(entry), options.challengeId);
          if (!r.ok) return { ok: false, message: r.message };
          api.kickReportAlert(supabase);
          return { ok: true };
        },
        async block() {
          if (!supabase) return;
          const r = await api.blockUser(supabase, person.userId);
          if (!r.ok) {
            Alert.alert(`Couldn't block ${name}`, friendlyError(r.message));
            return;
          }
          api.kickNotify(supabase);
          if (options.onBlocked) await options.onBlocked();
          else Alert.alert(`${name} blocked`, 'You can unblock them in Friends.');
        },
      };
      return openPersonMenu(ui, entry, person, plan, options.handlers ?? {});
    },
    [report, ui],
  );

  /** The challenge entry point: one other player opens their menu, several ask who first. */
  const openForChallenge = useCallback(
    async (challengeId: string, participants: Participant[], onBlocked?: () => void | Promise<void>) => {
      const others = participants.filter((p) => !p.isMe && p.userId);
      if (!others.length) return;
      let chosen: Participant | undefined = others[0];
      if (others.length > 1) {
        const i = await ui.sheet({
          title: 'Report or block a player',
          options: others.map((p) => ({ label: personName(p) })),
          cancelLabel: 'Cancel',
        });
        chosen = i == null ? undefined : others[i];
      }
      if (chosen) await open('challenge', chosen, { challengeId, onBlocked });
    },
    [open, ui],
  );

  return useMemo(() => ({ open, openForChallenge }), [open, openForChallenge]);
}
