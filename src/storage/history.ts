import { Rep, SessionSummary, TracePoint } from '../core';

/** 'tilt' = the set ended because the phone stopped lying flat. Everything else is 'user'. */
export type SessionEndReason = 'user' | 'tilt';

export interface SessionRecord {
  id: string;
  startedAt: number;
  endedAt: number;
  summary: SessionSummary;
  reps: Rep[];
  calibratedTopDistance: number | null;
  /** Pose sets: calibrated shoulder-to-wrist span. Missing on Face ID sets. */
  calibratedTopSpan?: number | null;
  calibratedElbowAngle?: number | null;
  tracker?: 'face_distance' | 'upper_body_pose';
  depthTracking: boolean;
  /** 2 = depth-only counting with timing + trace. Missing on sets saved by older versions. */
  version?: number;
  trace?: TracePoint[];
  battleId?: string;
  /** Set when this attempt belongs to a best-set challenge. Older rows used battleId. */
  challengeId?: string;
  timerDurationS?: number;
  /** IANA zone of the phone at End set. Missing on sets saved before this was recorded. */
  timeZone?: string;
  /** Why the set ended. Missing on sets saved before 1.2.1 (treat as 'user'). */
  endReason?: SessionEndReason;
  /** Face samples per second received while counting. Missing on older sets. */
  faceSampleHz?: number;
  /** Pose samples per second received while counting. */
  poseSampleHz?: number;
}

export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export const HISTORY_KEY = 'pushupcounter.history.v1';
export const MAX_HISTORY = 200;

export class HistoryStore {
  constructor(private readonly kv: KeyValueStore) {}

  async load(): Promise<SessionRecord[]> {
    const raw = await this.kv.getItem(HISTORY_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as SessionRecord[]) : [];
    } catch {
      return [];
    }
  }

  async add(record: SessionRecord): Promise<SessionRecord[]> {
    const all = await this.load();
    if (record.summary.totalReps === 0) return all;
    const next = [record, ...all.filter((r) => r.id !== record.id)].slice(0, MAX_HISTORY);
    await this.kv.setItem(HISTORY_KEY, JSON.stringify(next));
    return next;
  }

  async remove(id: string): Promise<SessionRecord[]> {
    const next = (await this.load()).filter((r) => r.id !== id);
    await this.kv.setItem(HISTORY_KEY, JSON.stringify(next));
    return next;
  }

  async clear(): Promise<void> {
    await this.kv.removeItem(HISTORY_KEY);
  }
}
