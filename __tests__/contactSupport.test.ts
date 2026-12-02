import { contactSupport, supportMailUrl, SUPPORT_SUBJECT } from '../src/support/contact';

function setup(opts: { email?: string | null; open?: 'ok' | 'fail'; copy?: boolean }) {
  const log: string[] = [];
  const alerts: Array<[string, string]> = [];
  return {
    log,
    alerts,
    run: () =>
      contactSupport({
        email: opts.email === undefined ? 'help@example.com' : opts.email,
        async openUrl(url) {
          log.push(`open ${url}`);
          if (opts.open === 'fail') throw new Error('no mail account');
        },
        async copy(text) {
          log.push(`copy ${text}`);
          return opts.copy ?? true;
        },
        alert: (title, message) => void alerts.push([title, message]),
      }),
  };
}

describe('contactSupport', () => {
  it('opens Mail with the address and the subject', async () => {
    const s = setup({});
    await s.run();
    expect(s.log).toEqual([`open mailto:help@example.com?subject=${encodeURIComponent(SUPPORT_SUBJECT)}`]);
    expect(supportMailUrl('help@example.com')).toBe('mailto:help@example.com?subject=Rep%20Royale%20support');
    expect(s.alerts).toEqual([]);
  });

  it('copies the address and says so when Mail is not set up', async () => {
    const s = setup({ open: 'fail' });
    await s.run();
    expect(s.log[1]).toBe('copy help@example.com');
    expect(s.alerts).toEqual([['Address copied', 'help@example.com is on your clipboard.']]);
  });

  it('shows the address when it cannot be copied either', async () => {
    const s = setup({ open: 'fail', copy: false });
    await s.run();
    expect(s.alerts).toEqual([['Contact support', 'Email us at help@example.com.']]);
  });

  it('asks to try again when the address has not loaded', async () => {
    const s = setup({ email: null });
    await s.run();
    expect(s.log).toEqual([]);
    expect(s.alerts[0][0]).toBe('Contact support');
  });
});
