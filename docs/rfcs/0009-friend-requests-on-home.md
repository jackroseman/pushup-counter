---
rfc: 9
title: "Show incoming friend requests on the Home page"
status: In review
author: "Grok Bot"
created: 2026-12-01
updated: 2026-12-01
issues: [94]
owner: "Jack Roseman"
---

# RFC 0009: Show incoming friend requests on the Home page

## In plain words

Incoming friend requests show up on Today, in their own section, not inside Your turn. You can accept or ignore them there, the same way you can on the Friends screen. If you have no incoming requests, that section is hidden, and Today looks the same as it does now. You no longer have to open Compete and then Friends to find a request.

## Summary

Show incoming friend requests on Today, in their own section, separate from Your turn. When there are none, Today and Friends render no Friend requests section: no header, no empty copy, and no leftover spacing. Today is then identical to today's Home. Reuse the same list on the Friends screen.

The list comes from a new `my_incoming_friend_requests` RPC. The database decides who is visible and in what order. The app only renders the rows it gets. Accept and ignore keep using `respond_friend_request`.

This is the design for [#94](https://github.com/jackroseman/pushup-counter/issues/94). It is an over-the-air app change plus a small migration. It does not need a new native build.

## Problem and evidence

[#94](https://github.com/jackroseman/pushup-counter/issues/94) is a feature request from Jack, after lizzy sent him a friend request in production:

> Lizzy sent me a friend request and I was expecting it to show up on my homepage but I don't see it. The request is very hidden under the friends button under the compete section. Per the mockups from the your turn shared component I thought there would be friend requests there or is that just requested challenges?

An earlier draft put friend requests inside Your turn. Jack corrected that:

> No that fr doesn't make sense. Your turn is challenges your turn but I do think friend requests should show up on the home page. Maybe we make that a shared component?

Incoming requests exist today only under Compete, then the people icon, then a Requests section. That icon has no badge or count. Your turn is challenges only, from `my_open_challenges`. That should not change.

## Goals and non-goals

**Goals**

- Incoming friend requests are visible on Today without opening Compete or Friends.
- When the viewer has no incoming requests, Today and Friends render no Friend requests section: no header, no empty copy, and no leftover spacing. Today's layout is then identical to today's Home.
- Today and Friends use the same request rows, copy, and actions.
- Visibility, membership, and sort order come from the database.

**Non-goals**

- Finding or searching for people to add. That remains [#90](https://github.com/jackroseman/pushup-counter/issues/90).
- Profile photos. Request rows use the current `Avatar` initials, and will pick up photos when [#79](https://github.com/jackroseman/pushup-counter/issues/79) ships.
- Changing friend request notifications. A `friend_request` push already exists and opens Friends.
- Putting requests into Your turn. Jack ruled that out.
- A count badge on the Compete Friends icon, unless question 4 is answered yes.

## User experience

The frames below were rendered from the real React Native screens in `tools/preview` at commit `084f168` (`TodayScreen.tsx`, `YourTurnList.tsx`, `FriendsScreen.tsx`, `ListGroup.tsx`, `Avatar.tsx`, `Button.tsx`, `tokens.ts`). Challenge, league, progress, and friend rows are Jack's staging data, queried read-only on 2026-12-01 at 7:53 AM America/New_York. Staging had no pending requests for him at that time, so the after frames add incoming rows for three staging profiles who were not his friends: Melissa Trout, Meghan Roseman, and Sam Epstein. The long-name frame lengthens Meghan's display name to show truncation. It is an edge case, not a staging profile.

Current frames are labeled CURRENT. Proposed frames are labeled MOCKUP. In frames that show requests, the only differences from today are the new Friend requests section and, on Friends, the section title change from Requests to Friend requests. The Today, no requests mockup is the same render as the current Today frame. Only the label is different.

### Current Home and Friends

Today has no friend requests. After Start a set, the screen shows the weekly league card, then Your turn. Incoming requests are not here.

![CURRENT: Today on Tuesday, December 1, with 0 of 50, Start a set, the league card, and Your turn. There is no friend request section.](assets/0009/current-today.png)

What you see in that frame, from Jack's staging data:

- Date line Tuesday, December 1. No streak chip, because yesterday's 42 reps missed the 50-rep goal.
- Hero 0 of 50, with 50 to go.
- Start a set.
- League card: League · ends Monday, 1st this week, 42 ahead of Aaron Silverberg.
- Your turn: Most reps · 7 days with Brett (Not accepted, 5 days left), Team · 14 days with Brett Roseman, lizzy (461 of 1,000, 10 days left), and Most reps · 30 days with Jesse Gold (Not accepted, 26 days left).

Requests live only on the Friends screen, and only when at least one is pending. In this staging snapshot there are none, so Friends opens on the search field and Friends · 9.

![CURRENT: Friends with a search field, Friends · 9, and Invite with a link. There is no Requests section.](assets/0009/current-friends.png)

### Proposed Home, no requests

When `my_incoming_friend_requests` returns no rows, Today does not render a Friend requests section at all. There is no section header, no empty copy such as "No friend requests", and no leftover spacing. The league card stays directly under Start a set, with the same first-card gap it has today. The rest of the screen is unchanged: hero, Start a set, Your turn, and the week strip sit where they do now.

![MOCKUP: Today, no requests. Same layout as current Today: 0 of 50, Start a set, the league card, then Your turn. No Friend requests header, empty copy, or extra gap.](assets/0009/mockup-today-no-requests.png)

This frame is the same render as the current Today frame above. The phone UI is identical. Only the label is MOCKUP instead of CURRENT.

Friends follows the same rule. When there are no incoming requests, Friends does not render a Friend requests section: no header, no empty copy, and no extra gap. Search, the friends list, and Invite with a link stay where they are today. The current Friends frame already shows that.

### Proposed Home, one request

The new section sits under Start a set and above the league card and Your turn. It uses the same `SectionHeader`, `ListGroup`, `ListRow`, `Avatar`, and small `Button` as Friends. The header is Friend requests. The row shows the person's initials, display name, @username, and an Add button.

![MOCKUP: Today with a Friend requests section under Start a set, showing Melissa Trout, @mellyt, and Add. The league card and Your turn follow.](assets/0009/mockup-today-one.png)

What changed from today: the Friend requests section appears, with one row for Melissa Trout. Everything else on the screen is unchanged.

### Proposed Home, several requests

Rows are newest first. Today shows at most three. If there are more than three, a See all action on the section header opens Friends. With three or fewer, there is no See all, as in this frame.

![MOCKUP: Today with three friend request rows, Melissa Trout, Meghan Roseman, and Sam Epstein, each with an Add button. Your turn starts below the fold.](assets/0009/mockup-today-many.png)

What changed from today: three incoming rows, newest first. The league card stays under the list. Your turn is pushed down, so the first Your turn card is only just visible. That is the tradeoff of placing requests above Your turn.

### Long names

The name uses one line with tail ellipsis. The @username stays on the line below. The Add button does not shrink or wrap. The app-wide Dynamic Type cap from RFC 0006 stays at `MAX_FONT_SIZE_MULTIPLIER = 1`, so type does not grow. The overflow risk is a long display name, not Dynamic Type.

![MOCKUP: Today with a long display name, Meghan Roseman-Mon..., truncated so the Add button stays fully visible.](assets/0009/mockup-today-long-name.png)

What changed from today: one incoming row whose display name is longer than the column, so the title ellipsizes. The username is still `@megs`. This lengthened name is only for the edge case. It is not a current staging profile.

### Accept and ignore

Add calls `respond_friend_request` with accept true, the same as the Add button on Friends today. Tapping the row, not the button, opens the existing iOS action sheet: Add friend, Ignore, and Cancel. Ignore is destructive and calls `respond_friend_request` with accept false, which deletes the pending row. Android uses the same three actions in an `Alert`.

There is no second visible Ignore button on the row. Two side-by-side buttons would fight long names and the small trailing slot that `ListRow` already uses for Add.

### After you accept

The accepted row leaves the Friend requests list on the next refresh. You stay on Today. If any requests remain, the section stays with those rows. If that was the last request, the section disappears. Today is then identical to the Today, no requests mockup and to today's Home: no header, no empty copy, and no leftover spacing.

![MOCKUP: Today after accepting Melissa's request. Friend requests now lists Meghan Roseman and Sam Epstein.](assets/0009/mockup-today-after-accept.png)

What changed from the three-request frame: Melissa's row is gone. The other two remain, still newest first. The hero, Start a set, league card, and Your turn are unchanged.

On Friends, the accepted person appears at the top of the friends list with the existing Just added subtitle and New pill, and the friends count goes up by one.

![MOCKUP: Friends after accepting Melissa. Friend requests still lists Meghan and Sam. Friends · 10 starts with Melissa Trout, Just added, and a New pill.](assets/0009/mockup-friends-after-accept.png)

What changed from today's Friends screen: the Friend requests section is present, its title is Friend requests instead of Requests, and Melissa is a new friend. Ignore does not add a friend. The row disappears. That person can send a request again later, because a declined pending row is deleted, not stored as a block.

### Friends screen, shared list

Friends already has this list. This RFC extracts it as a shared component and points both screens at `my_incoming_friend_requests`. Friends shows every incoming row, with no cap and no See all. The title becomes Friend requests, so the two screens match. When the RPC returns no rows, Friends hides the section the same way Today does: no header, no empty copy, and no leftover spacing.

![MOCKUP: Friends with one incoming request from Melissa Trout, then Friends · 9.](assets/0009/mockup-friends-one.png)

![MOCKUP: Friends with three incoming requests, Melissa, Meghan, and Sam, then Friends · 9.](assets/0009/mockup-friends-many.png)

## Proposal

1. Add a Friend requests section on Today, under Start a set (and under the notification opt-in banner when that banner is visible), and above the league card and Your turn. When there is no league card, the section still sits above Your turn or the Challenge a friend card.
2. When `my_incoming_friend_requests` returns no rows, render nothing for this section on Today and on Friends: no header, no empty copy, and no leftover spacing. Today's layout is then identical to today's Home.
3. Each row is a `ListRow`: `Avatar` of the display name, title `personName`, subtitle `@username`, trailing small Add button. Tapping the row opens the existing Add friend / Ignore / Cancel sheet.
4. Today caps the list at three and shows See all when the RPC returns more than three. See all opens Friends. Friends renders the full list with no cap.
5. Sort is newest first, from the RPC, by `friendships.created_at` descending.
6. After Add or Ignore, refetch the incoming list and the friends list. Stay on the current screen. On Friends, a newly accepted friend uses the existing Just added and New treatment.
7. Extract the list into a shared component used by Today and Friends. Plain copy only: Friend requests, Add, Add friend, Ignore, Cancel, See all.
8. Do not add a badge to the Compete Friends icon in this work, unless question 4 is answered yes.

## Data model and RPC/view changes

The `friendships` table already stores pending, accepted, and blocked rows. `send_friend_request` and `respond_friend_request` already create, accept, and delete those rows. `my_friends` already labels a pending row `incoming` when the other person sent it, `outgoing` when the viewer sent it, and hides a block unless the viewer created it.

What is missing is a list that is already limited to incoming rows and already sorted for Home. `my_friends` returns every relation, ordered by relation then username. The Friends screen then filters and re-sorts in TypeScript (`groupFriends`). That client sort should not decide what Today shows.

Add one security invoker RPC, `public.my_incoming_friend_requests()`, with the same columns as `my_friends`: `user_id`, `username`, `display_name`, `relation`, `since`. It returns only rows that `my_friends` would label `incoming` for `auth.uid()`. `relation` is always `incoming`. `since` is `created_at`, because a pending row has no `responded_at`. Order by `friendships.created_at` descending, then `username` ascending for a stable tie-break. Grant execute to `authenticated`, the same as `my_friends`.

Do not change the `friendships` table, RLS, `send_friend_request`, `respond_friend_request`, or the `friend_request` notification trigger. `my_friends` can stay as the source for accepted, outgoing, and blocked rows on Friends.

The client must not filter outgoing, accepted, or blocked rows to build this section, and must not re-sort the incoming list. It renders the RPC result in order, then slices to three on Today.

## Testing

Follow the testing philosophy in [docs/developer-guide.md](../developer-guide.md#testing-philosophy). Add database cases for the new RPC, next to the existing friend-request cases in `supabase/tests/cases.mjs`. Assert these decisions:

- A pending request appears for the recipient and not for the sender.
- An accepted row, a declined (deleted) row, and a blocked person do not appear.
- A person who blocked the viewer does not appear.
- Two incoming requests are returned newest first (`created_at` desc).
- After the recipient accepts, the RPC is empty for that person, and `my_friends` shows `relation = 'friend'`.
- After the recipient ignores, the RPC is empty for that person, and they are not friends.
- Another authenticated user does not see the viewer's incoming rows.

On the client, test that when the RPC returns `[]`, Today and Friends render no Friend requests header, no empty copy, and no extra gap, so Today matches the current Home layout. Also test that the list shows at most three rows on Today with See all only when there are more than three, ellipsizes a long display name without hiding Add, and that Your turn still renders only `my_open_challenges` rows.

## Rollout and migration

- The new RPC lands on staging when the implementation merges to `dev`, and on production when the release merges to `main`.
- The app change is JavaScript and typography only. The native fingerprint does not change. The work is OTA-safe and does not need a new EAS build.
- Older app versions do not call the new RPC, so they stay compatible. They keep showing incoming requests only on Friends, from `my_friends`.

## Alternatives

- Leave requests only on Friends, and add a badge or count on the Compete Friends icon. That still hides the request behind two taps, which is what Jack missed.
- Put friend requests into Your turn. Jack ruled this out. Your turn is for challenges.
- Reuse `my_friends` and filter `incoming` in the client. Membership and sort would then live in TypeScript, which is the opposite of the database rule in this RFC.
- Show Accept and Ignore as two visible buttons, like a challenge invite. That layout is tight in the small trailing slot, and Friends already uses Add plus an Apple action sheet.

## Open questions

1. **Where should the section sit on Today?** The mockups place it under Start a set and above the league card and Your turn, so a new request is visible without scrolling. Several requests will push Your turn down, as in the three-row frame.
   - Options: under Start a set, above the league and Your turn (recommended); under the league card, above Your turn; under Your turn.
   - Recommended: under Start a set, above the league and Your turn, because missing the request is the problem this RFC is solving.

2. **How should you accept or ignore?**
   - Options: Add on the row, Ignore in the existing Add friend / Ignore / Cancel action sheet (recommended); visible Accept and Ignore buttons on the row; no inline actions, tap through to Friends only.
   - Recommended: Add plus the existing action sheet, so Today and Friends stay the same, and Ignore stays behind an Apple-native confirmation.

3. **What happens after you accept?**
   - Options: the row disappears and you stay on Today (recommended); open that person's profile.
   - Recommended: stay on Today. The Friends screen already shows Just added and New once you go there.

4. **Should the Compete Friends icon also show a count badge?**
   - Options: no, not in this RFC (recommended); yes, add a badge as well.
   - Recommended: no. The Home section is the fix for discoverability. A badge can be a later, smaller change if requests are still missed from Compete.

5. **Should the section title be Friend requests or Requests?** Friends today uses Requests.
   - Options: Friend requests on both screens (recommended); Requests on both screens; Friend requests on Today and Requests on Friends.
   - Recommended: Friend requests on both, so the shared component has one name, and the section is clear next to Your turn.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-12-01 | With zero incoming requests, Today and Friends render no Friend requests section: no header, no empty copy, and no leftover spacing. Today's empty Home is identical to today's Home. | Jack |
