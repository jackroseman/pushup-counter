// Settings › Contact support: opens Mail with the support address. If the phone has no mail account,
// copies the address instead. The address comes from the server settings (report_settings), so it
// can change without a release and is not bundled in the app.

export const SUPPORT_SUBJECT = 'Rep Royale support';

export const supportMailUrl = (email: string) => `mailto:${email}?subject=${encodeURIComponent(SUPPORT_SUBJECT)}`;

export interface ContactSupportDeps {
  email: string | null;
  openUrl(url: string): Promise<unknown>;
  copy(text: string): Promise<boolean>;
  alert(title: string, message: string): void;
}

export async function contactSupport({ email, openUrl, copy, alert }: ContactSupportDeps): Promise<void> {
  if (!email) {
    alert('Contact support', "Couldn't load the support address. Check your connection and try again.");
    return;
  }
  try {
    await openUrl(supportMailUrl(email));
    return;
  } catch {
    // No mail account on this phone.
  }
  if (await copy(email)) alert('Address copied', `${email} is on your clipboard.`);
  else alert('Contact support', `Email us at ${email}.`);
}
