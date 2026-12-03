import type { Challenges, DailyRow, Notifications, Overview, Retention, SyncHealth } from './metrics';

/** The sections of the page, in the order the RFC fixes. Reports joins later, in its own change. */
export const SECTIONS = [
  { id: 'overview', title: 'Overview' },
  { id: 'daily-active-users', title: 'Daily active users' },
  { id: 'set-sync-health', title: 'Set sync health' },
  { id: 'retention', title: 'Retention' },
  { id: 'challenges', title: 'Challenges' },
  { id: 'notifications', title: 'Notifications' },
  { id: 'free-tier-usage', title: 'Free-tier usage' },
] as const;

export const RANGES = [7, 30, 90] as const;
export type RangeDays = (typeof RANGES)[number];

export type AdminEnvironment = 'staging' | 'production';

/** One section's data: still loading, failed, or the numbers exactly as the backend returned them. */
export type Load<T> =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error' }
  | { readonly kind: 'ready'; readonly data: T };

export const LOADING = { kind: 'loading' } as const;

export type Metrics = {
  readonly overview: Load<Overview>;
  readonly daily: Load<readonly DailyRow[]>;
  readonly syncHealth: Load<SyncHealth>;
  readonly retention: Load<Retention>;
  readonly challenges: Load<Challenges>;
  readonly notifications: Load<Notifications>;
};

export type MetricKey = keyof Metrics;
