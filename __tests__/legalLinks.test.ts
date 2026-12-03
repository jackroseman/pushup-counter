import site from '../src/config/site.json';
import { INVITE_WEB_ORIGIN, PRIVACY_POLICY_URL, SUPPORT_EMAIL, SUPPORT_URL } from '../src/invites/links';

describe('legal page links', () => {
  it('points at the public site, not a local path', () => {
    expect(INVITE_WEB_ORIGIN).toBe(site.siteUrl);
    expect(PRIVACY_POLICY_URL).toBe(`${site.siteUrl}/privacy`);
    expect(SUPPORT_URL).toBe(`${site.siteUrl}/support`);
    expect(SUPPORT_EMAIL).toBe(site.contactEmail);
  });
});
