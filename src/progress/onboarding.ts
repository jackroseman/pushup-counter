import { HOWTO_KEY } from './howto';

/** Set once the first-run screens are done or skipped. */
export const ONBOARDED_KEY = 'pushupcounter.onboarded.v1';

/** Set when the first-run goal screen is finished (Continue) so How it works can resume. */
export const GOAL_SEEN_KEY = 'pushupcounter.onboarding.goal.v1';

interface KeyValue {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export type AccountScreen = 'welcome' | 'continue' | 'username' | 'goal' | 'howto' | 'ready';

export interface AccountGateInput {
  onboarded: boolean;
  howToSeen: boolean;
  setCount: number;
  goalSeen: boolean;
  signedIn: boolean;
  hasProfile: boolean;
}

/** This phone has already been through first-run (or an older install that skipped it). */
export function hasUsedApp(input: { onboarded: boolean; howToSeen: boolean; setCount: number }): boolean {
  return input.onboarded || input.howToSeen || input.setCount > 0;
}

/**
 * Next screen the account gate should show. A session and a username are required
 * before Today. Goal and How it works still run once on a brand-new phone.
 */
export function nextAccountScreen(input: AccountGateInput): AccountScreen {
  if (!input.signedIn) return hasUsedApp(input) ? 'continue' : 'welcome';
  if (!input.hasProfile) return 'username';
  if (hasUsedApp(input)) return 'ready';
  if (input.goalSeen) return 'howto';
  return 'goal';
}

export async function loadOnboarded(kv: KeyValue): Promise<{ onboarded: boolean; howToSeen: boolean }> {
  const flags = await loadAccountFlags(kv);
  return { onboarded: flags.onboarded, howToSeen: flags.howToSeen };
}

export async function loadAccountFlags(kv: KeyValue): Promise<{ onboarded: boolean; howToSeen: boolean; goalSeen: boolean }> {
  try {
    const [onboarded, howTo, goalSeen] = await Promise.all([
      kv.getItem(ONBOARDED_KEY),
      kv.getItem(HOWTO_KEY),
      kv.getItem(GOAL_SEEN_KEY),
    ]);
    return { onboarded: onboarded === '1', howToSeen: howTo === '1', goalSeen: goalSeen === '1' };
  } catch {
    // Unreadable storage: don't trap anyone in onboarding.
    return { onboarded: true, howToSeen: true, goalSeen: true };
  }
}

export async function markOnboarded(kv: KeyValue): Promise<void> {
  await Promise.all([kv.setItem(ONBOARDED_KEY, '1'), kv.setItem(GOAL_SEEN_KEY, '1')]);
}

export async function markGoalSeen(kv: KeyValue): Promise<void> {
  await kv.setItem(GOAL_SEEN_KEY, '1');
}
