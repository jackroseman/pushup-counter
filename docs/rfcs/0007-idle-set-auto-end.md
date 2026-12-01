---
rfc: 7
title: "End a set after a configurable idle time with no push-ups"
status: In review
author: "Grok Bot"
created: 2026-11-30
updated: 2026-11-30
issues: [121]
owner: "Sunny (Jack Roseman)"
---

# RFC 0007: End a set after a configurable idle time with no push-ups

## Summary

End an ordinary set, and a max-reps challenge attempt, after 3 seconds with no counted push-up, then a 5-second countdown. When the countdown reaches 0, the set ends the same way **End set** does today. Timed challenge attempts are unchanged.

The two durations live in `public.app_settings` as `set_idle_warn_after_s` (3) and `set_idle_countdown_s` (5), with bundled fallbacks in `src/backend/appSettings.ts`. The phone still ends the set, because that has to happen during the session. The existing max-reps key, `async_battle_defaults.max_reps_idle_end_s` (15), is retired. The hard cap, `max_reps_cap_s` (10 minutes), stays.

This is the design for [#121](https://github.com/jackroseman/pushup-counter/issues/121), from Sunny, including the answers recorded in [Decisions](#decisions).

This is an over-the-air app change plus an `app_settings` migration. It does not need a new native build. Production stays untouched until a later release to `main`.

## Problem and evidence

[#121](https://github.com/jackroseman/pushup-counter/issues/121) is a feature request from Sunny (owner):

> I want to create an issue that sets should end after no pushups are done after X seconds where X is stored in a config file along with the rest of the configs.

An ordinary set stays open until the person taps **End set** or the phone stops lying flat. If they finish their reps and leave the phone on the floor, the set does not end on its own.

Today a set can end in three ways, all of which go through `SessionScreen`'s `end()` into `useSession().finish()`:

1. **Manual.** The person taps **End set**, or **Finish attempt** in a challenge (`src/screens/SessionScreen.tsx`).
2. **Tilt.** While the phase is `active`, `TiltMonitor` trips if the phone is no longer flat. `useSession` sets `endReason` to `'tilt'` and `endedByTilt: true` (`src/session/useSession.ts`, `src/core/tilt.ts`). The summary then uses `SetEndedScreen` ("Your phone moved.") instead of the normal summary (`src/navigation/routes/SummaryRoute.tsx`).
3. **Challenge auto-end only.** A 250 ms clock in `useSession` runs only when a `battle` is present. It calls `battleEndReason` and `battleClockText` (`src/battles/battleClock.ts`). A timed attempt ends at the duration. A max-reps attempt ends after `idleEndS` seconds with no rep, or at `capS`. In the last five seconds of a max-reps pause, the set bar shows `Ends in N…`.

The max-reps idle clock starts at Go if there has been no rep yet (`lastRepAt ?? goAt`). `lastRepAt` updates in `onRep` for every detector rep, including ones that do not count. The duration comes from `async_battle_defaults.max_reps_idle_end_s`, seeded at 15 and parsed as an integer from 5 to 120 (`src/backend/appSettings.ts`, passed in from `ChallengeRoutes`). Challenge auto-ends are stored as `endReason: 'user'`. The database only allows `'user'` or `'tilt'` (`public.sets.end_reason`, `supabase/functions/_shared/setValidation.ts`, `toSetPayload` in `src/backend/sync.ts`). The comment in `supabase/migrations/20261125200000_set_end_reason.sql` says `'user'` covers **End set**, **Finish attempt**, and a challenge timer or pause.

`HistoryStore.add` does not write a session whose `summary.totalReps` is 0 (no detected reps). Solo upload also skips those records (`skipReason` returns `'no reps'`). Zero-rep challenge attempts are still uploaded, because they use the attempt (`src/battles/uploadQueue.ts`).

Two nearby constants are easy to confuse with an idle timeout, and neither ends the set:

- `detectorConfig.json` `maxGapMs` (2500) only limits a detector gap when deciding whether a delayed motion still counts as a rep.
- `FACE_LOST_WARNING_MS` (2500) only drives the "Can't see your face" status.

`finish()` is single-flight (`finishing.current`). `SessionScreen.end()` also sets `done.current`, so auto-end and a tap cannot save twice. That path was tightened in [PR #120](https://github.com/jackroseman/pushup-counter/pull/120).

No SQL function reads `max_reps_idle_end_s`. It is stored in the `async_battle_defaults` JSON and consumed only by the client.

## Goals and non-goals

**Goals**

- Ordinary sets and max-reps challenge attempts share one idle rule: 3 seconds with no counted push-up, then a 5-second countdown, then end through the existing `end()` and `finish()` path.
- The two durations are stored in `public.app_settings` as `set_idle_warn_after_s` and `set_idle_countdown_s`, with bundled fallbacks in `DEFAULT_APP_SETTINGS`.
- The clock starts only after the first counted rep. Only counted reps reset it. Shallow detected reps do not.
- The set bar reuses the existing `Ends in N…` line and styling during the countdown.
- `max_reps_idle_end_s` is removed from `app_settings`, from `parseAsyncBattleDefaults`, and from the session clock. No leftover field or fallback that still reads the old key.
- **End set** and tilt-end still work. Tilt still records `'tilt'` and still shows the phone-moved screen when the set is saved.
- Timed challenge attempts still end at the duration. `max_reps_cap_s` (10 minutes) stays.
- Server counting does not change. Uploads do not start rejecting a long gap after the last rep.

**Non-goals**

- A Settings control that lets the person pick the durations.
- Putting the durations in `detectorConfig.json` or in user `Settings` (`countOutLoud` only).
- A new `endReason` value.
- Changing how reps are counted, or changing timed challenge rules.
- A new native build.
- Ending the set when the face is lost. That warning stays a status only.
- Grandfathering open max-reps challenges onto the old 15-second rule. The idle value is not stored on the challenge row today, and this RFC does not add that.

## User experience

There is no new screen and no new setting.

The person still places the phone, waits through the 3-2-1 countdown, and does push-ups as they do today. After Go, and until the first counted rep, the idle clock does not run. They can take time to get into position. **Start over** remains available while `detected === 0`.

Once a rep has counted, if they stop and leave the phone flat, nothing changes for 3 seconds. Then the set bar title replaces the elapsed time with the existing max-reps line, counting down from 5: `Ends in 5…`, then `Ends in 4…`, through `Ends in 1…`. For an ordinary set 3, that looks like `Set 3 · Ends in 5…`. For a max-reps attempt, it looks like `Challenge · Ends in 5…`. No new copy is introduced.

Any counted push-up during the quiet period or the countdown cancels the warning and restarts the 3-second quiet period. Shallow detected reps do not.

When the countdown reaches 0, the set ends the same way a tap on **End set** (or **Finish attempt**) does. The phone speaks the done line and shows the normal summary. Because the clock started after a counted rep, this auto-end always has at least one counted rep, and the set is saved and synced. Tilt still wins if they pick the phone up first: they see "Your phone moved." and `endReason` is `'tilt'`.

A timed challenge attempt is unchanged. It still shows the duration countdown and ends when that clock runs out. The 10-minute max-reps cap is also unchanged. A max-reps attempt with no counted rep no longer auto-ends 15 seconds after Go. It stays open until the person taps **Finish attempt**, the phone tilts, or the 10-minute cap is reached.

The pictures below are MOCKUP frames. They use the counting and summary layouts from `SessionScreen` and `SummaryScreen`, the colors and type sizes in `src/ui/tokens.ts`, and the existing `Ends in N…` line from `battleClockText`. Inter stands in for SF Pro, as in the rebrand frames. The native iPhone chrome (status bar icons, home indicator) is drawn, not captured from a device. Regenerate them with `node docs/rfcs/assets/0007/src/capture.js`.

After Go, and during the 3-second quiet period after the last counted rep, the set bar still shows the elapsed time. Nothing else on the screen changes.

![MOCKUP: An ordinary set with no idle warning. The title is Set 3 · 0:42.](assets/0007/mockup-ordinary-counting.png)

After 3 seconds with no counted push-up, the elapsed time in the set bar is replaced by the existing countdown line, starting at `Ends in 5…`. The counter, the live depth chart, and **End set** stay as they are. There is no extra banner, color shift, or new copy.

![MOCKUP: An ordinary set during the idle countdown. The title is Set 3 · Ends in 5…](assets/0007/mockup-ordinary-ends-in-5.png)

The number in that line counts down once a second, through `Ends in 1…`.

![MOCKUP: The ordinary-set title bar counting down from Ends in 5… to Ends in 1…](assets/0007/mockup-ordinary-countdown-strip.png)

A max-reps attempt uses the same countdown in the same place. The title is `Challenge · Ends in 5…`, the button is **Finish attempt**, and the "N to beat" line still appears when it would today.

![MOCKUP: A max-reps challenge attempt during the idle countdown. The title is Challenge · Ends in 5…, and the button is Finish attempt.](assets/0007/mockup-challenge-ends-in-5.png)

When the countdown reaches 0, the set ends through the existing **End set** path. The person sees the normal summary for that set. The phone already speaks `Done. N pushups` when a set finishes. There is no haptic, and the countdown itself is silent. A spoken countdown or a light haptic on each remaining second is an optional later addition, not part of this RFC.

![MOCKUP: The normal set summary after the idle countdown reaches 0.](assets/0007/mockup-summary.png)

A zero-rep discard has no screen. Under the accepted start rule, an idle auto-end always has at least one counted rep, so it always opens this summary. If an ordinary set ended with no counted reps some other way, the session would close with no summary.

## Proposal

Use one shared idle helper for ordinary sets and max-reps attempts.

### 1. Store the two durations in `app_settings`

Add two top-level `public.app_settings` rows:

- `set_idle_warn_after_s`, seeded at 3
- `set_idle_countdown_s`, seeded at 5

Parse each as an integer from 1 to 60, otherwise the bundled fallback in `DEFAULT_APP_SETTINGS`. Do not put these fields inside `async_battle_defaults`. That object is for challenge rules other than this shared session idle.

The client reads both values through the existing `fetchAppSettings` path (`useBackend().appSettings`). `SessionRoute` today only passes user `Settings` into `SessionScreen`. The implementation should pass `setIdleWarnAfterS` and `setIdleCountdownS` into the session for every set, including challenge attempts. `ChallengeRoutes` should stop passing `idleEndS: d.maxRepsIdleEndS`.

If settings have not been fetched yet, or the phone is offline, use the bundled 3 and 5.

### 2. Retire `max_reps_idle_end_s`

In the same implementation migration:

- Insert the two new keys.
- Remove `max_reps_idle_end_s` from the current `async_battle_defaults` JSON (`jsonb - 'max_reps_idle_end_s'`). Update that row's description so it no longer mentions the old idle duration.
- Remove `maxRepsIdleEndS` from `AsyncBattleDefaults`, from `parseAsyncBattleDefaults`, from `DEFAULT_APP_SETTINGS`, from `ChallengeRoutes`, and from tests. Do not keep a parser fallback that still reads `max_reps_idle_end_s`.
- Replace `idleEndS` on the session clock with the two shared durations. `battleEndReason` and `battleClockText` (or a shared helper they call) should implement the 3-second quiet period plus the 5-second countdown for max-reps. Timed attempts still end only at the duration. `max_reps_cap_s` is unchanged.
- Update the product docs that still say max-reps auto-ends after about 15 seconds (`docs/battles/SPEC.md`, `docs/battles/ARCHITECTURE.md`).

No RPC or trigger currently reads `max_reps_idle_end_s`, so retiring the key does not change a database rule.

### 3. End the set on the phone

Keep the 250 ms clock in `useSession`. Track the time of the last **counted** rep, using the same live counted-rep rule the phone already uses (`liveCount`). Do not use detector reps that did not count.

- If there has not yet been a counted rep, do not start the idle clock.
- After the last counted rep, wait `set_idle_warn_after_s` seconds with no new counted rep. Show no countdown during this quiet period.
- Then show `Ends in N…` for `set_idle_countdown_s` seconds, counting down from 5 to 1 with the existing line and styling.
- When that countdown reaches 0 (8 seconds after the last counted rep, with the seeded values), set `autoEnd` and let `SessionScreen` call `end()`, as it already does for challenge auto-end and for tilt.
- A counted rep at any point in the quiet period or the countdown cancels the warning and restarts the quiet period.

Store an idle auto-end as `endReason: 'user'`, the same as **End set** and as a challenge pause today. Do not add `'idle'` to the database constraint or to `validateBattleSet`.

`countingTitle` in `src/session/sessionView.ts` currently uses `battleClock` only when `isBattle` is true. Extend it so an ordinary set can show `Set N · Ends in 5…` in place of the elapsed clock during the countdown.

### 4. Zero-rep discard, and why idle does not hit it

An ordinary set with no counted reps is discarded with no summary. Under the accepted start rule, the idle clock does not run until the first counted rep, so an idle auto-end always has at least one counted rep and is saved. The discard rule is a backstop. It should not fire for idle auto-end.

Do not change zero-rep challenge uploads. A max-reps attempt with no counted reps is still uploaded if the person finishes it by hand or hits the cap, because that uses the attempt.

`notifyHistoryChanged()` already runs after a successful save. A saved set with counted reps can affect daily-reminder eligibility the same way a manual **End set** does.

## Data model and RPC/view changes

The durations are product configuration in `app_settings`, not a counting rule and not a new table.

- **Migration.** Insert `set_idle_warn_after_s` (3) and `set_idle_countdown_s` (5). Remove `max_reps_idle_end_s` from `async_battle_defaults`. No new columns, views, or RPCs. `end_reason` stays `'user' | 'tilt'`. `max_reps_cap_s` stays.
- **Client mirror.** Add `setIdleWarnAfterS` and `setIdleCountdownS` to `AppSettings` and `DEFAULT_APP_SETTINGS`. Delete `maxRepsIdleEndS`.
- **Why the phone ends the set.** The values live in `app_settings`, and the client uses a fallback when offline. The set has to end during the live session, so the timer stays in `useSession`. `judgeSet` and the submit-set path do not grow a check that rejects a long gap after the last rep. Older clients can still upload a set that someone ended by hand much later, and the upload window stays two hours (`MAX_SET_MS`).

The idle rule is not snapshotted onto a challenge row. It is read at session start, as `max_reps_idle_end_s` is today.

## Testing

Follow the testing philosophy in [docs/developer-guide.md](../developer-guide.md#testing-philosophy): test behavior, not plumbing.

- Clock helper tests (extend `__tests__/battles.test.ts` or a shared helper) for the shared rule, used by both ordinary sets and max-reps:
  - no idle clock, and no end, before the first counted rep, including a long pause after Go
  - after a counted rep, no countdown and no end during the 3-second quiet period
  - the countdown shows `Ends in 5…` through `Ends in 1…` in the 5 seconds after that
  - the set ends when the countdown reaches 0 (8 seconds after the last counted rep)
  - a counted rep in the quiet period or during the countdown cancels the warning and restarts the quiet period
  - a shallow detected rep does not start the clock and does not reset it
- Timed attempts still end at the duration and never use the shared idle rule. Max-reps still ends at `max_reps_cap_s`.
- `parseAppSettings` accepts integers from 1 to 60 for both new keys, falls back to 3 and 5 when a value is missing or out of range, and no longer exposes `maxRepsIdleEndS`. A leftover `max_reps_idle_end_s` in an old `async_battle_defaults` payload is ignored.
- `HistoryStore` still skips 0-detected-rep records. Solo `skipReason` is still `'no reps'`. Challenge 0-rep uploads are unchanged.
- Idle auto-end keeps `endReason: 'user'`. If tilt trips first, the record is `'tilt'`.
- `countingTitle` shows `Ends in N…` on an ordinary set only during the countdown, and shows the elapsed clock before that.
- Existing counting parity and `validateBattleSet` end-reason tests stay green. No new server counting cases, because counting does not change.

Device cases once a preview is available, in Pushup Dev: leave the phone flat after the last counted rep and confirm the 3-second quiet period, the 5-second countdown, and the save; do a slow set with counted-rep gaps under 8 seconds and confirm it is not cut off; do a shallow-only pause and confirm the clock does not start; pick the phone up during the countdown and confirm the phone-moved screen; start a max-reps attempt and confirm the same 3-plus-5 rule, and that a timed attempt is unchanged. Do not start an EAS build for this work.

## Rollout and migration

- The `app_settings` changes land on staging when the implementation merges to `dev`, and on production when the release merges to `main`. This RFC PR has no migration.
- **OTA-safe.** This is JavaScript session behavior plus settings rows. It does not add or change native modules or the app config, so the native fingerprint should not change. Do not start an EAS build unless something unexpected in implementation would change native code, and only with Sunny's OK.
- Already-installed builds that have not received the update keep today's behavior. Ordinary sets end only by **End set** or tilt. Max-reps attempts still use a 15-second pause from Go (or from the last detected rep), because those clients still bundle `maxRepsIdleEndS: 15` and will fall back to it once the server key is gone. New clients use the two new keys when present, and the bundled 3 and 5 when they are not. They do not read the old key.
- After the update, every new ordinary set and every new max-reps attempt uses the shared rule. Attempts already uploaded stay as recorded. Open challenges are not grandfathered onto the old 15-second rule. The idle value is not stored on the challenge, and this RFC does not add a snapshot. See [Blast radius](#blast-radius).
- Production is unchanged until a later `dev` → `main` release. The completing implementation PR, and the release PR, should say `Closes #121`. This RFC PR must not.

## Alternatives

- **Do nothing.** People keep ending ordinary sets by hand or by picking up the phone, and max-reps stays at 15 seconds from Go. Rejected. Sunny asked for auto-end, then chose the 3-plus-5 shared rule.
- **Leave `max_reps_idle_end_s` at 15 and add a separate ordinary-set key.** This was the first recommendation in the draft RFC. Superseded the same day. Sunny chose to share the 3-plus-5 rule and retire the old key.
- **Put the durations only in `detectorConfig.json`.** That file is detector algorithm parameters. `maxGapMs` is already easy to mistake for an idle timeout. Rejected.
- **Start the timer at Go, as max-reps does today.** A casual set often has a pause after "Go" while the person gets into position. Rejected. Sunny chose to start after the first counted rep, and to use that same start rule for max-reps.
- **Reset the clock on every detected rep, including shallow ones.** That is what `lastRepAt` does today. Rejected. Sunny chose counted reps only.
- **Add `endReason: 'idle'`.** That would need a check-constraint change, Edge Function validation, and a `toSetPayload` update, for analytics only, unless we also want a distinct summary screen. Rejected. Sunny chose to keep `'user'`.
- **A Settings slider for the durations.** Sunny asked for config values with the rest of the product defaults, not a user-facing control. Out of scope.
- **Snapshot the old 15-second rule onto open max-reps challenges.** That would need a new column or a per-challenge copy of the idle settings, which do not exist today. Rejected. New attempts after the update use the shared rule.

## Blast radius

Proved against current tests on `origin/dev` (`a0662ab`): `__tests__/battles.test.ts`, `__tests__/appSettings.test.ts`, `__tests__/history.test.ts`, and `__tests__/setValidation.test.ts` (45 tests, all passing).

- **Records and progress.** An auto-ended set with counted reps is a normal saved set. It affects Today, You, streaks, goals, and backup sync, the same way **End set** does.
- **Zero-rep idle.** With the accepted start rule, idle auto-end always includes at least one counted rep, so it is saved. The ordinary-set discard backstop should not run. Do not apply a discard rule to challenge attempts.
- **Max-reps scoring and fairness.** The format is still "as many counted reps as you can." The change is when the attempt ends, not how a rep is scored. The window after the last counted rep shrinks from 15 seconds to 8, the clock no longer starts at Go, and shallow reps no longer keep the attempt open. A max-reps player who never gets a counted rep will not be auto-ended 15 seconds after Go. They stay until **Finish attempt**, tilt, or the 10-minute cap. Timed challenges and `max_reps_cap_s` are unchanged.
- **Challenges in flight.** Open max-reps challenges are not grandfathered. If one participant already recorded an attempt under the old 15-second, start-at-Go, any-detected-rep rule, a later opponent on the updated app uses 3-plus-5 after the first counted rep. Already uploaded attempts are not rewritten. Until every install has the OTA, mixed clients can meet in the same challenge: old clients keep the bundled 15-second rule, new clients use 3-plus-5. This is the same live-settings pattern as today, but the behavior change is larger.
- **Double-save.** Keep the existing `finishing.current` and `done.current` guards from [PR #120](https://github.com/jackroseman/pushup-counter/pull/120).
- **Notifications.** `finish()` already calls `notifyHistoryChanged()`. Only a saved set with reps can change daily-reminder eligibility.
- **Server validation.** `endReason` stays `'user'` or `'tilt'`. Do not add a server check that rejects a long tail after the last rep, or older clients will fail uploads.
- **Counting reliability ([#82](https://github.com/jackroseman/pushup-counter/issues/82), RFC 0002 / [PR #89](https://github.com/jackroseman/pushup-counter/pull/89)).** If face tracking misses a rep that should have counted, the idle clock will not reset and can fire earlier than the person expects. That is a real interaction, not a blocker for this RFC. It matters more now that only counted reps reset the clock.

## Decisions

Sunny answered the open questions on 2026-11-30, and then chose to share the new rule with max-reps and retire `max_reps_idle_end_s`.

1. **Timing.** After 3 seconds with no counted push-up, show a warning that counts down for 5 seconds (`Ends in 5…` through `Ends in 1…`). When the countdown reaches 0, end the set through the existing **End set** path. Total idle is 8 seconds.
2. **Start.** The clock does not run until the first counted rep. A set does not auto-end while the person is getting into position.
3. **What resets the clock.** Only counted reps. Shallow detected reps do not start or reset it.
4. **Countdown.** Yes. Reuse the existing max-reps `Ends in N…` line and styling.
5. **Zero-rep sets.** An ordinary set with no counted reps is discarded with no summary. Under decision 2, an idle auto-end always has a counted rep, so it is saved. Challenge attempts with no counted reps are still uploaded, because they use the attempt.
6. **`endReason`.** Keep `'user'`, recorded the same way as **End set**.
7. **Settings keys.** Use two top-level `app_settings` keys, with bundled fallbacks: `set_idle_warn_after_s` = 3 and `set_idle_countdown_s` = 5. Max-reps challenges use this same rule. Retire `max_reps_idle_end_s` (15). Do not leave a dead key or a code path that still reads it. `max_reps_cap_s` stays.

## Open questions

None.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-30 | RFC opened from [#121](https://github.com/jackroseman/pushup-counter/issues/121). | Grok Bot |
| 2026-11-30 | After 3 seconds with no counted push-up, show a 5-second `Ends in N…` countdown, then end the set. Total idle is 8 seconds. | Sunny |
| 2026-11-30 | The idle clock starts only after the first counted rep, not at Go. | Sunny |
| 2026-11-30 | Only counted reps start or reset the clock. Shallow detected reps do not. | Sunny |
| 2026-11-30 | Show the existing `Ends in N…` countdown line. | Sunny |
| 2026-11-30 | An ordinary set with no counted reps is discarded with no summary. Idle auto-end does not hit this path, because the clock starts after the first counted rep. Challenge 0-rep uploads stay. | Sunny |
| 2026-11-30 | Idle auto-end uses `endReason: 'user'`, the same as **End set**. | Sunny |
| 2026-11-30 | Store the rule as `set_idle_warn_after_s` (3) and `set_idle_countdown_s` (5). Max-reps uses the same keys. Retire `max_reps_idle_end_s`. Timed challenges and `max_reps_cap_s` are unchanged. Open challenges are not grandfathered onto the old 15-second rule. | Sunny |
