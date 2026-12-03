---
rfc: 12
title: "Prompt people to update when their app is out of date"
status: In review
author: "Grok Bot"
created: 2026-12-02
updated: 2026-12-02
issues: [130]
owner: "Jack Roseman"
---

# RFC 0012: Prompt people to update when their app is out of date

## In plain words

When you open Rep Royale on an old version, the app will tell you. If the version is still fine to use, you see a small iPhone alert that says an update is available, with Update and Not now. If the version is too old to work, you see a full screen that says an update is required, with one Update button. The button opens TestFlight today and the App Store after launch.

The database decides which versions are fine, which should update, and which must update. Jack can change that by editing one row, with no new build. The app never interrupts a set, and it never blocks you because the internet is down.

The database also starts remembering which version each phone runs. That tells us when every active phone has updated, so we can safely delete old compatibility code ([#132](https://github.com/jackroseman/pushup-counter/issues/132), [#160](https://github.com/jackroseman/pushup-counter/issues/160)).

Phones that already have an old version, such as the 1.3.1 build most testers have, cannot show a prompt they do not contain. They need one manual nudge. After they install a version that has the prompt, later updates are requested from the app.

## Summary

Add a version policy table in the database and one RPC, `app_update_decision`, that takes the running app version and returns `ok`, `recommended` or `required`, plus the update link. The app renders the answer: a native alert for `recommended`, a full-screen block for `required`. The same release records each phone's app version and update id on `devices`, and a private adoption view says when an old version is safe to retire. Already-shipped builds cannot be prompted, so coverage starts with the first build that contains this feature.

## Problem and evidence

- [#130](https://github.com/jackroseman/pushup-counter/issues/130), Jack: "If people don't have the latest app can we detect that in the code and prompt them to update the app?"
- Cleanups are stuck behind old versions. [#132](https://github.com/jackroseman/pushup-counter/issues/132) drops the empty `improvement` key from `my_league()`, but every shipped client through 1.3.2 (build 7) rejects the league without it. [#160](https://github.com/jackroseman/pushup-counter/issues/160) removes the client-side milestone code after the Trophy Room RFC ([#159](https://github.com/jackroseman/pushup-counter/issues/159)). Neither is safe until old versions are gone.
- Today, 19 of 20 TestFlight installs are on 1.3.1 (build 6) through the public link. Jack is on 1.3.2 (build 7). Sign-in is optional on 1.3.1 and required from 1.3.2 on ([RFC 0004](0004-require-account-creation.md)), so most testers are still anonymous.
- We can only guess a person's version from their latest set. `devices` has no version column. `payloadContext` already sends `appVersion` and `updateId` with each set, but nothing keeps them per device.
- There is no way to ask someone to update from inside the app. `expo-updates` fetches an over-the-air (OTA) update on launch (`checkAutomatically: ON_LOAD`) and runs it on the next launch, but nothing tells the person it happened.

## Goals and non-goals

**Goals**

- Tell people on an old version to update, using the right link for how they installed (TestFlight now, App Store later).
- Let the database decide which versions are supported, recommended or required, changeable without a build.
- Handle both a pending OTA update and a new native build.
- Never interrupt a set in progress, lose a saved set, or block someone because they are offline.
- Record the version of each phone so we can say when it is safe to remove compatibility code.

**Non-goals**

- Prompting versions that do not contain this code (1.3.0, 1.3.1, 1.3.2 build 7). They get a manual nudge.
- Forcing OTA updates. OTAs already apply on their own.
- Android, release notes inside the app, or "what's new" screens.
- Changing how builds or releases are made.

## User experience

All frames are **MOCKUP**, drawn at 402 × 874 pt. The Today base is a capture of the real screen from the web preview (`tools/preview`) at commit `4d52c33`, traced from `src/navigation/routes/TodayRoute.tsx`, `src/ui/Button.tsx`, `src/ui/EmptyState.tsx` and `src/ui/tokens.ts`. The preview has no status bar and draws the tab bar with the app's SVG fallback, so these frames match that, not a phone. The alerts are drawn to match the iOS system alert, which the app gets from `Alert.alert`.

**Today, as it is now.** This is the real screen the soft prompt appears over.

![Real preview capture of today's Today screen, for comparison.](assets/0012/current-today.png)

### 1. Old build, still supported: soft prompt

The app opens on Today as usual. After the check returns `recommended`, the system alert appears.

![MOCKUP: Alert titled Update available over the Today screen, with Not now and Update.](assets/0012/mockup-soft-prompt.png)

What changed from today: the alert is new. Today underneath is unchanged.

- **Update** opens the update link (TestFlight now, App Store after launch).
- **Not now** dismisses it. It comes back after the reminder interval from the policy, not on every launch.
- The alert never appears over a set, the countdown before a set, or the set summary. It waits until the person is back on a tab screen.

### 2. A new OTA is ready

When `expo-updates` has already downloaded an update, the app offers the restart, so people don't wait for a second launch. This is the OTA case. It is not a version policy decision, and the server is not involved.

![MOCKUP: Alert titled Update ready with Later and Restart.](assets/0012/mockup-update-ready.png)

- **Restart** reloads the app into the new update. **Later** dismisses it. The update still applies on the next launch.
- It follows the same "never during a set" rule.

### 3. Build below the minimum: hard block

When the check returns `required`, the app shows a full screen in place of the tabs. It uses the same layout as the existing empty states (circle icon, title, plain message, one primary button).

![MOCKUP: Full screen with a down-arrow icon, Update required, a short explanation and a white Update button.](assets/0012/mockup-hard-block.png)

What changed from today: this screen is new. The down-arrow circle icon is a proposed addition to the icon set.

- There is no close button and no way past it, because the old version cannot work with the current database.
- If a set is in progress when `required` arrives, the set finishes and saves first. Saved sets stay on the phone and upload after the update.
- Sign-in is not needed to see this screen. The check runs before sign-in, so someone on an old build who is signed out sees it too.

### 4. Fallback states

**The Update button can't open the link.**

![MOCKUP: The hard-block screen with a red line: Couldn't open the update page. Open TestFlight and update Rep Royale there.](assets/0012/mockup-hard-block-failed.png)

What changed: only the red message line, which uses the same destructive text color as other error lines in the app.

**Offline or the check fails.** Nothing new is shown. The app keeps the last answer it received for this version. With no answer yet, it opens normally, so a person with no signal is never locked out. If the last answer was `required`, the block stays, because updating needs the internet anyway and the version cannot get newer on its own.

**Signed out.** Same as signed in. The RPC is open to signed-out callers.

## Proposal

### Who decides

The database decides. The client sends its version and renders the result.

| Situation | Decision | Shown |
| --- | --- | --- |
| Version at or above the recommended version | `ok` | Nothing |
| Version below recommended, at or above minimum | `recommended` | Soft prompt, repeated after the reminder interval |
| Version below minimum | `required` | Hard block |
| Version missing or not parseable | `ok` | Nothing (fail open) |

Versions compare as numbers per part (1.3.10 is newer than 1.3.9), never as text.

### Two kinds of update

The production runtime version is the app version (`runtimeVersion.policy: appVersion`). An OTA update only reaches builds with the same version. So:

- **Same version, newer JavaScript:** an OTA. It downloads on launch and runs on the next one. The app offers a restart once it's downloaded (frame 2). No version policy is involved.
- **Newer version:** a new binary from TestFlight or the App Store. This is what the policy covers, and the only case where the Update button leaves the app.

A phone on 1.3.1 never receives an OTA made for 1.3.2 or later. That is why retiring 1.3.1 needs a new binary, not an OTA.

### The update link

The policy row holds one `update_url`. Today it points at TestFlight. At the App Store launch, Jack (or the assistant) changes that one row to the App Store link. No build is needed. People who installed from TestFlight keep getting the TestFlight link until the row changes. The exact TestFlight link form is confirmed on a real phone during implementation, because the TestFlight app link scheme isn't something the preview can test.

### When the check runs

On launch and when the app returns to the foreground, in the background. It never delays the first screen. The answer is cached on the phone per app version, so the next launch applies it right away.

### Reaching versions that don't have this code

1.3.0, 1.3.1 and 1.3.2 build 7 can't show the prompt. Options, which can be combined:

1. The first build with the prompt goes to TestFlight with "What to Test" notes that ask people to update, and TestFlight's own update notification reaches installed testers.
2. A one-time push to signed-in testers, sent with the existing notification function, after Jack approves the wording.
3. Jack messages the group directly.

Coverage starts with the first build that contains this feature. The adoption view (below) shows how many active phones are still behind.

### Retiring old versions

`private.app_version_adoption` counts active devices per version. `private.version_retirable(v)` returns true when no device active within the window is below `v`. We raise `minimum_version` only when it is true, then land #132 and #160.

## Data model and RPC/view changes

All new objects are in one migration. The client changes are limited to the check, the alert, the block screen and the extra `register_device` arguments.

```sql
create table public.app_release_policy (
  platform            text primary key check (platform = 'ios'),
  minimum_version     text not null check (minimum_version ~ '^\d+\.\d+\.\d+$'),
  recommended_version text not null check (recommended_version ~ '^\d+\.\d+\.\d+$'),
  update_url          text not null,
  remind_after_hours  int  not null default 24 check (remind_after_hours > 0),
  updated_at          timestamptz not null default now()
  -- plus a check that minimum_version <= recommended_version, compared per part
);
-- RLS on, no policies: nobody reads the table directly.
```

- `public.app_update_decision(p_app_version text)` returns `{ status, update_url, remind_after_hours }`. It is `SECURITY DEFINER` with an empty `search_path`, and executable by `anon` and `authenticated` because the block must work before sign-in. It exposes only the three fields above.
- `private.version_key(text) returns int[]` parses a version for comparison and returns null when it can't.
- `public.devices` gains `app_version text`, `update_id text` and `runtime_version text`. `register_device` is replaced by a version with three extra optional arguments, so the 3-argument call from every shipped client still works. The old function is dropped in the same migration, so there is no ambiguous overload. The migration is written so the old call keeps the old behavior (versions stay null).
- `private.app_version_adoption`: active devices grouped by `app_version`, with the last seen time. "Active" is a window in days given to `private.version_retirable`.
- The migration seeds the policy with the current shipped state: minimum and recommended both at 1.3.0, the oldest build testers have, so nobody is prompted until Jack raises a value.

No existing view or RPC changes shape. The link value is data, set by an admin update after merge, not by a build.

## Testing

Database decisions, asserted in `supabase/tests`:

- 1.3.10 is newer than 1.3.9 and 1.3.9 is below 1.3.10 (a text comparison would get this wrong).
- Below minimum gives `required`. Between minimum and recommended gives `recommended`. A version exactly at the minimum is `recommended` (not `required`), and exactly at the recommended version is `ok`.
- Null, empty and malformed versions, and versions with a suffix, give `ok`.
- A policy with minimum above recommended is rejected.
- `anon` can call `app_update_decision`, and gets no more than the three fields. `anon` and `authenticated` cannot read or write `app_release_policy`.
- The old 3-argument `register_device` call still works and leaves versions null. The new call stores the version, update id and runtime, and updates them on a later call.
- `app_version_adoption` ignores devices outside the window, and `version_retirable` is false while one active device is below the version and true after it updates or goes quiet.

Client behavior, with a fake clock and storage:

- `required` blocks and cannot be dismissed. `recommended` can be dismissed and returns only after `remind_after_hours`.
- Neither shows while a set is in progress or in its countdown or summary. Both show once the person is back on a tab.
- A failed check with no cache shows nothing. A failed check after a cached `required` still blocks.
- A failed link open shows the error line and leaves the block in place.
- "Update ready" appears only when a downloaded update is pending.

## Rollout and migration

- The migration lands on staging with the merge to `dev` and on production with the release to `main`. It is additive. Old clients don't call the new RPC, and the 3-argument `register_device` still works.
- The prompt needs a **new native build** to reach anyone on 1.3.1 or 1.3.2 build 7, because an OTA only reaches builds of the same app version. Per `docs/RELEASING.md`, the release PR bumps the version. We don't start a build without Jack's agreement. This RFC recommends carrying it in the build that goes to App Store review, so it costs no extra build (Jack's call, question 3).
- `blast-radius` of the one risky change, replacing `register_device`: the fact it is safe is that the old 3-argument call has to keep working, which the compatibility test above proves by calling it exactly as 1.3.1 does. Leftover risk: PostgREST schema cache must reload after the migration, which the usual deploy does.
- After the build ships, the order is: the adoption view shows who is behind, the manual nudge goes out, `recommended_version` is raised, `minimum_version` is raised once `version_retirable` is true, then #132 and #160 can land.
- Blocks: #132 and #160 are blocked by this work, because neither is safe until old versions are retired.

## Alternatives

- **Do nothing and nudge by hand.** Works for 20 testers, but not after the App Store launch, and it leaves #132 and #160 waiting on guesses.
- **Minimum version baked into the app.** Needs a build to change, which defeats the purpose.
- **Ask the App Store lookup service from the app.** It knows nothing about TestFlight builds, and it puts the rule in the client instead of the database.
- **Hard block only.** Simple, but it blocks people for small updates and the first reviewer.
- **Soft prompt only.** Never lets us retire a version. Cleanups would stay stuck.
- **Subtract instead of add:** keep the compatibility code forever and skip the prompt. This is cheaper today and costs more with every schema change.
- **Record versions only, no prompt.** Gives us the view for retiring versions but leaves people on old builds.

## Open questions

1. **Do we want the hard block at all?** Without it we can never retire a version.
   - Options: soft prompt only; soft prompt plus hard block
   - Recommended: both. The hard block stays off until Jack raises `minimum_version`, and it is used rarely.
2. **How often should the soft prompt return after Not now?**
   - Options: every launch; once a day; once per recommended version
   - Recommended: once a day, as the policy's `remind_after_hours` (changeable without a build).
3. **Which build carries this?**
   - Options: the same build that goes to App Store review; a separate TestFlight build first
   - Recommended: the App Store review build, so it costs no extra build. The catch is that 1.3.1 testers aren't covered until that build is out.
4. **May we send a one-time push to signed-in testers on old versions?** Anonymous testers can't receive it, so they still need the TestFlight notes or a message from you.
   - Options: yes, you approve the wording first; no, only TestFlight notes and your own message
   - Recommended: yes, with your approval of the wording before it is sent.
5. **How long without opening the app before a phone no longer counts as active?** This decides when `version_retirable` says an old version is safe to retire.
   - Options: 14 days; 30 days; a number you choose
   - Recommended: 14 days.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-12-02 | RFC opened for review. | Grok Bot |
