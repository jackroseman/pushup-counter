---
rfc: 11
title: "Trophies on the profile"
status: In review
author: "Grok Bot"
created: 2026-12-02
updated: 2026-12-02
issues: [159]
owner: "Jack Roseman"
---

# RFC 0011: Trophies on the profile

## In plain words

You will collect trophies as you keep going. Some are for lifetime push-ups, such as 50, 100, 500 and 1,000. Others are for how many challenges you have completed or won over time. Winning one challenge does not earn a trophy. A trophy comes from a running total.

Your profile shows your best trophies, and a Trophies screen shows all of them, with the next goal for each kind. A friend who opens your profile sees the trophies you have earned. When you finish a set that earns you a trophy, the set results screen shows it right away.

The database decides what you have earned. The app only shows it. Every trophy is kept for good, even if you delete a set later.

## Summary

[#159](https://github.com/jackroseman/pushup-counter/issues/159) asks for a Trophy Room on the profile. This RFC designs it around running totals. There are three kinds of trophy, each with a ladder of levels:

| Kind | Counts | Proposed levels |
| --- | --- | --- |
| Push-ups | Lifetime counted reps | 50, 100, 250, 500, 1,000, 2,500, 5,000, 10,000, 25,000, 50,000, 100,000 |
| Challenges completed | Challenges you finished with a result | 5, 10, 25, 50, 100 |
| Challenges won | Challenges you won | 3, 10, 25, 50, 100 |

A new table stores each trophy a person has earned, and a catalog table stores the levels. Three new functions return your trophies, mark them as seen, and return a friend's trophies. The app adds a Trophies section to You and to a friend's profile, a Trophies screen, and a new trophy card on the set results.

The change is JavaScript plus one migration that only adds objects. It needs no new native build.

## Problem and evidence

Rep Royale has no lasting reward for effort over time. Today the app has three lifetime milestones, at 1,000, 10,000 and 100,000 reps. They show as a quiet pill on the set results screen, and as the Next milestone bar on You. Nothing on a profile, yours or a friend's, shows what you have done over time.

[#159](https://github.com/jackroseman/pushup-counter/issues/159) came from Aaron, a beta tester, by iMessage:

> Another thing I was thinking about and not sure if this goes away from your overall vision (so I want to respect that) but what are your thoughts on having a “Trophy Room” within your profile where you can collect badges or trophies? Whether that’s for winning a league, completing a challenge or hitting a certain number of lifetime push ups. It could be neat to have exclusive badges for some of the public and branded challenges.

Jack replied to Aaron: "I love badges and trophies". Jack then set the direction for this RFC.

- Trophies are cumulative. They are earned over many sets and challenges.
- Winning a single challenge does not earn a trophy.
- Lifetime push-up levels, such as 50, 100 and 500, are core.
- Counts of challenges completed or won over time are core.
- Anyone who visits a profile can see its trophies.
- The set results screen shows the trophies you just earned.
- League wins, and exclusive badges for public and branded challenges, stay open questions.

### How milestones work today

The source files are at commit `4e893cd`.

| Piece | Where | Behavior |
| --- | --- | --- |
| Lifetime total | `my_progress()` in `supabase/migrations/20261102170000_progress_backup.sql` | Adds `good_or_better_reps` from `set_metrics` over all of a person's sets. |
| Milestone dates | Same function, and `badgesFor` in `src/progress/progress.ts` | Records the day a person passes 1,000, 10,000 and 100,000. Two copies of the list `MILESTONES` exist, in `progress.ts` and `today.ts`. |
| Set results pill | `celebrate` and `summaryBadge` in `src/progress/today.ts` and `summaryModel.ts` | The app works out on the phone that a set crossed a milestone, and shows a pill such as "1,000 push-ups". |
| Next milestone | `nextMilestone` in `src/progress/you.ts` | The progress bar on You. |
| Challenge results | `challenge_results` and `private.challenge_record_events` | `is_winner` and `rank` per person, and an outcome of win, tie, loss, forfeit, expired, cancelled or declined. |
| Friend profile | `FriendScreen.tsx`, `friend_challenge_record()` | Friends only. Shows this week, best set, and a win-tie-loss record. Strangers have no profile page. |

Two things follow. The milestone rules live in the app, so a friend cannot see them. The same rule also exists in two places in TypeScript and once in SQL.

## Goals and non-goals

**Goals**

- Give people trophies for lifetime push-ups, challenges completed and challenges won.
- Show your trophies on your profile and on a friend's profile.
- Show new trophies on the set results screen, right after the set that earned them.
- Keep every rule in the database. The app shows what the database returns.
- Keep a trophy once earned, even if a set is deleted later.
- Ship over the air, with no new native build.

**Non-goals**

- A trophy for winning one challenge.
- League trophies. See question 3.
- Exclusive badges for public and branded challenges. They depend on [#92](https://github.com/jackroseman/pushup-counter/issues/92) and [#93](https://github.com/jackroseman/pushup-counter/issues/93). See question 8.
- Push notifications for trophies. See question 7.
- Trophy art beyond the app's own icon. Trophies use the trophy symbol and the number, in the app's black, white and graphite.
- Profiles for people who are not friends. Today only friends have a profile page. See question 4.

## User experience

All frames are 3x renders of a 402 × 874 pt iPhone. They come from the real app screens in `tools/preview` at commit `4e893cd`, with the preview's made-up people and data. No real accounts appear. Frames labeled CURRENT are today's screens. Frames labeled MOCKUP are proposed.

The frames were traced from `YouScreen.tsx`, `FriendScreen.tsx`, `SummaryScreen.tsx`, `AllSetsRoute.tsx`, and the shared components in `src/ui/` at `4e893cd`. The capture scripts and the local edit that draws the proposal are in `docs/rfcs/assets/0011/src`. The trophy names, counts and dates in the mockups are invented for the mockup. The rest of each frame is the preview's fixture data. The Trophies screen is drawn over the All sets route because the real screen does not exist yet.

The story across the four frames below is one person's path. The set results frame is a new account finishing its first set. The other frames use the preview's default account with a month of history.

![MOCKUP flow: the set results with a new trophy, You with Trophies, the Trophies screen, and a friend's profile](assets/0011/flow-overview.png)

### 1. After a set

You finish a set. The results screen looks the same as today. If the set earned a trophy, a card fades in under the count with the words "New trophy" and the trophy's name, for example "50 push-ups". It uses the same fade as the existing badge, and it is instant with Reduce Motion on. If several trophies are new, they stack as rows in the one card.

The card is not a button. A trophy you earn is also in the Trophies screen with a New mark until you open it.

![CURRENT set results beside the MOCKUP with a new trophy card](assets/0011/pair-summary.png)

*What changed from today.* The New trophy card is added between the count and the Today card. Nothing else moves. Both frames are a new account's 52-rep first set, so the First set pill is today's behavior.

If the phone is offline when the set ends, the set uploads later, and the card does not appear on the results screen. The trophy shows the next time you open the app, with a New mark in You.

### 2. On your profile

The You tab gets a Trophies section between Next milestone and Recent sets. It shows your best trophy of each kind, one tile each, with the date you earned it. See all opens the Trophies screen. The Next milestone card is renamed Next trophy, and it counts toward the next push-up level.

![CURRENT You beside the MOCKUP with Trophies](assets/0011/pair-you.png)

*What changed from today.* A Trophies section is added. The Next milestone card becomes Next trophy and shows the proposed next level, 2,500, in place of the fixture's 5,000. The frame is the preview's default account.

A new account has no trophies. The section shows the first three push-up levels as dashed, dimmed tiles, so the goal is visible.

![MOCKUP: You for a new account, with three locked trophies](assets/0011/mockup-you-empty.png)

### 3. The Trophies screen

See all opens the Trophies screen. It has one group per kind. Each group lists every level. Earned levels are solid and show the date. Levels you have not reached are dashed and dimmed. A line under each group says how far you are from the next level, for example "1,129 more push-ups to your next trophy."

![MOCKUP: the Trophies screen with three groups of trophies](assets/0011/mockup-room.png)

A new account sees every level dashed, and the first line reads "50 push-ups to your first trophy."

![MOCKUP: the Trophies screen for a new account](assets/0011/mockup-room-empty.png)

The screen scrolls. The frames show the top of it. A trophy you have not opened yet carries a New mark that goes away when the screen opens. The mark is not drawn in the frames.

### 4. On a friend's profile

A friend's profile gets the same section under This week and Best set, with their best trophy of each kind. See all opens their Trophies screen. That screen is the same as yours, but it lists only earned trophies, with no dashed levels and no next-goal lines. It is not drawn.

If a friend has no trophies, the section is not shown.

![CURRENT friend profile beside the MOCKUP with Trophies](assets/0011/pair-friend.png)

*What changed from today.* A Trophies section is added under the two tiles. Nothing else moves.

### Look and copy

- Trophies use the trophy symbol and the number as the hero, in black, white and graphite. Green stays reserved for full reps, finished goals and switches. Levels differ by number, not by color.
- Copy is plain and generic: "New trophy", "50 push-ups", "challenges completed", "challenges won". No copy explains how trophies are earned or calculated.
- Each tile has a VoiceOver label with its name and either the date earned or "not earned yet".
- The caption under a number wraps to two lines at larger text sizes. Tiles stay at least 44 pt tall.

## Proposal

### What earns a trophy

A trophy is earned when a running total reaches a level. Totals only go up for this purpose, because a trophy is never taken back.

| Kind | Total | Rule |
| --- | --- | --- |
| Push-ups | Lifetime counted reps | The sum of `good_or_better_reps` over all of a person's sets. This is the same total as the Lifetime tile on You. |
| Challenges completed | Count of finished challenges | A challenge you accepted that ended as `completed` with a result for you, and an outcome of win, tie or loss. Forfeits, expired, cancelled and declined challenges do not count. |
| Challenges won | Count of wins | The same challenges, where the outcome is win. A tie is not a win. |

The win rule is the same one the win-tie-loss record already uses, so the two never disagree. In a team challenge, everyone on a team that reaches the target has a win. In a streak challenge, only the last person standing wins.

The earned date is when the level was first reached. For push-ups, it is the start date of the set that crossed the level. For challenges, it is the finish time of the challenge that made the count reach the level. The date does not depend on when the app asked.

### When the database decides

The database works out new trophies when the app asks for them. The app asks in three places. It asks once after a set uploads, once when the app opens, and once when the Trophies screen opens. There is no polling. Asking twice is safe, because a trophy that already exists is left alone.

This avoids editing `submit_set` and `finalize_challenges`, which many features share. See Alternatives.

### The set results moment

The app already shows the results screen from the set on the phone. When that set has uploaded, the app asks the database for the person's trophies. Trophies marked new appear in the New trophy card. The app then tells the database they were seen. The database never decides from the phone's own counts.

If the upload is slow, the card fades in when the answer arrives. If the upload fails, the trophy appears at the next open.

### Lifecycle of one trophy

```
Locked  ->  Earned, new  ->  Earned, seen
```

- Locked means no row exists.
- Earned, new means a row exists and `seen_at` is empty.
- Earned, seen means `seen_at` is set.

A trophy never goes back. The only way a row leaves is deleting the account.

### Who sees what

- You see your own trophies, including levels you have not reached.
- A friend sees only earned trophies. They never see `seen_at`, which is private.
- Someone who is not a friend, or who is blocked either way, sees nothing. The function raises "not friends", like `friend_battle_record`.
- Trophies cannot be hidden. See question 5.

## Data model and RPC/view changes

The back end has the opinions. The app fetches, formats, and lays out.

```sql
create table public.trophy_catalog (
  key       text primary key,
  family    text not null check (family in ('pushups', 'challenges_completed', 'challenges_won')),
  threshold integer not null check (threshold > 0),
  sort      smallint not null,
  unique (family, threshold)
);

create table public.user_trophies (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  trophy_key text not null references public.trophy_catalog (key),
  earned_at  timestamptz not null,
  seen_at    timestamptz,
  primary key (user_id, trophy_key)
);
```

Both tables have row level security on. `trophy_catalog` is readable by signed-in users. `user_trophies` has no policies for clients. Only the functions below write it, and a person can read only their own rows.

| Object | Kind | Does |
| --- | --- | --- |
| `private.trophy_totals(p_user)` | function | Returns the three totals and the time each level was first reached, from `sets`, `set_metrics` and `private.challenge_record_events`. Read only. |
| `private.award_trophies(p_user)` | function | Inserts a row for each level reached and not yet stored, with `on conflict do nothing`. |
| `public.my_trophies()` | RPC | Calls `award_trophies` for the caller, then returns earned trophies with `isNew`, and for each kind the next level and how far away it is. |
| `public.mark_trophies_seen(p_keys text[])` | RPC | Sets `seen_at` on the caller's own new trophies. Calling it again changes nothing. |
| `public.friend_trophies(p_user)` | RPC | Returns a friend's earned trophies, without `seen_at`. Friends only. |

Everything follows the existing patterns. The RPCs use `security definer`, an empty `search_path`, `private.me()` and `private.are_friends()`, and `revoke ... from public, anon` with a grant to `authenticated`.

The levels live only in `trophy_catalog`. Adding a level, or a new kind such as league wins, is an insert plus one branch in `trophy_totals`. The app needs no change for a new level of an existing kind.

The app maps `family` and `threshold` to words, such as "50 push-ups". The words are presentation. Whether a trophy is earned is not.

### Migration for people who already have history

The migration runs `award_trophies` for every existing user. It stores each trophy with its true earned date and sets `seen_at` to the migration time. Nobody gets a flood of New cards on the first open after release. Levels already reached at 1,000, 10,000 and 100,000 match the milestones people have today.

### Cleanup after old versions retire

Once installed versions that use `my_progress().badges` are gone, remove the client-side milestone code, one copy of `MILESTONES`, `badgesFor`, `celebrate`'s milestone branch and `nextMilestone`. [#160](https://github.com/jackroseman/pushup-counter/issues/160) tracks it, like [#127](https://github.com/jackroseman/pushup-counter/issues/127) does for the improvement key. It is not part of the first implementation PR.

## Testing

Tests assert decisions, not functions. They go in `supabase/tests/cases.mjs`.

- A person with 40 counted reps who submits a set of 15 gets the 50 push-ups trophy as new, dated at that set's start.
- One large upload that crosses 50 and 100 gives both trophies, each with its own date.
- Calling `my_trophies()` twice leaves `earned_at` unchanged. After `mark_trophies_seen`, `isNew` is false, and marking again changes nothing.
- Deleting a solo set so lifetime drops below 50 keeps the trophy.
- One win earns no trophy. The third win earns the won-3 trophy, dated at that challenge's finish time.
- A tie counts as completed and not as won. Forfeit, expired, cancelled and declined outcomes count as neither.
- Shallow reps and implausible reps never count toward push-ups.
- A friend sees earned trophies without `seen_at`. A stranger, a blocked person, and a signed-out caller are refused.
- A client cannot insert, update or read another person's rows in `user_trophies`.
- The migration gives an existing user their trophies, dated by history and already seen.
- `my_progress()` returns the same document as before. Old app versions keep working.

App tests cover the rendering rules: the New trophy card shows only for trophies marked new, the strip shows the best trophy of each kind, and a friend's screen shows no dashed levels.

## Rollout and migration

- One migration adds two tables, three RPCs, two private functions, the catalog rows and the backfill. It lands on staging when this work merges to `dev`, and on production with the release.
- The app change is JavaScript only. It uses the existing trophy symbol, so the native fingerprint does not change. It ships over the air with no new build.
- The migration adds objects and replaces nothing. `my_progress`, `submit_set`, `finalize_challenges`, the league views and the challenge record views are untouched. Old installed versions never call the new functions, so they cannot break. This is the safety fact for the blast radius. Proof status: read from the migrations at `4e893cd`, not run.
- The leftover risk is cost. `my_trophies()` sums a person's sets on each call. That is the same work `my_progress()` already does at each open.
- The profile edits touch `YouScreen.tsx` and `FriendScreen.tsx`. [PR #155](https://github.com/jackroseman/pushup-counter/pull/155) edits the friend screen's menu, so the two can conflict on merge. They change different parts of the file.

## Alternatives

**Work out trophies on the phone, like milestones today.** Rejected. Friends could not see them, two devices could disagree, and the rule would live in the app.

**One trophy per challenge win.** Rejected by Jack. Trophies are for running totals.

**Compute trophies live with no stored rows.** Rejected. Deleting a set would take a trophy away, and there would be no way to know what is new.

**Award inside `submit_set` and `finalize_challenges`.** Rejected for the first version. Both functions are shared and heavy. Awarding on read gives the same results, with dates that come from history, and it edits no existing function. If the cost of the read grows, a trigger can call the same `award_trophies` later.

**A single Trophies card on the profile that opens the screen.** Not drawn. It hides the trophies, and Jack wants visitors to see them on the profile.

**A new tab for trophies.** Not drawn. Three tabs fit today's navigation, and trophies are part of a profile.

**Remove instead of add.** Trophies replace the client milestone code. The proposal removes it once old versions retire, and the second `MILESTONES` list can go sooner. Nothing is removed from the database.

## Open questions

1. **Are these the right levels?** Jack named 50, 100 and 500 and "so on". The proposal adds 250, 2,500, 25,000 and 50,000, and keeps 1,000, 10,000 and 100,000 from today.
   - Options: the ladder in Summary; fewer levels; different numbers
   - Recommended: the ladder in Summary. The levels are database rows, so changing them later needs no app update.

2. **Are these the right challenge counts?** The proposal uses 5, 10, 25, 50 and 100 completed, and 3, 10, 25, 50 and 100 won. The first levels are above 1, so one challenge never earns a trophy.
   - Options: as proposed; higher first levels
   - Recommended: as proposed. A tie counts as completed and not as won.

3. **Do league wins earn trophies?** The weekly league has no stored winner today. A trophy kind for league weeks won needs the database to record each week's result first.
   - Options: not now; add a Weeks won kind later
   - Recommended: not now. Add the kind after the league records its weekly result, as an insert and one branch.

4. **Who can see trophies?** Only friends have a profile page today.
   - Options: friends only; also people in a shared challenge
   - Recommended: friends only. It matches who sees a profile now.

5. **Can a person hide their trophies?**
   - Options: no switch; a Settings switch
   - Recommended: no switch. Trophies show effort, and the rest of the profile has no privacy switches.

6. **Do trophies replace the milestone pill and Next milestone card?** Two sources would disagree. For example, the app would show a 1,000 pill and the database would also award a trophy.
   - Options: replace both with trophies; keep the old ones next to them
   - Recommended: replace both. The set results show the trophy card in place of the milestone pill, and the Next milestone card becomes Next trophy.

7. **Does earning a trophy send a push notification?** Challenge trophies can be earned while the app is closed. They would show as New in You on the next open.
   - Options: no push; a push for trophies earned outside a set
   - Recommended: no push.

8. **What happens to exclusive badges for public and branded challenges?** They need [#92](https://github.com/jackroseman/pushup-counter/issues/92) and [#93](https://github.com/jackroseman/pushup-counter/issues/93) first.
   - Options: park them until those RFCs exist; design them here
   - Recommended: park them. The catalog can take a new kind later with no table change.

9. **Do existing people see a celebration for trophies they already have?**
   - Options: show them quietly with their true dates and no New card; show a New card once
   - Recommended: show them quietly. Nobody gets a flood of cards at once.

10. **What is the screen called?** Aaron called it a Trophy Room.
    - Options: Trophies; Trophy Room
    - Recommended: Trophies. It is plain and generic, and it matches the section name.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-12-02 | Trophies are cumulative. Winning one challenge does not earn a trophy. | Jack |
| 2026-12-02 | Core kinds are lifetime push-ups (50, 100, 500 and so on) and counts of challenges completed or won. League wins and exclusive branded badges stay open questions. | Jack |
| 2026-12-02 | Anyone who visits a profile sees its trophies. The set results screen shows trophies just earned. The database decides what is new. | Jack |
