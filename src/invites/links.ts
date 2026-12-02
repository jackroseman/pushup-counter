/**
 * Personal friend invite links: https://<webHost>/i/<code>.
 * The host lives in inviteLinks.json so app.config.ts (Associated Domains) reads the same value.
 */
import inviteLinks from './inviteLinks.json';

export const INVITE_WEB_HOST: string = inviteLinks.webHost;
export const INVITE_WEB_ORIGIN = `https://${INVITE_WEB_HOST}`;

/** 8 characters, lower case, no 0/o/1/i/l (matches the database check). */
export const INVITE_CODE = /^[abcdefghjkmnpqrstuvwxyz23456789]{8}$/;

export function normalizeInviteCode(raw: string | null | undefined): string | null {
  const code = (raw ?? '').trim().toLowerCase();
  return INVITE_CODE.test(code) ? code : null;
}

export const inviteUrl = (code: string) => `${INVITE_WEB_ORIGIN}/i/${code}`;

export const inviteLinkLabel = (code: string) => `${INVITE_WEB_HOST}/i/${code}`;

export const INVITE_SHARE_TITLE = 'Join me on Rep Royale';

export const PRIVACY_POLICY_URL = `${INVITE_WEB_ORIGIN}/privacy`;
export const SUPPORT_URL = `${INVITE_WEB_ORIGIN}/support`;
export const SUPPORT_EMAIL = 'jackroseman33@yahoo.com';
