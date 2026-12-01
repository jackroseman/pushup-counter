---
rfc: 8
title: "Show who has accepted a challenge, and void it if no one does"
status: Implemented
author: "Grok Bot"
created: 2026-11-30
updated: 2026-11-30
issues: [123]
owner: "Jack Roseman"
---

# RFC 0008: Show who has accepted a challenge, and void it if no one does

## In plain words

Every challenge list shows who has not accepted yet, with a Not accepted tag, and it shows the other people's names on the row. A one-on-one challenge no longer says You lead while the other person has not joined. If nobody else accepts, that challenge expires and does not count as a win or a loss. New invites expire after 3 days, or sooner if the challenge ends first.

## Summary

Show whether each person in a challenge has accepted, on every screen that lists that challenge. A 1-on-1 that nobody else accepts ends as Expired and never counts as a win or a loss.

The standing mark is one pill-shaped tag that always reads **Not accepted**. It uses the destructive red token at low opacity, with white text. Every challenge row also shows the opponent's name. A 1-on-1 shows one name. A group or team shows names compactly, for example **Brett, Lizzy** or **Brett, Lizzy +2**. Invites expire after 3 days, or at the challenge end if that comes first. The two challenges already pending in production keep their current end dates.

Pending-not-accepted challenges are never hidden from the owner. They sort below open challenges the user can act on, and above finished ones. That order comes from `my_open_challenges`, not from the client. Invites the user still needs to accept stay at the top. These rows stay out of win and loss records.

This is the design for [#123](https://github.com/jackroseman/pushup-counter/issues/123), from Jack, including the answers recorded in [Decisions](#decisions). The back end already voids a never-accepted 1-on-1 when the invite expires. The gap is the UI, which can say **You lead** while the other person has not joined, and the long invite window on new challenges, which today stays open until the challenge ends.

This is an over-the-air app change plus an `app_settings` and `create_challenge` migration. It does not need a new native build. Production stays untouched until a later release to `main`.

## Problem and evidence

[#123](https://github.com/jackroseman/pushup-counter/issues/123) is a feature request and a presentation bug, from Jack (owner) in the production app:

> Also this challenge that I have with Jesse in prod. He hasn't accepted yet? It's not really clear. Write up a ticket to improve this. I think at a minimum it should tell the user if the challenge was accepted by the other users in the challenge. Perhaps with an expiration. Like what would happen if he never accepts? Would that count as a win? We wouldn't want that to

> I shouldn't need to click into the challenge to know if he has not accepted it. Maybe a badge showing that in the different places we show challenges in the UI.

The production detail screen for that 30-day Most reps challenge looks like the contest is already on:

![Current production detail: You 193 vs Jesse Gold with a dash, and the line You lead · 27 days left](assets/0008/current-detail.png)

The Challenges tab in the same production app, captured 2026-11-30 at 9:18 PM ET, is the current list:

![Current production Challenges list: Your turn rows titled Most reps · 1 day, Team · 14 days, and Most reps · 30 days, with single-letter avatars and no opponent names](assets/0008/current-challenges.png)

The titles are **Most reps · 1 day**, **Team · 14 days**, and **Most reps · 30 days**. Each row has a single-letter avatar (B, B, J), a status line such as **You lead · 2 hours left** or **528 of 1,000 · 11 days left**, a **Start a set** button, and, on the team row, a progress bar. The Compete header has Friends and New challenge buttons. A **See challenge stats** row sits under the list. The tab bar is the native iOS bar. There are no opponent names on any row. The third row is the Jesse 30-day challenge, still under **Your turn** with **You lead · 27 days left**.

A read-only check of production found the challenge still `pending`, the creator `accepted`, and Jesse `invited` with `responded_at` null. `invite_expires_at` equals `ends_at`: December 28, 2026, 12:00 AM ET. `finalize_challenges` will expire both the invite and the challenge at that time, write no `challenge_results`, and store the outcome as Expired, not a win. People can miss that rule, because the status line already says **You lead**.

At the time of [#123](https://github.com/jackroseman/pushup-counter/issues/123) there were two pending most-reps challenges with an open invite, two active challenges with no pending invites, eight completed, five cancelled, and two expired. Both expired challenges have no result rows.

How the misleading line is produced:

- `create_challenge` inserts the creator as `accepted` and each named friend as `invited`. The challenge stays `pending` until two people have accepted (`tg_participant_after` in `supabase/migrations/20261101150000_battles_phase3.sql`).
- The creator can still log qualifying most-reps sets in the window while the challenge is `pending`. Those sets feed live standings.
- `my_open_challenges` (`supabase/migrations/20261127220000_challenge_open_and_records.sql`) sets `status_key` to `you_lead` when the kind is `total`, you can do push-ups, and you are the only accepted person with a score. `formatStatusLine` then shows **You lead · 27 days left**. Because `can_do_push_ups` is true, `isMyTurn` is true, so the row appears under **Your turn**, not **Waiting**.
- `headScore` renders `–` for `status === 'invited'` (`src/battles/challengeView.ts`). `standings()` already has an **Invited** note, but the head-to-head layout does not use it. The dash looks like a missing score.
- The friend profile uses **Your turn** for the same row (`src/battles/friendsView.ts`). Today hides the Waiting section (`showWaiting={false}` in `TodayScreen.tsx`).

Invites already have an `invite_expires_at` column. `create_challenge` sets it to the challenge end. The migration comment says "Invites stay open until the challenge ends." There is no shorter unanswered-invite timeout.

`my_open_challenges` already returns opponent names. `people[]` includes `displayName`, `username`, `status`, and `isMe`. `primaryOpponentDisplayName` feeds `avatarName`, which is why the row shows a **B** or a **J**. The client never renders those names as text on the Challenges, Today, or friend-profile rows. `private.challenge_title` is the kind and the duration only, for example **Most reps · 30 days**. The one exception is a 1-on-1 best-set, whose title is **Best set vs {name}**. Most-reps and team rows never include a name in the title.

### Why earlier mockups in this RFC did not match the app

The first Challenges and Today mockups were drawn in the style of the tokens, not traced from `YourTurnList`, `ChallengesView`, `CompeteRoute`, or `MainTabs`. They invented chrome and copy that the production list does not have:

- A title **Best set vs Aaron**, which put a name in the title and invented a best-set row that is not in the production list.
- A **Play** button. The rows in the production screenshot use `ctaType` `start_set` and the label **Start a set**.
- A Compete header with only the Friends button. The real `TabHeader` also has the New challenge (`plus`) button.
- No **See challenge stats** row, which `ChallengesView` already renders.
- A full-width JS tab bar (`backgroundColor: color.surface` and a top border). On the iPhone the app uses the native tab bar from `createNativeBottomTabNavigator` in `src/navigation/MainTabs.tsx`, which is a floating capsule.
- Cards without the 1 px `color.separator` border that `Card` uses.
- Avatars on `color.elevated` with an inset ring. `Avatar` uses `color.graphite` and no ring, except when `AvatarStack` adds a ring.
- A small button height of 36 pt. `Button` size `small` is 34 pt tall. Today's primary **Start a set** button also has the play icon, which the earlier Today mockup omitted.

The Jesse 30-day row, the **Not accepted** pill, and the move from **Your turn** to **Waiting** were proposed changes. The rest of that chrome was a restyle from memory. Later mockups in this file are traced from `YourTurnList` (`src/screens/compete/YourTurnList.tsx`), `ChallengesView`, `CompeteRoute`, `TabHeader`, `MainTabs`, `Avatar`, `Card`, `Button`, `private.challenge_title`, and `my_open_challenges` at `origin/dev` (`8df389cfbeec13952765218edba5975dd3971dd4`). The same row layout is on `origin/main` (`45f256f6a8023eecbe34c483b472f9126d429e49`). `YourTurnList` differs between those commits only in token names. The only differences from today's UI are the changes this RFC proposes, plus one illustrative 4-person row so the **Sam, Alex +2** format is visible. That group row is labeled as illustrative in the caption.

## Goals and non-goals

**Goals**

- Every place that shows an open challenge also shows that someone in it has not accepted yet, without opening the detail screen.
- That mark is one reusable pill that always reads **Not accepted**, from a field on `my_open_challenges` and `my_challenges`, not from the client guessing at a dash or a zero score.
- A 1-on-1 does not use **You lead**, **Tied**, or **[Name] leads** until the other person has accepted.
- The detail screen labels each participant's acceptance status with the same pill.
- A never-accepted challenge ends as `expired` or `cancelled`, writes no `challenge_results`, and does not count as a win, a loss, or a forfeit. Daily streaks stay unchanged.
- In a group, people who accepted can still finish and have a real result. People who never accepted are not winners or losers. The row still uses the same **Not accepted** pill. Per-person status lives on the detail screen.
- Invites expire after 3 days, or at the challenge end if that comes first. The length can be tuned in `app_settings`. Do not cut short the two challenges already pending in production.
- Pending-not-accepted challenges are never hidden from the owner. They sort below actionable open challenges and above finished ones. The order comes from the database RPC. Invites the user must accept stay first.
- Every challenge row on Today, Challenges, and the friend profile shows the opponent names. A 1-on-1 shows one name. A group or team shows names compactly. Those names come from the database RPC. The client only formats, truncates, and lays them out. `MAX_FONT_SIZE_MULTIPLIER` stays 1.
- Copy stays plain and generic. Controls stay Apple-native.

**Non-goals**

- Redesigning the Challenges list, Today hero, or friend profile beyond the acceptance pill, its placement, and the sort rule in this RFC.
- Changing how most-reps windows count sets, or stopping the creator from doing push-ups in an open window.
- Building an in-app notification inbox.
- Auto-starting a rematch after expiry.
- Community or team-roster invites ([#92](https://github.com/jackroseman/pushup-counter/issues/92), [#91](https://github.com/jackroseman/pushup-counter/issues/91)).
- A share image ([#95](https://github.com/jackroseman/pushup-counter/issues/95)). If one ships later, it should use the same acceptance field.

## User experience

The copy, timings, badge, and sort below are the agreed defaults. See [Decisions](#decisions).

All proposed frames are labeled MOCKUP. They start from the current `YourTurnList` action card, the Compete header, and the native tab bar, as described above. The Today hero number is illustrative. The **Most reps · 7 days** row with **Sam, Alex +2** is an illustrative group, so the compact name format is visible. The other Challenges and Today rows use the production data from the 9:18 PM ET screenshot: Brett's 1-day most-reps, the team with Brett and Lizzy at 528 of 1,000, and Jesse's 30-day most-reps. The Jesse frames still say **27 days left** as secondary text, because that already-pending production challenge keeps its invite open until the challenge ends, December 28, 2026, 12:00 AM ET. A new challenge would show time left until the invite expires, at most 3 days, while it is still waiting for acceptance. That time left never goes inside the pill.

### 1. You open the challenge

Today the card says **You lead · 27 days left**, and Jesse's score is an unlabeled dash.

After this change, the dash sits above the **Not accepted** pill. The shared line is **27 days left**. **Start a set** stays, because the most-reps window is already open and those sets still count toward your own total and, later, toward the challenge if Jesse accepts.

![MOCKUP: challenge detail with the Not accepted pill under Jesse's dash, and 27 days left as secondary text](assets/0008/mockup-detail.png)

The overflow menu still includes **Cancel challenge** while the challenge is `pending`.

### 2. You see it on Today and on the Challenges list, without opening the detail

The Jesse 30-day row leaves **Your turn**. It appears under **Waiting**, with the **Not accepted** pill, the name **Jesse** on its own line, and **27 days left** under that. Actionable challenges stay above it, under **Your turn**. Those rows keep today's title, **Start a set** button, and status line, and they gain a name line: **Brett** on the 1-day most-reps, **Brett, Lizzy** on the team, and **Sam, Alex +2** on the illustrative group. Today, which currently hides every Waiting row, shows this pending-not-accepted row. It still hides other waiting rows, such as a best-set that is waiting on someone else's turn. You can still start an ordinary set from Today's primary button, which keeps the play icon, and you can open the challenge to start a set that counts in the window.

![MOCKUP: Today with Your turn rows that show Brett and Brett, Lizzy, and a Waiting row for Jesse with the Not accepted pill](assets/0008/mockup-today.png)

On Compete, Challenges uses the same row component and the same order. The header still has Friends and New challenge. **See challenge stats** stays under the list. The Waiting row has no **Start a set** button. Opening the row goes to the detail screen.

![MOCKUP: Challenges list traced from the production rows, with names on their own line, Jesse under Waiting with the Not accepted pill, and one illustrative group row](assets/0008/mockup-challenges.png)

### 3. You open Jesse's profile

The open row no longer says **Your turn**. The title is **Most reps · 30 days**, the same `challenge_title` as the list. The trailing mark is the **Not accepted** pill. **27 days left** sits under the title. On a 1-on-1 with this friend, the profile already is the opponent, so the row does not repeat the name. On a group or team that includes this friend, the row shows the other names on their own line, using the same compact format.

![MOCKUP: friend profile In progress row with Most reps · 30 days, 27 days left, and the Not accepted pill](assets/0008/mockup-friend.png)

### 4. You start a set from the challenge, and after the set

The set bar keeps the existing **Challenge · 0:42** title. Under that title, the opponent name **Jesse** sits beside the **Not accepted** pill. A group uses the same compact name format. Counting, the depth chart, and **End set** are unchanged.

![MOCKUP: set screen whose bar says Challenge · 0:42, with Jesse and the Not accepted pill under the clock](assets/0008/mockup-session.png)

When the set ends, you land on the same detail screen. The usual **193 reps counted** note appears above the card, which still shows the **Not accepted** pill and **27 days left**.

![MOCKUP: post-set detail with 193 reps counted, the Not accepted pill, and 27 days left](assets/0008/mockup-post-set.png)

### 5. If Jesse never accepts

Jesse still gets **New challenge** when you create the invite. There is no later reminder to accept, and you do not get a repeating "still waiting" push. The pill on your screens is that standing notice.

If the invite expires with no second acceptance, the challenge is Expired. Both people who have notifications on still get **Challenge ended**: "The challenge ended before enough people played." The result screen title is **Expired**. The subtitle is **Jesse didn't accept.** There is no crown and no **Rematch** button, which already shows only on a completed challenge. The row is not a win or a loss in You or in the friend record. It appears under other events as **Expired**. The result list may use the words **Not accepted** as plain secondary text. It does not keep the live red pill, because the challenge is no longer pending.

![MOCKUP: Expired result, subtitle Jesse didn't accept, no rematch](assets/0008/mockup-expired.png)

### 6. A group challenge

If two of three people have accepted, the challenge is `active` and the usual lead or behind line can appear among those who joined. The row uses the same compact name line, and it still uses the **Not accepted** pill if anyone has not joined. On the detail screen, each person who has not joined gets the same pill next to their name or score.

If only the creator has accepted, the row never says **You lead**. It shows the name line, the **Not accepted** pill, and it sorts with other pending-not-accepted rows.

The invitee preview (`LinkInviteScreen`) is not a challenge list. The invitee's action is still Accept or Decline. If that screen already lists participants, anyone who has not accepted can show the same pill.

## The Not accepted pill

This is a reusable component, one new tone on the existing `Pill` in `src/ui/Pill.tsx`. Every pending surface uses the same spec. The label is exactly **Not accepted**. Do not use **Not accepted yet**, **Waiting for [name]**, or **Waiting for [names]** on the tag.

| Token | Value |
| --- | --- |
| Label | `Not accepted` |
| Height | 22, the existing `Pill` size `small` |
| Horizontal padding | `space.compact` (10) |
| Corner radius | `radius.capsule` (999) |
| Type | `type.micro`: 11 px, line height 13, weight 600 |
| Text | `color.label` (`#FFFFFF`) |
| Fill | `color.fill.destructiveSoft`: `rgba(255, 69, 58, 0.28)`, which is `color.destructive` (`#FF453A`) at 28% opacity |
| Border | 1 px solid `rgba(255, 69, 58, 0.40)` |

Place the pill consistently: trailing on list rows (Today Waiting, Challenges Waiting, friend In progress), under the invited person's score on detail and post-set, and under the set-bar title during a session. Time left is secondary text beside or under the pill, never inside it.

**Contrast.** White text on a solid `#FF453A` fill is 3.41:1, which fails WCAG 2 AA for normal text (the 11 px label). The translucent fill composites over the dark surfaces and passes. Computed with the helpers already in `src/ui/tokens.ts`:

| Surface | Composite fill | Contrast | Result |
| --- | --- | --- | --- |
| `color.bg` `#000000` | `#471310` | 15.28:1 | AAA |
| `color.surface` `#111113` | `#54201E` | 13.17:1 | AAA |
| `color.elevated` `#1C1C1E` | `#5C2726` | 11.83:1 | AAA |
| `color.graphite` `#2C2C2E` | `#673331` | 10.02:1 | AAA |

A token test should lock white on `destructiveSoft` over `bg`, `surface`, and `elevated` at 4.5:1 or higher. The RFC mockups, quantized to 256 colors, measure about 12.5:1 for white on the rendered pill fill, which is still AAA.

**Alternatives considered.** A status line only, such as **Waiting for Jesse · 27 days left**, was the earlier copy in this RFC. Jack asked for a highlighted tag instead. A solid `#FF453A` pill with white text is a hard color, which he ruled out, and it also fails AA. A neutral `color.fill.pill` capsule is the earlier mockup and does not read as a warning. The translucent destructive pill is the one that matches his GitHub-tag note, stays on the style guide, and keeps readable type.

## Opponent names

Jack asked to always see the opponent's name on challenge rows, including when there is more than one opponent. The list already has the names in the RPC. It just does not show them.

The title stays `private.challenge_title`. That string is the kind and the duration, for example **Most reps · 30 days**. Do not put names in the title. A long title already shares a row with **Start a set**, and a group of names would be the first part to truncate.

**Chosen layout.** Give names their own line, under the title and above the status line. Format:

- One opponent: **Brett**
- Two: **Brett, Lizzy**
- Three or more: **Brett, Lizzy +2**, showing the first two display names and the remaining count
- A team uses the same format for teammates (everyone except you)
- The whole line is one row of text, `numberOfLines={1}`, tail ellipsis, at `MAX_FONT_SIZE_MULTIPLIER` 1

The **Not accepted** pill stays on the waiting row, next to the title. Time left stays out of the pill. The leading avatar stays a single initial, as it does today, taken from the first opponent. On a 1-on-1 friend profile, the profile already is that opponent, so the name line can be omitted. A group on that profile still shows the other names. The set bar keeps **Challenge · 0:42** and puts the compact name next to the pill under the clock.

`my_open_challenges` already returns `people[]`. Add a first-class `opponents` array so the client does not have to guess who to include: non-you participants whose status is `invited` or `accepted`, in a stable order (display name, then username). Each item has `userId`, `displayName`, `username`, and `status`. The client formats that array. It does not invent names or change the order.

**Alternatives considered.**

- **Names in the title**, for example **Most reps vs Brett · 1 day** or **Brett, Lizzy +2 · 14 days**. The production title already carries kind and duration. Group names would truncate first, and the 1-on-1 best-set special case **Best set vs {name}** would collide with a second rule.
- **Names prefixed on the status line**, for example **Brett, Lizzy · 528 of 1,000 · 11 days left**. That needs no extra height, but names and the status share one `numberOfLines={1}` run, so either the names or **11 days left** get cut. The production team row already fills that line.
- **Overlapping `AvatarStack` initials plus a name line.** `AvatarStack` already exists. A two-person stack is wider than the current 38 pt avatar and, in the mockup, pushed **528 of 1,000 · 11 days left** into ellipsis. The name line already carries the identity, so the row keeps one leading avatar.

The own-line layout is the one that keeps names visible without crowding the title or the status. The mockups use Inter, which is slightly wider than SF Pro. The team status line that fits in the production screenshot may ellipsize in the Inter mockup. The app should keep that status at one line. If it overflows at the Dynamic Type cap, ellipsize the status, not the name line.

## Visibility and sort

Jack asked whether pending-not-accepted challenges should be hidden in any existing view, or sorted to the bottom. This section answers that, after reading the list surfaces and the RPCs that feed them.

`my_open_challenges` (`supabase/migrations/20261127220000_challenge_open_and_records.sql`) is the list of `pending` and `active` challenges where you are `invited` or `accepted`. It already returns `sortRank` 0 for `in_action` and 1 otherwise, and it orders by `in_action`, then `needs_response`, then `ends_at`, then `created_at`. Today, an owner with window reps is `in_action`, so the pending Jesse row lands in **Your turn**. This RFC keeps `canDoPushUps` true, sets `isMyTurn` / `in_action` false for `waiting_to_accept`, and replaces that order with the buckets below.

`my_challenges` (`supabase/migrations/20261128020000_challenge_periods_and_detail.sql`) is the detail payload, also used as `api.myBattles`. Challenges, Today, and the friend profile do not use it as a ranked list. It can stay ordered by `createdAt`.

`my_challenge_record` and `private.challenge_record_events` only cover `completed`, `cancelled`, and `expired` challenges. Pending rows are already absent from Won, Tied, Lost, Friends W-T-L, and Other. After expiry they appear under Other as Expired, not as a win or a loss. Keep that.

The client already splits `my_open_challenges` on `isMyTurn` in `YourTurnList` and `todayActionRows`. `friendChallengeRows` filters the same array to the friend, then appends finished records. Those filters may stay. They must not re-sort. The array order from the RPC is the order on screen.

**Rule.** Never hide a pending-not-accepted challenge from the owner. Sort it below open challenges the user can act on, and above finished ones. Leave it out of win and loss records and stats. An invite the user still needs to accept stays prominent, at the top of **Your turn**, including on Today inside the existing three-card cap.

`my_open_challenges` assigns `sortRank` and `ORDER BY` as follows:

| `sortRank` | Bucket | Section |
| --- | --- | --- |
| 0 | `needs_response`: an invite you have not accepted | Your turn, first |
| 1 | Other `isMyTurn` rows, not `waiting_to_accept` | Your turn, after invites |
| 2 | `waiting_to_accept`: you have accepted, and someone else has not | Waiting |
| 3 | Other waiting rows, such as waiting on someone else's set | Waiting, after pending-not-accepted |

Inside a bucket, order by the relevant end (`invite_expires_at` for `waiting_to_accept`, otherwise `ends_at`), then `created_at`. Finished challenges are not in this RPC.

| View | Source | Show, hide, or sort | Reason |
| --- | --- | --- | --- |
| Today, **Your turn** | `my_open_challenges`, `todayActionRows` cap 3 | Show invites you must accept, and other actionable rows. Do not put pending-not-accepted rows in this cap. | An invite the user needs to accept should stay in the first three cards. The owner's pending row is not their turn. |
| Today, **Waiting** | `my_open_challenges` | Show pending-not-accepted rows (`sortRank` 2) below **Your turn**. Keep hiding other waiting rows (`sortRank` 3). | The owner needs to see the row and cancel it. Showing every "waiting on someone else" row would clutter Home, which already hides that section. |
| Challenges tab, `YourTurnList` | `my_open_challenges` | Show all open rows. **Your turn** above **Waiting**, in RPC order. This tab has no finished list. | This is the full open list. The owner can open a row and cancel from detail. |
| Friend profile, **In progress** | `my_open_challenges` via `friendChallengeRows` | Show when the friend is still `invited` or `accepted` on the row. Keep the RPC order among the open rows that pass the filter. | The shared contest is still open. Hiding it would hide the same pill the owner needs. |
| Friend profile, finished section | friend record from `my_challenge_record` | Hide pending rows. They are not finished. After expiry or cancel, show them here as Expired or Cancelled, below open rows. | Already true. |
| You, Challenges stats (Won, Tied, Lost, Friends W-T-L) | `my_challenge_record` | Hide. Pending rows are not a win, a tie, a loss, or a forfeit. | Already true. Lock it with tests. |
| You, Other events | `my_challenge_record.otherEvents` | Hide while pending. After expiry or cancel, show Expired or Cancelled. | Already true. |
| Challenge detail | `my_challenges` or `my_open_challenges` | Show. The pill sits under the invited person's score. Time left is secondary text. | This is where the owner cancels. |
| Session bar and post-set detail | the open challenge on the set | Show the pill while the challenge is still pending-not-accepted. | The set is tied to that challenge. |
| Link invite preview | invite payload | Not a ranked list. Keep Accept and Decline. If participants are listed, the same pill may mark anyone who has not accepted. | The invitee needs the action, not a buried row. |
| League, recap, weekly board | not a challenge list | No change. | Those surfaces do not list challenges. |

**Alternatives considered.** Hiding pending-not-accepted rows on Today, and leaving them only on Challenges, would keep Home quiet, but the owner would have no standing notice on the first screen they open, and could not cancel without hunting. Putting these rows at the very bottom of every list, including under finished history on the friend profile, would bury an open invite window under old results. Putting them in **Your turn** because the owner can still do most-reps is today's bug. The chosen rule keeps the row visible, out of the way of action, and out of records.

## Proposal

**Copy, used everywhere from the database field.**

- The only pending tag is the **Not accepted** pill specified above.
- The opponent name line uses `opponents` from the RPC, formatted as **Brett**, **Brett, Lizzy**, or **Brett, Lizzy +2**. It sits under the title. Do not put those names in the title or inside the pill.
- Status line while `statusKey` is `waiting_to_accept`: the time left until `invite_expires_at` (at most 3 days on a new challenge), not **You lead**, **Tied**, **[Name] leads**, or **Waiting for [name]**. After someone accepts, the line uses time left until the challenge ends, as it does today, and the pill comes off.
- Group rows use the same name line and the same pill. Do not put names or a count in the tag. Per-person pills live on the detail screen. An already-active group may still say **You lead** or **[Name] leads** among accepted people, and still show the pill for anyone who has not joined.
- Expired result subtitle: **[Name] didn't accept.** For more than one pending invitee, **Not enough people accepted.**

**List placement.** `isMyTurn` is false when you are accepted and the challenge is still `pending` because someone else has not accepted. Those rows use `sortRank` 2 and land in Waiting. `canDoPushUps` can stay true so the detail screen still offers **Start a set**. Today shows Waiting only for `waiting_to_accept` rows. The three-card cap on Today applies only to **Your turn**. `friendChallengeRows` must not label a `waiting_to_accept` row **Your turn**. The client does not re-sort.

**Expiry.** Add `invite_accept_days` to `async_battle_defaults`, seeded at 3, with a bundled fallback in `src/backend/appSettings.ts`. `create_challenge` sets `invite_expires_at` to 3 days from now, or to `ends_at` if that is sooner. A 1-day window therefore still expires at the end of the day. A best-set deadline of 24 hours is unchanged in practice. Do not rewrite `invite_expires_at` on rows that already exist. The two pending production challenges keep their current end-of-window expiry, including December 28, 2026, 12:00 AM ET for the Jesse most-reps challenge. That does not conflict with the 3-day default, because only new challenges pick up the new setting.

When `invite_expires_at` passes and nobody except the creator has accepted, the existing `finalize_challenges` path marks invited participants `expired`, marks the still-`pending` challenge `expired`, writes no `challenge_results`, and records the outcome as Expired. Keep that rule. Do not treat a no-show as a forfeit win.

**Cancel.** Keep **Cancel challenge** for the creator while the status is `pending`. Once someone else has accepted and the challenge is `active`, cancel stays blocked. An accepted person can still leave, which is a forfeit.

**Notifications.** Keep `challenge_invite`, `invite_accepted`, `invite_declined`, and the existing `challenge_expired` copy (**Challenge ended**: "The challenge ended before enough people played."). Do not add a midpoint reminder to the invitee. Do not send the owner a repeating "still waiting" push. Quiet hours and the no-token expiry rules already in `private.notification_outbox` still apply.

**Client role.** The app fetches the new fields, formats the time left, and lays out the pill. It does not decide who is pending, whether the challenge is a win, when an invite expires, or the list order.

## Data model and RPC/view changes

No new tables. Participant statuses stay `invited | accepted | declined | expired | forfeited`. Challenge statuses stay `pending | active | completed | cancelled | expired`.

`public.async_battle_defaults` gains `invite_accept_days` (integer, 1 to 30, default 3). `create_challenge` sets:

```
invite_expires_at = least(v_ends, now() + make_interval(days => v_days))
```

`my_open_challenges` and `my_challenges` gain first-class fields, for example:

- `pendingAcceptance` (boolean): at least one non-you participant is still `invited`, and the challenge is `pending` or `active`.
- `pendingInvitees`: `{ userId, displayName }[]`.
- `opponents`: `{ userId, displayName, username, status }[]`, everyone except you whose participant status is `invited` or `accepted`, in a stable order. The client formats this array for the name line. `people[]` can stay, but the row must not rebuild the opponent list from it.
- `statusKey: 'waiting_to_accept'` when you are `accepted`, the challenge is still `pending`, and `pendingAcceptance` is true. In that case `statusLabel` is not **You lead**, **Tied**, or **[Name] leads**. The visible status line is the time left until `invite_expires_at`.
- `isMyTurn` / `in_action` is false for `waiting_to_accept`, even if `canDoPushUps` is true.
- `sortRank` is 0 for `needs_response`, 1 for other `isMyTurn` rows, 2 for `waiting_to_accept`, and 3 for other waiting rows. The `jsonb_agg` `ORDER BY` uses that `sortRank`, then the relevant end time, then `created_at`.

`people[].status` already exists on both payloads. The client may use it to place a per-person pill, but the row pill and the lead line must follow `pendingAcceptance` and `statusKey` so every surface stays consistent.

`finalize_challenges` already expires unanswered invites at `invite_expires_at`, expires a still-pending challenge when no one else has accepted, and writes `challenge_results` only when `entrants >= 2` (`supabase/migrations/20261127190000_notifications_spec.sql`). `private.challenge_record_events` already maps an accepted creator on an `expired` challenge to outcome `expired`, and omits declined or expired invitees from win and loss stats (`supabase/migrations/20261127220000_challenge_open_and_records.sql`). Do not change those outcomes. Add tests that lock them, including the shorter invite window.

Do not queue a new midpoint invite reminder from `private.queue_reminders`. Existing window reminders, if any, stay as they are today.

## Testing

Follow the Testing philosophy in [docs/developer-guide.md](../developer-guide.md#testing-philosophy). Assert decisions, not plumbing.

Database cases in `supabase/tests/cases.mjs`, next to the existing finalize and records coverage:

- 1-on-1 most-reps: creator accepted, invitee still invited, creator has window reps. `my_open_challenges` has `pendingAcceptance` true, `statusKey` is `waiting_to_accept`, and `statusLabel` is not **You lead**. `isMyTurn` is false. `canDoPushUps` may still be true. `sortRank` is 2.
- The invitee accepts. `pendingAcceptance` is false, the challenge is `active`, and lead or behind labels may appear.
- 1-on-1, invitee never accepts, `invite_expires_at` in the past. `finalize_challenges` sets the challenge to `expired`, the invitee to `expired`, writes zero `challenge_results`, and `my_challenge_record` counts Expired, not a win. The invitee is omitted from win and loss stats.
- A 30-day window with `invite_accept_days` 3 sets `invite_expires_at` 3 days out, not at `ends_at`. A 1-day window sets it at `ends_at`.
- While `statusKey` is `waiting_to_accept`, the time-left fields are measured to `invite_expires_at`, not `ends_at`.
- Existing rows are not rewritten. A pre-seeded pending challenge with `invite_expires_at = ends_at` still expires at that later time after the migration. It still appears in `my_open_challenges` for the owner, with `sortRank` 2.
- In one `my_open_challenges` payload, the array order is: an invite the user must accept (`sortRank` 0), then another actionable challenge (`sortRank` 1), then a pending-not-accepted challenge the user created (`sortRank` 2), then a waiting-on-opponent row (`sortRank` 3). The client is not required to re-sort for that order to hold.
- `opponents` on a 1-on-1 is one person, not you, with `displayName` set. On a team or group it includes every other `invited` or `accepted` participant and excludes you, declined, and expired people. The order is stable across calls.
- A pending challenge does not appear in `my_challenge_record` wins, ties, losses, forfeits, friends, or `otherEvents`.
- Group: two accepted, one still invited, the window ends. The challenge is `completed` with results only for the people who entered. The unanswered invite expires and is not a win or a loss. While it is open, `pendingAcceptance` is true and the lead line among accepted people may still appear.
- The creator cancels while `pending`. The status is `cancelled`, not a win.
- The invitee declines. The existing cancel or decline path still holds.
- No new midpoint or "still waiting" reminder is queued. A still-invited person still gets the existing **New challenge** push when the invite is created, and the existing **Challenge ended** push if the challenge expires. The owner does not get a repeating waiting push.
- The existing case `cov: records count a win, a tie, a forfeit, a cancel, and an expiry in one period` stays green, so Expired remains a separate count (`supabase/tests/cases.mjs`).

Client tests for `formatStatusLine`, `friendChallengeRows`, `YourTurnList`, `todayActionRows`, the detail head-to-head card, `countingTitle`, and the pill tone:

- The **Not accepted** pill renders from the RPC field on Today, Challenges (Your turn and Waiting), detail, the friend profile, the set bar, and the post-set detail. The label is exactly **Not accepted**. Time left is outside the pill.
- The name line renders from `opponents`. One name stays as is. Two names join with a comma and a space. Four names become **{first}, {second} +2**. A missing display name falls back to username. The line truncates with a tail ellipsis and does not exceed `MAX_FONT_SIZE_MULTIPLIER` 1. The title remains `challenge_title` and does not include those names.
- A pending 1-on-1 does not appear under **Your turn**.
- Today shows a Waiting section for `waiting_to_accept` rows, and does not spend a Your turn cap slot on them. Other waiting rows stay hidden on Today.
- `YourTurnList` and `friendChallengeRows` preserve the RPC order. They do not re-sort.
- `headScore` still renders `–` for `invited`, and the caption under that dash is the pill, not **Not accepted yet**.
- `countingTitle` stays **Challenge · 0:42**. The pill is a separate mark in the set bar.
- White on `color.fill.destructiveSoft`, composited over `bg`, `surface`, and `elevated`, is at least 4.5:1.

No native build is required for the list and detail copy. A preview build is needed only to check the pill on a phone, and only after Jack agrees to one.

## Rollout and migration

- The `invite_accept_days` setting and the `create_challenge` change land on staging when this work merges to `dev`, and on production when the release merges to `main`.
- Do not backfill `invite_expires_at` on existing rows. The two pending production challenges keep their current end-of-window expiry.
- Older app versions keep showing **You lead** until they receive the OTA. They already treat an expired 1-on-1 as Expired once `finalize_challenges` runs, so records do not regress for people who have not updated.
- The change is OTA-safe. It does not change the native fingerprint. Do not start an EAS build unless Jack agrees to one.
- No new notification copy is needed. The existing **New challenge** and **Challenge ended** pushes stay as they are. The app only needs the OTA for the badge and the sort fields.

## Alternatives

- **Status and badge only, keep invites open until the challenge ends.** This already voids a never-accepted 1-on-1 at the end date. It leaves a 30-day window where the contest looks live unless the badge is very clear. Jack chose a 3-day invite cap for new challenges instead, and kept end-of-window expiry only for the two already-pending production challenges.
- **Do nothing in the UI.** The creator can already cancel a pending challenge, and the record will be Expired at the end. This leaves the **You lead** line in place.
- **Treat a no-show as a forfeit win.** Rejected. A never-accepted challenge must not be a win or a loss.
- **Block the creator from logging window sets until someone accepts.** That would make the badge clearer, but it would also drop most-reps that they already did in a window that started at local midnight. The proposal keeps those sets and stops calling them a lead.
- Badge and sort alternatives, and why they were not chosen, are in [The Not accepted pill](#the-not-accepted-pill) and [Visibility and sort](#visibility-and-sort).

## Blast radius

The change is safe for records because of one fact: `finalize_challenges` writes `challenge_results` only when `entrants >= 2`, and `challenge_record_events` maps a finished `expired` challenge to outcome `expired`, not `win`. That fact is already locked by `cov: records count a win, a tie, a forfeit, a cancel, and an expiry in one period` in `supabase/tests/cases.mjs`, and by `spec: an expired challenge tells the invitee`. This RFC does not change those branches. Proof status: cited existing tests and SQL, not re-run in this write-up.

**Risks**

- **Existing pending challenges.** A shorter default must not rewrite `invite_expires_at` on the two pending production rows. Likelihood is low if the migration only changes `create_challenge`. Cost is high if it does a blanket update: those invites would end early. Check: the migration has no `update public.challenges set invite_expires_at`.
- **Today's list.** Showing Waiting on Today can reveal other waiting rows if `showWaiting` is turned on for every waiting row, not only acceptance. Likelihood is medium. Cost is a noisier Home. Check: Today enables Waiting only for `pendingAcceptance` or `statusKey === 'waiting_to_accept'`, or it filters that section to those rows. The Your turn cap of 3 must not drop those pending rows.
- **Active group with a pending invite.** If `waiting_to_accept` is applied too broadly, an already-started group would lose **You lead**. Likelihood is medium if the status key ignores `pending` vs `active`. Cost is a misleading list. Check: `waiting_to_accept` is only for `status = 'pending'`.
- **Client-side sort.** If `YourTurnList` or `friendChallengeRows` sorts by `isMyTurn` and then by title or `endsAt`, the RPC buckets would not reach the screen. Likelihood is medium, because those helpers already filter. Cost is an invite buried under an owner's pending row, or a pending row jumping above **Your turn**. Check: tests assert array order, and those helpers do not call `sort`.
- **Notifications on the invitee.** The existing **Challenge ended** push only reaches someone who has notifications on. No product change can fix a declined permission. The pill on the creator's phone still works.
- **Streaks and goals.** A voided most-reps challenge does not write results and does not touch daily streak state. A streak face-off still does not activate until two people accept (`n_accepted >= 2`). That path is unchanged.

**Cleared**

- Records already count Expired separately from wins. Friend records only partner with accepted or forfeited people. Pending rows are already absent from those lists.
- **Cancel challenge** is already pending-only. Leave is already accepted-only.
- Open-challenge labels shipped in [PR #76](https://github.com/jackroseman/pushup-counter/pull/76). This RFC corrects those labels for the pending-acceptance case, and it changes `sortRank` in `my_open_challenges`. It does not invent a second list.

**Before you merge the implementation**

Run the new finalize, `my_open_challenges` order, and records coverage cases on staging after the migration.

## Decisions

Jack answered the open questions on 2026-11-30, including later notes on the badge and on visibility.

1. **Invite length.** Invites expire after 3 days, or at the challenge end if that comes first. Store this as `invite_accept_days` on `async_battle_defaults`, seeded at 3. The two already-pending production challenges keep their current `invite_expires_at` values, which are the challenge ends. For the Jesse most-reps challenge that is December 28, 2026, 12:00 AM ET. That does not conflict with the new default, because the migration does not rewrite existing rows.
2. **Cancel.** The owner can cancel only while the challenge is `pending`. Cancel stays blocked once the challenge is `active`.
3. **Notifications.** Do not send a midpoint reminder to the invitee, and do not send the owner a repeating "still waiting" push. Keep the existing **New challenge** push when the invite is created, and the existing **Challenge ended** push: "The challenge ended before enough people played." The pill on the owner's screens is that standing notice.
4. **Groups.** People who accepted play on and can have a real result. People who never accepted are not winners or losers. The row pill always reads **Not accepted**. Per-person status lives on the detail screen, with the same pill. A still-pending challenge, where only the creator has accepted, never says **You lead**.
5. **Badge.** Standardize every pending mark to one pill-shaped tag that says **Not accepted**. Use `color.destructive` at 28% opacity, white text, and the `Pill` size `small` spec in [The Not accepted pill](#the-not-accepted-pill). Time left is secondary text, not inside the pill.
6. **Visibility and sort.** Never hide a pending-not-accepted challenge from the owner. Sort it below actionable open challenges and above finished ones, in `my_open_challenges`, not in the client. Invites the user must accept stay at the top of **Your turn**. These rows stay out of win and loss records and stats. The per-view table is in [Visibility and sort](#visibility-and-sort).
7. **Opponent names.** Every challenge row shows opponent names on their own line, under the title. A 1-on-1 shows one name. Two names are **Brett, Lizzy**. Three or more are **Brett, Lizzy +2**. Teams use the same format for teammates. Names come from an `opponents` array on `my_open_challenges`. The client only formats and truncates. Keep the **Not accepted** pill. Do not put names in the title or in the pill.

## Open questions

None.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-30 | RFC opened from [#123](https://github.com/jackroseman/pushup-counter/issues/123). | Grok Bot |
| 2026-11-30 | Invites expire after 3 days, or at the challenge end if that comes first. Do not change `invite_expires_at` on the two already-pending production challenges. | Jack |
| 2026-11-30 | The owner can cancel only while the challenge is `pending`. | Jack |
| 2026-11-30 | The invitee gets one midpoint reminder (1.5 days on a 3-day invite, or the midpoint of a shorter window). Keep the existing **Challenge ended** push. No repeating "still waiting" push to the owner. | Jack |
| 2026-11-30 | Correction: no midpoint reminder to the invitee. Keep the existing **Challenge ended** push. No repeating "still waiting" push to the owner. | Jack |
| 2026-11-30 | In a group, people who accepted play on with a real result. People who never accepted are not winners or losers. The badge reads **Waiting for [names]**. | Jack |
| 2026-11-30 | The pending tag is one pill that says **Not accepted**, using the destructive red token at low opacity and white text. Time left stays outside the pill. | Jack |
| 2026-11-30 | Correction: the row pill is **Not accepted**, not **Waiting for [names]**. Per-person status lives on the detail screen. | Jack |
| 2026-11-30 | Pending-not-accepted challenges are never hidden from the owner. They sort below actionable open challenges and above finished ones, in the database RPC. Invites the user must accept stay first. They stay out of win and loss records. | RFC, from Jack's question |
| 2026-11-30 | Challenge rows always show opponent names on their own line. 1-on-1 shows one name. Groups and teams use **Brett, Lizzy** or **Brett, Lizzy +2**. Names come from the RPC. The client only formats them. | Jack |
| 2026-11-30 | RFC accepted and merged as [PR #125](https://github.com/jackroseman/pushup-counter/pull/125) at `f84421a`. | Jack |
| 2026-11-30 | Implemented in [PR #131](https://github.com/jackroseman/pushup-counter/pull/131). | Grok Bot |
