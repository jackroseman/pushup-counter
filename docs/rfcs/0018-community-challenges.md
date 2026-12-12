---
rfc: 18
title: "Community challenges anyone can join"
status: Draft
author: "Grok Bot"
created: 2026-12-12
updated: 2026-12-12
issues: [92]
owner: "Jack Roseman"
---

# RFC 0018: Community challenges anyone can join

## In plain words

Today you can only compete with people you invite. This RFC adds challenges that Jack publishes for everyone, such as "Most push-ups in January" or "100 a day for 100 days". You see them in Compete, tap Join, and your push-ups count on a shared list with other people in the app, including people you don't know. You can leave at any time. You won't get a notification every time a stranger logs a set.

## Summary

[#92](https://github.com/jackroseman/pushup-counter/issues/92) asks for special challenges that anyone in the app can opt into, to build a community beyond your friends. This RFC proposes a community challenge: a challenge that Jack publishes, that is listed for every signed-in person, and that anyone can join with one tap. It reuses the existing challenge kinds, standings, results, and leave flow, and it changes only what has to change for a large group of strangers: how you join, who you see, which notifications go out, and how scores are read at scale. Authoring in `/admin` and brand rewards stay out of scope, as Jack decided in RFC 0014.

## Problem and evidence

Jack described the idea on [#92](https://github.com/jackroseman/pushup-counter/issues/92):

> Another FR is some kind of special challenge that anyone in the app can opt into. This one is for community building. For example it may be as simple as "Most pushups in January" or "Most pushups in 2026". You can join and compete with random community members. For the new year we could do a "100 pushups per day for 100 days".

A beta tester asked for something that depends on it. Aaron, on [#159](https://github.com/jackroseman/pushup-counter/issues/159):

> It could be neat to have exclusive badges for some of the public and branded challenges.

Three other issues wait on this one: [#93](https://github.com/jackroseman/pushup-counter/issues/93) (brand-sponsored rewards) is an extension of it, [RFC 0011 (PR #161)](https://github.com/jackroseman/pushup-counter/pull/161) parks exclusive badges until it exists (question 8), and [#91](https://github.com/jackroseman/pushup-counter/issues/91) (teams and an all-users leaderboard) overlaps it.

What blocks this today, read from `dev` at `d2479bd`:

- **You can only add friends.** The `participants_invite` policy requires `are_friends` between the creator and each invitee. The other way in is an invite link from someone already in the challenge.
- **Challenges are small.** `create_challenge` caps players at the `async_max_participants` setting, which is 8.
- **Every set notifies every player.** The Challenge update push in [docs/notification-experience.md](../notification-experience.md) goes to every other participant when a set takes the lead, passes them, or crosses a milestone. With hundreds of strangers, one set can push to all of them.
- **Scores are computed on every read.** `private.standings_total` sums `private.counted_reps` for each set of each participant in the window, and `counted_reps` counts `rep_metrics` rows per set. On December 2, 2026, staging hit statement timeouts on `my_challenges` with a few testers ([#177](https://github.com/jackroseman/pushup-counter/issues/177)). A month-long challenge with hundreds of players multiplies that cost.
- **"100 a day for 100 days" does not fit.** A streak face-off lasts 3 to 92 days (`challenges_streak_span`), and its daily floor is each person's own goal target (`private.streak_floor`), not one shared number.

## Goals and non-goals

**Goals**

- Anyone signed in with a username can find and join a community challenge without an invite.
- Two formats work at launch: most reps in a window ("Most push-ups in January") and a shared daily target ("100 a day for 100 days").
- A community challenge with hundreds of players reads fast and notifies sparingly.
- Joining tells you who can see you, and leaving takes you off the list.
- The database decides who can join, who is listed, the ranks, who finished, and which notifications go out.

**Non-goals**

- No authoring screen in `/admin` in this RFC. Jack decided on 2026-12-03 that authoring, drafts, promotion, sync, and live edits are designed with the challenges work. Open question 1 asks whether that design belongs in this RFC or the next one.
- No brand rewards ([#93](https://github.com/jackroseman/pushup-counter/issues/93)) and no exclusive badges (RFC 0011 question 8). The data model leaves room for both.
- No teams and no all-users leaderboard outside a challenge ([#91](https://github.com/jackroseman/pushup-counter/issues/91)).
- No chat or comments between players.
- No change to private challenges between friends.

## User experience

This section describes the screens in words. Mockups traced from the live Compete screens come before this RFC moves to In review (open question 9).

### Finding a challenge

1. **Compete, Challenges.** A **Community** section sits above your own challenges. Each row shows the challenge name, the dates, how many people joined, and either **Join** or your rank ("You're 14th of 230").
2. With no live or upcoming community challenge, the section does not render. No header and no empty copy, the same rule RFC 0009 uses for Friend requests.
3. A community challenge that ended in the last 7 days stays in the section with its final result, then moves to your challenge history if you joined.

### Joining

1. Tapping a row opens the challenge screen. It shows the rules in one line ("Most push-ups from January 1 to January 31"), the dates, the number of players, and the top of the list.
2. **Join** opens an Apple action sheet: "People in this challenge will see your username and name." with **Join** and **Cancel**.
3. After joining, the screen shows your place and **Start a set**. For most reps, every set you logged since the start counts, including sets before you joined. For a daily target, the screen shows today's progress toward the target and the number of days you have hit it.
4. Joining before the start shows "Starts January 1" and a list with everyone at zero.

### The list

- The list shows the top 25, then your own row with the people just above and below you. A tie shares a place.
- People you blocked, and people who blocked you, are not shown to each other. They still count in the player total.
- A row opens the existing person menu. **Report or block a player** works as it does today. Opening a profile works only for friends, as today.

### Leaving

- The existing **Leave challenge** menu item asks for confirmation. Leaving takes you off the list right away. In a private challenge today, leaving keeps you on the list as forfeited. For strangers, coming off the list is the expected result.

### When it ends

- Most reps: final places are written after the upload grace period, as for private challenges. The results push says "You came 14th of 230."
- Daily target: everyone who hit the target every day finishes. The result says "You finished" or "You hit it 63 of 100 days". There is no single winner.

### Empty and error states

- The list fails to load: the same retry state as other challenge screens ("Couldn't load this" with **Try again**, aligned with RFC 0015).
- Join fails because the challenge closed in the meantime: "This challenge is closed to new players." The row updates.
- Join fails for a network reason: the sheet closes, the button stays **Join**, and the error says to try again. No local "joined" state is shown before the server confirms.

## Proposal

### What a community challenge is

A community challenge is a row in `public.challenges` with `audience = 'community'`. Private challenges keep `audience = 'private'`, the default, and nothing about them changes. A community challenge has:

- A name and an optional one-line description written by Jack.
- A format: `total` (most reps in the window) or `daily_target` (a fixed number of reps every local day in the window).
- A window: start and end times. A `daily_target` window can last up to 366 days, so 100 days fits.
- A join rule: joinable until the end (most reps), or until the end of the first day (daily target, open question 4).
- No player cap.

### States

```mermaid
stateDiagram-v2
  [*] --> Scheduled: published
  Scheduled --> Live: starts_at
  Live --> Finalizing: ends_at
  Finalizing --> Completed: ends_at + upload grace
  Scheduled --> Cancelled: Jack cancels
  Live --> Cancelled: Jack cancels
  Completed --> [*]
  Cancelled --> [*]
```

| State | Listed in Community | Can join | Can leave | Sets count |
| --- | --- | --- | --- | --- |
| Scheduled | Yes | Yes | Yes | No |
| Live | Yes | Total: yes. Daily target: first day only | Yes | Yes |
| Finalizing | Yes, "Final results soon" | No | No | Only sets started before `ends_at` and received within the grace period |
| Completed | 7 days, then history | No | No | No |
| Cancelled | No | No | No | No |

Paths that break a rule become tests: joining in Finalizing or Completed is refused, joining twice is a no-op, leaving in Finalizing is refused, and a cancelled challenge sends no results.

### Scores at scale

Computing a 300-player month on every read repeats the work that already timed out on staging. Community challenges keep a stored score instead:

- `private.community_scores` holds one row per challenge and player: reps counted so far, days the target was hit, and the time of the last update.
- When a set is stored, a trigger updates the score rows of the community challenges that player has joined. When a set is deleted, the same trigger subtracts it. The counted-rep rule stays `private.counted_reps`, so the phone and the server still agree on what a rep is.
- Joining adds the player's existing sets in the window to the score once.
- The finalize cron recomputes each finishing challenge from the sets before writing results, so a missed trigger cannot change a final place.

Private challenges keep computing on read. Whether to move them to stored scores is for [#169](https://github.com/jackroseman/pushup-counter/issues/169) and RFC 0017.

### Notifications

| Push | Community challenges |
| --- | --- |
| Challenge update (per set) | Not sent |
| Challenge invite, invite accepted, invite declined | Not sent. Nobody is invited |
| Challenge starts | Sent once to people who joined before the start (new kind `community_started`) |
| Halfway reminder | Sent to players, waits for quiet hours |
| Two-hour reminder | Sent to players, waits for quiet hours |
| Challenge results | Sent to every player still in it |

Open question 6 asks whether a daily-target challenge also gets a daily reminder.

### Publishing

Until the authoring design exists, Jack publishes a community challenge through a reviewed pull request with one SQL migration that inserts the row. It reaches staging when it merges to `dev` and production when the release merges to `main`, the same path every database change takes. This is the staging-then-production flow Jack asked for, with no new tool to build. Open question 1 asks whether that is enough for the first challenges.

## Data model and RPC/view changes

- `public.challenges`: add `audience` (`private` or `community`, default `private`), `title`, `description`, and `daily_target_reps`. Add `daily_target` to `challenge_kind`. Checks: a community challenge has a title and no invite link, and a `daily_target` challenge has a target above zero and a window of 1 to 366 days.
- `participants_invite` and `create_challenge` stay private-only. `create_challenge` refuses `audience = 'community'`.
- `private.community_scores`, with the trigger on `sets` described above. Not readable by `anon` or `authenticated` directly.
- `public.community_challenges()`: the rows for the Community section. Each row has the state, title, dates, player count, whether you joined, and your place. The section's order and the 7-day rule live here.
- `public.join_community_challenge(p_challenge uuid)`: checks the state and join rule, inserts an `accepted` participant, and seeds your score. Joining twice returns the same result.
- `public.leave_challenge`: for a community challenge, removes your participant and score rows instead of marking you forfeited. Refused in Finalizing.
- `public.community_standings(p_challenge uuid)`: the top 25, your row, and your neighbors, with blocked people filtered out in both directions. The ranks and ties come from the database.
- `my_challenges(p_battle)` returns community challenges you joined, with the same detail shape plus `audience`, `title`, and `dailyTargetReps`.
- `private.notification_facts` and the outbox kind check: add `community_started`. The Challenge update trigger skips community challenges.
- `finalize_challenges`: recompute community scores from sets, then write results. A `daily_target` result is finished or not, plus days hit.

The phone formats these rows. It does not rank, filter blocked people, or decide whether you can join.

## Testing

Each test asserts a decision the database makes:

- A signed-in person with a username can join a Live total challenge. A person without a username cannot.
- Joining a daily-target challenge after its first day is refused. Joining a total challenge in its last hour works.
- Joining in Finalizing or Completed is refused. Joining twice leaves one participant row.
- `create_challenge` and the `participants_invite` policy refuse a community audience.
- A stored set raises the score. A deleted set lowers it. A set outside the window or received after the grace period changes nothing.
- Joining after the start counts earlier sets in the window once.
- The final result matches a full recompute even if a score row was edited by hand.
- Standings hide blocked people in both directions and still count them in the total.
- Leaving removes the row from standings. Leaving in Finalizing is refused.
- A set in a community challenge queues no Challenge update push. Joining before the start queues one `community_started` at the start.
- A daily-target day counts in the player's time zone, and a day across a daylight saving change still counts.

## Rollout and migration

- Migrations land on staging when this work merges to `dev`, and on production when the release merges to `main`.
- The app changes are JavaScript screens and copy using existing native controls, so they ship over the air with no native build, as long as no new native module is added.
- Blast radius: the change touches functions the installed app calls (`my_challenges`, `leave_challenge`, `finalize_challenges`, and the notification triggers). Every existing private challenge keeps `audience = 'private'`, and each changed function keeps its old behavior for that value. The safety fact: no existing row changes, because the new column defaults to `private`. The leftover risk is an older app build that receives a community challenge from `my_challenges` and draws it as a private one. The `app_update_required` minimum version from RFC 0012 can require the update before the first challenge is published.
- The new trigger on `sets` runs on every set insert and delete. It only does work when the player has joined a live community challenge.
- The first challenge is published by a separate migration PR after the feature is on production.

## Alternatives

- **Reuse private challenges with a public invite link.** No new join flow, but every set would still notify everyone, the 8-player cap and on-read scoring stay, and there is no list in Compete. Rejected.
- **One all-users leaderboard instead of challenges.** Simpler, but it has no start, end, or result, and it is the subject of [#91](https://github.com/jackroseman/pushup-counter/issues/91). Rejected for this issue.
- **Build the `/admin` authoring screen first.** Jack asked for authoring in `/admin` on 2026-12-03 and then decided to design it with the challenges work. A migration per challenge needs nothing new. Open question 1 asks which comes first.
- **Compute scores on read with an index.** Less code, but the cost still grows with players times sets. Rejected for community challenges. The finalize recompute keeps results exact.
- **Subtract instead of add.** Nothing existing can be removed to make room. The proposal reuses challenge rows, the leave flow, results, and the report and block menu, and adds only the join path, the stored score, and the list.

## Open questions

1. **How are community challenges published at first?**
   - Options: a) one reviewed migration per challenge now, `/admin` authoring in a later RFC; b) design `/admin` authoring in this RFC before anything ships
   - Recommended: a. It reaches staging then production with no new tool, and authoring can follow once one challenge has run.
2. **Which formats ship first?**
   - Options: a) most reps and daily target; b) most reps only
   - Recommended: a. Jack's new-year example, "100 a day for 100 days", is a daily target.
3. **Do sets from before you joined count in a most-reps challenge?**
   - Options: a) yes, every set in the window; b) only sets after you join
   - Recommended: a. It is how private window challenges already count, and late joiners are not punished for logging first.
4. **When does joining close for a daily target?**
   - Options: a) at the end of the first day; b) any time, but only days after joining count and finishing needs every day; c) never, with "days hit" as the only result
   - Recommended: a. Everyone starts on the same day, and "finished" means the same thing for everyone.
5. **Who can you see on the list?**
   - Options: a) everyone who joined, by username and name; b) friends by name, everyone else by username only
   - Recommended: a, with the join sheet saying so. Display names are already readable by every signed-in user.
6. **Does a daily-target challenge send a daily reminder?**
   - Options: a) no, the existing daily nudge is enough; b) one evening reminder on days you have not hit the target
   - Recommended: a for the first challenge. Add b if people miss days.
7. **Should leaving keep your result?**
   - Options: a) leaving removes you from the list; b) leaving keeps you on the list as forfeited, as in private challenges
   - Recommended: a. Strangers expect to come off a public list when they leave.
8. **Where does the Community section go?**
   - Options: a) top of Compete, Challenges; b) a third Compete segment; c) Today
   - Recommended: a. It is where challenges already live, with no new segment.
9. **Mockups before In review?**
   - Options: a) yes, trace the Challenges list, the challenge screen, and the join sheet from the live components; b) not needed
   - Recommended: a. This is a new interaction.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-12-03 | Community challenge authoring, drafts, promotion, sync conflicts, live edits, and sponsored rewards are out of RFC 0014 and will be designed with the challenges work (from RFC 0014) | Jack |
| 2026-12-12 | Draft opened | Grok Bot |
