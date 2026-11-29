---
rfc: 4
title: "Require account creation during onboarding"
status: Draft
author: "Grok Bot"
created: 2026-11-29
updated: 2026-11-29
issues: [100]
owner: "Sunny (Jack Roseman)"
---

# RFC 0004: Require account creation during onboarding

## Summary

Make Sign in with Apple a required step before anyone can use the app, and make picking a username required right after that. This is the design for [#100](https://github.com/jackroseman/pushup-counter/issues/100). Users reported they didn't know how to make an account when joining; Sunny's decision was to require an account instead of only clarifying the current optional flow.

Sign in with Apple is the only sign-in method ([RFC 0003](https://github.com/jackroseman/pushup-counter/pull/103)). The first screen's primary button becomes the native Sign in with Apple control, not "Get started" with a secondary "I already have an account." Existing signed-out installs are asked to sign in on the next launch; sets already saved on the phone are uploaded after sign-in (that backup path already exists in `src/backend/sync.ts`). Signed-out screens and code paths are removed entirely, so they do not become dead code. People who signed in but never picked a username cannot skip that step any more.

This is an over-the-air app change. It does not need a new native build, and it does not change the database schema. Production stays untouched until a later release to `main`.

## Problem and evidence

[#100](https://github.com/jackroseman/pushup-counter/issues/100) logs feedback from multiple users, relayed by Sunny:

> Also create a ticket “users report confusion on how to make an account when joining”. Something about the onboarding flow is not clear to users

Sunny later decided:

> We should just make that ticket enforce user account creation

That same day, Sign in with Apple was confirmed as the only sign-in method (RFC 0003).

### What the app does today

First-run onboarding is Welcome → Pick a daily goal → How it works (`src/screens/onboarding/`, wired in `src/navigation/routes/OnboardingRoutes.tsx`). Welcome's primary button is **Get started**, which continues without an account. Sign-in is a plain text button labeled **I already have an account**. That wording tells a new user not to tap it. Signing in with Apple *is* how you create the account, but the screen never says so, and it does not use Apple's native button.

Today's Welcome, from the style guide (frame 1):

![Today's Welcome](../rebrand/frames/01-welcome.png)

After onboarding, a person can count push-ups, pick a goal, and keep history on that phone with no account. Sign-in is offered later, and can be dismissed:

- The Compete tab shows "Better with friends" and a native Sign in with Apple button (`src/screens/compete/SignedOut.tsx`, style guide frame 16).
- You and Settings have a "Sign in" row (`src/screens/YouScreen.tsx`, `src/screens/SettingsScreen.tsx`).
- After a few saved sets, an optional prompt appears (`src/backend/signInPrompt.ts`). "Not now" snoozes it for 14 days. This is controlled by `solo_account_mode: anonymous_optional_sign_in` in app settings.
- A friend invite sheet can show "Sign in to add [name] as a friend," with **Not now** (`src/screens/invite/FriendInviteSheet.tsx`). A first launch that opened an invite still goes through Welcome first, where they can tap Get started and skip signing in.
- A challenge invite can be previewed signed out; the footer says **Sign in to join** (`src/screens/compete/LinkInviteScreen.tsx`).

The first-run gate (`needsOnboarding` in `src/progress/onboarding.ts`) skips the whole flow if the phone already has the onboarded flag, saw the old how-to, has any local sets, or already has a session. So an existing signed-out install never sees Welcome again, and never gets a required sign-in.

After Apple sign-in, **Pick a username** (`src/screens/ProfileSetupScreen.tsx`, frame 17) can be left with Back. Today and Compete will ask again, but the person can still use the rest of the app, including counting and uploading sets, with an auth session and no profile.

### Production, checked read-only on Nov 29, 2026

On production (`qjvmkqajlvpzfyynbetn`), counts only, no names or emails:

- 13 active auth users, 0 deleted, 0 anonymous.
- All 13 identities are Apple. None has a password hash.
- 13 profiles, all with a username.
- 3 of those profiles were created today (America/New_York). The newest was at 9:32 AM ET.

Earlier today, issue #100 recorded 13 auth accounts and 11 profiles (two people had signed in and never picked a username). A fresh count now shows 13 and 13, so those two appear to have finished. The product gap is still there: Back on the username screen still lets someone into the app without a profile.

## Goals and non-goals

**Goals**

- Every person has a Sign in with Apple account and a username before they can use the app.
- It is obvious that Sign in with Apple creates the account. The control is Apple's native button.
- Existing signed-out installs can keep the sets already on the phone, which upload after sign-in.
- People who abandon mid-way (Apple sheet cancelled, or signed in but no username yet) resume in the right place and cannot skip ahead.
- Invite links still show who invited you, then take you through sign-in and username before adding the friend or joining the challenge.
- Signed-out screens, prompts, and settings are deleted, not left unused.
- The App Store justification and the existing account-deletion path are written down.

**Non-goals**

- Changing how push-ups are counted, scored, or uploaded, except that uploads keep belonging to a signed-in account.
- Adding any sign-in method other than Apple (that is RFC 0003).
- Redesigning Pick a daily goal, How it works, or the username fields themselves, beyond making username required.
- Automatically creating a profile or username for someone.
- Changing production in this RFC. Implementation lands on a later PR into `dev`; production changes when a release merges to `main`.
- Turning off email/password in the Supabase Auth dashboard (RFC 0003).

## User experience

New UI follows the style guide in [docs/rebrand/](../rebrand/). The mockups below start from those frames, use the same type and colors, and are labeled MOCKUP.

### First launch (no invite)

1. **Welcome.** The logo, name, and "Push-ups every day. Your phone counts every rep." stay. There is no Get started and no "I already have an account." Under the pitch is one short reason, then Apple's native **Sign in with Apple** button. There is no skip or "Maybe later" on this screen.

   **MOCKUP.** Proposed Welcome:

   ![Proposed Welcome](assets/0004/welcome-sign-in.png)

   Proposed copy under the pitch: "Sign in to compete with friends, join challenges, and keep your history on every device."

2. **Apple's sign-in sheet.** This is the system control. If they cancel, they stay on Welcome. If sign-in fails, a short error appears above the button: "Sign-in failed." They can try again. They cannot go into the app.

3. **Pick a username.** This is the existing screen, with no Back. Display name is still optional and still prefills from the name Apple sends on the first sign-in. Continue is disabled until the username is valid and available.

   **MOCKUP.** Username with no Back:

   ![Proposed username](assets/0004/username-required.png)

4. **Pick a daily goal**, then **How it works**, unchanged, including Skip on the goal screen and Try a set / Maybe later on How it works.

5. They land on Today, signed in, with a username, and can start a set.

A returning person who already has an account and a username, signing in on a new phone, skips username and, if this phone has never finished onboarding, still sees goal and How it works.

### First launch from a friend invite

The invite is remembered for this session (`pendingInvite`). Welcome shows the existing invite card, then the same required Sign in with Apple button.

**MOCKUP.** Welcome when a friend invite opened the app:

![Proposed Welcome with invite](assets/0004/welcome-invite.png)

Copy on the card stays: "[Name] invited you" and "You can add [Name] after you sign in."

After sign-in they pick a username (the invite name can still appear on that screen, as it does today). Then they finish goal and How it works if this is a first run. When onboarding is done, the add-friend sheet opens over Today, as it does today after `finish()` in `OnboardingRoutes`. "Not now" on that sheet only dismisses the sheet; they are already signed in.

If they cancel Apple sign-in, they stay on Welcome with the invite card still visible.

### Challenge invite

A challenge link can still be previewed before sign-in (`invite_preview` remains available without a session, so the landing page and the in-app preview still work). Join is not possible until they have a session and a username. **Sign in to join** starts the same Sign in with Apple flow; if they need a username, **Pick a username** stays the next step; then they return to Join.

### Existing signed-out install

Someone who already finished onboarding without an account, and may have sets only on that phone, does not go through Welcome / goal / How it works again. On the next launch after this update, they see a Sign in to continue screen with the same native button and no skip.

**MOCKUP.** Existing signed-out install:

![Sign in to continue](assets/0004/sign-in-to-continue.png)

Copy: "Sign in to continue." and "Push-ups already on this phone will be saved to your account."

After sign-in, if they have no username they must pick one. Then they go to Today. Sync already uploads eligible local sets with `submit_set` after sign-in, oldest first, including sets recorded before the account existed (`src/backend/sync.ts`). That behavior stays. If they are offline, the sets stay on the phone and upload when the app is back online.

If they sign in with a different Apple ID than one this phone had used before, sync starts over for the new account (today's rule: a different `userId` starts a fresh sync state). The local sets would be uploaded to the account they just signed in with. That is already how backup works; we should not invent a new rule here, but the continue screen should make it clear the sets go to the account they sign in with.

### People who abandon mid-way

| Where they stop | Next launch |
| --- | --- |
| Welcome, before or after cancelling Apple's sheet | Welcome (or Sign in to continue, if they had already finished onboarding earlier) |
| Signed in, username not saved (killed the app, or today they pressed Back) | Pick a username, no skip |
| Username saved, goal or How it works not finished | Resume the remaining onboarding step |
| Onboarding finished | Today |

There is no path into Today, Compete, or You without both a session and a username.

### Sign out and delete account

Sign out (Settings) signs them out and returns them to Welcome / Sign in to continue. They cannot use the app signed out. Sets on the phone stay on the phone. Signing back into the same Apple ID keeps the existing backup behavior.

Delete account stays in Settings, behind the existing "Delete account?" confirmation. `delete_my_account` already deletes the auth user and cascades to their profile, friends, backed-up sets, and challenge entries. After deletion they land on the required sign-in screen. Sets saved only on the phone stay on the phone, as the current confirmation already says.

### Apple Sign In not available

On a build or device where Sign in with Apple is not available, the button is replaced by "Sign in with Apple isn't available here." The person cannot continue. This already happens on the Compete signed-out screen. The shipped app is iPhone-only and already includes the Sign in with Apple capability, so this should only show up in odd development setups.

## Proposal

### The gate

Replace today's "show onboarding only for a brand-new, signed-out phone" rule with a session and profile gate that runs on every launch, including for people who already have local sets:

- No session → Welcome (first run) or Sign in to continue (already onboarded on this phone).
- Session, no profile → Pick a username, with no way to dismiss it.
- Session and profile, first run not finished → remaining goal / How it works steps.
- Session, profile, and onboarding finished → Today.

`needsOnboarding` and `useOnboardingGate` change to match. "Has local sets" or "already onboarded" can no longer bypass sign-in.

### Sign-in control

Every place that starts sign-in uses `AppleAuthentication.AppleAuthenticationButton` (the same native control Compete uses today), not a custom "Sign in" or "I already have an account" text button. Welcome, Sign in to continue, and any leftover start-of-sign-in on an invite or challenge screen use that button. The system sheet is Apple's.

### Username is required

Remove Back / Later from first-time `ProfileSetupScreen`. The Today and Compete auto-navigation to ProfileSetup stays as a safety net, but going back from it must not land in the signed-in app without a profile. Editing an existing profile later is unchanged (native header, Save, discard prompt).

### Delete the signed-out product

Once the gate is in place, delete these paths rather than leaving them unused:

- `src/screens/compete/SignedOut.tsx` and the signed-out branches in `Gate.tsx`, `CompeteBodies.tsx`, and `CompeteRoute.tsx`.
- The optional sign-in prompt (`src/backend/signInPrompt.ts` and its settings).
- Signed-out sign-in rows and cards on You and Settings.
- Welcome's "Get started" and "I already have an account" actions.
- `solo_account_mode: anonymous_optional_sign_in` and the sign-in prompt keys in `src/backend/appSettings.ts`. Stop reading them. A later cleanup can drop the unused `app_settings` rows; that is not required for the feature to work.
- Tests and Today / Compete models that describe a signed-out home (for example the "Better with friends" signed-out card in `todayModel.test.ts`).

Invite and challenge *previews* without a session can stay, because they exist so someone can see the invite before they sign in. They cannot proceed without signing in.

### Copy

Keep it plain. Proposed strings:

- Welcome reason: "Sign in to compete with friends, join challenges, and keep your history on every device."
- Existing install: "Sign in to continue." / "Push-ups already on this phone will be saved to your account."
- Invite card: keep "[Name] invited you" / "You can add [Name] after you sign in."
- Username: keep "Pick a username" / "This is how friends find you."
- Sign-in error: "Sign-in failed."
- Unavailable: "Sign in with Apple isn't available here."

### App Store Review Guideline 5.1.1

The current official text of [guideline 5.1.1(v) Account Sign-In](https://developer.apple.com/app-store/review/guidelines/#data-collection-and-storage), last updated October 16, 2026, is:

> Account Sign-In: If your app doesn’t include significant account-based features, let people use it without a login. If your app supports account creation, you must also offer account deletion within the app. Apps may not require users to enter personal information to function, except when directly relevant to the core functionality of the app or required by law. If your core app functionality is not related to a specific social network (such as Facebook, WeChat, Weibo, X, etc.), you must provide access without a login or via another mechanism. Pulling basic profile information, sharing to the social network, or inviting friends to use the app are not considered core app functionality. […]

The risk is real: counting push-ups already works on the phone with no account, and Apple may treat that as the core feature. The justification to put in App Review notes is that Rep Royale's core product is account-based competition, not a standalone counter:

- Head-to-head challenges with people you know.
- The weekly friends league.
- A friend list, so those competitions have someone to play.
- History that follows the person across phones, which is the server backup of their sets.

A username is the name friends use to find you, so it is part of that core, not extra personal data. Sign in with Apple is the only method, and it lets people hide their email. This is not a social-network login of the kind 5.1.1(v) calls out (Facebook, WeChat, Weibo, X); Apple's own sign-in is the account itself (and guideline 4.8 does not require a second login when we are not using those services).

If App Review rejects the update, the fallback is not to turn email/password back on. It is to discuss a fully featured demo mode, or to negotiate from the review notes. The App Store listing and screenshots should keep showing challenges, friends, and the league as the product, not only the counter.

Guideline 2.1 also asks for a demo account or a fully featured demo mode when there are account-based features. Because the only method is Sign in with Apple, we cannot hand Review a stored email and password (RFC 0003 turns that method off). The review notes should tell them to use Sign in with Apple.

### Account deletion (5.1.1(v) second sentence)

This is already in the app. Settings → Delete account runs `delete_my_account`, after a system confirmation: "This permanently deletes your profile, friends, backed-up sets and challenge entries. Sets saved on this phone stay here. This cannot be undone." Apple's [account deletion guidance](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/) says the option must be easy to find in the app and must delete the account and associated personal data, not only deactivate it. The current Settings row meets that.

One known gap: `docs/battles/ARCHITECTURE.md` notes that Apple asks apps using Sign in with Apple to revoke the Apple user token on deletion, which needs an Apple client secret in a server function, and that is not done yet. Requiring an account makes this more important. See question 5.

## Data model and RPC/view changes

No database schema change. Who may use the app is a client gate: a session from Sign in with Apple, then a `profiles` row with a username. Those tables and `saveProfile` already exist. Invite preview RPCs stay granted to `anon` so a link can show who invited you before sign-in. Everything else that already requires `authenticated` (submit a set, join a challenge, friends, league) stays as it is.

The database does not need a new rule to "require an account," and adding one would not help the phone, because signed-out use today never calls those RPCs.

Do not create profiles from a trigger for the two-account gap. The app should require the username step instead, so every profile has a name the person chose.

Unused `app_settings` keys for the old optional prompt can be ignored by the app now and removed in a later cleanup migration, not in this RFC's implementation unless it is trivial to include.

## Testing

Follow the Testing philosophy in [docs/developer-guide.md](../developer-guide.md#testing-philosophy): test the decisions, not the plumbing.

App (Jest) decisions to assert:

- A fresh install with no session is sent to Welcome, not Today.
- Welcome has no path that finishes onboarding without a session.
- After a successful Apple sign-in with no profile, the next screen is Pick a username, and it cannot be dismissed into the app.
- After a session and a username, a first run still shows goal and How it works; a phone that was already onboarded goes to Today.
- An already-onboarded phone with local sets and no session is sent to Sign in to continue, not into the app, and not through Welcome / goal / How it works again.
- Killing the app after sign-in but before saving a username resumes on Pick a username.
- A friend invite on a first launch shows the invite card on Welcome; after sign-in, username, and remaining onboarding, the add-friend sheet opens. Cancelling Apple sign-in leaves them on Welcome with the invite still pending.
- A challenge preview still loads without a session; Join is not available until there is a session and a username.
- Sign out returns to the required sign-in screen.
- Eligible local sets still upload after sign-in, including sets saved before the account existed (existing sync tests stay, and keep covering that case).
- Signed-out fixtures (optional prompt, Compete signed-out body, signed-out Today card, "I already have an account") are gone, not skipped.

No new database tests are required, because no rule moves into SQL. Existing tests for `delete_my_account`, `submit_set`, and invite preview stay.

## Rollout and migration

- No migration is required for this feature. If a tiny settings cleanup is included, it lands on staging when the implementation PR merges to `dev`, and on production when the release merges to `main`.
- **OTA-safe. No native build.** Sign in with Apple, the entitlement, and `expo-apple-authentication` are already in the current iOS build. This work changes JavaScript screens, navigation, and tests only. The native fingerprint does not change. Do not start a build unless Sunny asks for one.
- App versions that have not received the update can still run signed out. Once the update is applied, the next launch gates them as described. Local history in AsyncStorage is unchanged, and sync uploads it after sign-in.
- Implementation should go out on Pushup Dev's default channel first, for a signed-in test pass, including: first-run sign-in, cancel and retry, username required, invite link, challenge link, an existing local history that uploads, sign out, and delete account (on a throwaway account).
- Before the production release, add App Review notes with the 5.1.1(v) justification above and instructions to use Sign in with Apple. Confirm Delete account is still visible in Settings.

## Alternatives

- **Only clarify copy, leave sign-in optional.** This was the original alternative on #100. It would not meet Sunny's decision, and it would leave the confusing "I already have an account" path in place.
- **Require an account only when the person tries to compete or open an invite.** Counting would stay signed out. That is easier under a strict reading of 5.1.1(v), but it keeps two modes, keeps signed-out code, and still leaves new users unsure how to make an account, which is the reported problem.
- **Keep Get started, and put Sign in with Apple after How it works.** People would learn the counter first, then be required to sign in before Today. That makes the account requirement feel like a late gate, and it keeps a first screen that looks like the app is usable without an account.
- **Require sign-in on Welcome, but let username stay skippable.** That would leave the auth-without-profile gap that #100 asked this RFC to close.

The proposal is preferred because it matches the decision, makes account creation the obvious first step, and removes the signed-out product instead of leaving it as tech debt.

## Open questions

1. **Where does the required Sign in with Apple step sit on first launch?**
   - Options: (a) Welcome is the sign-in screen, native button as the only action, then required username, then goal, then How it works; (b) keep Get started on Welcome, and require Sign in with Apple after How it works, before Today; (c) Welcome stays a pitch with Get started, then a separate "Create your account" screen before goal.
   - Recommended: (a). The current "I already have an account" wording is the confusion. If an account is required, that should be obvious on the first screen, using Apple's own button, which both creates the account and signs a returning person in.

2. **What happens to existing signed-out installs?**
   - Options: (a) on the next launch, show Sign in to continue, with no skip, and upload local sets after sign-in; (b) let them keep using the app signed out until they open Compete or an invite; (c) show a soft prompt first and only require sign-in in a later release.
   - Recommended: (a). The decision was that every user has an account before using the app. Sync already uploads sets saved on the phone. (b) and (c) leave a signed-out mode in the product.

3. **Can someone skip Pick a username and do it later?**
   - Options: (a) no, it is required and has no Back; if they quit mid-way, the next launch returns to this screen; (b) keep today's Back and prompt again from Today / Compete.
   - Recommended: (a). (b) is how the earlier auth-without-profile gap happened.

4. **If a friend invite opened the app, when does the add-friend sheet appear?**
   - Options: (a) after username and any remaining onboarding, over Today, as `finish()` does today; (b) immediately after username, then goal and How it works if needed.
   - Recommended: (a). Welcome already showed who invited them. Finishing setup first keeps one order for every first run; the pending invite is then redeemed from the same sheet we already have.

5. **Should the implementation also revoke the Sign in with Apple token when someone deletes their account?**
   - Options: (a) yes, include it in the implementation, with the Apple client secret in a server function; (b) leave it as a follow-up issue, since in-app deletion already satisfies the "offer account deletion within the app" rule.
   - Recommended: (b) for this feature, and file the follow-up so it is not forgotten. Token revocation needs Apple secrets on the server and is a separate piece of work from the onboarding gate. It becomes more important once every user has an account, but it should not block requiring sign-in.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-29 | Require account creation (Sign in with Apple) during onboarding, instead of only clarifying the optional flow. Logged on [#100](https://github.com/jackroseman/pushup-counter/issues/100). | Sunny |
| 2026-11-29 | Sign in with Apple is the only sign-in method. See RFC 0003 / [#102](https://github.com/jackroseman/pushup-counter/issues/102) / [#103](https://github.com/jackroseman/pushup-counter/pull/103). | Sunny |
