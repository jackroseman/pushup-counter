import { NUDGE_FIRED_KEY } from '../progress/nudges';

/**
 * Keys earlier builds wrote for a goal and a reminder kept on the phone. The account holds the goal now and
 * the server sends the reminder, so nothing reads these. The app removes them once.
 */
export const LEGACY_KEYS = ['pushupcounter.goal.v1', 'pushupcounter.goalSync.v1', NUDGE_FIRED_KEY] as const;
