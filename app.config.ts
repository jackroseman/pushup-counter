import { ConfigContext, ExpoConfig } from 'expo/config';

import site from './src/config/site.json';

/**
 * App variants, picked with the APP_VARIANT env var. It is set in each EAS environment
 * (development / production), which builds, fingerprints and `eas update --environment`
 * all read, so they agree:
 *   development -> "Pushup Dev", com.jackroseman.pushupcounter.dev (dev client, installs side by side)
 *   anything else (production / unset) -> the app.json values, unchanged
 *
 * Runtime version (which builds an OTA update may reach):
 *   production  -> appVersion (app.json `version`). A native change needs a version bump;
 *                  scripts/eas-ship.sh refuses to publish an OTA whose fingerprint no store
 *                  build of that version has.
 *   development -> fingerprint. Dev builds are rebuilt for native changes without a version
 *                  bump, so the runtime follows the native fingerprint and an old dev build
 *                  never receives an update it cannot run.
 *
 * Universal links: both variants claim https://<host>/i/* (friend invite links) on the
 * current site host (from src/config/site.json, or EXPO_PUBLIC_SITE_URL at build time)
 * and on previous public hosts in LEGACY_ASSOCIATED_HOSTS. The web/
 * apple-app-site-association lists both app ids and must be served on every claimed
 * host without a redirect. Adding a host needs a new native build; an OTA alone cannot
 * update Associated Domains. The Associated Domains capability must be enabled on both
 * App IDs in the Apple Developer portal (EAS can't sync capabilities in a
 * non-interactive build); build-dev.yml refreshes the ad hoc profile so it picks it up.
 */

const SITE_URL_RE = /^https:\/\/[^\s/]+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function publicSiteUrl(): string {
  const raw = (process.env.EXPO_PUBLIC_SITE_URL ?? site.siteUrl).trim().replace(/\/+$/, '');
  return SITE_URL_RE.test(raw) ? raw : site.siteUrl;
}

function publicContactEmail(): string {
  const raw = (process.env.EXPO_PUBLIC_CONTACT_EMAIL ?? site.contactEmail).trim();
  return EMAIL_RE.test(raw) ? raw : site.contactEmail;
}

/** Previous public hosts the app still claims, so existing invite links keep working. */
const LEGACY_ASSOCIATED_HOSTS = ['reproyale.vercel.app'];

function associatedDomainsFor(siteUrl: string): string[] {
  const hosts = [new URL(siteUrl).host, ...LEGACY_ASSOCIATED_HOSTS];
  return [...new Set(hosts)].map((host) => `applinks:${host}`);
}

const IS_DEV = process.env.APP_VARIANT === 'development';

export default ({ config }: ConfigContext): ExpoConfig => {
  const siteUrl = publicSiteUrl();
  const contactEmail = publicContactEmail();
  const base: ExpoConfig = {
    ...(config as ExpoConfig),
    ios: { ...config.ios, associatedDomains: associatedDomainsFor(siteUrl) },
    extra: { ...config.extra, siteUrl, contactEmail },
  };
  if (!IS_DEV) return base;
  return {
    ...base,
    name: 'Pushup Dev',
    runtimeVersion: { policy: 'fingerprint' },
    ios: { ...base.ios, bundleIdentifier: 'com.jackroseman.pushupcounter.dev' },
    android: { ...base.android, package: 'com.jackroseman.pushupcounter.dev' },
  };
};
