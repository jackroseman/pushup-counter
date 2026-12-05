---
rfc: 12
title: "Require a store update when the app is below the minimum version"
status: In review
author: "Grok Bot"
created: 2026-12-02
updated: 2026-12-05
issues: [130]
owner: "Jack Roseman"
---

# RFC 0012: Require a store update when the app is below the minimum version

## In plain words

When your copy of Rep Royale is too old to work with the current server, the app shows a standard iPhone alert that says to update. The only button opens TestFlight or the App Store, depending on how you installed the app. There is no Not now.

The database holds one number, the minimum version. The app asks whether it is below that number, and then either shows the alert or does nothing. If the phone is offline or the check fails, the app opens as usual.

That number changes only when a database migration in the repo raises it, in the same change that would break older versions. It ships with the release through the deploy workflow we already have. Nobody updates it by hand or in a dashboard.

People on a build that does not include this check will not see the alert. This code ships in the App Store review build.

## Summary

Add one database setting, the minimum app version, and one RPC that takes the phone's version and returns whether an update is required. The app only displays that answer. If the version is below the minimum, it shows a blocking system alert that asks the person to update Rep Royale, with one button that opens TestFlight or the App Store. The minimum changes only in a migration that ships with the release. There is no admin UI, no soft prompt, and no other policy to maintain.

## Problem and evidence

- [#130](https://github.com/jackroseman/pushup-counter/issues/130), Jack: "If people don't have the latest app can we detect that in the code and prompt them to update the app?"
- Cleanups are stuck behind old versions. [#132](https://github.com/jackroseman/pushup-counter/issues/132) drops the empty `improvement` key from `my_league()`, but clients through 1.3.2 (build 7) reject the league without it. [#160](https://github.com/jackroseman/pushup-counter/issues/160) removes the client-side milestone code after the Trophy Room work. Neither is safe until old versions stop being used.
- 1.3.3 (build 8) is the current production app, and it has been on the Family & Friends TestFlight group since 2026-12-03. Some testers may still be on 1.3.1 until they update. The admin dashboard shows set counts by app version, not a count of unique phones.
- There is no in-app way to require a store update. `expo-updates` already downloads an over-the-air update on launch (`checkAutomatically: ON_LOAD`) and runs it on the next launch. That path does not cover a new native version.

## Goals and non-goals

**Goals**

- Require a store update when the running app is below the minimum version.
- Keep that decision in the database. The phone only sends its version and displays the result.
- Change the minimum only through a migration in the repo, reviewed with the change that needs it, and applied by the existing `supabase-deploy` workflow.
- Open TestFlight or the App Store from the alert, based on how the app was installed.
- Never interrupt a set, and never block the app because the check failed or the phone is offline.

**Non-goals**

- A dismissible soft prompt, a recommended version, or reminder timing.
- A one-time push to people on old builds, or tracking which phones are still active.
- An admin screen or any hand edit of the minimum version.
- Forcing over-the-air updates. Those already apply on the next launch.
- Android, release notes, or a "what's new" screen.
- Changing how builds or releases are made.
- An automatic CI check that blocks a breaking change unless the minimum is raised. That is future work, not part of this RFC.

## User experience

All frames except the source capture are **MOCKUP**, drawn at 402 × 874 pt. The Today base is a capture of the real screen from the web preview (`tools/preview`) at commit `436e2ec`, traced from `src/navigation/routes/TodayRoute.tsx`, `src/screens/TodayScreen.tsx`, `src/screens/compete/YourTurnList.tsx`, and `src/ui/tokens.ts`. The preview has no status bar and draws the tab bar with the app's SVG fallback, so these frames match that, not a phone. The alert is drawn to match the iOS system alert, which the app gets from `Alert.alert`. The preview uses synthetic fixtures, including Jack and Brett. No real accounts are shown.

**Today, as it is now.** This is the real screen the alert appears over. When the check fails or the phone is offline, you see this same screen, with no alert.

![Real preview capture of the Today screen, which is also what you see when the check fails.](assets/0012/current-today.png)

What changed from today: nothing. This frame is the source, and it is also the offline case.

**When the version is below the minimum.** After the check returns that an update is required, and the person is not in a set, in the countdown before a set, or on the set summary, the system alert appears:

- Title: **Please update Rep Royale**
- Message: **A new version is required to keep using the app.**
- One button: **Update**. It opens TestFlight when this install is not an App Store release, and the App Store when it is. There is no Not now. The alert cannot be dismissed except by tapping Update.

![MOCKUP: Alert titled Please update Rep Royale over the Today screen, with one Update button.](assets/0012/mockup-update-required.png)

What changed from today: the system alert is new. Today underneath is unchanged.

If **Update** cannot open the page, a follow-up alert says **Couldn't open the update page. Open TestFlight or the App Store and update Rep Royale there.** The required-update alert is then shown again.

If a set is already in progress when the check returns, the set finishes and saves first. Saved sets stay on the phone and upload after the update.

**After Update.** The button leaves the app and opens TestFlight or the App Store, depending on how the app was installed. These destination frames are simple MOCKUPs of those store pages, not screenshots of Apple's apps.

![MOCKUP: A simple TestFlight page for Rep Royale, with one Update button.](assets/0012/mockup-opens-testflight.png)

![MOCKUP: A simple App Store page for Rep Royale, with one Update button.](assets/0012/mockup-opens-app-store.png)

**When the check fails.** If there is no connection, or the RPC errors, the app shows nothing new and opens as usual. That is the source frame above. That fail-open behavior matches [RFC 0015](https://github.com/jackroseman/pushup-counter/pull/196). RFC 0015 lists this update check as a background check that already fails quietly, and leaves it as a non-goal.

**When the version is at or above the minimum.** Nothing is shown.

**Signed out.** Same as signed in. The check runs before sign-in, so a signed-out person on an old build still sees the alert.

## Proposal

### Who decides

The database decides. The client sends `Application.nativeApplicationVersion` to `app_update_required` and renders a boolean.

| Situation | Result | Shown |
| --- | --- | --- |
| Version at or above the minimum | `false` | Nothing |
| Version below the minimum | `true` | Blocking alert |
| Version missing or not parseable | `false` | Nothing (fail open) |
| The RPC errors or the phone is offline | treated as `false` | Nothing (fail open) |

Versions compare as numbers per part (1.3.10 is newer than 1.3.9), never as text. The comparison uses the marketing version (`1.3.3`), not the build number.

The first migration seeds the minimum at `1.0.0`, so this feature does not block anyone when it ships. A later PR that would break older clients raises the minimum in the same migration, after this check is already in people's hands.

Reviewers of a current build do not see this alert, because the minimum stays below the version under review.

### The update button

The table does not store a URL. The client already depends on `expo-application` and `Linking`, and it already uses `Alert` from React Native.

- `Application.nativeApplicationVersion` is the version sent to the RPC. Settings already displays this value.
- `Application.getAppleStoreEnvironmentAsync()` distinguishes a production App Store install (`production`) from a TestFlight, review, or development install (`sandbox`). Open the App Store listing when the environment is `production`. Open TestFlight otherwise.
- The TestFlight link is the public join URL already in `web/config.js`. The App Store listing URL is added in the client once it exists. Neither is a server setting.

A build under App Store Review also reports `sandbox`. That would open TestFlight if the alert were shown. It will not be shown, because a version being reviewed is at or above the minimum.

### When the check runs

On launch, and when the app returns to the foreground. `AppState` is already used in `IdentityProvider` and `session.ts`, so the foreground hook is a small addition. The check does not delay the first screen. If the answer comes back `true`, the alert appears once the person is on a tab.

### Reaching versions that do not have this code

Builds that shipped before this feature (1.3.3 and earlier) cannot show the alert. The alert cannot force those builds to update. Coverage starts with the first version that contains this code, which this RFC ships in the App Store review build. TestFlight and the App Store already notify people about new versions. There is no in-app push to stragglers.

#132 and #160 stay blocked until a later release both includes this check and raises the minimum past the last version that would break.

## Data model and RPC/view changes

All new objects are in one migration. The client changes are the check, the alert, and the store link. `register_device` and `devices` do not change.

```sql
create table public.app_minimum_version (
  id boolean primary key default true check (id),
  minimum_version text not null check (minimum_version ~ '^\d+\.\d+\.\d+$'),
  updated_at timestamptz not null default now()
);

insert into public.app_minimum_version (minimum_version) values ('1.0.0');
-- RLS on, no policies: nobody reads or writes the table through the API.
```

- `public.app_update_required(p_app_version text) returns boolean`. It is `SECURITY DEFINER` with an empty `search_path`, and executable by `anon` and `authenticated` because the alert must work before sign-in. It returns `true` only when the parsed version is below `minimum_version`. Missing or malformed versions return `false`.
- A private helper parses a version into integer parts for comparison and returns null when it cannot.

No existing view or RPC changes shape.

## Testing

Database decisions, asserted in `supabase/tests`:

- 1.3.10 is newer than 1.3.9, and 1.3.9 is below 1.3.10.
- Below the minimum returns `true`. A version exactly at the minimum returns `false`.
- Null, empty, and malformed versions, and versions with a suffix, return `false`.
- `anon` can call `app_update_required`. `anon` and `authenticated` cannot read or write `app_minimum_version`.

Client behavior:

- `true` shows the blocking alert with one Update button, and no way to dismiss it besides Update.
- The alert does not appear while a set is in progress, or during its countdown or summary. It appears once the person is back on a tab.
- A failed check shows nothing and lets the app run, including when a previous successful check had returned `true`.
- A failed link open shows the follow-up message and then the required-update alert again.
- The Update button opens TestFlight or the App Store from the install source described above.

## Rollout and migration

- The migration lands on staging when this work merges to `dev`, and on production when the release merges to `main`, through the existing `supabase-deploy` workflow. It is additive. Old clients do not call the new RPC.
- This change uses modules the app already ships: `expo-application` (the version and the App Store environment), `Linking` (opening the store), and `Alert` from React Native. It does not add a native module, so it does not change the native fingerprint by itself and does not need a dedicated EAS build.
- It still has to ship inside a binary that people install, because over-the-air updates only reach builds with the same app version, and 1.3.3 and earlier do not contain this code. It ships in the App Store review build, which is already required for launch, so it costs no extra EAS build. We do not start a build without Jack's agreement.
- After that build is in people's hands, a later PR that breaks older clients raises `minimum_version` in the same migration. #132 and #160 can land only after that raise.
- The new RPC is additive, so existing clients are unchanged. Leftover risk: PostgREST must reload its schema cache after the migration, which the usual deploy already does.

## Alternatives

- **Do nothing and rely on TestFlight and App Store update notices.** Most people will update. If a release breaks older versions, we have no way to require an update from inside the app.
- **Bake the minimum version into the app.** Changing it needs a new build. Phones already below the minimum cannot receive that build as an over-the-air update. The database setting can move with the breaking migration.
- **Ask the App Store lookup service from the app.** It knows nothing about TestFlight builds, and it puts the rule in the client.
- **The previous draft of this RFC.** It added a dismissible soft prompt, a recommended version, `remind_after_hours` timing, a one-time push to stragglers, and active-phone tracking with `version_retirable`, plus an admin-editable policy row. Jack rejected that machinery on 2026-12-05. He wants nothing to maintain. Those ideas are out of scope.
- **A custom full-screen block.** Heavier than a system alert, and the app already uses `Alert.alert` for blocking choices. The system alert is enough.
- **Subtract instead of add:** keep the compatibility code forever and skip the check. Cheaper today, and it grows with every schema change.

## Future work

An automatic CI check that snapshots the server functions each shipped version calls, and that blocks a pull request which breaks an allowed version unless that pull request also raises the minimum. This RFC does not include that check. Until it exists, the author of a breaking change is responsible for raising the minimum in the same PR.

## Open questions

None. Jack settled the design on 2026-12-05. See the decision log.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-12-02 | RFC opened for review, with a soft prompt, a hard block, reminder timing, a recommended version, a push to stragglers, and active-phone tracking. | Grok Bot |
| 2026-12-05 | Simplest design: one minimum version, set only by a migration, a blocking update alert, no soft prompt, no reminder timing, no recommended version, no push to stragglers, and no active-phone tracking. The check fails open when it cannot reach the server. Ships in the App Store review build. An automatic CI compatibility check is future work, not part of this RFC. | Jack |
