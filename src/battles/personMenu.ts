// The menu for another person, and the report and block steps behind it (#104, RFC 0010).
// Every place the app shows someone else opens the same menu; only the items differ. The database
// decides what a report may be (who, how often, which reasons), so this only builds the labels and
// walks the steps. The sheet and alert are injected, so the steps are tested without native UI.
import { isReportLimit, personName } from './model';
import type { ReportReason } from '../backend/appSettings';

export type PersonEntry = 'profile' | 'request' | 'search' | 'challenge' | 'invite_link';
export type PersonAction = 'add' | 'ignore' | 'report' | 'block' | 'remove';

export interface PersonMenuItem {
  action: PersonAction;
  label: string;
  destructive?: boolean;
}

const ORDER: Record<PersonEntry, PersonAction[]> = {
  profile: ['report', 'block', 'remove'],
  request: ['add', 'ignore', 'report', 'block'],
  search: ['add', 'report', 'block'],
  challenge: ['report', 'block'],
  invite_link: ['report', 'block'],
};

/** The report context the database stores. It is the entry point's name. */
export const reportContext = (entry: PersonEntry): string => entry;

export function personMenuItems(entry: PersonEntry, name: string): PersonMenuItem[] {
  const all: Record<PersonAction, PersonMenuItem> = {
    add: { action: 'add', label: 'Add friend' },
    ignore: { action: 'ignore', label: 'Ignore' },
    report: { action: 'report', label: `Report ${name}…` },
    block: { action: 'block', label: `Block ${name}`, destructive: true },
    remove: { action: 'remove', label: 'Remove friend', destructive: true },
  };
  return ORDER[entry].map((a) => all[a]);
}

export function personMenuTitle(p: { username?: string | null; displayName?: string | null }): string {
  const display = p.displayName?.trim();
  return display && p.username ? `${display} (@${p.username})` : personName(p);
}

export interface SheetOption {
  label: string;
  destructive?: boolean;
}

export interface PersonUi {
  /** A native action sheet. Resolves with the tapped option's index, or null when cancelled. */
  sheet(o: { title: string; message?: string; options: SheetOption[]; cancelLabel: string }): Promise<number | null>;
  /** A native alert. Resolves with the tapped button's index. */
  alert(title: string, message: string | undefined, buttons: { text: string; style?: 'cancel' | 'destructive' }[]): Promise<number>;
}

export type SendResult = { ok: true } | { ok: false; message: string };

export interface ReportPlan {
  /** What to call the person in sheets and alerts. */
  name: string;
  reasons: ReportReason[];
  reviewHours: number;
  /** Sends the report with the chosen reason key. */
  send(reasonKey: string): Promise<SendResult>;
  /** Called when the person taps Block in the Report sent alert. Already confirmed by this flow. */
  block(): Promise<void> | void;
}

const BLOCK_COPY = (name: string) => `${name} can't find you, add you or challenge you, and leaves your league. Challenges you share keep going.`;

/** Asks before blocking. Resolves true after the person confirms and `block` has run. */
export async function confirmBlock(ui: PersonUi, name: string, block: () => Promise<void> | void): Promise<boolean> {
  const tapped = await ui.alert(`Block ${name}?`, BLOCK_COPY(name), [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Block', style: 'destructive' },
  ]);
  if (tapped !== 1) return false;
  await block();
  return true;
}

/**
 * Report flow: pick a reason (one tap sends it), then a confirmation that offers Block.
 * A failed send saves nothing and offers Try again. The daily limit gets its own alert.
 */
export async function runReport(ui: PersonUi, plan: ReportPlan): Promise<'sent' | 'cancelled' | 'failed'> {
  const picked = await ui.sheet({
    title: `Report ${plan.name}`,
    message: 'Why are you reporting this person?',
    options: plan.reasons.map((r) => ({ label: r.label })),
    cancelLabel: 'Cancel',
  });
  const reason = picked == null ? undefined : plan.reasons[picked];
  if (!reason) return 'cancelled';

  for (;;) {
    const r = await plan.send(reason.key);
    if (r.ok) break;
    if (isReportLimit(r.message)) {
      await ui.alert(
        'Report limit reached',
        "You've sent a lot of reports today. Try again tomorrow, or contact support.",
        [{ text: 'OK', style: 'cancel' }],
      );
      return 'failed';
    }
    const tapped = await ui.alert("Couldn't send the report", 'Check your connection and try again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Try again' },
    ]);
    if (tapped !== 1) return 'failed';
  }

  const hours = plan.reviewHours;
  const tapped = await ui.alert(
    'Report sent',
    `Thanks. We review every report within ${hours} hours. ${plan.name} won't be told it was you.`,
    [{ text: `Block ${plan.name}` }, { text: 'Done', style: 'cancel' }],
  );
  if (tapped === 0) await confirmBlock(ui, plan.name, plan.block);
  return 'sent';
}

/**
 * Opens the person menu. `handlers` supplies the entry point's own actions (add, ignore, remove);
 * report and block come from the plan.
 */
export async function openPersonMenu(
  ui: PersonUi,
  entry: PersonEntry,
  person: { username?: string | null; displayName?: string | null },
  plan: ReportPlan,
  handlers: Partial<Record<'add' | 'ignore' | 'remove', () => void | Promise<void>>>,
): Promise<void> {
  const items = personMenuItems(entry, plan.name).filter((i) => i.action === 'report' || i.action === 'block' || handlers[i.action as 'add']);
  const picked = await ui.sheet({
    title: personMenuTitle(person),
    options: items.map((i) => ({ label: i.label, destructive: i.destructive })),
    cancelLabel: 'Close',
  });
  const item = picked == null ? undefined : items[picked];
  if (!item) return;
  if (item.action === 'report') await runReport(ui, plan);
  else if (item.action === 'block') await confirmBlock(ui, plan.name, plan.block);
  else await handlers[item.action]?.();
}
