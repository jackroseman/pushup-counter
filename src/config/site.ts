/**
 * Public site origin and contact email for the app.
 *
 * Defaults live in site.json (kept in sync with web/config.js by CI). Override at
 * build or OTA time with EXPO_PUBLIC_SITE_URL and EXPO_PUBLIC_CONTACT_EMAIL; app.config.ts
 * copies the same values into expo extra and into ios.associatedDomains.
 *
 * An OTA can change the links the app writes (invite URLs, Privacy Policy, Support).
 * Opening a new host as a universal link still needs a native build that lists it in
 * associatedDomains (current host plus previous hosts in LEGACY_ASSOCIATED_HOSTS),
 * and an apple-app-site-association file served on that host without a redirect.
 *
 * The in-app Contact support address comes from app_settings.report_settings.support_email,
 * loaded at runtime. It is not bundled here, so it can change without a release.
 */
import Constants from 'expo-constants';

import defaults from './site.json';

const SITE_URL_RE = /^https:\/\/[^\s/]+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function trimSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function extraString(key: string): string | undefined {
  const extra = Constants.expoConfig?.extra;
  if (!isRecord(extra)) return undefined;
  const value = extra[key];
  return typeof value === 'string' ? value.trim() : undefined;
}

function resolveSiteUrl(): string {
  for (const raw of [process.env.EXPO_PUBLIC_SITE_URL, extraString('siteUrl'), defaults.siteUrl]) {
    const value = typeof raw === 'string' ? trimSlash(raw.trim()) : '';
    if (SITE_URL_RE.test(value)) return value;
  }
  return defaults.siteUrl;
}

function resolveContactEmail(): string {
  for (const raw of [process.env.EXPO_PUBLIC_CONTACT_EMAIL, extraString('contactEmail'), defaults.contactEmail]) {
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (EMAIL_RE.test(value)) return value;
  }
  return defaults.contactEmail;
}

export const SITE_URL = resolveSiteUrl();
export const SITE_HOST = new URL(SITE_URL).host;
export const CONTACT_EMAIL = resolveContactEmail();

/** Where the update alert sends a TestFlight, review or development install. Same link as the website. */
export const TESTFLIGHT_JOIN_URL: string = defaults.testflightJoinUrl;

/** Where the update alert sends an App Store install. The listing exists; the page 404s until the app is live. */
export const APP_STORE_URL: string | null = defaults.appStoreUrl;
