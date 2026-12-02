import { INVITE_WEB_ORIGIN, PRIVACY_POLICY_URL, SUPPORT_EMAIL, SUPPORT_URL } from '../src/invites/links';

describe('legal page links', () => {
  it('points at the public site, not a local path', () => {
    expect(INVITE_WEB_ORIGIN).toBe('https://reproyale.vercel.app');
    expect(PRIVACY_POLICY_URL).toBe('https://reproyale.vercel.app/privacy');
    expect(SUPPORT_URL).toBe('https://reproyale.vercel.app/support');
    expect(SUPPORT_EMAIL).toBe('jackroseman33@yahoo.com');
  });
});
