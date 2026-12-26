---
rfc: 22
title: "Brand-sponsored rewards for community challenges"
status: Draft
author: "Grok Bot"
created: 2026-12-26
updated: 2026-12-26
issues: [93]
owner: "Jack Roseman"
---

# RFC 0022: Brand-sponsored rewards for community challenges

## In plain words

A health or wellness brand can pay to be the prize on a community challenge. You see that the challenge is sponsored, what the prize is, and the official rules before you join. If you win, and a review confirms the result, you claim the prize in the app with a code or a link from the brand. Apple does not sponsor the contest. You do not pay to enter.

## Summary

[#93](https://github.com/jackroseman/pushup-counter/issues/93) asks how a brand can be the reward for an in-app challenge, as a way to earn money from the product. This RFC attaches one prize to a community challenge from [RFC 0018](https://github.com/jackroseman/pushup-counter/pull/204). The database decides who is eligible, who won, how a tie is broken, whether a review still has to confirm the result, and whether a claim is open, used, or expired. The app shows those facts and the official rules.

RFC 0018 is still a draft on [PR #204](https://github.com/jackroseman/pushup-counter/pull/204). Community challenges are not on `dev` yet. This RFC waits on that work. Brand rewards were a non-goal in RFC 0018, and that data model left room to attach a prize later.

## Problem and evidence

Jack's request, verbatim, on [#93](https://github.com/jackroseman/pushup-counter/issues/93):

> The last FR is trying to answer how to monetize the product and is an extension to this. Health and wellness brands may pay us to be the reward for an in-app challenge. Winner get the product for free. It’s basically like advertising on the platform but embedded into the app.

The issue records the gap: there is no in-app way for the product to earn money from challenges, and no way for a health or wellness brand to sponsor a challenge reward.

What exists today, read from `dev` at `792dab8`:

- Challenges are private. You compete with people you invite, or with someone who joins through an invite link. `create_challenge` caps players at `async_max_participants`, which is 8. Kinds are `best_set`, `total`, `streak`, and `team`.
- Scores come from `private.counted_reps`, which counts reps with quality at least `good` and no `implausible_reason`. A reviewer can exclude a set or a rep through `set_flags.excludes`, which marks `excluded_by_review`. No screen in `src/` writes `set_flags`. RFC 0010 left cheating reports out of the person-report flow.
- `finalize_challenges` writes `challenge_results` after the upload grace period. A later view change cannot rewrite an old winner. A shared first place is a tie: `rank = 1` and `is_winner` false.
- The privacy policy at `https://reproyale.app/privacy` says the app does not collect a mailing address, does not run ads, and does not use workout data for advertising or marketing.
- RFC 0005 records the first App Store listing as free, with no in-app purchases, United States only.
- [RFC 0014](0014-admin-dashboard.md) left community-challenge authoring and brand-sponsored rewards out of the first admin dashboard. Jack's comment on #93 says brand-reward fields belong in `/admin` after this RFC, not in the first authoring pass.
- [RFC 0011 (PR #161)](https://github.com/jackroseman/pushup-counter/pull/161) question 8 parks exclusive badges for public and branded challenges until #92 and #93 exist.

A real prize raises the incentive to game counting. Today's scoring already drops implausible reps. It does not hold a payout for a person to confirm the winner.

Apple [Guideline 5.3.1](https://developer.apple.com/app-store/review/guidelines/#gaming-gambling-and-lotteries) requires the contest to be sponsored by the app's developer. [Guideline 5.3.2](https://developer.apple.com/app-store/review/guidelines/#gaming-gambling-and-lotteries) requires the official rules in the app, and a statement that Apple is not a sponsor or involved. This RFC is not legal advice. Jack should use counsel if he is unsure about contest law in the places the app is offered.

## Goals and non-goals

**Goals**

- A community challenge can carry one brand prize. The card and the detail screen say it is sponsored, name the brand, and link the official rules.
- Joining stays free. The official rules, eligibility, and the Apple disclaimer are readable in the app before Join.
- The database picks the winner from finalized standings, breaks a prize tie, and holds the claim until a review confirms the result.
- The winner claims in the app with a brand-issued code or a partner redemption link. The brand fulfills the product.
- Non-winners, disqualified players, and unclaimed prizes each have a clear end state.
- Copy stays plain. The app does not restate scoring, tie-break, or claim rules in its own words.
- `/admin` gets a later hook for reward fields, after this RFC, matching RFC 0014.

**Non-goals**

- Building community challenges. That is RFC 0018.
- An `/admin` editor in this RFC. Publishing the first sponsored challenge follows the same path RFC 0018 uses for community challenges.
- Exclusive badges. RFC 0011 question 8 stays parked until this RFC and RFC 0018 land.
- Sponsored private challenges between friends.
- In-app purchases, paid entry, or a wallet.
- Collecting a shipping address in the first version. See open question 4.
- A random drawing. The prize goes to the contest winner.
- Changing how reps are counted, except the review hold before a prize is released.
- Starting an EAS build from this RFC.

## User experience

This section describes the screens in words. Community challenge screens do not exist on `dev` yet. Mockups traced from those screens, once RFC 0018 has them, come before this RFC moves to In review (open question 10). Copy below is placeholder wording. The server owns the rules those sentences describe.

### Finding a sponsored challenge

1. **Compete, Challenges.** The Community section from RFC 0018 lists the challenge. A sponsored row also shows **Sponsored** and the brand name, plus the prize in one line.
2. An unsponsored community challenge looks as RFC 0018 describes. The Sponsored mark appears only when the database says the challenge has a live reward.

### Before you join

1. The challenge screen shows the RFC 0018 rules line, then a prize block: brand name, prize name, a short prize description, **Official rules**, and **Sponsored**.
2. **Official rules** opens an in-app screen with the full rules for that challenge. The rules name Rep Royale as the contest sponsor, name the brand as the prize provider, state eligibility and region, the entry window, that no purchase is necessary, how the winner is chosen, how the prize is claimed, and: **Apple is not a sponsor of this contest and is not involved in any way.**
3. **Join** uses the RFC 0018 sheet, plus a confirm that you have read the official rules and meet them. Join stays closed until that confirm.
4. If you are not eligible, Join is refused and the screen shows the server's message.

### While it is live

- Scoring, the list, leaving, and notifications stay as RFC 0018 describes. The prize block stays on the screen.
- Leaving takes you off the list and out of prize eligibility.

### When it ends

1. After the upload grace period, standings freeze as they do today. The prize is not claimable yet. The screen says results are in review.
2. The winner, once confirmed, gets a notice: you won, and the prize is ready to claim. The challenge screen shows **Claim prize**.
3. **Claim prize** shows the code or opens the brand's redemption link, plus the claim-by date from the server. After a successful claim, the screen shows that the prize was claimed.
4. A player who did not win sees the RFC 0018 result line and that the prize went to the winner. No claim button.
5. If review disqualifies the first-place player, that player sees that they are not eligible for the prize. The next eligible player is offered it, after the same review, if open question 7 is answered that way.
6. If the claim window ends with no claim, the winner sees that the prize expired.

### Empty and error states

- Official rules fail to load: the same retry state as other challenge screens.
- Claim fails for a network reason: the button stays **Claim prize**, and the error says to try again. The code is not shown until the server returns it.
- Claim after expiry, after disqualification, or by someone who is not the confirmed winner: the server refuses, and the screen shows that message.
- A cancelled community challenge awards no prize.

## Proposal

### What a sponsored reward is

A sponsored reward is one prize attached to one community challenge. Rep Royale is the contest sponsor, as Guideline 5.3.1 requires. The brand pays to be the prize and supplies the product. The app is free. Entry is free.

The prize sits on the community challenge row RFC 0018 adds. Private challenges cannot take a reward.

Until `/admin` authoring exists, Jack publishes a sponsored challenge the same way RFC 0018 publishes a community challenge: a reviewed migration that inserts the challenge, the reward, the official rules, and the fulfillment code or link into private storage. Staging gets it when that migration merges to `dev`. Production gets it when the release merges to `main`.

### Contest shape

Recommended first shape, pending the open questions:

- Format: most reps in the window. RFC 0018's daily-target format has many finishers and no single winner.
- Winners: one.
- Tie for first on the list: RFC 0018 still shows a shared place. The prize goes to one person, by the tie-break in open question 3.
- Eligibility: signed in, with a username, same as joining a community challenge, plus the official-rules confirm. Region follows the App Store listing (United States, unless Jack changes that). Age and any other eligibility line live in the official rules.

### Review before payout

A prize is not released when `finalize_challenges` writes results.

1. Finalize freezes standings and opens a review on the reward.
2. Jack, or a later `/admin` review screen, inspects the leading players' challenge sets: counted reps, implausible reasons, traces, and any `set_flags`. A set can be excluded with `set_flags.excludes`, which already drops those reps from scoring.
3. Confirming the winner opens the claim. Disqualifying a player removes them from prize eligibility. The next eligible player can then be reviewed.
4. The app never decides that a result is confirmed.

This uses scoring and flags that already exist. It adds a hold so a prize is not paid on an unreviewed first place.

### Fulfillment

Recommended path: the brand issues a unique promo or gift code, or a one-time redemption URL. The winner sees it only after review, and only on their own claim. The brand ships or credits the product. Rep Royale does not collect a mailing address.

The code or URL lives in a private table. App roles cannot read it. `claim_reward` returns it only to the confirmed winner, while the claim is open.

If a later challenge needs a physical prize with no brand checkout, shipping collection is a separate decision (open question 4) and a privacy-policy change. Today's policy says the app does not collect a mailing address.

### Official rules and App Store

Each sponsored challenge has official rules stored on the server and shown in the app before Join. A public page on `reproyale.app` can mirror the same text for the store listing. The in-app screen is the copy Guideline 5.3.2 requires.

Rules for every sponsored challenge include:

- Contest sponsor: Rep Royale, operated by Jack Roseman.
- Prize provider: the brand name.
- Apple is not a sponsor of this contest and is not involved in any way.
- No purchase necessary. The app is free. Entry is free.
- Eligibility and region.
- Start and end.
- How the winner is chosen, including the prize tie-break.
- Review, disqualification, claim window, and what happens if the prize is not claimed.
- How to claim.

The App Store listing, privacy answers, and review notes change when the first sponsored challenge ships. Review notes should say how to open a sponsored challenge, where the official rules are, and that Apple is not a sponsor. Do not offer Apple hardware as a prize.

The privacy policy and nutrition label change in the same release: sponsored challenges are advertising in the app, and a claim may share the minimum the brand needs to fulfill. Face-tracking measurements stay for scoring and backup only, as Guideline 5.1.2(vi) requires.

### `/admin` follow-up

RFC 0014 left challenge authoring and brand rewards out of the first dashboard. After this RFC is accepted, a later `/admin` pass can add reward fields: brand name, prize, official rules, fulfillment kind, claim window, and the review queue (confirm, disqualify, mark claimed). Those screens call admin-schema functions. They do not put prize codes in the browser bundle. This RFC only requires that the tables and review RPCs exist so that later screen has something to call.

### Notifications

| Push | Sponsored community challenge |
| --- | --- |
| RFC 0018 community pushes | Unchanged |
| Prize in review | Not sent to the field. The challenge screen shows the hold |
| You won, claim your prize | Sent once to the confirmed winner |
| Claim reminder | Optional, waits for quiet hours (open question 6) |
| Prize expired or you are not eligible | Shown on the challenge screen. A push is optional |

## Data model and RPC/view changes

The back end has the opinions. The app fetches, formats, and lays out.

Depends on RFC 0018 objects: `challenges.audience = 'community'`, `community_challenges()`, `join_community_challenge`, `community_standings`, and community finalize.

Additive changes, after RFC 0018:

- `public.challenge_rewards`, one row per sponsored community challenge: `challenge_id` (primary key, references `challenges`), brand name, prize title, prize description, fulfillment kind (`code` or `url`), claim window, official-rules text, status (`scheduled`, `live`, `review`, `claim_open`, `claimed`, `expired`, `cancelled`), confirmed winner, and timestamps. A check refuses a reward on `audience = 'private'`.
- `private.reward_fulfillment`: the code or URL for that challenge. No grants to `anon` or `authenticated`.
- `private.reward_claims`: winner, status (`pending_review`, `ready`, `claimed`, `expired`, `disqualified`), `claim_by`, `claimed_at`. A person reads only their own claim, and only through the RPCs below.
- `public.community_challenges()` and the community detail payload gain `sponsored`, `brandName`, `prizeTitle`, `rewardStatus`, and whether the caller can claim. Codes and URLs are omitted.
- `public.community_challenge_rules(p_challenge uuid)`: official rules text for that challenge, including the Apple disclaimer. Readable by a signed-in person who can see the challenge.
- `public.join_community_challenge`: for a sponsored challenge, requires the official-rules confirm and refuses a caller the rules mark ineligible.
- `public.finalize_challenges`: after community results are written, a sponsored reward moves to `review`. It does not open a claim.
- `public.my_reward_claim(p_challenge uuid)`: the caller's claim state and claim-by time. No code until `ready` or `claimed` for that caller.
- `public.claim_reward(p_challenge uuid)`: confirmed winner only, while `ready` and before `claim_by`. Returns the code or URL once, then marks `claimed`. A second call returns the same fulfillment. Anyone else is refused.
- Admin-only functions, `private.is_admin()` gated, for confirm winner, disqualify, and expire unclaimed prizes. First use is SQL or a later `/admin` screen.
- A cron step expires claims past `claim_by` and, if open question 7 says so, opens review on the next eligible player.

The phone does not rank, break a prize tie, decide eligibility, or decide that a claim is open.

## Testing

Each test asserts a decision the database makes:

- A private challenge cannot take a reward row.
- `community_challenges()` marks a sponsored challenge and omits the code and URL.
- Official rules for a sponsored challenge include the Apple disclaimer. Join without the confirm is refused.
- Join on an unsponsored community challenge stays as RFC 0018.
- After finalize, the reward is in `review`. `claim_reward` is refused. The first-place player cannot read fulfillment.
- Confirming the winner opens the claim for that person only. Another player calling `claim_reward` is refused.
- A shared first-place score still yields one prize winner under the chosen tie-break. The standings list can still show a tie.
- Disqualifying the first-place player blocks their claim. If a next player is offered the prize, that player must be confirmed before they can claim.
- `set_flags.excludes` on a leading set drops those reps before review uses the score.
- Claim after `claim_by` is refused and the claim is `expired`.
- A second `claim_reward` by the winner returns the same fulfillment and does not create a second claim.
- RLS: a signed-in user cannot select `private.reward_fulfillment` or another person's claim.
- Cancelling the challenge awards no prize and opens no claim.
- `anon` cannot call the claim or rules RPCs.

App tests cover the rendering: Sponsored appears only when the payload says so, Official rules opens the server text, Claim prize appears only when `my_reward_claim` says the caller can claim, and the code is shown only after a successful claim.

## Rollout and migration

- This work waits on RFC 0018. Community challenge tables and join RPCs have to exist first.
- Migrations land on staging when this work merges to `dev`, and on production when the release merges to `main`. They only add objects, plus the sponsored branch in join, list, and finalize.
- The app changes are JavaScript screens and copy using existing controls, including an in-app rules screen and opening a brand URL with the existing linker. The native fingerprint does not change. The change is OTA-safe, as long as no new native module is added. Do not start a build unless Jack has agreed to one.
- Installed builds that do not know about rewards keep working for private challenges. An older build that receives a community challenge is already an RFC 0018 leftover risk. Raise `minimum_version` from RFC 0012 before the first sponsored challenge is published, so Join cannot happen on a build that cannot show the official rules.
- Privacy policy, support page, App Store listing, nutrition label, and review notes change in the release that first offers a sponsored prize.
- The first sponsored challenge is a separate migration PR after this feature and RFC 0018 are on production.
- Blast radius: join, list, and finalize gain a sponsored branch. Unsponsored community challenges and private challenges keep today's path. The safety fact: no existing row gains a reward unless a later publish migration inserts one.

## Alternatives

- **Do nothing.** Community challenges can still run with no prize. #93 stays open, and the product still has no brand-reward path.
- **Run sponsored challenges as private challenges with a public invite link.** RFC 0018 already rejected that shape for community play. It also has no prize, rules, or claim state.
- **Award the prize as soon as finalize writes first place.** Faster, and it pays out before anyone looks at a gamed set. Rejected while a real product is on the line.
- **Collect a shipping address in the app.** The brand can fulfill without us holding addresses. Today's privacy policy says we do not collect a mailing address. Left as open question 4.
- **A random drawing among everyone who joined.** Jack asked for a winner who gets the product. A drawing is a different contest, with odds in the official rules.
- **Put brand-reward fields in `/admin` in this RFC.** RFC 0014 and Jack's comment on #93 put those fields after this design, not in the first authoring pass.
- **Exclusive badges in this RFC.** RFC 0011 parked them until community challenges and brand rewards exist. They can follow as their own change.

## Open questions

1. **Which community formats can carry a brand prize?**
   - Options: a) most reps only; b) most reps and daily target
   - Recommended: a. Daily target has many finishers and no single winner in RFC 0018. Jack asked for a winner.

2. **How many winners does one sponsored challenge have?**
   - Options: a) one; b) top N, with N stored on the reward
   - Recommended: a. Jack said "Winner."

3. **How is a prize tie broken?**
   - Options: a) the player who first reached the winning score, by the server receive time of that set; b) split or duplicate the prize; c) no prize until first place is unique
   - Recommended: a. The list can still show a shared place. A prize needs one person.

4. **How is the prize fulfilled in the first version?**
   - Options: a) brand-issued code or partner redemption link, shown only to the confirmed winner; b) collect a shipping address in the app
   - Recommended: a. The brand fulfills. The privacy policy currently says we do not collect a mailing address.

5. **Is a manual review required before the winner can claim?**
   - Options: a) yes, hold the claim until the result is confirmed; b) open the claim as soon as finalize writes first place
   - Recommended: a. A real prize raises the incentive to game counting. `set_flags` already exists for a reviewer to exclude a set.

6. **How long does the winner have to claim?**
   - Options: a) 14 days from the claim-ready notice; b) 7 days; c) no expiry
   - Recommended: a. The window is stored on the reward, so a later challenge can use a different value.

7. **What happens if the winner does not claim, or is disqualified?**
   - Options: a) offer the prize to the next eligible player, after the same review; b) the prize expires
   - Recommended: a. The brand paid for a prize that should still go out.

8. **What extra confirm does Join need on a sponsored challenge?**
   - Options: a) confirm that you have read the official rules and meet them; b) the RFC 0018 join sheet only
   - Recommended: a. Guideline 5.3.2 wants the rules in the app before entry. Eligibility lives in those rules.

9. **How is the first sponsored challenge published?**
   - Options: a) a reviewed migration, same as RFC 0018 question 1, with `/admin` reward fields later; b) wait until `/admin` can attach a reward
   - Recommended: a. RFC 0014 left brand-reward authoring until after this RFC.

10. **Mockups before In review?**
    - Options: a) yes, once RFC 0018 has community challenge screens, trace the sponsored card, detail, official rules, claim, and end states; b) not needed
    - Recommended: a. This is a new interaction on screens that do not exist yet.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-12-03 | Community challenge authoring and brand-sponsored rewards are out of RFC 0014 and will be designed with the challenges work | Jack |
| 2026-12-03 | Brand-reward fields in `/admin` wait until after the brand-rewards RFC, not the first authoring pass (comment on #93) | Jack |
| 2026-12-12 | RFC 0018 leaves brand rewards as a non-goal and leaves room on the community challenge model | Grok Bot |
| 2026-12-26 | Draft opened from #93 | Grok Bot |
