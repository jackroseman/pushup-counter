import type { SupabaseClient } from '@supabase/supabase-js';
import type { AppleAppStoreEnvironment } from 'expo-application';

/**
 * RFC 0012. The database decides whether this version must update (`app_update_required`).
 * The phone sends its version and shows the answer. Any failure counts as "no update required",
 * so being offline or an RPC error never blocks the app.
 */
export async function fetchUpdateRequired(
  client: Pick<SupabaseClient, 'rpc'> | null,
  appVersion: string | null,
): Promise<boolean> {
  if (!client) return false;
  try {
    const { data, error } = await client.rpc('app_update_required', { p_app_version: appVersion });
    return !error && data === true;
  } catch {
    return false;
  }
}

export type UpdateLinks = { readonly testFlight: string; readonly appStore: string | null };

/** An App Store install opens the App Store listing. TestFlight, review and development installs open TestFlight. */
export function updateUrl(environment: AppleAppStoreEnvironment | undefined, links: UpdateLinks): string {
  return environment === 'production' && links.appStore ? links.appStore : links.testFlight;
}

export const UPDATE_TITLE = 'Please update Rep Royale';
export const UPDATE_MESSAGE = 'A new version is required to keep using the app.';
export const UPDATE_BUTTON = 'Update';
export const OPEN_FAILED_TITLE = "Couldn't open the update page";
export const OPEN_FAILED_MESSAGE = 'Open TestFlight or the App Store and update Rep Royale there.';

type AlertButton = { text: string; onPress: () => void };
type AlertOptions = { cancelable: boolean };
export type ShowAlert = (title: string, message: string, buttons: [AlertButton], options: AlertOptions) => void;

/**
 * The blocking alert: one Update button and no way to dismiss it. If the update page cannot be
 * opened, a follow-up says so, and the required alert comes back.
 */
export function showUpdateRequired(deps: {
  alert: ShowAlert;
  openUpdatePage: () => Promise<boolean>;
  /** The page opened. The person has left the app, so the next foreground check decides what happens next. */
  onLeft: () => void;
}): void {
  const { alert, openUpdatePage, onLeft } = deps;
  const again = () => showUpdateRequired(deps);
  const onUpdate = () => {
    void openUpdatePage().then((opened) => {
      if (opened) onLeft();
      else alert(OPEN_FAILED_TITLE, OPEN_FAILED_MESSAGE, [{ text: 'OK', onPress: again }], { cancelable: false });
    });
  };
  alert(UPDATE_TITLE, UPDATE_MESSAGE, [{ text: UPDATE_BUTTON, onPress: onUpdate }], { cancelable: false });
}

/** The set itself (with its countdown) and the summary after it. */
const SET_ROUTES: ReadonlySet<string> = new Set(['Session', 'Summary']);

/**
 * Remembers the latest answer and shows the alert when one is required and the person is not in a
 * set, its countdown, or its summary. Call `check` on launch and when the app returns to the
 * foreground, and `present` whenever the screen changes.
 */
export function createUpdateGate(deps: {
  fetchRequired: () => Promise<boolean>;
  /** The focused screen's name, or undefined while navigation is not ready. */
  currentRoute: () => string | undefined;
  show: (onLeft: () => void) => void;
}) {
  let required = false;
  let alertOpen = false;
  let generation = 0;

  const present = () => {
    const route = deps.currentRoute();
    if (!required || alertOpen || route === undefined || SET_ROUTES.has(route)) return;
    alertOpen = true;
    deps.show(() => {
      alertOpen = false;
    });
  };

  const check = async () => {
    const mine = ++generation;
    const answer = await deps.fetchRequired();
    if (mine !== generation) return;
    required = answer;
    present();
  };

  return { check, present };
}
