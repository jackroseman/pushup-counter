---
rfc: 10
title: "Report and block users"
status: In review
author: "Grok Bot"
created: 2026-12-01
updated: 2026-12-01
issues: [104]
owner: "Jack Roseman"
---

# RFC 0010: Report and block users

## In plain words

You will be able to report a person from every place you see one: a friend's profile, a friend request, a search result, a challenge, and a challenge invite link. You tap the three dots, tap Report, and pick a reason. Rep Royale sends the report to Jack and offers to block that person right away. Blocking already exists, so people only get a few new menu items and a thank-you message. Settings gets a Contact support row.

Jack gets a notification on his phone for each report. The plan is that he or the assistant reviews each one within 24 hours, if Jack agrees to that promise in question 4. A reviewer can dismiss the report, reset an offensive name, or remove the account for good. The person who was reported is never told who reported them.

Apple will not approve an app that lets users see other users without these tools. This is one of the open items in the App Store launch plan, [RFC 0005](0005-app-store-launch.md).

## Summary

Apple [Guideline 1.2](https://developer.apple.com/app-store/review/guidelines/#user-generated-content) requires four things from an app with user-generated content: a filter for objectionable material, a way to report it with timely responses, a way to block abusive users, and published contact information. Rep Royale already has block. It has no report screen and no in-app contact. Nothing tells Jack when someone is reported.

This RFC designs the report path, the contact row, the review queue, and what a reviewer can do. It uses one shared person menu in every place a person appears. The database owns every rule: who can report, how often, what is stored, and what a review action does. The app shows menus and sends a reason.

The change is JavaScript plus a migration. It needs no new native build.

The display name filter is a separate piece of work for the filter requirement. This RFC does not cover it.

## Problem and evidence

[RFC 0005 section D](0005-app-store-launch.md) audited Guideline 1.2 against the app:

| Requirement | Today |
| --- | --- |
| Filter objectionable material | Partial. Usernames are limited to `^[a-z0-9_]{3,20}$`. Display names have only a length check. |
| Report offensive content, with timely responses | Missing. `set_flags` exists in the database, but no screen calls it. It flags a set inside a challenge, not a person. |
| Block abusive users | Done. `block_user` and `unblock_user` exist. Block is in the friend profile menu only. |
| Published contact information | Missing. The support page is a separate pull request, and the app has no contact row. |

Apple's current wording, read on the guidelines page on December 1, 2026 (America/New_York):

> Apps that enable users to create, generate, upload, share, or otherwise contribute content present particular challenges... To prevent abuse, such apps must include: A method for filtering objectionable material from being posted to the app. A mechanism to report offensive content and timely responses to concerns. The ability to block abusive users from the service. Published contact information so users can easily reach you.

It also says: "It is your responsibility to remove content that violates this guideline", and developers who fail to "remediate identified violations after notice" may be removed from the App Store.

This is tracked by [#104](https://github.com/jackroseman/pushup-counter/issues/104), which is the App Store launch issue. No existing issue covers report or block on its own.

### What users can post and see today

Rep Royale has no chat, comments, or free text between people. The only content one person creates for another to see is a username, a display name, and soon a profile photo ([RFC 0001](https://github.com/jackroseman/pushup-counter/pull/147), still a draft). The risk is an offensive name, a fake or spam account, and harassment through challenge invites and friend requests.

People see each other in these places. Source files are at commit `2bf4afd`.

| Place | What a person sees | Who can appear | Source |
| --- | --- | --- | --- |
| League | Name and weekly reps | Accepted friends only | `LeagueView.tsx`, `my_league()` |
| Friends list and Friend profile | Name, username, record | Friends | `FriendsScreen.tsx`, `FriendScreen.tsx` |
| Friend requests | Name and username | Anyone who sends a request | `FriendsScreen.tsx`, `send_friend_request` |
| Search | Name and username, up to 20 results | Any signed-in user with a matching username prefix, except people who blocked you | `FriendsScreen.tsx`, `search_users()` |
| Challenge screen | Name and score of every player | Friends, and anyone who joined by invite link | `ChallengeScreen.tsx` |
| Challenge invite link preview | Creator name and scores so far | Anyone with the link, signed in or not | `LinkInviteScreen.tsx`, `invite_preview` |

Block exists in one place: the Friend profile menu, behind the three dots. Today it does this, from `block_user`:

- Turns the friendship into a block that only the blocker can see.
- Declines open challenge invites between the two people.
- Hides the blocker from the blocked person's search.
- Makes the blocked person's friend requests and invite links to the blocker fail with "not found".
- Removes the blocked person from the blocker's league, because the league lists accepted friends only.

It does not remove a person from a challenge you both already joined.

## Goals and non-goals

**Goals**

- Report a person from every place a person appears, in two taps from a menu.
- Block from the same menu, and offer block right after a report.
- Publish a contact in the app, in Settings.
- Send every report to Jack, and let him or the assistant act on it within 24 hours.
- Let a reviewer dismiss a report, reset an offensive name, or remove an account permanently.
- Keep every rule in the database. The app only shows menus and sends a reason.
- Ship over the air, with no new native build.

**Non-goals**

- The display name filter. It is separate work for the filter requirement.
- Reporting a set or a score for cheating. `set_flags` stays as it is, and cheating is not an offensive-content issue under 1.2.
- Chat, comments, or any new way for users to talk to each other.
- An admin dashboard. That is [#96](https://github.com/jackroseman/pushup-counter/issues/96).
- Automatic bans or hiding after a number of reports.
- Appeals.
- Profile photo reports. If [#79](https://github.com/jackroseman/pushup-counter/issues/79) ships, it adds an "Offensive photo" reason and a reviewer action to remove a photo.

### How this meets Guideline 1.2

| Apple requires | This RFC |
| --- | --- |
| A filter for objectionable material | Not here. The display name filter is separate work. Report is the backstop until it ships. |
| A way to report, with timely responses | Report from six places, a private queue, a push to Jack, and a 24-hour promise, pending question 4. |
| The ability to block abusive users | Block from the same menus, and Remove with a permanent block for a reviewer. |
| Published contact information | A Contact support row in Settings, plus the support page from the privacy and support pull request. |

## User experience

All frames are 3x renders of a 402 × 874 pt iPhone. The phone screens come from the real app screens in `tools/preview` at commit `2bf4afd`, with the preview's made-up people and data. No real accounts appear. Frames labeled CURRENT are today's screens. Frames labeled MOCKUP are proposed.

The frames were traced from `FriendScreen.tsx`, `FriendsScreen.tsx`, `LeagueView.tsx`, `ChallengeScreen.tsx`, `ChallengeRoutes.tsx`, `LinkInviteScreen.tsx`, `SettingsScreen.tsx`, and `LeagueInfoSheet.tsx` at `2bf4afd`, plus the preview data in `tools/preview/mock/fixtures.js`. The capture scripts are in `docs/rfcs/assets/0010/src`.

iOS action sheets and alerts do not render in the browser preview, so they are drawn over the real screen to match iOS dark mode. In the app they are the system controls from `ActionSheetIOS` and `Alert`, as the app already uses for Remove friend and Block. The Report form in alternative B is the one exception: it is drawn from the app's own sheet component.

![MOCKUP flow: the person menu, the reason list, Report sent, and Block](assets/0010/flow-overview.png)

Each step is one frame below. Steps 1 to 4 are mockups. Step 5 is today's Friends screen, which already has a Blocked section.

### Where you can report

Every entry point opens the same person menu. The menu title is the person's name and `@username`. Today the Friend profile menu has Remove friend and Block, and the request menu has Add friend and Ignore. Reporting adds one line to each, and Block joins the request menu.

| Entry point | How you get there | What the menu has |
| --- | --- | --- |
| Friend profile | Three dots | Report, Block, Remove friend |
| League | Tap a person, then the Friend profile | Same as Friend profile |
| Friend request | Tap the request row | Add friend, Ignore, Report, Block |
| Search result | Tap the result row | Add friend, Report, Block |
| Challenge screen | Three dots, then Report or block a player, then pick the player | Report, Block |
| Challenge invite link | Three dots on the invite | Report the creator, Block the creator |

League and Friends list rows already open the Friend profile, so they need no change of their own. The other places add a new tap target or menu item.

#### Friend profile

Today the three dots open Remove friend and Block. The frames below show today's screen and the proposed menu.

![CURRENT: Friend profile for Brett, with the three dots button at top right.](assets/0010/current-friend.png)

![MOCKUP: Friend profile menu with Report Brett, Block Brett, Remove friend, and Close.](assets/0010/mockup-friend-menu.png)

What changed from today: one new line, Report Brett…, at the top. The menu gets a title. Block and Remove friend are both red, which needs both indexes passed as destructive.

#### Friend request

![CURRENT: Friends with one request from Tara. Tapping the row opens Add friend, Ignore, Cancel.](assets/0010/current-friends.png)

![MOCKUP: Tara's request menu with Add friend, Ignore, Report Tara, Block Tara, and Close.](assets/0010/mockup-request-menu.png)

What changed from today: Report and Block join the existing menu. Today you can only Ignore, which leaves the sender free to send again.

#### Search result

Today a search result for someone who is not a friend has only an Add button, and the row does nothing when tapped.

![CURRENT: Friends search for "row" showing Rowan with an Add button.](assets/0010/current-search.png)

![MOCKUP: Tapping Rowan's row opens Add friend, Report Rowan, Block Rowan, and Close.](assets/0010/mockup-search-menu.png)

What changed from today: the row becomes tappable and opens a menu. The Add button stays.

#### Challenge screen

The challenge menu exists today. A player who is not the creator sees only Leave challenge.

![CURRENT: Most reps challenge with Jack, You, and Brett. The three dots at top right.](assets/0010/current-challenge.png)

![MOCKUP: Challenge menu with Report or block a player, Leave challenge, and Close.](assets/0010/mockup-challenge-menu.png)

![MOCKUP: Choosing the player, Jack or Brett. You are not listed. After you pick, the person menu appears.](assets/0010/mockup-challenge-pick.png)

What changed from today: one new menu line. With only one other player, the app skips the picker and opens that person's menu. On a finished challenge, the three dots also appear, with only this line, so you can report someone after the challenge ends.

#### Challenge invite link

Anyone with a link can see its creator's name and the scores so far, before joining. Today this screen has no menu.

![CURRENT: Invite screen from Rowan, with players and scores, and no three dots button.](assets/0010/current-invite.png)

![MOCKUP: A new three dots button opens Report Rowan, Block Rowan, and Close.](assets/0010/mockup-invite-menu.png)

What changed from today: a three dots button appears when you are signed in, and the menu opens. Signed-out viewers do not see it. They must sign in to join, and joining is when they would first meet the creator.

### The report flow

1. You open the person menu and tap **Report Brett…**.
2. A second sheet asks why. You tap one reason. That sends the report. There is no Send button and no required text.

![MOCKUP: The reason sheet over the Friend profile: Offensive or inappropriate name, Harassment or bullying, Spam or a fake account, Something else, Cancel.](assets/0010/mockup-report-reasons.png)

3. An alert confirms and offers to block. **Done** closes it. **Block Brett** opens the block confirmation.

![MOCKUP: Report sent. Thanks. We review every report within 24 hours. Brett won't be told it was you. Buttons: Block Brett, Done.](assets/0010/mockup-report-sent.png)

If the report cannot be sent, nothing is saved and the alert offers Try again.

![MOCKUP: Couldn't send the report. Check your connection and try again. Buttons: Cancel, Try again.](assets/0010/mockup-report-error.png)

If you hit the daily limit, the alert says: "You've sent a lot of reports today. Try again tomorrow, or contact support." It is the same alert shape, with a single OK button.

### Block

Blocking from any menu asks first. The copy is longer than today's "Open invites between you are declined." because it now says everything block does.

![MOCKUP: Block Brett? Brett can't find you, add you or challenge you, and leaves your league. Challenges you share keep going. Buttons: Cancel, Block.](assets/0010/mockup-block-confirm.png)

The last sentence matches the recommended answer to question 8. If you choose to hide the name instead, it becomes "Challenges you share keep going, with their name hidden."

After you block, the person leaves your league and Friends list. They move to the Blocked section, where Unblock already exists. These two frames show today's screens, with Brett blocked in the preview data.

![CURRENT: League before blocking, with Jack, You, and Brett on the podium.](assets/0010/current-league.png)

![CURRENT: League after blocking Brett. Brett is gone from the podium.](assets/0010/after-block-league.png)

![CURRENT: Friends after blocking Brett. Friends · 3, and a Blocked section with Brett and Unblock.](assets/0010/after-block-friends.png)

If you block someone you are in a challenge with, today the challenge continues and both people still see each other's names and scores. Question 8 asks whether to hide the name. This frame shows that option, not the recommendation.

![MOCKUP, option B for question 8: Most reps challenge with Brett shown as Blocked player. Scores stay so standings are fair.](assets/0010/mockup-after-block-challenge.png)

The blocked person is not told. They see nothing different, except that search no longer finds you and requests and invites to you fail.

### Contact support

Apple requires published contact information. The support page is a separate pull request. The app needs its own way in, and it should not depend on the web page.

![CURRENT: Settings, scrolled to the end. Account has Profile, Invite link, Sets backed up. Then Sign out and Delete account.](assets/0010/current-settings.png)

![MOCKUP: Settings with a new Support section and a Contact support row.](assets/0010/mockup-settings.png)

What changed from today: a Support section with one row. Tapping it opens Mail with the support address and the subject "Rep Royale support". If the phone has no Mail account, the app copies the address and shows "Address copied". The privacy policy link from the support and privacy pull request goes in the same section.

Both Settings frames are scrolled to the end, so the two frames show different positions in the list.

### Alternatives for the report step

The report step is a new interaction, so here are three designs. Each starts from the real UI.

**A. Two native sheets (proposed).** The reason sheet sends the report on one tap, then an alert confirms. It is the fewest taps and the most familiar to iOS users. The cost is no way to add words.

**B. A form sheet.** One screen with the reasons as a checklist, an optional note, and a Send report button.

![MOCKUP, alternative B: a report form sheet with reasons, an optional note field, and Send report.](assets/0010/mockup-alt-form-sheet.png)

The browser draws this sheet full height. On iPhone it is a partial-height sheet. It adds a second tap and a text box to a moment when the person is upset. The note gives the reviewer more to go on, but the reviewer can already see the reported name, the reason, and where it happened. The only free text in the app is a display name, so the note would mostly repeat the name.

**C. Email only.** Report opens Mail with the person's name prefilled. It needs no database work, but it fails when Mail is not set up, nothing is stored, and Apple reviewers will not see an in-app report.

I recommend A. B can be added later without changing the database, because the table can hold a note column that the first version leaves empty. See question 1.

## Proposal

1. Add one shared person menu with the title `Name (@username)` and a list of actions that depends on the entry point. Use `ActionSheetIOS` on iOS, as the app does today.
2. Add Report to every entry point in the table above. Add Block to the request, search, challenge, and invite menus.
3. A report sends a person, a reason, and where it came from to `report_user`. The reasons, the daily limit, and the review promise come from `app_settings`, like other product settings. The app shows the reason text it receives.
4. After a report succeeds, show the alert with Done and Block. Block uses the existing `block_user` call after the same confirmation.
5. Add Contact support to Settings. It reads the support address from `app_settings`.
6. A reviewer reads the queue and resolves each report with a database function. There is no new app screen for reviewers.
7. The reported person is never told, and the reporter is not told the outcome in this version.
8. Mention the report path in the App Review notes, so a reviewer can find it.

### What a review action means

| Action | What happens |
| --- | --- |
| Dismiss | The report is closed with no change. |
| Reset name | The person's display name is cleared, and their username is replaced with a neutral generated one, such as `player_4k7q2x`. They can change it again in Settings, then Profile. Repeat offenders get Remove. |
| Remove | The account is deleted using the same path as Delete account, which removes their sets, friendships, and challenge entries, and revokes the Sign in with Apple token. Their Apple identity is added to a block list, so the same Apple ID cannot sign up again. |

Remove reuses `delete from auth.users`, so everything `delete_my_account` already handles is covered, including the Apple token queue from [#107](https://github.com/jackroseman/pushup-counter/issues/107).

### Report states

A report has one of three states. It never goes backward, and it is never reopened.

| From | To | Who |
| --- | --- | --- |
| open | dismissed | Reviewer |
| open | actioned, with an action of reset name or remove | Reviewer |

Two reports from different people about the same person each stay open until resolved. When a reviewer resolves one, the queue shows the others on that person, so one action can close them together.

## Data model and RPC/view changes

The back end owns the rules. The app calls one RPC and renders one list.

**Table `public.user_reports`.** No client can read or write it directly. RLS is on, and no policy grants access, so only the service role and security definer functions touch it.

| Column | Meaning |
| --- | --- |
| `id` | Identity key. |
| `reporter_id` | The person who reported. Set to null if their account is deleted. |
| `reported_id` | The reported person. Set to null if their account is deleted. |
| `reported_username`, `reported_display_name` | A snapshot at report time. The name may change or the account may be deleted, and the reviewer needs what the reporter saw. |
| `reason` | One of `offensive_name`, `harassment`, `spam`, `other`. |
| `context` | Where the report came from: `profile`, `request`, `search`, `challenge`, or `invite_link`. |
| `challenge_id` | Set when the context is a challenge or invite link. |
| `note` | Reserved for alternative B. Always null in this version. |
| `status`, `action`, `resolution_note` | `open`, `dismissed`, or `actioned`, with the action taken. |
| `created_at`, `resolved_at` | Timestamps. |

**RPC `public.report_user(p_user uuid, p_reason text, p_context text, p_challenge uuid default null)`.** Security definer, callable by signed-in people with a profile. It decides everything:

- The person must exist, and cannot be you.
- The reason must be one the settings list.
- A second open report from you about the same person for the same reason is accepted and ignored, so a retry after a dropped connection is safe.
- A limit of 20 reports per person per day, from `app_settings`. Over the limit raises an error the app maps to the limit alert.
- It stores the snapshot and adds a notification for each reviewer.
- It returns nothing about the other person, so it cannot be used to check whether an account exists.

**Setting `report_settings` in `public.app_settings`.** For example:

```json
{
  "reasons": [
    { "key": "offensive_name", "label": "Offensive or inappropriate name" },
    { "key": "harassment", "label": "Harassment or bullying" },
    { "key": "spam", "label": "Spam or a fake account" },
    { "key": "other", "label": "Something else" }
  ],
  "per_day": 20,
  "review_hours": 24,
  "support_email": "jackroseman33@yahoo.com"
}
```

Older app builds ignore this key. The app falls back to the same values when it is offline, as it does for other settings in `src/backend/appSettings.ts`.

**View `private.report_queue`.** Open reports, oldest first. It joins the reporter's username, counts how many other open reports name the same person, and shows the person's current name next to the snapshot. This is the list a reviewer reads. It is not exposed to the Data API.

**Function `private.resolve_report(p_report bigint, p_action text, p_note text)`.** Service role only. It applies Dismiss, Reset name, or Remove, closes every open report on that person for Reset name and Remove, and records who and when. Reset name writes through a function that guarantees the new username matches the existing username rule and is unique.

**Table `private.moderators`.** The user ids that get a notification. It is seeded by hand with Jack's id. It is not in the migration, so the repo does not name an account.

**Table `private.banned_identities`.** Holds the Apple subject of removed accounts. A check at profile creation rejects a banned subject. This is what makes Remove permanent.

**Notification kind `report_filed`.** The outbox check constraint gains one kind, using the same drop and re-add pattern as `friend_joined` in `20261126170000_friend_invite_links.sql`. The `notify` Edge Function gets one new message for it: "New report" and the reason. It tells the reviewer a report exists. It does not include the reported person's name, so a lock screen does not show it.

No existing table, view, or RPC changes in this version. `my_challenges`, `my_open_challenges`, and `my_league` stay as they are, unless question 8 is answered with hide the name.

### What blocking does not do

`profiles` is readable by every signed-in user, as the `profiles_read` policy says. Block hides you in the app, in search, and in requests and invites. It does not stop a person who already has your user id from reading your username and display name from the table. Those fields are what the app shows publicly anyway. Fixing that is out of scope here.

## Testing

Follow the testing philosophy in [docs/developer-guide.md](../developer-guide.md#testing-philosophy). Add database cases next to the friend and block cases in `supabase/tests/cases.mjs`. Assert these decisions:

- A signed-in person with a profile can report someone else, and the row stores the name as it was at report time.
- Reporting yourself, a person who does not exist, or with an unknown reason fails.
- A repeat open report for the same person and reason does not create a second row.
- The 21st report in one day fails, and a report the next day succeeds.
- A reporter cannot read `user_reports`, and neither can the reported person. Both get a permission denial.
- If the reported person deletes their account, the report stays with the snapshot, and `reported_id` is null.
- If the reporter deletes their account, the report stays, and `reporter_id` is null.
- Resolve with Dismiss closes one report and changes nothing else.
- Resolve with Reset name clears the display name, sets a valid unique username, and closes every open report on that person.
- Resolve with Remove deletes the account, queues the Apple token revocation, closes the reports, and a new sign up with the same Apple subject is rejected.
- `report_filed` is queued for each moderator and for no one else.

On the client, test that the menu for each entry point has the right items in the right order, that choosing a reason calls `report_user` with the reason key and the context, that the limit error shows the limit alert, that a failed call shows Try again and does not show Report sent, and that Block after a report asks for confirmation. Do not test the iOS sheet itself.

## Rollout and migration

- Migrations land on staging when the implementation merges to `dev`, and on production when the release merges to `main`.
- The app change is JavaScript only. It uses `ActionSheetIOS`, `Alert`, and `Linking`, which are part of React Native, and adds no native package. The native fingerprint should not change. Check it with `eas fingerprint:generate` before the release, and do not start a build unless Jack agrees to one.
- Builds already installed keep working. They have no Report item, and the migration changes nothing they call.
- The `notify` Edge Function deploys with the release. Until it does, a `report_filed` row stays in the outbox, because an unknown kind is held for a newer sender.
- The one safety fact: this migration adds a table, an RPC, a view, and two private tables, and it changes one existing object, the outbox kind constraint. The constraint only limits what can be inserted, and every existing row already satisfies a longer list. The same drop and re-add was done for `friend_joined`.
- Apple should see Report and Block working in the build it reviews. Say in the review notes where to find each entry point, and give the support address.
- The privacy policy should say that reports are kept, and that the Apple identifier of a removed account is kept so the account cannot return. The privacy label answers need the same fact. Both belong to the privacy and support pull request and the launch work in RFC 0005.

## Alternatives

- **Do nothing new and rely on Block.** Apple lists report and block as separate requirements, so a build with only Block is likely to be rejected.
- **Email only.** Covered as alternative C.
- **A form with a note.** Covered as alternative B.
- **Reuse `set_flags`.** It points at a set and only inside a challenge, and it is readable by challenge players. A report is about a person, must stay private, and must survive the set being deleted.
- **A third-party moderation service.** It adds a vendor and an SDK, which would change the native fingerprint. It is far more than a small app with no free text needs.
- **Remove something instead.** No existing feature can be removed to meet Apple's requirements. Search and invite links are how people find each other, and they are why reporting is needed.

## Open questions

1. **What should the report step look like?**
   - Options: A, two native sheets with no note (recommended); B, a form with an optional note; C, email only.
   - Recommended: A. It is the fewest taps. The reviewer has the name, reason, and place already. B can be added later without a database change.

2. **Are these four reasons right?** Offensive or inappropriate name, Harassment or bullying, Spam or a fake account, Something else.
   - Options: these four (recommended); add Cheating; add Inappropriate photo later with profile pictures.
   - Recommended: these four. Cheating is a scoring issue, not an offensive-content one. A photo reason arrives with #79.

3. **How should a report reach you?**
   - Options: a push notification on your phone (recommended); an email to jackroseman33@yahoo.com sent by an email service; both; neither, and the assistant checks the queue on a schedule.
   - Recommended: push. It uses the notification system the app already has and needs no new account. Email needs an email service account and a sender address, and can be added later.

4. **Who reviews, and what do we promise?**
   - Options: the assistant reads the queue each day and recommends an action, and you approve every Remove (recommended); you review everything yourself.
   - Promise: 24 hours (recommended), 48 hours, or 72 hours.
   - Recommended: assistant triage, 24 hours. Apple asks for timely responses, and the push gets your attention for removals.

5. **What can a reviewer do?**
   - Options: Dismiss, Reset name, and Remove with a permanent block of that Apple ID (recommended); the same, but Remove can be undone by signing up again.
   - Recommended: permanent. Without it, a removed person can sign up again with the same Apple ID and the Guideline 1.2 requirement to block abusive users is not met.

6. **Should the app offer Block right after a report?**
   - Options: yes, in the Report sent alert (recommended); no, only from the menu.
   - Recommended: yes. People who report often want the person gone, and it is one extra tap.

7. **Should the reporter learn what happened?**
   - Options: no, in this version (recommended); a push saying "We reviewed your report".
   - Recommended: no. It adds a second notification and a message we would need to word carefully for each outcome. It can be added later.

8. **What should Block do in a challenge you both already joined?**
   - Options: keep today's behavior, where the challenge continues and both people see each other (recommended); show their name as "Blocked player", keeping their score.
   - Recommended: keep today's behavior. Hiding a name means changing `my_challenges`, `my_open_challenges`, and the push messages, which many screens read. There is no chat, so the contact is limited to seeing a name and a score. Leave this until Apple or users ask for more.

9. **Should search results and challenge invite links be reportable?**
   - Options: yes, all six entry points (recommended); only Friend profile and Challenge.
   - Recommended: all six. Strangers meet you through search and invite links, and the name on an invite is the first thing they see.

10. **Where does Contact support go, and what does it do?**
    - Options: a Support section in Settings that opens Mail, and copies the address if Mail is not set up (recommended); show the address as text only.
    - Recommended: the Support section. It does not depend on the web page, and the privacy link can join it.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-12-01 | Design the full experience and show Jack the mockups before anything is built. This PR contains no implementation. | Jack |
