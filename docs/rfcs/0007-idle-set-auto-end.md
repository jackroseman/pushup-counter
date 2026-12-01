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

End an ordinary set after a configurable idle time with no push-ups, the same way **End set** does today. The duration, called X in this RFC, lives in `public.app_settings` as `set_idle_end_s`, with a bundled fallback in `src/backend/appSettings.ts`. The phone still ends the set, because that has to happen during the session.

This is the design for [#121](https://github.com/jackroseman/pushup-counter/issues/121), from Sunny. Max-reps challenge attempts already auto-end after a pause. Ordinary sets do not.

The recommended default for X is 15 seconds, matching today's max-reps idle default. The two values stay as separate keys so they can change independently. The ordinary-set timer starts only after the first detected rep, not at Go. Challenge clocks do not change.

This is an over-the-air app change plus a one-row `app_settings` migration. It does not need a new native build. Production stays untouched until a later release to `main`.

## Problem and evidence

[#121](https://github.com/jackroseman/pushup-counter/issues/121) is a feature request from Sunny (owner):

> I want to create an issue that sets should end after no pushups are done after X seconds where X is stored in a config file along with the rest of the configs.

An ordinary set stays open until the person taps **End set** or the phone stops lying flat. If they finish their reps and leave the phone on the floor, the set does not end on its own.

Today a set can end in three ways, all of which go through `SessionScreen`'s `end()` into `useSession().finish()`:

1. **Manual.** The person taps **End set**, or **Finish attempt** in a challenge (`src/screens/SessionScreen.tsx`).
2. **Tilt.** While the phase is `active`, `TiltMonitor` trips if the phone is no longer flat. `useSession` sets `endReason` to `'tilt'` and `endedByTilt: true` (`src/session/useSession.ts`, `src/core/tilt.ts`). The summary then uses `SetEndedScreen` ("Your phone moved.") instead of the normal summary (`src/navigation/routes/SummaryRoute.tsx`).
3. **Challenge auto-end only.** A 250 ms clock in `useSession` runs only when a `battle` is present. It calls `battleEndReason` and `battleClockText` (`src/battles/battleClock.ts`). A timed attempt ends at the duration. A max-reps attempt ends after `idleEndS` seconds with no rep, or at `capS`. In the last five seconds of a max-reps pause, the set bar shows `Ends in N…`.

The max-reps idle clock starts at Go if there has been no rep yet (`lastRepAt ?? goAt`). `lastRepAt` updates in `onRep` for every detector rep, including ones that do not count. Challenge auto-ends are stored as `endReason: 'user'`. The database only allows `'user'` or `'tilt'` (`public.sets.end_reason`, `supabase/functions/_shared/setValidation.ts`, `toSetPayload` in `src/backend/sync.ts`). The comment in `supabase/migrations/20261125200000_set_end_reason.sql` says `'user'` covers **End set**, **Finish attempt**, and a challenge timer or pause.

`HistoryStore.add` does not write a session whose `summary.totalReps` is 0 (no detected reps). Solo upload also skips those records (`skipReason` returns `'no reps'`). Zero-rep challenge attempts are still uploaded, because they use the attempt (`src/battles/uploadQueue.ts`).

Two nearby constants are easy to confuse with an idle timeout, and neither ends the set:

- `detectorConfig.json` `maxGapMs` (2500) only limits a detector gap when deciding whether a delayed motion still counts as a rep.
- `FACE_LOST_WARNING_MS` (2500) only drives the "Can't see your face" status.

`finish()` is single-flight (`finishing.current`). `SessionScreen.end()` also sets `done.current`, so auto-end and a tap cannot save twice. That path was tightened in [PR #120](https://github.com/jackroseman/pushup-counter/pull/120).

## Goals and non-goals

**Goals**

- An ordinary set ends by itself after X seconds with no new push-up, through the existing `end()` and `finish()` path.
- X is stored in `public.app_settings` as `set_idle_end_s`, with the same bundled fallback pattern as the other product defaults in `src/backend/appSettings.ts`.
- **End set** and tilt-end still work. Tilt still records `'tilt'` and still shows the phone-moved screen.
- Timed challenge attempts still end at the duration. Max-reps attempts still use `max_reps_idle_end_s` and `max_reps_cap_s`.
- Server counting does not change. Uploads do not start rejecting a long gap after the last rep.

**Non-goals**

- A Settings control that lets the person pick X.
- Putting X in `detectorConfig.json` or in user `Settings` (`countOutLoud` only).
- A new `endReason` value, unless question 6 is answered the other way.
- Changing how reps are counted, or changing challenge format rules.
- A new native build.
- Ending the set when the face is lost. That warning stays a status only.

## User experience

There is no new screen and no new setting. The person still places the phone, waits through the 3-2-1 countdown, and does push-ups as they do today.

After the first detected rep, if they stop and leave the phone flat, the set stays open for X seconds. In the last five seconds, the set bar title replaces the elapsed time with the existing max-reps line, `Ends in N…`. For set 3, that looks like `Set 3 · Ends in 3…`. No new copy is introduced.

When the idle time runs out, the set ends the same way a tap on **End set** does. The phone speaks the done line and shows the normal summary. A set with detected reps is saved and synced. Tilt still wins if they pick the phone up first: they see "Your phone moved." and `endReason` is `'tilt'`.

The timer does not start at Go. If they have not done a push-up yet, the set stays open until they tap **End set**, pick up the phone, or do a first rep and later go idle. **Start over** remains available while `detected === 0`.

Challenge attempts are unchanged. A timed attempt still shows the countdown and ends at the duration. A max-reps attempt still uses its own idle and cap, and still starts that idle clock at Go.

No MOCKUP frames are attached. The only visible change on the counting screen is the existing `Ends in N…` line, shown on an ordinary set in the last five seconds of the pause.

## Proposal

Reuse the session auto-end path that max-reps already uses, with a separate duration and a later start.

### 1. Store X in `app_settings`

Add a new `public.app_settings` row, `set_idle_end_s`, as an integer number of seconds. Seed it at 15, the same number max-reps already uses. Parse it the same way `max_reps_idle_end_s` is parsed: an integer from 5 to 120, otherwise the bundled fallback in `DEFAULT_APP_SETTINGS`.

Do not put this field inside `async_battle_defaults`. That object is for challenge rules. `set_idle_end_s` is a session default, next to other top-level keys such as `upload_grace_s`.

The client reads the value through the existing `fetchAppSettings` path (`useBackend().appSettings`). `SessionRoute` today only passes user `Settings` into `SessionScreen`. The implementation should also pass `setIdleEndS`, the same way `ChallengeRoutes` already passes `idleEndS` and `capS`.

If settings have not been fetched yet, or the phone is offline, use the bundled 15-second fallback.

### 2. End the set on the phone

Keep the 250 ms clock in `useSession`. For an ordinary set, once `lastRepAt` is set, end the set when `now - lastRepAt` is at least `setIdleEndS` seconds. Set `autoEnd` and let `SessionScreen` call `end()`, as it already does for challenge auto-end and for tilt.

Do not start this clock from Go. `lastRepAt` stays `null` until the first detector rep, and the ordinary-set check does nothing until then.

`lastRepAt` already updates on every detector rep, including shallow reps that do not count. That is the definition of "no push-ups" this RFC uses. A string of shallow reps keeps the set open.

Extract the pause math so ordinary sets and max-reps attempts share one helper, and pass each its own duration and start rule. Timed attempts and the max-reps cap stay as they are.

Store an idle auto-end as `endReason: 'user'`, the same as a challenge pause today. Do not add `'idle'` to the database constraint or to `validateBattleSet`.

### 3. Show `Ends in N…` in the set bar

When five or fewer seconds remain, put the existing `battleClockText` idle line into the ordinary-set title. `countingTitle` in `src/session/sessionView.ts` currently uses `battleClock` only when `isBattle` is true. Extend it so an ordinary set can show `Set N · Ends in 3…` in place of the elapsed clock.

Do not invent new copy.

### 4. Leave empty and challenge behavior alone

Because the timer starts after the first detected rep, an ordinary idle end always has at least one detected rep, so `HistoryStore.add` will save it. If that start rule later changes, a 0-rep ordinary idle end should close the session as **Close** does when `detected === 0` (no summary, no save), not as a challenge attempt. Zero-rep challenge uploads stay as they are.

`notifyHistoryChanged()` already runs after a successful save. A saved set with reps can affect daily-reminder eligibility the same way a manual **End set** does.

## Data model and RPC/view changes

The duration is product configuration in `app_settings`, not a counting rule and not a new table.

- **Migration.** Insert `set_idle_end_s` into `public.app_settings`, with value `15` and a short description. No new columns, views, or RPCs. `end_reason` stays `'user' | 'tilt'`.
- **Client mirror.** Add `setIdleEndS` to `AppSettings` and `DEFAULT_APP_SETTINGS`, and parse the new key in `parseAppSettings`.
- **Why the phone ends the set.** Business values already live in `app_settings` and the client uses a fallback when offline. The set has to end during the live session, so the timer stays in `useSession`, just as max-reps idle already does. `judgeSet` and the submit-set path do not grow a check that rejects a long gap after the last rep. Older clients can still upload a set that someone ended by hand much later than X, and the upload window stays two hours (`MAX_SET_MS`).

## Testing

Follow the testing philosophy in [docs/developer-guide.md](../developer-guide.md#testing-philosophy): test behavior, not plumbing.

- Extend the clock helper tests in `__tests__/battles.test.ts` (or a shared helper test) for the ordinary-set rule: no end before X seconds after the last detected rep, end at X, a new detected rep resets the timer, and no end when `lastRepAt` is still `null`.
- When `set_idle_end_s` and `max_reps_idle_end_s` differ, timed and max-reps clocks still follow the challenge values, not the ordinary-set value.
- `parseAppSettings` accepts an integer from 5 to 120, and falls back when the value is missing or out of range (`__tests__/appSettings.test.ts`).
- `HistoryStore` still skips 0-rep records. Solo `skipReason` is still `'no reps'`. Challenge 0-rep uploads are unchanged.
- Idle auto-end keeps `endReason: 'user'`. If tilt trips first, the record is `'tilt'`.
- `countingTitle` shows `Ends in N…` on an ordinary set in the last five seconds, and shows the elapsed clock before that.
- Existing counting parity and `validateBattleSet` end-reason tests stay green. No new server counting cases, because counting does not change.

Device cases once a preview is available, in Pushup Dev: leave the phone flat after the last rep and confirm the set ends at X; do a slow set with gaps under X and confirm it is not cut off; pick the phone up during the pause and confirm the phone-moved screen. Do not start an EAS build for this work.

## Rollout and migration

- The `app_settings` insert lands on staging when the implementation merges to `dev`, and on production when the release merges to `main`. This RFC PR has no migration.
- **OTA-safe.** This is JavaScript session behavior plus a settings row. It does not add or change native modules or the app config, so the native fingerprint should not change. Do not start an EAS build unless something unexpected in implementation would change native code, and only with Sunny's OK.
- Already-installed builds that have not received the update keep today's behavior: ordinary sets end only by **End set** or tilt. They ignore the new settings key. New clients use it when present, and the bundled 15-second fallback when it is not.
- Production is unchanged until a later `dev` → `main` release. The completing implementation PR, and the release PR, should say `Closes #121`. This RFC PR must not.

## Alternatives

- **Do nothing.** People keep ending ordinary sets by hand or by picking up the phone. Rejected as the default, because Sunny asked for auto-end, but it remains an option if this RFC is not accepted.
- **Reuse `max_reps_idle_end_s` for ordinary sets.** One number to tune, and the first seed can still be 15. Rejected as the default, because a later change to casual-set idle would also change challenge rules. The values can start the same and stay as two keys.
- **Put X only in `detectorConfig.json`.** That file is detector algorithm parameters. `maxGapMs` is already easy to mistake for an idle timeout. Rejected.
- **Start the ordinary-set timer at Go, as max-reps does.** A competitive attempt can reasonably end if the person never starts. A casual set often has a pause after "Go" while they get into position. Rejected as the default. See question 2.
- **Add `endReason: 'idle'`.** That would need a check-constraint change, Edge Function validation, and a `toSetPayload` update, for analytics only, unless we also want a distinct summary screen. Today's challenge pauses already use `'user'`. Rejected as the default. See question 6.
- **A Settings slider for X.** Sunny asked for a config value with the rest of the product defaults, not a user-facing control. Out of scope.

## Blast radius

Proved against current tests on `origin/dev` (`a0662ab`): `__tests__/battles.test.ts`, `__tests__/appSettings.test.ts`, `__tests__/history.test.ts`, and `__tests__/setValidation.test.ts` (45 tests, all passing).

- **Records and progress.** An auto-ended set with reps is a normal saved set. It affects Today, You, streaks, goals, and backup sync, the same way **End set** does.
- **Zero-rep idle.** With the recommended start rule, this should not happen for ordinary sets. If it did, `finish()` would still build a record and today's `SessionRoute` would go to the summary, but `HistoryStore.add` would drop it and solo sync would not upload it. The proposal is to close that case like **Close** instead. Do not apply a discard rule to challenge attempts.
- **Challenges and turns.** Ordinary-set idle must not run on top of a timed attempt. Max-reps must keep its own idle and cap.
- **Double-save.** Keep the existing `finishing.current` and `done.current` guards from [PR #120](https://github.com/jackroseman/pushup-counter/pull/120).
- **Notifications.** `finish()` already calls `notifyHistoryChanged()`. Only a saved set with reps can change daily-reminder eligibility.
- **Server validation.** `endReason` stays `'user'` or `'tilt'`. Do not add a server check that rejects a long tail after the last rep, or older clients will fail uploads.
- **Counting reliability ([#82](https://github.com/jackroseman/pushup-counter/issues/82), RFC 0002 / [PR #89](https://github.com/jackroseman/pushup-counter/pull/89)).** If face tracking misses reps, `lastRepAt` will not move and the idle timer can fire mid-set. That is a real interaction, not a blocker for this RFC.

## Open questions

1. **What is X?** The duration in seconds for an ordinary-set idle end.
   - Options: 15 seconds, matching the max-reps default; another integer from 5 to 120
   - Recommended: 15 seconds. It is already the max-reps default and sits in the allowed parse range. This is a starting value, not a claim about how long a typical rest is.

2. **When does the timer start?** From Go, even if there has been no rep, or only after the first push-up?
   - Options: start at Go, like max-reps; start only after the first detected rep
   - Recommended: start only after the first detected rep. A casual set often has a pause after the countdown while the person gets into position. Starting at Go with a 15-second X would end some sets before the first push-up.

3. **What counts as a push-up for the idle timer?** Detected reps, or only counted reps?
   - Options: every detector rep, including shallow ones that do not count; only reps that count
   - Recommended: every detector rep. That is what `lastRepAt` already does. A slightly shallow set should not be cut off because those reps did not count.

4. **Should the set bar show `Ends in N…` in the last five seconds?**
   - Options: yes, reuse the existing max-reps line; no, end with no countdown
   - Recommended: yes. The copy is already in the app, and it is plain.

5. **If idle fires with zero detected reps, what happens?** This only comes up if question 2 is "start at Go."
   - Options: close as if the person discarded the set (no summary, no save); go to the summary anyway
   - Recommended: close as if discarded. `HistoryStore` would not save a 0-rep ordinary set, and a summary that then vanishes from history is confusing. Do not change zero-rep challenge uploads.

6. **What `endReason` should an idle auto-end use?**
   - Options: keep `'user'`, as challenge pauses do today; add a new `'idle'` value
   - Recommended: keep `'user'`. Adding `'idle'` needs a database constraint change, Edge Function validation, and a payload change, and there is no distinct idle summary in this proposal.

7. **One key shared with max-reps, or a separate `set_idle_end_s`?**
   - Options: reuse `async_battle_defaults.max_reps_idle_end_s`; add a separate top-level `set_idle_end_s`
   - Recommended: a separate `set_idle_end_s`. The first seed can still be 15. A later change to casual-set idle should not silently change challenge rules.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-30 | RFC opened from [#121](https://github.com/jackroseman/pushup-counter/issues/121). | Grok Bot |
