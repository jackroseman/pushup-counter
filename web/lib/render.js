// The invite page's HTML. Pure (no network): api/invite.js fetches who the invite is from and
// calls renderInvitePage; scripts/render.js uses the same function for previews and checks.
const QRCode = require('qrcode');
const config = require('../config');

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const name = (inviter) => (inviter ? inviter.displayName || inviter.username : null);

/** iPhone (and iPad, which runs iPhone apps); everything else gets the "on iPhone" page. */
function isIOS(userAgent = '') {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && /Mobile\//.test(userAgent));
}

const ICON = (size) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 120 120" role="img" aria-label="Rep Royale"><rect width="120" height="120" rx="27" fill="#000"/><rect x=".75" y=".75" width="118.5" height="118.5" rx="26.5" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="1.5"/><path d="M33 42l13 8 14-15 14 15 13-8" stroke="#fff" stroke-width="3.2" fill="none" stroke-linejoin="round" stroke-linecap="round"/><text x="60" y="86" text-anchor="middle" font-family="-apple-system,Inter,system-ui,sans-serif" font-weight="800" font-size="36" letter-spacing="-1.5" fill="#fff">RR</text></svg>`;
const COPY = `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="3" stroke="#fff" stroke-width="2.2" fill="none"/><path d="M16 5.5A2.5 2.5 0 0 0 13.5 3H6a3 3 0 0 0-3 3v7.5A2.5 2.5 0 0 0 5.5 16" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>`;
const APPLE = `<svg width="17" height="20" viewBox="0 0 17 21" aria-hidden="true"><path d="M14.1 11.1c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2.1-.9-3.4-.9C3.5 5.3 1.9 6.3 1 7.9c-1.9 3.2-.5 8 1.3 10.6.9 1.3 1.9 2.7 3.3 2.6 1.3-.1 1.8-.8 3.4-.8s2 .8 3.4.8c1.4 0 2.3-1.3 3.2-2.6 1-1.5 1.4-2.9 1.4-3-.1 0-2.9-1.1-2.9-4.4zM11.5 3.3c.7-.9 1.2-2 1.1-3.3-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.2 1.1.1 2.3-.6 3-1.5z" fill="#000"/></svg>`;

const avatar = (n, size) =>
  `<div class="av" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px" aria-hidden="true">${esc(n.trim().charAt(0).toUpperCase() || '?')}</div>`;

const CSS = `*{box-sizing:border-box;margin:0;padding:0}
html{background:#000;color:#fff;-webkit-text-size-adjust:100%}
body{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text",Inter,system-ui,sans-serif;font-size:17px;line-height:22px;min-height:100vh}
main{max-width:430px;margin:0 auto;padding:0 24px 40px}
.hero{display:flex;justify-content:center;margin-top:66px}
.pair{position:relative;width:166px;height:84px}.pair .ic{position:absolute;left:0;top:0}.pair .who{position:absolute;right:0;top:0;border:4px solid #000;border-radius:50%}
.solo{display:flex;justify-content:center;margin-top:120px}
.av{border-radius:50%;background:#2C2C2E;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:600}
h1{font-size:28px;line-height:34px;font-weight:700;letter-spacing:-0.025em;text-align:center;margin-top:18px}
.lead{font-size:16px;line-height:22px;color:rgba(235,235,245,.6);text-align:center;margin-top:6px}
.steps{list-style:none;margin-top:20px;background:#111113;border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:4px 0}
.step{display:flex;gap:14px;align-items:flex-start;padding:12px 16px}.step+.step{border-top:1px solid rgba(255,255,255,.1)}
.sn{width:26px;height:26px;border-radius:13px;background:#2C2C2E;display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:700;flex:none;margin-top:1px}
.st{flex:1;min-width:0}.st b{display:block;font-size:16px;line-height:21px;font-weight:600}.st span{display:block;font-size:13px;line-height:18px;color:rgba(235,235,245,.6);margin-top:2px}
.sb{display:inline-flex;align-items:center;justify-content:center;height:34px;padding:0 16px;border-radius:999px;font-size:15px;font-weight:600;margin-top:10px;text-decoration:none;color:#fff;background:#2C2C2E}
.sb.primary{background:#fff;color:#000}
.btn{display:flex;align-items:center;justify-content:center;gap:8px;height:56px;border-radius:999px;font-size:17px;font-weight:600;text-decoration:none;width:100%;margin-top:16px;border:0}
.btn.primary{background:#fff;color:#000}.btn.gray{background:#1C1C1E;color:#fff}
.card{display:flex;align-items:center;gap:12px;margin-top:10px;padding:10px 16px;background:#111113;border:1px solid rgba(255,255,255,.1);border-radius:16px}
.card .grow{flex:1;min-width:0}.card small{display:block;font-size:13px;line-height:18px;color:rgba(235,235,245,.6)}.card strong{font-size:17px;font-weight:600}
.card button{background:none;border:0;padding:8px;margin:-8px;cursor:pointer;display:flex}
.note{font-size:12px;line-height:16px;color:rgba(235,235,245,.6);text-align:center;margin-top:12px}
.qr{margin:28px auto 0;width:200px;height:200px;border-radius:24px;background:#fff;display:flex;align-items:center;justify-content:center}.qr svg{width:164px;height:164px}
.handle{font-size:17px;font-weight:600;text-align:center;margin-top:18px}
.copied{color:#30D158;font-size:13px;font-weight:600}
.links{display:flex;justify-content:center;gap:10px;align-items:center;margin-top:36px;font-size:13px;line-height:18px}
.links a{color:rgba(235,235,245,.6);text-decoration:none}
.links a:hover{color:#fff}
main.legal{max-width:680px;padding-top:40px;padding-bottom:64px}
.brand{display:inline-flex;align-items:center;gap:10px;text-decoration:none;color:#fff;font-weight:600;font-size:15px;line-height:20px}
.brand svg{display:block;flex:none}
.legal h1{text-align:left;margin-top:28px}
.legal .lede{text-align:left;margin-top:10px;font-size:17px;line-height:24px;color:rgba(235,235,245,.86)}
.legal .updated{font-size:13px;line-height:18px;color:rgba(235,235,245,.6);margin-top:8px}
.legal h2{font-size:22px;line-height:28px;font-weight:700;letter-spacing:-0.02em;margin-top:32px}
.legal h3{font-size:17px;line-height:22px;font-weight:600;margin-top:22px}
.legal p{margin-top:10px;font-size:17px;line-height:24px;color:rgba(235,235,245,.86)}
.legal ul{margin:10px 0 0 22px;padding:0}
.legal li{margin-top:8px;font-size:17px;line-height:24px;color:rgba(235,235,245,.86)}
.legal a{color:#fff}
.legal .links{justify-content:flex-start;margin-top:48px}`;

function page({ title, description, url, body, noindex = true, origin = config.ORIGIN, mainClass = '' }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#000000">
${noindex ? '<meta name="robots" content="noindex">\n' : ''}<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Rep Royale">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${url ? `<meta property="og:url" content="${esc(url)}">\n` : ''}<meta property="og:image" content="${esc(origin)}/icon-512.png">
<meta property="og:image:width" content="512">
<meta property="og:image:height" content="512">
<meta name="twitter:card" content="summary">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="icon" href="/icon-512.png">
<style>${CSS}</style>
</head>
<body><main${mainClass ? ` class="${esc(mainClass)}"` : ''}>${body}</main></body>
</html>
`;
}

const copyScript = `<script>
document.addEventListener('click',function(e){var b=e.target.closest('[data-copy]');if(!b)return;
navigator.clipboard&&navigator.clipboard.writeText(b.getAttribute('data-copy')).then(function(){var l=document.getElementById('copy-label');if(l){l.textContent='Copied';l.className='copied';}});});
</script>`;

const fallbackCard = (inviter) =>
  inviter
    ? `<div class="card"><div class="grow"><small>Or search for ${esc(name(inviter))} in the app</small><strong>@${esc(inviter.username)}</strong> <span id="copy-label"></span></div><button type="button" data-copy="${esc(inviter.username)}" aria-label="Copy username">${COPY}</button></div>`
    : '';

/**
 * @param {{ code: string, origin: string, userAgent?: string, preview: { status: 'ok'|'invalid'|'unknown', inviter: {username:string, displayName:string|null}|null } }} p
 * @returns {Promise<{ status: number, html: string }>}
 */
async function renderInvitePage({ code, origin, userAgent = '', preview, cfg = config }) {
  const url = `${origin}/i/${code}`;
  const inviter = preview.status === 'ok' ? preview.inviter : null;
  const who = name(inviter);

  if (preview.status === 'invalid') {
    const body = `<div class="solo">${ICON(84)}</div>
<h1 style="margin-top:24px">This invite link<br>doesn't work</h1>
<p class="lead" style="margin-top:10px">Ask your friend for a new link. You can still get Rep Royale and find them by username.</p>
${installSteps(cfg, null)}`;
    return { status: 404, html: page({ title: 'Rep Royale', description: 'Push-ups every day. Your phone counts every rep.', body, origin }) };
  }

  const title = who ? `${who} invited you to Rep Royale` : "You're invited to Rep Royale";
  const description = 'Push-ups every day. Your phone counts every rep.';
  const hero = who
    ? `<div class="hero"><div class="pair"><div class="ic">${ICON(84)}</div><div class="who">${avatar(who, 76)}</div></div></div>`
    : `<div class="hero">${ICON(84)}</div>`;
  const heading = who ? `${esc(who)} invited you<br>to Rep Royale` : `You're invited<br>to Rep Royale`;

  if (!isIOS(userAgent)) {
    const qr = await QRCode.toString(url, { type: 'svg', margin: 0, color: { dark: '#000000', light: '#ffffff' } });
    const body = `${hero}
<h1 style="margin-top:22px">Rep Royale is on iPhone</h1>
<p class="lead" style="margin-top:10px">${who ? `${esc(who)} invited you. ` : ''}Open this link on an iPhone to join, or scan the code.</p>
<div class="qr" role="img" aria-label="QR code of this invite link">${qr}</div>
${inviter ? `<p class="handle">@${esc(inviter.username)}</p>` : ''}`;
    return { status: 200, html: page({ title, description, url, body, origin }) };
  }

  const body = `${hero}
<h1>${heading}</h1>
<p class="lead">${description}</p>
${installSteps(cfg, who, code)}
${fallbackCard(inviter)}
<p class="note">Needs an iPhone with Face ID and iOS 26 or later.</p>
${inviter ? copyScript : ''}`;
  return { status: 200, html: page({ title, description, url, body, origin }) };
}

/** The numbered steps. TestFlight while the app is in beta; the App Store once APP_STORE_URL is set. */
function installSteps(cfg, who, code) {
  const open = code ? `${cfg.APP_SCHEME}://i/${code}` : null;
  const add = who ? `to add ${esc(who)}` : 'to add your friend';
  if (cfg.APP_STORE_URL) {
    return `<ol class="steps">
<li class="step"><div class="sn">1</div><div class="st"><b>Get Rep Royale</b><span>Free on the App Store.</span><a class="sb primary" href="${esc(cfg.APP_STORE_URL)}">${APPLE}&nbsp;App Store</a></div></li>
${open ? `<li class="step"><div class="sn">2</div><div class="st"><b>Open this invite link again</b><span>Tap it again in Messages, or tap Open Rep Royale, ${add}.</span></div></li>` : ''}
</ol>${open ? `\n<a class="btn gray" href="${esc(open)}">Open Rep Royale</a>` : ''}`;
  }
  return `<ol class="steps">
<li class="step"><div class="sn">1</div><div class="st"><b>Get TestFlight</b><span>Apple's free app for trying apps before they're in the App Store.</span><a class="sb" href="${esc(cfg.TESTFLIGHT_APP_URL)}">Get TestFlight</a></div></li>
<li class="step"><div class="sn">2</div><div class="st"><b>Join the beta</b><span>Then tap Accept and Install in TestFlight.</span><a class="sb primary" href="${esc(cfg.TESTFLIGHT_JOIN_URL)}">Join the beta</a></div></li>
${open ? `<li class="step"><div class="sn">3</div><div class="st"><b>Open this invite link again</b><span>Tap it again in Messages, or tap Open Rep Royale, ${add}.</span></div></li>` : ''}
</ol>${open ? `\n<a class="btn gray" href="${esc(open)}">Open Rep Royale</a>` : ''}`;
}

function siteLinks(cfg = config) {
  return `<nav class="links"><a href="${esc(cfg.PRIVACY_PATH)}">Privacy Policy</a><span aria-hidden="true">·</span><a href="${esc(cfg.SUPPORT_PATH)}">Support</a></nav>`;
}

function renderHome() {
  const body = `<div class="solo">${ICON(96)}</div>
<h1 style="margin-top:24px">Rep Royale</h1>
<p class="lead">Push-ups every day. Your phone counts every rep.</p>
${installSteps(config, null)}
${siteLinks()}`;
  return page({ title: 'Rep Royale', description: 'Push-ups every day. Your phone counts every rep.', body, noindex: false });
}


function mailTo(cfg = config) {
  return `mailto:${esc(cfg.CONTACT_EMAIL)}`;
}

function legalPage({ title, description, path, inner, cfg = config }) {
  const body = `<a class="brand" href="/">${ICON(32)}Rep Royale</a>
<h1>${esc(title)}</h1>
<p class="updated">Last updated December 3, 2026</p>
${inner}
${siteLinks(cfg)}`;
  return page({
    title: `${title} · Rep Royale`,
    description,
    url: `${cfg.ORIGIN}${path}`,
    body,
    noindex: false,
    origin: cfg.ORIGIN,
    mainClass: 'legal',
  });
}

function renderPrivacy(cfg = config) {
  const email = esc(cfg.CONTACT_EMAIL);
  const inner = `<p class="lede">Rep Royale is an iPhone app that counts your push-ups and lets you challenge friends. This page explains what information the app collects, why, and how you can delete it. It describes how the app works today. It is not legal advice.</p>
<p>Questions or requests: <a href="${mailTo(cfg)}">${email}</a>. Rep Royale is operated by Jack Roseman.</p>

<h2>Information we collect</h2>
<h3>Account and profile</h3>
<p>You sign in with Apple. That is the only way to create an account. We store the Apple identifier needed to keep you signed in. On the first sign-in, Apple may share your name. The app uses it only to prefill your display name on the phone. You choose a username and a display name, which we store on your profile along with your time zone (so daily goals, reminders, and challenges land on the right day).</p>
<p>The app does not ask Apple for your email, and it does not use email-and-password sign-in.</p>

<h3>Workouts, goals, and challenges</h3>
<p>When you are signed in, your sets are backed up so you can keep your history and compete with friends. A backed-up set includes when it started and ended, your time zone, how many reps you did, timing for each rep, why the set ended, and the app version. If you set a daily goal, we store that goal and your streak. If you join a challenge, we store your participation and results.</p>

<h3>How the phone counts reps</h3>
<p>During a set, Rep Royale uses the front camera and Face ID hardware to follow the distance between your face and the phone. Counting happens on the phone. We do not upload photos or video of you.</p>
<p>We do upload measurements from that face tracker with each backed-up set: the distance from your face to the phone at points during the set, whether your face was lost at the bottom of a rep, a downsampled distance trace, and a calibrated top distance. This is used to score the set and to keep a backup. We do not use it for advertising, marketing, or data mining.</p>

<h3>Friends</h3>
<p>If you add friends or send invite links, we store those friendships and links. Friends can see your username, display name, and the workout and challenge information the app shows them.</p>

<h3>Reports and blocking</h3>
<p>You can report another person from the app, and you can block them. A report stores who you reported, the username and display name they had at the time, the reason you picked, where in the app you made it, and which account made it. We use reports only to review problems and keep people safe. We do not tell the person you reported who reported them. Blocking is stored with your friends list.</p>

<h3>Notifications and this device</h3>
<p>If you turn on notifications, we store an Expo push token for this iPhone, plus a record of the install (an ID the app creates, the device model, and the iOS version). We also store your notification preferences, such as a daily reminder, quiet hours, a ping when a friend passes you, and a weekly recap.</p>

<h3>On this iPhone</h3>
<p>Sets, settings, and goals are also saved on the phone. The sign-in session is kept in the iPhone Keychain. After you delete your account, sets that were saved only on this phone stay here, as the in-app confirmation says.</p>

<h2>What we do not collect</h2>
<ul>
<li>Photos or video of your face. Those never leave the phone.</li>
<li>Your email address, phone number, or mailing address.</li>
<li>Your precise or approximate location. Time zone is not a map location.</li>
<li>Your iPhone contacts. You add friends with a username or an invite link.</li>
<li>Payment information. The app is free and has no in-app purchases.</li>
<li>Advertising identifiers. We do not run ads, and we do not track you across other companies' apps or websites.</li>
<li>Analytics or crash-reporting software in the app. We do not use a third-party analytics or crash SDK.</li>
</ul>

<h2>How we use this information</h2>
<p>We use it to run the app: sign you in, back up and score your sets, keep goals and streaks, let you add friends and run challenges, and send the notifications you have chosen. We do not sell your information. We do not use it for advertising or marketing. Face-tracking measurements are used only to count, score, and back up your sets.</p>

<h2>Who else sees it</h2>
<ul>
<li><b>Apple.</b> You sign in with Apple. If you delete your account, we ask Apple to turn off the app's Sign in with Apple access. If you allow notifications, Apple's push service helps deliver them.</li>
<li><b>Supabase.</b> This is where your account and app data are stored, and where the server-side parts of the app run. As part of signing you in, that service may also keep standard technical information such as an IP address and user agent for a time, to operate and secure the service. The app itself does not use your IP address.</li>
<li><b>Resend.</b> When someone is reported, an email with the reason and the two people's usernames and display names goes to the app's operator through Resend, an email service. Every report is also saved in our database, so the email is only a heads-up.</li>
<li><b>ImprovMX.</b> Mail you send to ${email} is passed on to the operator by ImprovMX, an email forwarding service. It handles those messages on their way and does not have anything else from the app.</li>
<li><b>Expo.</b> Expo delivers over-the-air app updates. If you allow notifications, Expo also sends those notifications to your phone.</li>
<li><b>This website (hosted by Vercel).</b> These pages are static. The friend invite page may look up the inviter's username and display name so it can show who invited you. It does not have your workout history.</li>
</ul>
<p>We do not sell your information to data brokers, and we do not share it for advertising.</p>

<h2>How long we keep it</h2>
<p>We keep your account and the data tied to it while the account exists. When you delete your account in Settings, we delete your profile, friends, backed-up sets, challenge entries, devices, push tokens, and invite links. We also queue a request to Apple to revoke the app's Sign in with Apple access, then remove that token. Account deletion still finishes even if Apple cannot be reached at that moment.</p>
<p>Reports are kept after either account is deleted, so repeat problems can be handled. A kept report no longer links to a deleted account, but it still holds the username and display name from when it was made. If we remove an account for breaking the rules, we also keep its Apple identifier so the same Apple ID cannot sign up again.</p>
<p>Challenges you created may stay up for other people who are still in them, with your name removed. Sets saved on this phone stay on this phone. Our service providers may keep limited operational logs for a short time as part of running the service.</p>

<h2>Your choices</h2>
<ul>
<li>Delete your account in the app: You, then Settings, then Delete account. This cannot be undone.</li>
<li>Sign out, which signs this phone out of the account but does not delete the account.</li>
<li>Turn notifications on or off in Settings or in iPhone settings, and change reminder preferences in the app.</li>
<li>Delete a set from its details screen. Sets that belong to a challenge cannot be deleted that way.</li>
<li>Email <a href="${mailTo(cfg)}">${email}</a> with a privacy question or request.</li>
</ul>

<h2>Children</h2>
<p>Rep Royale is not directed at children under 13, and we do not knowingly collect information from children under 13. The app does not ask for your age. If you believe a child has created an account, email <a href="${mailTo(cfg)}">${email}</a> and we will delete it.</p>

<h2>Changes</h2>
<p>If the app's practices change, we will update this page and the date at the top.</p>

<h2>Contact</h2>
<p>Jack Roseman<br><a href="${mailTo(cfg)}">${email}</a></p>
<p>There is also a <a href="${esc(cfg.SUPPORT_PATH)}">support page</a> with more on using the app and deleting your account.</p>`;
  return legalPage({
    title: 'Privacy Policy',
    description: 'What Rep Royale collects, how it is used, and how you can delete your account.',
    path: cfg.PRIVACY_PATH,
    inner,
    cfg,
  });
}

function renderSupport(cfg = config) {
  const email = esc(cfg.CONTACT_EMAIL);
  const inner = `<p class="lede">Rep Royale is an iPhone app that counts your push-ups with the front camera and lets you challenge friends. It needs an iPhone with Face ID and iOS 26 or later.</p>

<h2>Contact</h2>
<p>Email <a href="${mailTo(cfg)}">${email}</a>. This is the public address for support and privacy questions.</p>

<h2>How to delete your account</h2>
<p>In the app, go to You, tap the gear to open Settings, then tap Delete account. This permanently deletes your profile, friends, backed-up sets, and challenge entries. Sets saved on this phone stay on this phone. This cannot be undone.</p>
<p>Deleting your account also asks Apple to turn off the app's Sign in with Apple access. The account is still deleted if Apple cannot be reached at that moment.</p>

<h2>Questions</h2>
<h3>How do I get the app?</h3>
<p>Rep Royale is on TestFlight today and is being prepared for the App Store. The <a href="/">home page</a> has the current download steps.</p>
<h3>How does the counter work?</h3>
<p>During a set, the front camera follows the distance between your face and the phone. Photos and video stay on the phone. See the <a href="${esc(cfg.PRIVACY_PATH)}">privacy policy</a> for what is backed up.</p>
<h3>How do I add friends?</h3>
<p>Share your invite link, or look someone up by username in the app.</p>
<h3>How do I report or block someone?</h3>
<p>Open the three dots on a friend's profile, or tap a friend request or a search result, then tap Report or Block. In a challenge, open the three dots and choose Report or block a player. On a challenge invite, use the three dots at the top. We review every report within 24 hours. The person you report is not told it was you.</p>
<h3>How do I turn notifications off?</h3>
<p>Open Settings in the app, or iPhone Settings for Rep Royale, and turn notifications off. You can also change the daily reminder, quiet hours, and other pings in the app.</p>
<h3>The app is free?</h3>
<p>Yes. There are no in-app purchases.</p>
<h3>Where is the privacy policy?</h3>
<p>On the <a href="${esc(cfg.PRIVACY_PATH)}">privacy policy</a> page, and in the app under Settings.</p>`;
  return legalPage({
    title: 'Support',
    description: 'How to get help with Rep Royale, and how to delete your account.',
    path: cfg.SUPPORT_PATH,
    inner,
    cfg,
  });
}

module.exports = { renderInvitePage, renderHome, renderPrivacy, renderSupport, isIOS, esc, siteLinks };
