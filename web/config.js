// Everything the invite page links to, in one place. Change a default here, not in the HTML.
// SITE_URL and CONTACT_EMAIL override the defaults at build and render time (set them on the
// Vercel project when the public host or contact address changes).
const DEFAULT_ORIGIN = 'https://reproyale.vercel.app';
const DEFAULT_CONTACT_EMAIL = 'jackroseman33@yahoo.com';

function trimSlash(url) {
  return url.replace(/\/+$/, '');
}

function resolveOrigin() {
  const raw = trimSlash((process.env.SITE_URL || DEFAULT_ORIGIN).trim());
  return /^https:\/\/[^\s/]+$/.test(raw) ? raw : DEFAULT_ORIGIN;
}

function resolveContactEmail() {
  const raw = (process.env.CONTACT_EMAIL || DEFAULT_CONTACT_EMAIL).trim();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(raw) ? raw : DEFAULT_CONTACT_EMAIL;
}

module.exports = {
  /** Committed default; CI checks this against src/config/site.json. */
  DEFAULT_ORIGIN,
  DEFAULT_CONTACT_EMAIL,
  /** Resolved origin (SITE_URL or the default). Used for absolute og:image URLs. */
  ORIGIN: resolveOrigin(),
  /** Public contact for the privacy policy and support pages (also the App Store support email). */
  CONTACT_EMAIL: resolveContactEmail(),
  PRIVACY_PATH: '/privacy',
  SUPPORT_PATH: '/support',
  /** Public TestFlight link (group "Family & Friends"). It serves the newest build that passed beta review. */
  TESTFLIGHT_JOIN_URL: 'https://testflight.apple.com/join/BgusSC4Z',
  /** Apple's TestFlight app on the App Store. */
  TESTFLIGHT_APP_URL: 'https://apps.apple.com/app/testflight/id899247664',
  /** Set to the App Store listing once it is live; the page then shows the App Store variant. */
  APP_STORE_URL: null,
  /** The app's URL scheme: "Open Rep Royale" opens pushupcounter://i/<code>. */
  APP_SCHEME: 'pushupcounter',
  /** Apple team and bundle ids for apple-app-site-association (production and the dev client). */
  APPLE_TEAM_ID: 'S8KKL73JCN',
  BUNDLE_IDS: ['com.jackroseman.pushupcounter', 'com.jackroseman.pushupcounter.dev'],
  /** 8 characters, no 0/o/1/i/l (matches the database). */
  CODE: /^[abcdefghjkmnpqrstuvwxyz23456789]{8}$/,
};
