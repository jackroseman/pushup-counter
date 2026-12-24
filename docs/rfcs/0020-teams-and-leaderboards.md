---
rfc: 20
title: "Teams with their own leaderboard and team challenges"
status: Draft
author: "Grok Bot"
created: 2026-12-19
updated: 2026-12-19
issues: [91]
owner: "Jack Roseman"
---

# RFC 0020: Teams with their own leaderboard and team challenges

## In plain words

You can put a group of friends on a team. The team stays after any one challenge ends. It has its own weekly board, ranked by this week's push-ups, the same way the friends league works today. Anyone on the team can start a challenge, and everyone on the team is in it.

There is also one team that is everyone in the app. That team's board is the all-users leaderboard. You can hide yourself from that board. People you blocked, and people who blocked you, do not see each other on it.

The challenge kind that is called Team today, a shared push-up goal with people you pick, stays. This RFC calls that kind Shared goal, so Team means the standing group.

## Summary

[#91](https://github.com/jackroseman/pushup-counter/issues/91) asks for standing teams, a leaderboard on each team, team challenges that include the whole team, and one default team of every user so the app has an all-users leaderboard. This RFC designs those four things. It keeps the weekly friends league (`my_league`) as it is. It keeps private challenges with chosen people as they are. Community challenges that anyone can opt into stay in [RFC 0018 (PR #204)](https://github.com/jackroseman/pushup-counter/pull/204). Trophies stay in [RFC 0011 (PR #161)](https://github.com/jackroseman/pushup-counter/pull/161). The database owns membership, ranks, who is listed, and who is enrolled. The phone fetches, formats, and lays out.

## Problem and evidence

Jack asked for this on [#91](https://github.com/jackroseman/pushup-counter/issues/91):

> Also create another FR for “teams” like a group if friends. Teams get their own leaderboard and team challenges. A team challenge is a regular challenge but everyone on the team is involved. There should be one default team which consists of all users so we can have an all user leaderboard.

What exists today, read from `dev` at `d2479bd`:

- **The weekly league is accepted friends only.** `public.my_league()` ranks you and your accepted friends by this week's counted reps. Each person's week is Monday to Sunday in that person's time zone. A set counts when the server received it by the end of that week, plus `upload_grace_s` (900 seconds). The function is `security definer` because a friend's solo sets are not visible under row-level security (`sets_read` shows your own sets, and sets in a challenge you are in). It returns aggregates only. The League info sheet says: "Every push-up you do this week counts. Most reps wins." and "The board starts fresh every week."
- **Improvement is gone.** [#124](https://github.com/jackroseman/pushup-counter/issues/124) dropped the Improvement board. `my_league()` still returns `improvement: []` so older builds can parse the document. A team board and an all-users board rank by this week's total reps only.
- **There is no standing group.** Friends are a graph of accepted friendships. A challenge is a one-off with people you pick, capped at `async_max_participants` (8), including the creator. `create_challenge` requires at least one friend or an invite link. The `participants_invite` policy requires `are_friends` between the creator and each invitee.
- **The challenge kind named Team is a shared goal.** `challenge_kind` value `team` is a shared-rep-target challenge. The New challenge tile says **Team** with the line "Reach a goal together". Challenge titles say **Team goal**. Everyone who accepted adds reps toward one target. That is a challenge kind. It is not a standing team.
- **There is no all-users leaderboard.** Compete has two segments, League and Challenges. League is the friends board. Nothing ranks every signed-in person.
- **Sets stay private.** `friends_visibility` is `league_and_challenge_results`: friends see weekly totals from `my_league` and challenge results, not raw sets. Usernames and display names are already readable by every signed-in user (`profiles_read`). Weekly reps of a stranger are not visible today.
- **Block and report already exist** ([RFC 0010](0010-report-and-block-users.md), implemented). Block turns the friendship into a block, declines open invites between the two people, hides the blocked person from search, and drops them from the blocker's league because the league lists accepted friends only. Block does not remove a person from a challenge both people already joined. Report works from a friend profile, a request, a search result, a challenge, and a challenge invite link. Team names would be new user-generated text. Display names already go through the name filter in `20261202010000_profile_name_filter.sql`.

Related work this RFC stays out of:

- [RFC 0018](https://github.com/jackroseman/pushup-counter/pull/204) lists teams and an all-users leaderboard outside a challenge as non-goals. Community challenges are opt-in events Jack publishes. This RFC's all-users board is a standing weekly rank, not a challenge.
- [RFC 0011](https://github.com/jackroseman/pushup-counter/pull/161) parks league trophies (question 3) and exclusive badges (question 8). A team week win or an all-users week win could become a trophy kind later. This RFC does not add trophies.
- [RFC 0016 (PR #195)](https://github.com/jackroseman/pushup-counter/pull/195) is finding friends by name. Team invites use the friends you already have.
- [RFC 0017 (PR #203)](https://github.com/jackroseman/pushup-counter/pull/203) covers launch capacity. An all-users board that ranks every profile is a new read path and must stay cheap.

## Goals and non-goals

**Goals**

- A signed-in person with a username can create a team, invite accepted friends, and see who is on it.
- Each team has a weekly leaderboard ranked by this week's counted reps, using the same week, grace, and tie rules as `my_league()`.
- A team challenge is one of the existing challenge kinds, started from the team, with every current accepted member enrolled.
- One default team, named Everyone in this draft, includes every profile with a username. Its weekly board is the all-users leaderboard.
- The all-users board pages. It does not return every person in one document.
- Blocked people, in either direction, do not see each other on a team board or the all-users board. Report stays available from those boards.
- The database decides membership, ranks, who is listed, who is enrolled, and whether a name is allowed. The phone only fetches, formats, and lays out.
- The existing friends league, private challenges with chosen people, and the Shared goal challenge kind keep working for the app version already installed.

**Non-goals**

- Community challenges anyone can opt into, and publishing those challenges. That is RFC 0018 and [#92](https://github.com/jackroseman/pushup-counter/issues/92).
- Brand-sponsored rewards ([#93](https://github.com/jackroseman/pushup-counter/issues/93)).
- Trophies, including a trophy for winning a team week or the all-users week. That is RFC 0011. This RFC leaves a stored weekly result as a possible later input, and does not write trophies.
- Replacing `my_league()` or changing how the friends league ranks.
- An Improvement board on any team or all-users board.
- Chat, comments, or a team feed.
- Public teams that strangers can find and join by search.
- Team challenges on the Everyone team. A challenge that enrolls every user is a community challenge, and RFC 0018 already designs opt-in at that scale.
- Changing `async_max_participants` for challenges that are not started from a team.
- Authoring screens in `/admin`.

## User experience

This section describes the screens in words. Mockups traced from the live Compete screens come before this RFC moves to In review (open question 12). New UI uses the existing Compete layout, the segmented control, list rows, and Apple action sheets (`ActionSheetIOS`) and alerts (`Alert`), the same controls New challenge and the person menu already use.

### Where teams live

Compete keeps **League** and **Challenges**. The League segment gets a board picker: **Friends**, **Everyone**, and each team you belong to. Friends is today's league, unchanged, including the empty state "Your league is empty". Everyone is the all-users weekly board. A team name opens that team's weekly board.

A **Teams** row sits under the picker, or in the League header menu, and opens the list of your teams. From that list you create a team. Question 10 asks whether the picker or a third Compete segment is the right home.

### Creating a team

1. **New team** asks for a name. The name uses the same filter as a display name. An empty name, a name that is too long, or a name the filter rejects shows the same "That name is not allowed." copy the profile already uses, or a plain length message.
2. You pick friends from your accepted friends list, the same multi-select New challenge uses. You can create the team with only yourself and invite later.
3. **Create** saves the team. Invited friends get a team invite. They are not on the board until they accept.

### Joining and leaving

1. A team invite appears on the Teams list, and as a push (question 11). The invite screen names the team and who invited you. **Accept** and **Decline** are the actions.
2. Accepting puts you on the team board. Declining removes the invite.
3. **Leave team** is in the team menu, behind an alert: "Leave this team? You can be invited again later." Leaving takes you off the board. If you are in an open team challenge, leaving the team forfeits that challenge, the same way **Leave challenge** forfeits today.
4. The owner can remove a member, rename the team, and delete the team, each behind an alert. If the owner leaves, ownership moves to the member who has been on the team longest. If the owner is the last member, leaving deletes the team.
5. You cannot leave Everyone, rename it, or delete it. You can hide yourself from the Everyone board (question 3).

### A team leaderboard

The board looks like today's League: this week's reps, rank, a podium when there are enough people, and your row. The info sheet uses the same two lines as the league, with the team name in the title. A person on the board opens the existing person menu: Report, Block, and, when you are friends, the friend profile. A teammate who is not your friend still shows username and name, because you share the team. Opening a full profile stays friends-only, as today (RFC 0011 question 4).

Blocked people, in either direction, are omitted from the rows you see. They still have a rank among the full team. Your own rank is among the full team.

### The all-users leaderboard

Everyone uses the same weekly rules. The list shows the top 25, then your row and the people just above and below you, the same shape RFC 0018 uses for a large challenge list. A tie shares a place. You can page further down. The board does not offer a team challenge.

If you hid yourself, you still see the board, and your row says you are hidden. Other people do not see you.

People you blocked, and people who blocked you, are omitted from the rows you see. They still count in the rank total.

### Starting a team challenge

1. On a team board, **New challenge** opens the existing New challenge sheet, with the team's accepted members already selected. You do not pick people one by one. You can still start an ordinary challenge from the Compete plus button, with chosen friends, as today.
2. The kinds are the kinds that exist today: Best set, Most reps, Streak, and Shared goal (the current Team goal kind). Question 6 asks whether the tile rename ships with this work.
3. Sending enrolls every current accepted member. Question 5 asks whether they are in immediately or still accept.
4. The challenge then behaves as that kind already behaves: same scoring, same leave and forfeit, same results. The player cap for a challenge started from a team is the team size cap, not 8 (question 8).
5. Someone who joins the team after the challenge starts is not added to that challenge. Someone who leaves the team forfeits it.

### Empty and error states

- No teams yet: "No teams yet. Create a team with friends and see who does the most push-ups each week." with **New team**.
- A team with only you: the board shows you, and **Invite friends**.
- Everyone with only you visible (everyone else hidden or blocked): the board shows you.
- The board fails to load: "Couldn't load this" with **Try again**, the same retry state as other Compete screens, aligned with [RFC 0015 (PR #196)](https://github.com/jackroseman/pushup-counter/pull/196).
- Create, invite, accept, or start fails for a network reason: the sheet closes, the previous state stays, and the error says to try again. The phone does not show a local membership or a local challenge before the server confirms.
- An invite to someone who is no longer your friend, or who blocked you: "Couldn't invite that person."
- A team challenge that would pass the team size cap cannot start. The sheet says the team is too large for a challenge, if that cap is hit.

### Apple-native controls

- Board picker: the existing `Segmented` control when there are few boards. When you belong to more teams than fit, a menu button that opens an `ActionSheetIOS` list of boards.
- Invites, leave, remove, delete, hide from Everyone: `ActionSheetIOS` for the menu, `Alert` for the destructive confirm, matching Leave challenge today.
- Team name: the system text field.
- Friend multi-select: the same list New challenge already uses.

## Proposal

### What a team is

A team is a named group with a membership list. There are two kinds:

| Kind | Who is on it | Who can change it | Leaderboard | Team challenges |
| --- | --- | --- | --- | --- |
| Friends team | People who accepted an invite. Invites go to accepted friends of the inviter. | Owner: invite, remove, rename, delete. Any member: leave. | Weekly reps of accepted members | Yes |
| Everyone | Every profile with a username, including new accounts as soon as they pick a username | Nobody joins or leaves. A person can hide from the board. | Weekly reps of people who have not hidden, with block filtering on read | No |

A friends team is private. It does not appear in search. You see a team only if you are invited or you are a member.

### Leaderboard rules

Team boards and the Everyone board use the league's Total rules, and only those rules:

- Score is counted reps this week (`good_or_better_reps`).
- Each person's week is Monday to Sunday in that person's time zone.
- A set counts when `received_at` is within the week plus `upload_grace_s`.
- Rank is by reps, descending. A tie shares a place. The next place skips.
- The board starts fresh every week. Last week's first place can show a crown, the same as the league, when at least two people are on the board.
- There is no Improvement score, tab, or notification.

Friends teams are small, so the board can be computed on read, the same way `my_league()` is. Everyone cannot. See Data model.

### Team challenges

A team challenge is a row in `public.challenges` with `team_id` set to the friends team. `kind` stays one of `best_set`, `total`, `streak`, or `team` (Shared goal). The creator is the member who started it. Every accepted member at start time is inserted as a participant.

Question 5 chooses the participant status:

- Auto-accept: every member is `accepted` when the challenge is created. This matches "everyone on the team is involved."
- Invite: every member is `invited` and uses the existing 3-day accept window from RFC 0008.

The `participants_invite` friends check stays for ordinary challenges. Team enrollment goes through a new function that checks team membership, so two teammates who are not friends with each other can still share a team challenge.

Ordinary `create_challenge` is unchanged. A Shared goal challenge with chosen friends is still created the way it is today.

### Privacy, block, and report

- A friends-team board shows username, display name, and this week's reps to accepted members. That is the same aggregate the league already shows friends. It does not return set ids or raw sets. Set policies stay as they are.
- The Everyone board shows username, display name, and this week's reps to every signed-in person with a username, except rows hidden by block or by the hide switch. That is a new visibility: weekly reps of people who are not your friends. Question 2 asks Jack to confirm that Everyone is visible to everyone, and question 3 asks about hiding.
- Block on a team board or the Everyone board hides the two people from each other. It does not by itself remove either person from a friends team. Question 9 asks whether block should also remove a shared friends-team membership.
- Report from a team board or the Everyone board uses the existing person menu. The report `context` check gains `team` and `everyone` so the reviewer can see where the report came from. Team names use the profile name filter. A reviewer who resets a name can also reset a team name (question 13).
- Deleting an account removes that person's memberships and invites. If they owned a team, ownership moves as above, or the team is deleted when nobody remains.

### Notifications

| Push | Proposal |
| --- | --- |
| Team invite | Sent to the invitee when they are invited |
| Team invite accepted | Sent to the owner |
| Team challenge started | Uses the existing Challenge invite push if members must accept. If members are auto-accepted, one "You're in a team challenge" push to each other member |
| League pass ping | Unchanged. Friends league only |
| Pass ping on a team or Everyone board | Not sent (question 11) |
| Sunday recap | Unchanged. It still reports the friends-league rank |

Quiet hours stay as they are in [docs/notification-experience.md](../notification-experience.md).

## Data model and RPC/view changes

The back end has the opinions. The phone fetches, formats, and lays out. If a screen would look different depending on a rule, that rule lives in a migration.

### Tables

```sql
create table public.teams (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('friends', 'everyone')),
  name        text not null,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  check (kind = 'everyone' or created_by is not null)
);

-- At most one Everyone team.
create unique index teams_one_everyone_idx on public.teams (kind) where kind = 'everyone';

create table public.team_members (
  team_id     uuid not null references public.teams (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  role        text not null check (role in ('owner', 'member')),
  status      text not null check (status in ('invited', 'accepted')),
  invited_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  responded_at timestamptz,
  primary key (team_id, user_id)
);

create table public.team_board_hides (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  hidden_at  timestamptz not null default now()
);
```

Everyone membership is not stored as a row per person. A profile with a username is on Everyone. `team_board_hides` records who opted off the Everyone board.

`public.challenges` gains nullable `team_id` references `public.teams (id)`. Existing rows stay null. A check requires `team_id` to point at a `friends` team.

Row-level security is on for the new tables. Clients do not insert membership by hand. They call the functions below. A member can read their friends teams and the accepted member list. A non-member cannot read a friends team. Everyone's name is readable by signed-in users. Hide rows are readable only by the person who hid.

Team names go through the same filter trigger as display names.

The migration inserts the Everyone row once.

### Weekly scores for Everyone

Computing every profile's week from `sets` on every read repeats the cost that already timed out on staging for `my_challenges` ([#177](https://github.com/jackroseman/pushup-counter/issues/177)). Friends teams stay on-read, like `my_league()`. Everyone keeps a stored week score:

- `private.week_scores` holds one row per user and week start: counted reps, and the time of the last update. The week start is that person's local Monday, the same rule as the league.
- When a set is stored or deleted, a trigger updates that person's current week score. The counted-rep rule stays `good_or_better_reps` on `set_metrics`, with the same upload grace.
- The Everyone board reads `private.week_scores`, not raw sets.
- A weekly job can rebuild the current week from sets, so a missed trigger cannot leave a stale rank. Question 4 asks whether friends-team boards should use the same stored score.

`private.week_scores` is not readable by `anon` or `authenticated`.

### Functions the app calls

| Function | Does |
| --- | --- |
| `public.my_teams()` | Your accepted teams and pending invites, with member counts. Everyone is included as a row the picker can show. |
| `public.create_team(p_name, p_friend_ids)` | Creates a friends team, makes you owner, and invites the listed accepted friends. Rejects a bad name, a non-friend, a block, and a team over the size cap. |
| `public.invite_to_team(p_team, p_user)` | Owner or, if question 7 allows it, any member. Invitee must be an accepted friend of the inviter, with no block either way. |
| `public.respond_team_invite(p_team, p_accept)` | Accept or decline. Accepting over the size cap is refused. |
| `public.leave_team(p_team)` | Removes you. Forfeits your open challenges with that `team_id`. Moves ownership or deletes an empty team. Refused for Everyone. |
| `public.remove_team_member(p_team, p_user)` | Owner only. Same forfeit rule as leave. |
| `public.rename_team(p_team, p_name)` | Owner only. Name filter applies. |
| `public.delete_team(p_team)` | Owner only. Open team challenges are cancelled. |
| `public.set_everyone_board_hidden(p_hidden)` | Sets or clears your hide row. |
| `public.team_leaderboard(p_team)` | Friends-team weekly board: ranks, reps, crown, blocked people omitted from the caller's rows. `security definer`, aggregates only, membership checked. |
| `public.everyone_leaderboard(p_limit, p_after_rank, p_after_user)` | Top page, or the next page after a rank and user id. Also returns your row and neighbors. Hidden people omitted. Blocked people omitted from the caller's rows. Rank is computed on the visible scoring set defined in questions 2 and 3. |
| `public.create_team_challenge(p_team, p)` | Same payload as `create_challenge` without `friendIds`. Enrolls current accepted members. Sets `team_id`. Refused for Everyone. |

`my_league()` is not replaced. `create_challenge` is not given a team argument, so older builds keep creating ordinary challenges.

`public.report_user` gains the new context values. `block_user` keeps its current effects. Team-board filtering is on read, in the leaderboard functions.

`my_challenges` returns `teamId` when it is set, so the challenge screen can say which team it belongs to. Older builds ignore an extra key.

Grants: `authenticated` can execute the new RPCs. `anon` cannot. Private helpers are revoked from `public`, `anon`, and `authenticated`.

### Pagination and scaling

- Friends-team boards return the full member list. The size cap keeps that list small.
- `everyone_leaderboard` returns at most `p_limit` rows (default 25, max 50), plus your row and up to two neighbors. The phone asks for the next page with the last rank and user id. It does not download every user.
- Rank uses `rank()` over the scoring set. Ties share a place.
- The stored week score is what makes the Everyone read independent of set and rep row counts.

## Testing

Tests assert decisions the database makes. They go in `supabase/tests/cases.mjs`, following the Testing philosophy in [docs/developer-guide.md](../developer-guide.md#testing-philosophy).

- A signed-in person with a username can create a friends team. A person without a username cannot. `anon` cannot call the new functions.
- Creating a team with a name the filter rejects fails. Creating with a person who is not an accepted friend fails. Creating with a person who blocked you fails.
- An invitee is off the board until they accept. After accept, they appear. After decline, they do not.
- A non-member cannot read a friends team or its board.
- The team board ranks by this week's counted reps, shares a tie, and ignores a set received after the week plus grace. It has no Improvement field.
- `my_league()` still returns the friends board, including `improvement: []`, after the migration.
- `create_team_challenge` enrolls every accepted member and no invited member. It refuses Everyone. It refuses a non-member. Two members who are not friends with each other can both be enrolled.
- Ordinary `create_challenge` still requires friends or a link, and still caps players at `async_max_participants`.
- Leaving a team forfeits that person's open team challenges and leaves ordinary challenges alone.
- A person who joins after a team challenge starts is not a participant.
- Everyone includes a new profile as soon as it has a username. `everyone_leaderboard` returns a page, not every profile. A second page continues after the last rank.
- A hidden person is omitted from other people's Everyone rows and still sees the board.
- Block hides the two people from each other on a team board and on Everyone, and still counts them in the rank total.
- A client cannot insert a `team_members` row or read `private.week_scores`.
- A stored set raises the stored week score. A deleted set lowers it. A set outside the week changes nothing.
- Report accepts context `team` and `everyone`. An unknown context is refused.
- Deleting an account removes memberships. An owned team moves to the longest-standing member, or is deleted when nobody remains.

App tests cover display only: the picker labels, the empty states, and that a failed load shows the retry state rather than an empty board.

## Rollout and migration

- Migrations land on staging when this work merges to `dev`, and on production when the release merges to `main`.
- The app changes are JavaScript screens and copy using controls already in the binary (`ActionSheetIOS`, `Alert`, the segmented control, list rows). The native fingerprint does not change. The change is OTA-safe. No EAS build is started unless Jack agrees to one.
- Blast radius on `my_league`: none of the league functions change. The friends league stays the League default. Older builds never call the new functions, so they cannot break. They also never show teams or the Everyone board.
- Blast radius on challenges: existing challenge rows keep `team_id` null. `create_challenge`, `my_challenges`, `leave_challenge`, and `finalize_challenges` keep their current behavior for those rows. `my_challenges` may add `teamId`. Older builds ignore unknown keys. A team challenge is a normal challenge row, so an older build that is a participant can still open it from Challenges. That older build cannot start a team challenge.
- The leftover risk is the new trigger on `sets` for `private.week_scores`. It runs on every set insert and delete and updates one week-score row. Friends-team boards do not depend on it if they stay on-read.
- The Everyone row is inserted by the migration. No other backfill is required. Week scores can be filled by the rebuild job from existing sets.
- If a later decision needs a store update before Everyone is visible, the minimum version from RFC 0012 can require it. This draft does not raise that minimum, because older builds keep working.

## Alternatives

- **Do nothing.** Keep the friends league and challenges with chosen people. Rejected: that is the gap #91 names.
- **Treat a team as a saved friend list on the phone.** No new tables. Membership would disagree across phones, the board could not be enforced, and a team challenge could not enroll people the creator is not friends with. Rejected.
- **Reuse the Shared goal challenge kind as the team.** A Shared goal ends. Jack asked for a standing group with its own board. Rejected. The kind stays, under the clearer name.
- **Replace `my_league()` with a default friends team.** One board type. It would rewrite the league RPC the installed app already calls, and a friends team is a group you create, not the automatic friends board. Rejected. Question 1 asks Jack to confirm.
- **Make Everyone a stored membership row per user.** Simple joins. Every new profile needs an insert, and leaving would have to be forbidden in a second place. Computing membership from `profiles` keeps one rule. Rejected for Everyone. Friends teams do store membership.
- **Return every user on the Everyone board, like `my_league()`.** Fine for a handful of testers. It does not page, and it grows with every account. Rejected.
- **Put the all-users board only inside a community challenge.** That is RFC 0018's list, and it exists only while a challenge is live. Jack asked for a default team so there is an all-users leaderboard outside that. Rejected as the only board. The two can both exist.
- **Auto-enroll every user in team challenges on Everyone.** That is a community challenge with no opt-in. RFC 0018 already designs opt-in. Rejected here.

## Open questions

1. **Keep the weekly friends league as its own board?**
   - Options: a) keep `my_league()` as Friends, and add team boards and Everyone beside it; b) replace the friends league with a default team of your accepted friends
   - Recommended: a. The installed app already calls `my_league()`, and a team is a group you create.

2. **Who can see the Everyone board, and whose reps are on it?** Showing weekly reps of strangers is new. Usernames and display names are already readable by every signed-in user. Solo sets stay private.
   - Options: a) every signed-in person with a username can open Everyone, and every such person who has not hidden is ranked; b) Everyone shows only people you could already see some other way; c) Everyone is visible, but strangers appear as username only
   - Recommended: a. That is the all-users leaderboard Jack asked for. The hide switch in question 3 is the opt-out.

3. **Can a person hide from the Everyone board?**
   - Options: a) yes, a switch that removes you from other people's Everyone rows; you can still open the board; b) no, Everyone always lists every username; c) Everyone is opt-in, and you appear only after you join
   - Recommended: a. Jack asked for a default team of all users. Hiding keeps a person off the public rank without leaving the team.

4. **How are Everyone scores computed?**
   - Options: a) stored week scores, updated when a set is stored or deleted, with a rebuild from sets; b) compute on read from `daily_totals`, like a larger `my_league()`
   - Recommended: a. Staging already timed out on on-read challenge scores with a few testers. Friends-team boards can stay on-read while teams are small.

5. **When a team challenge starts, is every member in immediately?**
   - Options: a) yes, every current accepted member is accepted on the challenge; b) every member is invited and uses the existing accept window
   - Recommended: a. Jack said everyone on the team is involved. Leave still forfeits.

6. **Rename the current Team challenge kind in the app?** The kind value in the database can stay `team`. The tile today says Team, and titles say Team goal.
   - Options: a) show Shared goal in the app, and keep the database kind `team`; b) keep the current Team / Team goal copy
   - Recommended: a. Team then means the standing group.

7. **Who can invite to a friends team, and who can start a team challenge?**
   - Options: a) any accepted member can invite a friend and start a challenge; the owner can remove, rename, and delete; b) only the owner can invite and start
   - Recommended: a. A team of friends should not wait on one person to start a challenge.

8. **What is the friends-team size cap?** Ordinary challenges stay capped at 8. A team challenge enrolls the whole team.
   - Options: a) 20 members; b) 8 members, matching today's challenge cap; c) 50 members
   - Recommended: a. Twenty fits a group of friends, and a team challenge of 20 is still a list the current challenge screen can show. Everyone has no cap and no team challenges.

9. **Does blocking someone remove a shared friends-team membership?**
   - Options: a) no, block hides the two people on the board, and either person can leave or the owner can remove; b) yes, block removes the blocked person from every friends team you share
   - Recommended: a. Block already leaves a shared challenge in place. The person menu still offers Report and Block. Leave and Remove stay available.

10. **Where do teams and Everyone sit in Compete?**
    - Options: a) a board picker on the League segment: Friends, Everyone, and your teams; b) a third Compete segment, Teams; c) Teams on You, and Everyone on League
    - Recommended: a. League is already the weekly board. Friends stays the default board.

11. **Which pushes ship with teams?**
    - Options: a) team invite, invite accepted, and team challenge started; no pass pings on team or Everyone boards; friends-league pass pings stay; b) also pass pings on friends-team boards; c) no new pushes
    - Recommended: a. Everyone pass pings would fire for strangers. Friends-team pass pings can follow if people ask.

12. **Mockups before In review?**
    - Options: a) yes, trace the League picker, a team board, Everyone, New team, and the team invite from the live Compete screens; b) not needed
    - Recommended: a. These are new interactions on a screen that already exists.

13. **Can a reviewer reset an offensive team name?** Report today can reset a person's name. Team names are new user-generated text.
    - Options: a) yes, add a Reset team name reviewer action, using the same name filter; b) reports of a team name use Something else, and Jack renames by hand
    - Recommended: a. The filter stops most names. Review still needs a way to clear one that got through.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-12-01 | A teams / all-users leaderboard RFC should not assume an Improvement board on the current weekly friends league (from #124 and a comment on #91) | Jack |
| 2026-12-12 | Teams and an all-users leaderboard outside a challenge are a non-goal of RFC 0018. #91 stays `rfc-needed`. | Jack |
| 2026-12-19 | Draft opened from #91 | Grok Bot |
