---
rfc: 8
title: "Show who has accepted a challenge, and void it if no one does"
status: In review
author: "Grok Bot"
created: 2026-11-30
updated: 2026-11-30
issues: [123]
owner: "Sunny (Jack Roseman)"
---

# RFC 0008: Show who has accepted a challenge, and void it if no one does

## Summary

Show whether each person in a challenge has accepted, on every screen that lists that challenge. A 1-on-1 that nobody else accepts ends as Expired and never counts as a win or a loss.

Invites expire after 3 days, or at the challenge end if that comes first. The two challenges already pending in production keep their current end dates.

This is the design for [#123](https://github.com/jackroseman/pushup-counter/issues/123), from Sunny, including the answers recorded in [Decisions](#decisions). The back end already voids a never-accepted 1-on-1 when the invite expires. The gap is the UI, which can say **You lead** while the other person has not joined, and the long invite window on new challenges, which today stays open until the challenge ends.

This is an over-the-air app change plus an `app_settings` and `create_challenge` migration. It does not need a new native build. Production stays untouched until a later release to `main`.

## Problem and evidence

[#123](https://github.com/jackroseman/pushup-counter/issues/123) is a feature request and a presentation bug, from Sunny (owner) in the production app:

> Also this challenge that I have with Jesse in prod. He hasn't accepted yet? It's not really clear. Write up a ticket to improve this. I think at a minimum it should tell the user if the challenge was accepted by the other users in the challenge. Perhaps with an expiration. Like what would happen if he never accepts? Would that count as a win? We wouldn't want that to

> I shouldn't need to click into the challenge to know if he has not accepted it. Maybe a badge showing that in the different places we show challenges in the UI.

The production detail screen for that 30-day Most reps challenge looks like the contest is already on:

![Current production detail: You 193 vs Jesse Gold with a dash, and the line You lead · 27 days left](assets/0008/current-detail.png)

A read-only check of production found the challenge still `pending`, the creator `accepted`, and Jesse `invited` with `responded_at` null. `invite_expires_at` equals `ends_at`: December 28, 2026, 12:00 AM ET. `finalize_challenges` will expire both the invite and the challenge at that time, write no `challenge_results`, and store the outcome as Expired, not a win. People can miss that rule, because the status line already says **You lead**.

At the time of [#123](https://github.com/jackroseman/pushup-counter/issues/123) there were two pending most-reps challenges with an open invite, two active challenges with no pending invites, eight completed, five cancelled, and two expired. Both expired challenges have no result rows.

How the misleading line is produced:

- `create_challenge` inserts the creator as `accepted` and each named friend as `invited`. The challenge stays `pending` until two people have accepted (`tg_participant_after` in `supabase/migrations/20261101150000_battles_phase3.sql`).
- The creator can still log qualifying most-reps sets in the window while the challenge is `pending`. Those sets feed live standings.
- `my_open_challenges` (`supabase/migrations/20261127220000_challenge_open_and_records.sql`) sets `status_key` to `you_lead` when the kind is `total`, you can do push-ups, and you are the only accepted person with a score. `formatStatusLine` then shows **You lead · 27 days left**. Because `can_do_push_ups` is true, `isMyTurn` is true, so the row appears under **Your turn**, not **Waiting**.
- `headScore` renders `–` for `status === 'invited'` (`src/battles/challengeView.ts`). `standings()` already has an **Invited** note, but the head-to-head layout does not use it. The dash looks like a missing score.
- The friend profile uses **Your turn** for the same row (`src/battles/friendsView.ts`). Today hides the Waiting section (`showWaiting={false}` in `TodayScreen.tsx`).

Invites already have an `invite_expires_at` column. `create_challenge` sets it to the challenge end. The migration comment says "Invites stay open until the challenge ends." There is no shorter unanswered-invite timeout.

## Goals and non-goals

**Goals**

- Every place that shows an open challenge also shows that someone in it has not accepted yet, without opening the detail screen.
- That state comes from a field on `my_open_challenges` and `my_challenges`, not from the client guessing at a dash or a zero score.
- A 1-on-1 does not use **You lead**, **Tied**, or **[Name] leads** until the other person has accepted.
- The detail screen labels each participant's acceptance status.
- A never-accepted challenge ends as `expired` or `cancelled`, writes no `challenge_results`, and does not count as a win, a loss, or a forfeit. Daily streaks stay unchanged.
- In a group, people who accepted can still finish and have a real result. People who never accepted are not winners or losers.
- Invites expire after 3 days, or at the challenge end if that comes first. The length can be tuned in `app_settings`. Do not cut short the two challenges already pending in production.
- Copy stays plain and generic. Controls stay Apple-native.

**Non-goals**

- Redesigning the Challenges list, Today hero, or friend profile beyond the acceptance badge and status line.
- Changing how most-reps windows count sets, or stopping the creator from doing push-ups in an open window.
- Building an in-app notification inbox.
- Auto-starting a rematch after expiry.
- Community or team-roster invites ([#92](https://github.com/jackroseman/pushup-counter/issues/92), [#91](https://github.com/jackroseman/pushup-counter/issues/91)).
- A share image ([#95](https://github.com/jackroseman/pushup-counter/issues/95)). If one ships later, it should use the same acceptance field.

## User experience

The copy and timings below are the agreed defaults. See [Decisions](#decisions).

All proposed frames are labeled MOCKUP. They use the tokens in `src/ui/tokens.ts` and the existing cards, list rows, avatars, capsules, and tab bar. The Today hero numbers are illustrative. The current production screenshot is the before state. The Jesse Most reps frames still say **27 days left** because that already-pending production challenge keeps its invite open until the challenge ends, December 28, 2026, 12:00 AM ET. A new challenge would show time left until the invite expires, at most 3 days, while it is still waiting for acceptance.

### 1. You open the challenge

Today the card says **You lead · 27 days left**, and Jesse's score is an unlabeled dash.

After this change, the dash sits above **Not accepted yet**. The shared line is **Waiting for Jesse · 27 days left**. **Start a set** stays, because the most-reps window is already open and those sets still count toward your own total and, later, toward the challenge if Jesse accepts.

![MOCKUP: challenge detail with Not accepted yet under Jesse's dash, and Waiting for Jesse · 27 days left](assets/0008/mockup-detail.png)

The overflow menu still includes **Cancel challenge** while the challenge is `pending`.

### 2. You see it on Today and on the Challenges list, without opening the detail

The row leaves **Your turn**. It appears under **Waiting**, with a **Not accepted** capsule and the line **Waiting for Jesse · 27 days left**. Today, which currently hides Waiting, shows that section when a row is waiting on an acceptance. You can still start an ordinary set from Today's primary button, and you can open the challenge to start a set that counts in the window.

![MOCKUP: Today with a Waiting section, a Not accepted badge, and Waiting for Jesse · 27 days left](assets/0008/mockup-today.png)

On Compete, Challenges uses the existing Waiting group. The subtitle is **Waiting for Jesse**. There is no **Start a set** button on the row. Opening the row goes to the detail screen.

![MOCKUP: Challenges list Waiting row, subtitle Waiting for Jesse](assets/0008/mockup-challenges.png)

### 3. You open Jesse's profile

The open row no longer says **Your turn**. The trailing text is **Not accepted yet**.

![MOCKUP: friend profile In progress row with Not accepted yet](assets/0008/mockup-friend.png)

### 4. You start a set from the challenge, and after the set

The set bar, which today says **Challenge · 0:42**, says **Waiting for Jesse · 0:42**. Counting, the depth chart, and **End set** are unchanged. There is no extra badge on the counter.

![MOCKUP: set screen whose bar says Waiting for Jesse · 0:42](assets/0008/mockup-session.png)

When the set ends, you land on the same detail screen. The usual **193 reps counted** note appears above the card, which still says **Not accepted yet** and **Waiting for Jesse · 27 days left**.

![MOCKUP: post-set detail with 193 reps counted, and the same acceptance copy](assets/0008/mockup-post-set.png)

### 5. Jesse is reminded, and you are told if he never accepts

Jesse still gets **New challenge** when you create the invite. If he has not responded by the midpoint of the invite window, he gets one more push. On a 3-day invite that is 1.5 days in, so the remaining time is 36 hours: **Challenge invite**, "Sunny challenged you to most reps. 36 hours left to accept." On a shorter window, the reminder fires at the midpoint of that window and the time left matches. This only arrives if he has notifications on. You do not get a repeating "still waiting" push. The badge is that standing notice.

![MOCKUP: invitee reminder push, Challenge invite, 36 hours left to accept](assets/0008/mockup-push-reminder.png)

If the invite expires with no second acceptance, the challenge is Expired. Both people who have notifications on still get **Challenge ended**: "The challenge ended before enough people played." The result screen title is **Expired**. The subtitle is **Jesse didn't accept.** There is no crown and no **Rematch** button, which already shows only on a completed challenge. The row is not a win or a loss in You or in the friend record. It appears under other events as **Expired**.

![MOCKUP: Expired result, subtitle Jesse didn't accept, no rematch](assets/0008/mockup-expired.png)

### 6. A group challenge

If two of three people have accepted, the challenge is `active` and the usual lead or behind line can appear among those who joined. A **Not accepted** badge still names the person who has not joined, for example **Waiting for Sam**. If only the creator has accepted, the line stays **Waiting for [names]** and never **You lead**.

The invitee preview (`LinkInviteScreen`) is unchanged, other than using the same status field if it already lists participants.

## Proposal

**Copy, used everywhere from the database field.**

- Capsule or trailing badge: **Not accepted** (or **Not accepted yet** where there is more room, such as the friend row and the score caption).
- Status line while a 1-on-1 is still pending: **Waiting for [name]**, joined with the time left until `invite_expires_at` (at most 3 days on a new challenge). After someone accepts, the line uses time left until the challenge ends, as it does today.
- Group, still pending: **Waiting for [names]**.
- Group, already active, with someone still invited: keep **You lead** or **[Name] leads** among accepted people, and show the **Not accepted** badge for the person who has not joined.
- Expired result subtitle: **[Name] didn't accept.** For more than one pending invitee, **Not enough people accepted.**

**List placement.** `isMyTurn` is false when you are accepted and the challenge is still `pending` because someone else has not accepted. Those rows sort into Waiting. `canDoPushUps` can stay true so the detail screen still offers **Start a set**. Today sets `showWaiting` true when any row is waiting on acceptance.

**Expiry.** Add `invite_accept_days` to `async_battle_defaults`, seeded at 3, with a bundled fallback in `src/backend/appSettings.ts`. `create_challenge` sets `invite_expires_at` to 3 days from now, or to `ends_at` if that is sooner. A 1-day window therefore still expires at the end of the day. A best-set deadline of 24 hours is unchanged in practice. Do not rewrite `invite_expires_at` on rows that already exist. The two pending production challenges keep their current end-of-window expiry, including December 28, 2026, 12:00 AM ET for the Jesse most-reps challenge. That does not conflict with the 3-day default, because only new challenges pick up the new setting.

When `invite_expires_at` passes and nobody except the creator has accepted, the existing `finalize_challenges` path marks invited participants `expired`, marks the still-`pending` challenge `expired`, writes no `challenge_results`, and records the outcome as Expired. Keep that rule. Do not treat a no-show as a forfeit win.

**Cancel.** Keep **Cancel challenge** for the creator while the status is `pending`. Once someone else has accepted and the challenge is `active`, cancel stays blocked. An accepted person can still leave, which is a forfeit.

**Notifications.** Keep `challenge_invite`, `invite_accepted`, `invite_declined`, and the existing `challenge_expired` copy (**Challenge ended**: "The challenge ended before enough people played."). Add one reminder to still-invited people at the midpoint of the invite window: 1.5 days on a 3-day invite, or the midpoint of a shorter window. Do not send the owner a repeating "still waiting" push. Quiet hours and the no-token expiry rules already in `private.notification_outbox` still apply.

**Client role.** The app fetches the new fields, formats the time left, and lays out the badge. It does not decide who is pending, whether the challenge is a win, or when an invite expires.

## Data model and RPC/view changes

No new tables. Participant statuses stay `invited | accepted | declined | expired | forfeited`. Challenge statuses stay `pending | active | completed | cancelled | expired`.

`public.async_battle_defaults` gains `invite_accept_days` (integer, 1 to 30, default 3). `create_challenge` sets:

```
invite_expires_at = least(v_ends, now() + make_interval(days => v_days))
```

`my_open_challenges` and `my_challenges` gain first-class fields, for example:

- `pendingAcceptance` (boolean): at least one non-you participant is still `invited`, and the challenge is `pending` or `active`.
- `pendingInvitees`: `{ userId, displayName }[]`.
- `statusKey: 'waiting_to_accept'` when you are `accepted`, the challenge is still `pending`, and `pendingAcceptance` is true. In that case `statusLabel` is **Waiting for [name]** (or names), never **You lead**, **Tied**, or **[Name] leads**.
- `isMyTurn` / `in_action` is false for `waiting_to_accept`, even if `canDoPushUps` is true.

`people[].status` already exists on both payloads. The client may use it to caption a dash, but the status line and badge must follow `pendingAcceptance` and `statusKey` so every surface stays consistent.

`finalize_challenges` already expires unanswered invites at `invite_expires_at`, expires a still-pending challenge when no one else has accepted, and writes `challenge_results` only when `entrants >= 2` (`supabase/migrations/20261127190000_notifications_spec.sql`). `private.challenge_record_events` already maps an accepted creator on an `expired` challenge to outcome `expired`, and omits declined or expired invitees from win and loss stats (`supabase/migrations/20261127220000_challenge_open_and_records.sql`). Do not change those outcomes. Add tests that lock them, including the shorter invite window.

The midpoint invite reminder is queued from `private.queue_reminders` (called by `finalize_challenges`), using `invite_expires_at` rather than `ends_at` for still-invited people.

## Testing

Follow the Testing philosophy in [docs/developer-guide.md](../developer-guide.md#testing-philosophy). Assert decisions, not plumbing.

Database cases in `supabase/tests/cases.mjs`, next to the existing finalize and records coverage:

- 1-on-1 most-reps: creator accepted, invitee still invited, creator has window reps. `my_open_challenges` has `pendingAcceptance` true, `statusKey` is `waiting_to_accept`, and `statusLabel` is not **You lead**. `isMyTurn` is false. `canDoPushUps` may still be true.
- The invitee accepts. `pendingAcceptance` is false, the challenge is `active`, and lead or behind labels may appear.
- 1-on-1, invitee never accepts, `invite_expires_at` in the past. `finalize_challenges` sets the challenge to `expired`, the invitee to `expired`, writes zero `challenge_results`, and `my_challenge_record` counts Expired, not a win. The invitee is omitted from win and loss stats.
- A 30-day window with `invite_accept_days` 3 sets `invite_expires_at` 3 days out, not at `ends_at`. A 1-day window sets it at `ends_at`.
- While `statusKey` is `waiting_to_accept`, the time-left fields are measured to `invite_expires_at`, not `ends_at`.
- Existing rows are not rewritten. A pre-seeded pending challenge with `invite_expires_at = ends_at` still expires at that later time after the migration.
- Group: two accepted, one still invited, the window ends. The challenge is `completed` with results only for the people who entered. The unanswered invite expires and is not a win or a loss. While it is open, `pendingAcceptance` is true and the lead line among accepted people may still appear.
- The creator cancels while `pending`. The status is `cancelled`, not a win.
- The invitee declines. The existing cancel or decline path still holds.
- A midpoint reminder is queued once for a still-invited person, at 1.5 days on a 3-day invite, or at the midpoint of a shorter window, and is not queued again. An accepted person does not get that invite reminder. Quiet hours still apply.
- The existing case `cov: records count a win, a tie, a forfeit, a cancel, and an expiry in one period` stays green, so Expired remains a separate count (`supabase/tests/cases.mjs`).

Client tests for `formatStatusLine`, `friendChallengeRows`, `YourTurnList`, `todayActionRows`, the detail head-to-head card, and `countingTitle`:

- The badge and **Waiting for [name]** line render from the RPC field on Today, Challenges (Your turn and Waiting), detail, the friend profile, the set bar, and the post-set detail.
- A pending 1-on-1 does not appear under **Your turn**.
- Today shows Waiting when a row is waiting on acceptance.
- `headScore` still renders `–` for `invited`, and the new caption is **Not accepted yet**.

No native build is required for the list and detail copy. A preview build is needed only to check the badge on a phone, and only after Sunny agrees to one.

## Rollout and migration

- The `invite_accept_days` setting and the `create_challenge` change land on staging when this work merges to `dev`, and on production when the release merges to `main`.
- Do not backfill `invite_expires_at` on existing rows. The two pending production challenges keep their current end-of-window expiry.
- Older app versions keep showing **You lead** until they receive the OTA. They already treat an expired 1-on-1 as Expired once `finalize_challenges` runs, so records do not regress for people who have not updated.
- The change is OTA-safe. It does not change the native fingerprint. Do not start an EAS build unless Sunny agrees to one.
- Notification copy for the new reminder ships in the Edge Function bundle with the same release train as the migration. If the function deploys before the app OTA, the reminder is still correct. The app only needs the OTA for the badge.

## Alternatives

- **Status and badge only, keep invites open until the challenge ends.** This already voids a never-accepted 1-on-1 at the end date. It leaves a 30-day window where the contest looks live unless the badge is very clear. Sunny chose a 3-day invite cap for new challenges instead, and kept end-of-window expiry only for the two already-pending production challenges.
- **Do nothing in the UI.** The creator can already cancel a pending challenge, and the record will be Expired at the end. This leaves the **You lead** line in place.
- **Treat a no-show as a forfeit win.** Rejected. A never-accepted challenge must not be a win or a loss.
- **Block the creator from logging window sets until someone accepts.** That would make the badge clearer, but it would also drop most-reps that they already did in a window that started at local midnight. The proposal keeps those sets and stops calling them a lead.
- **A colored or numeric badge only, with no sentence.** Sunny asked for copy that says why the dash is empty. The capsule is the badge. The sentence is **Waiting for [name]** or **Not accepted yet**.

## Blast radius

The change is safe for records because of one fact: `finalize_challenges` writes `challenge_results` only when `entrants >= 2`, and `challenge_record_events` maps a finished `expired` challenge to outcome `expired`, not `win`. That fact is already locked by `cov: records count a win, a tie, a forfeit, a cancel, and an expiry in one period` in `supabase/tests/cases.mjs`, and by `spec: an expired challenge tells the invitee`. This RFC does not change those branches. Proof status: cited existing tests and SQL, not re-run in this write-up.

**Risks**

- **Existing pending challenges.** A shorter default must not rewrite `invite_expires_at` on the two pending production rows. Likelihood is low if the migration only changes `create_challenge`. Cost is high if it does a blanket update: those invites would end early. Check: the migration has no `update public.challenges set invite_expires_at`.
- **Today's list.** Moving a row out of **Your turn** and showing Waiting on Today can hide or reveal other waiting rows if `showWaiting` is turned on for every waiting row, not only acceptance. Likelihood is medium. Cost is a noisier Home. Check: Today enables Waiting only when a row has `pendingAcceptance` or `statusKey === 'waiting_to_accept'`, or it filters that section to those rows.
- **Active group with a pending invite.** If `waiting_to_accept` is applied too broadly, an already-started group would lose **You lead**. Likelihood is medium if the status key ignores `pending` vs `active`. Cost is a misleading list. Check: `waiting_to_accept` is only for `status = 'pending'`.
- **Reminders.** Today's window reminders already include invited people, keyed off `ends_at`. A second midpoint reminder off `invite_expires_at` could stack. Likelihood is medium. Cost is two pushes close together on a short window. Check: still-invited people get the invite-window reminder, not the old ends-at reminder, until they accept.
- **Notifications on the invitee.** A reminder only reaches someone who has notifications on. No product change can fix a declined permission. The badge on the creator's phone still works.
- **Streaks and goals.** A voided most-reps challenge does not write results and does not touch daily streak state. A streak face-off still does not activate until two people accept (`n_accepted >= 2`). That path is unchanged.

**Cleared**

- Records already count Expired separately from wins. Friend records only partner with accepted or forfeited people.
- **Cancel challenge** is already pending-only. Leave is already accepted-only.
- Open-challenge labels shipped in [PR #76](https://github.com/jackroseman/pushup-counter/pull/76). This RFC corrects those labels for the pending-acceptance case. It does not rewrite the list.

**Before you merge the implementation**

Run the new finalize and `my_open_challenges` cases, plus the existing records coverage case, on staging after the migration.

## Decisions

Sunny answered the open questions on 2026-11-30.

1. **Invite length.** Invites expire after 3 days, or at the challenge end if that comes first. Store this as `invite_accept_days` on `async_battle_defaults`, seeded at 3. The two already-pending production challenges keep their current `invite_expires_at` values, which are the challenge ends. For the Jesse most-reps challenge that is December 28, 2026, 12:00 AM ET. That does not conflict with the new default, because the migration does not rewrite existing rows.
2. **Cancel.** The owner can cancel only while the challenge is `pending`. Cancel stays blocked once the challenge is `active`.
3. **Notifications.** The invitee gets one midpoint reminder, at 1.5 days on a 3-day invite, or at the midpoint of a shorter window. Keep the existing **Challenge ended** push: "The challenge ended before enough people played." Do not send the owner a repeating "still waiting" push. The badge is that notice.
4. **Groups.** People who accepted play on and can have a real result. People who never accepted are not winners or losers. The badge reads **Waiting for [names]**. A still-pending challenge, where only the creator has accepted, never says **You lead**.

## Open questions

None.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-30 | RFC opened from [#123](https://github.com/jackroseman/pushup-counter/issues/123). | Grok Bot |
| 2026-11-30 | Invites expire after 3 days, or at the challenge end if that comes first. Do not change `invite_expires_at` on the two already-pending production challenges. | Sunny |
| 2026-11-30 | The owner can cancel only while the challenge is `pending`. | Sunny |
| 2026-11-30 | The invitee gets one midpoint reminder (1.5 days on a 3-day invite, or the midpoint of a shorter window). Keep the existing **Challenge ended** push. No repeating "still waiting" push to the owner. | Sunny |
| 2026-11-30 | In a group, people who accepted play on with a real result. People who never accepted are not winners or losers. The badge reads **Waiting for [names]**. | Sunny |
