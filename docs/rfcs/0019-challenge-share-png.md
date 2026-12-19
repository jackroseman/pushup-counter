---
rfc: 19
title: "Share a challenge result or status as a PNG"
status: Draft
author: "Grok Bot"
created: 2026-12-19
updated: 2026-12-19
issues: [95]
owner: "Jack Roseman"
---

# RFC 0019: Share a challenge result or status as a PNG

## In plain words

From a challenge you are in, you can make a picture of the result or of where things stand right now, then send that picture to someone. You swipe between a few card styles, tap Share, and the iPhone share sheet opens with a PNG. The other person gets an image they can look at in Messages or anywhere else, and they can open it without Rep Royale.

The numbers on the card are the same numbers the challenge screen already shows. The app draws the card and exports the picture. Who is winning stays a fact the database already decided.

## Summary

[#95](https://github.com/jackroseman/pushup-counter/issues/95) asks for a PNG of a finished challenge result or of a challenge that is still going, sent through the native share sheet. This RFC adds a Share screen on the challenge detail: a full-screen sheet with swipeable cards in Rep Royale's monochrome style, a Share button that opens the iOS share sheet with a PNG of the card on screen, and Cancel.

Card data comes from the challenge RPCs the detail screen already calls, `my_challenges` and `my_open_challenges`. The first version covers private challenges between friends: Best set, Most reps, Streak, and Team goal. Community challenges ([#92](https://github.com/jackroseman/pushup-counter/issues/92), [RFC 0018](https://github.com/jackroseman/pushup-counter/pull/204)) and standing teams ([#91](https://github.com/jackroseman/pushup-counter/issues/91)) can reuse the same sheet later, once those features exist.

Capturing a view as a PNG needs a native module the current app does not ship. That change needs a new iOS build. This RFC does not start a build.

## Problem and evidence

Jack asked for this on [#95](https://github.com/jackroseman/pushup-counter/issues/95):

> Also create an FR for sharing a challenge result or current challenge status. should support sharing different things. The screenshots are from the investing app called public. It’s basically a PNG that I can generate and send to someone. Not a link. It’s super simple.

The issue records the Public reference in words, because the screenshots showed personal portfolio data. Public's Share sheet is a full-screen modal with a close X, the title **Share**, a large dark rounded card (headline, chart or stats, brand mark at the bottom), several swipeable cards with dots, a large Share button that opens the iOS share sheet with a PNG, and Cancel.

What the app can share today, read from `dev` at `d2479bd`:

- Challenge detail (`src/screens/compete/ChallengeScreen.tsx`) offers **Share invite link** in the ••• menu, and only to the creator while the challenge is open. That sends a text message with a URL (`inviteShareMessage` in `src/battles/model.ts`), through React Native's `Share.share`.
- The set summary (`src/screens/SummaryScreen.tsx`) shares a sentence, `"{reps} push-ups in one set."`, with no picture.
- Friend and app invites also share text or a link (`src/screens/invite/`, `src/invites/native.ts`).
- There is no view-capture library and no image share path. `package.json` has no `react-native-view-shot`, `expo-sharing`, or `expo-media-library`. The share icon already exists (`src/ui/Icon.tsx`, SF Symbol `square.and.arrow.up`).

Jack also noted on the issue, after [#123](https://github.com/jackroseman/pushup-counter/issues/123):

> If a share image later shows challenge status, it should use the same acceptance field so a pending invite is not shown as a live lead.

That field is already on the challenge payload. `my_challenges` returns `pendingAcceptance` and each participant's `status`. The detail screen shows the **Not accepted** pill (`NOT_ACCEPTED_LABEL` in `src/ui/Pill.tsx`) for a person who is still `invited`. A share card has to use that same field.

The older battles spec listed **Share (image card)** as a results action (`docs/battles/SPEC.md`). The shipped result screen has Rematch, and no share.

## Goals and non-goals

**Goals**

- From an in-progress challenge and from a finished result, generate a PNG and send it with the iOS share sheet.
- Offer more than one card, swipeable, so a person can pick the picture that fits.
- Draw every score, rank, outcome, pending-acceptance mark, and status line from the existing challenge RPCs. The phone formats and lays out.
- Use Rep Royale's current style: black background, `src/ui/tokens.ts`, SF Pro, the RR `BrandMark`, and the same challenge layouts the detail screen already uses.
- Keep invite-link sharing as it is. The PNG is a separate action.
- Leave a clear path for community challenges and standing teams without waiting on those RFCs.

**Non-goals**

- Sharing a link, a web page, or an App Store URL as the challenge share. Invite links stay for inviting people.
- Saving the PNG to Photos, or a custom share UI that replaces the system sheet.
- Android.
- Sharing a solo set, a league week, or a profile. Those can follow later with the same capture path.
- Building community challenges or standing teams in this work.
- A chart of reps over the challenge window in the first version. No existing RPC returns that series for one challenge (see Data model).
- Changing who wins, how ranks work, or how acceptance is stored.

## User experience

This section describes the screens in words. Mockups traced from the live challenge screens are open question 8. The current screens this starts from are challenge detail (head-to-head, standings, or team card, then the rules list) and the result screen (crown or space, avatar, `resultTitle`, `resultSubtitle`, standings, Rematch). Tokens are `color.bg` `#000000`, `color.surface` `#111113`, `color.label` white, `color.signal` `#30D158`, `radius.card` 16. Type is SF Pro. The brand mark is `BrandMark` in `src/screens/today/BrandMark.tsx`, the RR monogram with the crown stroke, also used on Welcome.

### Where Share lives

Share is on the challenge detail screen, for a person who has accepted (or who created the challenge).

- **In progress** (status `pending` or `active`, and you are not looking at an unanswered invite): a share icon in the header, next to •••. The ••• menu also lists **Share status**. **Share invite link** stays in that menu for the creator.
- **Finished** (completed, cancelled, expired, or you forfeited): a share icon in the header, and **Share result** in the ••• menu. Rematch stays the primary button when the challenge completed and someone else played.
- **Unanswered invite** (`needsResponse`): no Share. That screen is Accept and Decline.
- Compete list, Today, and a friend's profile: no Share on the row. You open the challenge first.

The header share icon matches the set-summary share control and the share glyph already in the icon set. The result mockup in the rebrand (`docs/rebrand/frames/25-challenge-result.png`) already draws a share icon on the result header. The shipped result header uses ••• only.

### The Share sheet

Tapping Share opens a full-screen modal.

- Top left: close, the existing `xmark` icon, accessibility label **Close**.
- Title: **Share**.
- Center: one large rounded card, dark, with the headline, the visual for that card, and the RR mark plus **Rep Royale** at the bottom.
- Under the card: dots, one per card. Swipe sideways to change cards. With one card, the dots are hidden.
- Bottom: a large **Share** button, then **Cancel**.

**Share** captures the card currently on screen as a PNG and opens the iOS share sheet with that image. Dismissing the system sheet returns to this modal, still on the same card. **Cancel** and Close dismiss the modal and return to the challenge.

The card uses a fixed layout sized for a phone screenshot, independent of Dynamic Type on the sheet around it. The app already caps type at the designed size (`MAX_FONT_SIZE_MULTIPLIER`).

### Cards

The database already chooses the detail layout: `detailLayout` is `head_to_head`, `standings`, or `team`. The cards follow that layout, plus a second card that shows the same people as a list. Copy on the card is the copy the challenge screen already uses: `resultTitle`, the result subtitle the screen already shows (`resultSubtitle` when the server sent one, otherwise the same ended-date line the result screen formats from `finishedAt`), `myOutcomeLabel`, `statusLabel` from `my_open_challenges`, `kindLabel`, and the **Not accepted** pill.

**Card 1, the headline card**

| Challenge | In progress | Finished |
| --- | --- | --- |
| Head-to-head Best set or Most reps | You vs the other person, scores from the same rules as the detail card (`–` and **Not accepted** when they are still invited). Status line from `my_open_challenges` (`statusLabel` and time left). | `resultTitle` (for example **You won** or **Brett won**), the same subtitle as the result screen, both scores. Crown when `resultCrowned` is true. |
| Group standings | Kind name, status line, top of the list with ranks from the payload. | `resultTitle`, the same subtitle as the result screen, ranked list. |
| Team goal | Team total, and **of N together** when there is a target, with the same progress bar as the detail card. Status line underneath. | `resultTitle` (**Goal reached** or **Missed the goal**), team total, each person's part. |
| Streak | Kind name, day of the streak from `my_open_challenges` (`streakDay` / `streakLength`), days survived per person. | `resultTitle`, days survived, **Out** where the payload says so. |

When `pendingAcceptance` is true, the headline card shows **Not accepted** on anyone still invited, and it uses the status line the server sent. It does not print **You lead** unless `my_open_challenges` says that.

**Card 2, the list card**

The same challenge as a ranked list: place, name, score. Head-to-head still gets this card, so a person can share the pair as a short list. Team goal lists each person's part, matching **Your part** on the detail screen. Pending people keep **Not accepted** and a dash for the score.

A challenge with only you on it still shares. Card 1 shows your score. Card 2 is omitted when there is nobody else to list, and the dots hide.

**What the card includes**

Display names (or `@username` when there is no display name), the same `personName` rule as the rest of Compete. Scores, ranks, the challenge kind, and whether it is still going or finished. The RR mark and **Rep Royale**.

**What the card leaves off**

Invite tokens, invite links, usernames when a display name exists, and anyone who declined or whose invite expired. Forfeited people stay on a finished card with the same **Left** or **Out** note the standings list already uses.

### Empty and error states

- Challenge failed to load: the existing **Couldn't load this challenge** state. Share is unavailable until the challenge loads.
- Share opened, then the refresh fails: the modal shows **Couldn't load this challenge** and **Try again**. It does not export a card from a stale copy.
- PNG capture fails: an alert, **Couldn't make the picture. Try again.** The modal stays open.
- The share sheet fails to open: the same alert pattern the rest of the app uses for a failed share (the current share calls swallow the error; this path should say so, because the person asked for a picture).
- Offline with a previously loaded challenge: same as a failed refresh. Share waits for a successful load.

## Proposal

### Who decides

The database decides the facts. The phone draws them.

| Fact | Source today |
| --- | --- |
| Status, kind, window, scores, ranks, winner, team total and target, streak days survived | `my_challenges(p_battle)` |
| Outcome title, crown, showcase person, detail layout | `resultTitle`, `resultCrowned`, `resultShowcaseUserId`, `detailLayout` on that same payload. The subtitle is `resultSubtitle` when the server sent one; otherwise the result screen formats the ended date from `finishedAt`. |
| Who has not accepted | `pendingAcceptance` and participant `status`, same fields as the **Not accepted** pill |
| In-progress status line, time left, streak day, team progress | `my_open_challenges()`, the row for this challenge |
| Whether you still need to respond | `needsResponse` |

The client does not recompute a winner, a rank, a lead, or "not accepted" from raw scores. `standings()` and `headScore()` in `src/battles/challengeView.ts` already format those payload fields for the detail screen. The share cards use the same helpers.

### Capture and the share sheet

1. The modal renders the current card in a view the size of the PNG.
2. On **Share**, the app captures that view to a PNG file in a temporary directory.
3. React Native `Share.share` opens the iOS share sheet with that file URL. Messages, Mail, and the rest of the system sheet receive an image.
4. The temporary file can be deleted after the sheet closes.

`Share.share` is already in the app. It can pass a file URL on iOS. `expo-sharing` is not required for that.

View capture is the missing piece. React Native cannot snapshot a view to a PNG by itself. The usual library is `react-native-view-shot`. Adding it is a native change (see Rollout).

### Later: community challenges and standing teams

This RFC does not implement [#92](https://github.com/jackroseman/pushup-counter/issues/92) or [#91](https://github.com/jackroseman/pushup-counter/issues/91). The sheet, the PNG capture, and the share button stay the same when those land.

- **Community challenges (RFC 0018).** A community challenge already plans to return through `my_challenges` with a title and standings. The headline card can show the challenge title, your place, and "of N". The list card should show the same slice the community screen shows (top of the list and your row), not every stranger. Blocked people stay hidden, because the standings RPC already filters them. Share appears only after you have joined.
- **Standing teams (#91).** A team challenge is still a challenge. When that RFC defines the payload, the headline card uses the team name and the team result, and the list card uses that team's standings. Today's **Team goal** kind is a shared rep target among invited friends, and this RFC already covers it.

Until those payloads exist, the share sheet reads only the private-challenge fields listed above.

## Data model and RPC/view changes

The first version adds no table, view, or RPC.

`my_challenges` (current definition in `supabase/migrations/20261201033000_rfc0008_pending_challenge_acceptance.sql`) already returns the detail document the challenge screen renders, including `pendingAcceptance`, `detailLayout`, result fields, and participants with `status`, `rank`, `validReps`, `daysSurvived`, `teamTotal`, and `teamTarget`. `my_open_challenges` already returns `statusLabel`, time left, `pendingAcceptance`, `teamTotal`, `teamTarget`, `streakDay`, and `streakLength`. Standings themselves are computed in `private.challenge_rows` and the standings views. The share cards read those results.

`public.daily_totals` and `my_rep_totals` are the signed-in person's own week, month, and year totals. They are not filtered to one challenge, and they do not include other players. A Public-style bar chart of reps across the challenge window would need a new RPC that buckets counted reps per player per day inside that challenge's window, with the same counted-rep rule as standings. That is out of the first version (open question 3). If Jack wants the chart, the series belongs in that RPC, and the phone only draws the bars.

`public.challenge_entries` is best-set entry metrics. The detail screen does not show depth or tempo on the current challenge UI (new challenges count reps only), so the share card does not either.

If a later community or team payload adds fields, the share sheet reads those fields. It does not grow a second scoring path.

## Testing

Database tests stay on the decisions the existing RPCs already own. This RFC does not add a migration, so it does not add a new database case unless open question 3 adds a chart RPC. If that RPC is added, tests assert: buckets follow the challenge window in each player's recorded time zone; only counted reps in that challenge are included; a person who is not a participant cannot read it; a pending invitee is not given a fake score.

Client tests, behavior first:

- Share is offered on an accepted in-progress challenge and on a finished result, and is absent on an unanswered invite.
- A pending 1-on-1 card shows **Not accepted** for the invitee and does not show **You lead** unless `my_open_challenges` returned that label.
- Head-to-head, group, team, and streak cards show the same scores and ranks as the detail screen for the same payload.
- Finished cards use `resultTitle` from the payload and the same subtitle the result screen shows.
- Swiping changes the card that Share captures. With one card, there are no dots.
- A failed refresh shows the retry state and does not open the system share sheet.
- A failed capture shows the error and leaves the modal open.
- Invite-link sharing still sends the existing text message.

The web preview (`tools/preview`) can render the Share modal with the same canned challenge fixtures the challenges tour already uses. A phone check still has to confirm the PNG and the iOS share sheet, because the preview cannot open that sheet.

## Rollout and migration

- No database migration. Staging and production schemas stay as they are.
- **A new native iOS build is required.** `package.json` on `dev` does not include a view-capture module. Adding `react-native-view-shot` (or any other native capture library) changes the native fingerprint. Production runtime version is the app version (`app.json` `version`, currently `1.3.3`, policy `appVersion` in `app.config.ts`). A native change needs a version bump and a store or TestFlight build. An over-the-air update cannot add this module to a build that does not already contain it. Do not start that build unless Jack agrees.
- `expo-file-system` appears in the lockfile only as a nested dependency of `expo`. It is not a direct app dependency. If capture writes through that module, confirm whether the installed binary already contains it. If it does not, that is part of the same native build.
- React Native `Share` is already in the binary. Opening the share sheet with a file URL does not by itself need a new module.
- Older installed builds keep today's challenge screen and invite-link share. They do not gain the PNG action until they install the new build.
- Backwards compatible: no RPC shape changes, so older builds keep working against the same server.

## Alternatives

- **Do nothing.** People can screenshot the challenge screen. The screenshot includes the tab chrome, the ••• menu, and whatever else is on screen, and it is easy to miss. Jack asked for a generated PNG.
- **Keep sharing a link.** That is what invite links already do. Jack ruled it out for this request: the share is a picture, not a link.
- **Share a text summary** ("You won Best set, 32 to 28"). Simple, and it works on the current binary with no new native module. It is not the picture Jack asked for.
- **Generate the PNG on the server** and download it. The phone would still need to hand a file to the share sheet, the server would need a renderer, and the card would drift from the on-screen layout. Rejected for the first version.
- **One card only.** Fewer states, and it ignores "should support sharing different things." Two cards, headline and list, cover the layouts the app already has.
- **Chart in the first version.** Closest to the Public reference, and it needs a new challenge-window RPC. Recommended as a follow-up, not as a blocker.

## Open questions

1. **Which cards ship first?**
   - Options: a) headline card plus list card, using layouts the detail screen already has; b) headline card only; c) headline, list, and a reps-over-time chart
   - Recommended: a. It matches "sharing different things" without a new RPC.

2. **Where does Share live?**
   - Options: a) header share icon on challenge detail, plus a ••• item; b) ••• item only; c) also on Compete list rows
   - Recommended: a. The result mockup already shows a header share icon, and the ••• item keeps the action findable. List rows stay for opening the challenge.

3. **Should the first version include a chart of reps over the challenge window?**
   - Options: a) no, ship headline and list from existing RPCs; b) yes, add a challenge-window daily series RPC and a chart card
   - Recommended: a. `my_rep_totals` is personal totals, not this challenge. A chart can follow once the series exists in the database.

4. **Can you share a challenge that was cancelled, expired, or that you left?**
   - Options: a) yes, using the same `resultTitle` the result screen shows (**Cancelled**, **Expired**, **Forfeit**); b) only completed results and in-progress challenges
   - Recommended: a. The result screen already shows those states, and the card should match the screen.

5. **Should the PNG include other people's display names?**
   - Options: a) yes, the same names the challenge screen shows; b) your name and scores only, others as "Friend" or a dash
   - Recommended: a. A challenge picture without the other person is hard to read, and those names are already on the screen you are sharing. The share sheet is the person's own choice of recipient.

6. **Is a new iOS build acceptable for this feature?**
   - Options: a) yes, add the capture module and ship Share in the next native build Jack agrees to; b) no native build, so ship text share only for now
   - Recommended: a. A PNG cannot be captured on the current binary. Text share does not meet the request.

7. **Should Share wait until community challenges or standing teams exist?**
   - Options: a) ship for today's private challenges now, and reuse the sheet later; b) wait and design one share for every challenge kind at once
   - Recommended: a. #95 is about challenges people already have. The sheet does not depend on #91 or #92.

8. **Mockups before In review?**
   - Options: a) yes, trace the in-progress detail, the result screen, and the Share modal from the live components; b) the written layout is enough for this draft
   - Recommended: a. This is a new full-screen sheet, and the RFC process asks for mockups from a real screenshot when the screen already exists. This draft is the written design only.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-12-19 | Draft opened for #95. PNG share of a challenge result or in-progress status, swipeable cards, existing challenge RPCs, native build required for view capture. | Grok Bot |
