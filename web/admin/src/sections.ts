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

export type SectionId = (typeof SECTIONS)[number]['id'];

/** What one section is showing. Numbers arrive with live data; until then a section is loading, empty or failed. */
export type SectionState = { readonly kind: 'loading' } | { readonly kind: 'empty' } | { readonly kind: 'error' };

export type SectionStates = Readonly<Record<SectionId, SectionState>>;

export const RANGES = [7, 30, 90] as const;
export type RangeDays = (typeof RANGES)[number];

export type AdminEnvironment = 'staging' | 'production';
