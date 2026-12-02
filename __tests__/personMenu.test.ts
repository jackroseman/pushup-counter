import { DEFAULT_APP_SETTINGS } from '../src/backend/appSettings';
import { friendlyError, isReportLimit } from '../src/battles/model';
import {
  confirmBlock,
  openPersonMenu,
  personMenuItems,
  personMenuTitle,
  reportContext,
  runReport,
  type PersonEntry,
  type PersonUi,
  type ReportPlan,
  type SendResult,
} from '../src/battles/personMenu';

type Call = { kind: 'sheet' | 'alert'; title: string; message?: string; labels: string[] };

/** A fake native UI that answers each prompt from a queue and records what was shown. */
function fakeUi(answers: Array<number | null>) {
  const calls: Call[] = [];
  const ui: PersonUi = {
    async sheet(o) {
      calls.push({ kind: 'sheet', title: o.title, message: o.message, labels: [...o.options.map((x) => x.label), o.cancelLabel] });
      return answers.shift() ?? null;
    },
    async alert(title, message, buttons) {
      calls.push({ kind: 'alert', title, message, labels: buttons.map((b) => b.text) });
      return answers.shift() ?? 0;
    },
  };
  return { ui, calls };
}

function plan(results: SendResult[] = [{ ok: true }]) {
  const sent: string[] = [];
  const blocked: string[] = [];
  const p: ReportPlan = {
    name: 'Brett',
    reasons: DEFAULT_APP_SETTINGS.report.reasons,
    reviewHours: 24,
    async send(key) {
      sent.push(key);
      return results.shift() ?? { ok: true };
    },
    block() {
      blocked.push('blocked');
    },
  };
  return { p, sent, blocked };
}

describe('person menu items', () => {
  const labels = (entry: PersonEntry) => personMenuItems(entry, 'Brett').map((i) => i.label);

  it('has the right items in the right order for each entry point', () => {
    expect(labels('profile')).toEqual(['Report Brett…', 'Block Brett', 'Remove friend']);
    expect(labels('request')).toEqual(['Add friend', 'Ignore', 'Report Brett…', 'Block Brett']);
    expect(labels('search')).toEqual(['Add friend', 'Report Brett…', 'Block Brett']);
    expect(labels('challenge')).toEqual(['Report Brett…', 'Block Brett']);
    expect(labels('invite_link')).toEqual(['Report Brett…', 'Block Brett']);
  });

  it('marks Block and Remove friend as destructive and nothing else', () => {
    const red = (entry: PersonEntry) => personMenuItems(entry, 'Brett').filter((i) => i.destructive).map((i) => i.action);
    expect(red('profile')).toEqual(['block', 'remove']);
    expect(red('request')).toEqual(['block']);
  });

  it('reports the entry point as the context the database stores', () => {
    expect(reportContext('invite_link')).toBe('invite_link');
    expect(reportContext('profile')).toBe('profile');
  });

  it('titles the menu with the name and username', () => {
    expect(personMenuTitle({ username: 'brett', displayName: 'Brett' })).toBe('Brett (@brett)');
    expect(personMenuTitle({ username: 'brett', displayName: null })).toBe('@brett');
    expect(personMenuTitle({ username: 'brett', displayName: '  ' })).toBe('@brett');
  });
});

describe('openPersonMenu', () => {
  it('shows only the actions the entry point can do', async () => {
    const { ui, calls } = fakeUi([null]);
    await openPersonMenu(ui, 'search', { username: 'brett', displayName: 'Brett' }, plan().p, { add: () => {} });
    expect(calls[0]).toMatchObject({ title: 'Brett (@brett)', labels: ['Add friend', 'Report Brett…', 'Block Brett', 'Close'] });
    const second = fakeUi([null]);
    await openPersonMenu(second.ui, 'search', { username: 'brett', displayName: 'Brett' }, plan().p, {});
    expect(second.calls[0].labels).toEqual(['Report Brett…', 'Block Brett', 'Close']);
  });

  it("runs the entry point's own action", async () => {
    const added: string[] = [];
    const { ui } = fakeUi([0]);
    await openPersonMenu(ui, 'request', { username: 'brett' }, plan().p, { add: () => void added.push('add'), ignore: () => void added.push('ignore') });
    expect(added).toEqual(['add']);
  });

  it('does nothing when the menu is closed', async () => {
    const { ui, calls } = fakeUi([null]);
    const { p, sent, blocked } = plan();
    await openPersonMenu(ui, 'profile', { username: 'brett' }, p, { remove: () => {} });
    expect(calls).toHaveLength(1);
    expect(sent).toEqual([]);
    expect(blocked).toEqual([]);
  });

  it('Report opens the reason sheet and sends the chosen reason key', async () => {
    const { ui, calls } = fakeUi([0, 1, 1]);
    const { p, sent } = plan();
    await openPersonMenu(ui, 'profile', { username: 'brett', displayName: 'Brett' }, p, { remove: () => {} });
    expect(calls[1]).toMatchObject({
      kind: 'sheet',
      title: 'Report Brett',
      message: 'Why are you reporting this person?',
      labels: ['Offensive or inappropriate name', 'Harassment or bullying', 'Spam or a fake account', 'Something else', 'Cancel'],
    });
    expect(sent).toEqual(['harassment']);
  });

  it('Block asks first and blocks only after Block is tapped', async () => {
    const cancelled = fakeUi([1, 0]);
    const a = plan();
    await openPersonMenu(cancelled.ui, 'search', { username: 'brett', displayName: 'Brett' }, a.p, {});
    expect(cancelled.calls[1]).toMatchObject({
      kind: 'alert',
      title: 'Block Brett?',
      message: "Brett can't find you, add you or challenge you, and leaves your league. Challenges you share keep going.",
      labels: ['Cancel', 'Block'],
    });
    expect(a.blocked).toEqual([]);

    const confirmed = fakeUi([1, 1]);
    const b = plan();
    await openPersonMenu(confirmed.ui, 'search', { username: 'brett', displayName: 'Brett' }, b.p, {});
    expect(b.blocked).toEqual(['blocked']);
  });
});

describe('runReport', () => {
  it('is cancelled from the reason sheet without sending', async () => {
    const { ui, calls } = fakeUi([null]);
    const { p, sent } = plan();
    expect(await runReport(ui, p)).toBe('cancelled');
    expect(sent).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it('sends on one tap and confirms with the review promise and a Block offer', async () => {
    const { ui, calls } = fakeUi([3, 1]);
    const { p, sent, blocked } = plan();
    expect(await runReport(ui, p)).toBe('sent');
    expect(sent).toEqual(['other']);
    expect(calls[1]).toMatchObject({
      kind: 'alert',
      title: 'Report sent',
      message: "Thanks. We review every report within 24 hours. Brett won't be told it was you.",
      labels: ['Block Brett', 'Done'],
    });
    expect(blocked).toEqual([]);
  });

  it('uses the review hours it is given', async () => {
    const { ui, calls } = fakeUi([0, 1]);
    const { p } = plan();
    await runReport(ui, { ...p, reviewHours: 48 });
    expect(calls[1].message).toContain('within 48 hours');
  });

  it('Block after a report asks for confirmation before blocking', async () => {
    const declined = fakeUi([0, 0, 0]);
    const a = plan();
    await runReport(declined.ui, a.p);
    expect(declined.calls[2]).toMatchObject({ title: 'Block Brett?', labels: ['Cancel', 'Block'] });
    expect(a.blocked).toEqual([]);

    const confirmed = fakeUi([0, 0, 1]);
    const b = plan();
    await runReport(confirmed.ui, b.p);
    expect(b.blocked).toEqual(['blocked']);
  });

  it('a failed send shows Try again, never Report sent, and retries the same reason', async () => {
    const { ui, calls } = fakeUi([2, 1, 1]);
    const { p, sent } = plan([{ ok: false, message: 'network' }, { ok: true }]);
    expect(await runReport(ui, p)).toBe('sent');
    expect(sent).toEqual(['spam', 'spam']);
    expect(calls[1]).toMatchObject({ title: "Couldn't send the report", message: 'Check your connection and try again.', labels: ['Cancel', 'Try again'] });
    expect(calls.map((c) => c.title)).toEqual(['Report Brett', "Couldn't send the report", 'Report sent']);
  });

  it('Cancel on the error alert stops without a Report sent alert', async () => {
    const { ui, calls } = fakeUi([0, 0]);
    const { p, sent } = plan([{ ok: false, message: 'network' }]);
    expect(await runReport(ui, p)).toBe('failed');
    expect(sent).toEqual(['offensive_name']);
    expect(calls.map((c) => c.title)).toEqual(['Report Brett', "Couldn't send the report"]);
  });

  it('the daily limit shows its own alert with a single OK button and no retry', async () => {
    const { ui, calls } = fakeUi([0, 0]);
    const { p, sent } = plan([{ ok: false, message: 'too many reports today' }]);
    expect(await runReport(ui, p)).toBe('failed');
    expect(sent).toHaveLength(1);
    expect(calls[1]).toMatchObject({
      kind: 'alert',
      message: "You've sent a lot of reports today. Try again tomorrow, or contact support.",
      labels: ['OK'],
    });
    expect(calls).toHaveLength(2);
  });
});

describe('confirmBlock', () => {
  it('returns whether the person confirmed', async () => {
    const calls: string[] = [];
    expect(await confirmBlock(fakeUi([1]).ui, 'Brett', () => void calls.push('block'))).toBe(true);
    expect(await confirmBlock(fakeUi([0]).ui, 'Brett', () => void calls.push('block'))).toBe(false);
    expect(calls).toEqual(['block']);
  });
});

describe('report errors', () => {
  it('recognizes the limit and words it for people', () => {
    expect(isReportLimit('too many reports today')).toBe(true);
    expect(isReportLimit('network')).toBe(false);
    expect(friendlyError('too many reports today')).toBe("You've sent a lot of reports today. Try again tomorrow, or contact support.");
  });
});
