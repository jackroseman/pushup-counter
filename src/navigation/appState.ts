import { createContext, useContext } from 'react';

import type { Settings } from '../storage/settings';
import type { GoalChoice, GoalEnrollment, NudgePrefs, ServerProgress } from '../progress';

export interface RemoteProgress {
  doc: ServerProgress | null;
  status: 'idle' | 'ready' | 'error';
}

export interface AppState {
  settings: Settings;
  updateSettings: (s: Settings) => void;
  nudges: NudgePrefs;
  updateNudges: (prefs: NudgePrefs) => void;
  savedSets: number;
  refreshSavedSets: () => void;
  enrollments: GoalEnrollment[];
  /** Saves a goal through the database. False when it could not be saved. */
  saveChoice: (choice: GoalChoice) => Promise<boolean>;
  remote: RemoteProgress;
  refreshRemote: () => Promise<void>;
}

export const AppStateContext = createContext<AppState | null>(null);
export const useAppState = () => {
  const s = useContext(AppStateContext);
  if (!s) throw new Error('AppStateContext missing');
  return s;
};
