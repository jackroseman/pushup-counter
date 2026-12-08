---
rfc: 5
title: "Launch Rep Royale on the App Store"
status: In review
author: "Grok Bot"
created: 2026-11-29
updated: 2026-12-06
issues: [104]
owner: "Jack Roseman"
---

# RFC 0005: Launch Rep Royale on the App Store

> **Revised December 6, 2026.** The first version of this RFC was merged on December 1. Since then the report and block flow, the Sign in with Apple token revoke, the reliable set sync, the `reproyale.app` site, and `help@reproyale.app` have shipped. This revision re-audits the repo and App Store Connect, replaces the old contact address and host with `help@reproyale.app` and `reproyale.app`, adds the update alert from [RFC 0012](0012-update-prompt.md), and turns the plan into one ordered checklist with an owner on every line. Backend scale and free-plan limits stay in [#169](https://github.com/jackroseman/pushup-counter/issues/169) and its own RFC. They are a required step in the checklist, not part of this design.

## In plain words

Rep Royale is on TestFlight today. The public App Store listing is still an empty placeholder that has never been sent to Apple. Most of what Apple requires is already built: sign in with Apple, deleting your account, reporting and blocking people, a privacy policy, and a support page. What is missing is mostly paperwork and listing content: text, screenshots, an age rating, privacy answers, and a few declarations only Jack can make.

The plan is one list, in order. The assistant does the work it can do and prepares the rest. Jack does the things that need his Apple sign-in or his legal say: agreements, the EU trader choice, the content-rights declaration, and the final send to Apple. Nothing goes to Apple until Jack signs off. One step comes from outside this plan and blocks sending: making sure the free plans we run on can handle public traffic ([#169](https://github.com/jackroseman/pushup-counter/issues/169)).

Merging this document does not send anything to Apple, accept any agreement, or start a build.

## Summary

This is the go-live plan and checklist for [#104](https://github.com/jackroseman/pushup-counter/issues/104). It is a process and compliance RFC. It lists Apple's current requirements with official links, audits the repo and App Store Connect against each one, and orders the work with owners.

State at this revision, December 6, 2026 (America/New_York):

- The App Store Connect record exists: id `6829467517`, bundle `com.jackroseman.pushupcounter`, name **Rep Royale: Push-up Battles**. It has one App Store version, **1.0**, in `PREPARE_FOR_SUBMISSION`. No build is attached and nothing was ever submitted.
- `main` (merge commit `4e4d619`) and TestFlight are on **1.3.3, build 8**. Build 8 is in external beta testing. `dev` is seven commits ahead of `main`.
- Shipped since the first version of this RFC: required Sign in with Apple ([RFC 0004](0004-require-account-creation.md)), database hardening ([RFC 0003](0003-database-hardening.md)), report and block with a username filter ([RFC 0010](0010-report-and-block-users.md), [#154](https://github.com/jackroseman/pushup-counter/pull/154), [#155](https://github.com/jackroseman/pushup-counter/pull/155)), Sign in with Apple token revoke on account deletion ([#107](https://github.com/jackroseman/pushup-counter/issues/107)), reliable set sync ([RFC 0013](0013-reliable-set-sync.md)), and the public site and contact address ([#164](https://github.com/jackroseman/pushup-counter/pull/164), [#179](https://github.com/jackroseman/pushup-counter/pull/179)).
- Still open before launch: the update alert ([RFC 0012](0012-update-prompt.md), [PR #198](https://github.com/jackroseman/pushup-counter/pull/198)), all store listing content, the declarations only Jack can make, and [#169](https://github.com/jackroseman/pushup-counter/issues/169).

This RFC does not submit anything to App Store Connect, accept any agreement, start a build, or merge itself.

## Problem and evidence

Jack asked for a launch plan because he does not know the App Store requirements:

> That's a great point about go live. Let's create a ticket for launching in the App Store. This will be our go live plan and checklist. I do not know the requirements to get in the App Store so this ticket will require an RFC on how to get there

Evidence comes from four places, all read on December 6, 2026:

- Apple's official pages, linked inline. [Upcoming requirements](https://developer.apple.com/news/upcoming-requirements/) lists the rules that apply to this launch.
- The repo: `origin/dev` at `265a777` and `origin/main` at `4e4d619`.
- The public pages at `reproyale.app`, fetched over HTTPS.
- App Store Connect, through read-only API requests (GET only). Nothing was created, edited, or submitted. The API key cannot read every field, and those fields are marked Unknown.

### What Apple requires now

| Rule | Source | Applies to us |
| --- | --- | --- |
| Uploads must be built with Xcode 26 or later and the iOS 26 SDK, since April 28, 2026 | [Upcoming requirements](https://developer.apple.com/news/upcoming-requirements/) | Yes. Build 8 processed as valid with minimum iOS 26.0, so the upload rule is met |
| Answer the updated age rating questions | [Set an app age rating](https://developer.apple.com/help/app-store-connect/manage-app-information/set-an-app-age-rating/) | Yes. Every answer is empty |
| Declare EU Digital Services Act trader status | [Trader requirements](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/) | Yes, even for a United States only app |
| Privacy policy URL and app privacy answers | [Guideline 5.1](https://developer.apple.com/app-store/review/guidelines/#privacy), [App privacy details](https://developer.apple.com/app-store/app-privacy-details/) | Yes |
| Delete account inside the app, and revoke the Sign in with Apple token | [Account deletion](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/) | Yes. Both shipped |
| Apps with user generated content need a filter, a report path, a block, and published contact details | [Guideline 1.2](https://developer.apple.com/app-store/review/guidelines/#user-generated-content) | Yes. All four shipped |
| Required account needs a real reason | [Guideline 5.1.1(v)](https://developer.apple.com/app-store/review/guidelines/#data-collection-and-storage) | Yes. The reason is in RFC 0004 and goes into the review notes |
| Metadata must match the app | [Guideline 2.3](https://developer.apple.com/app-store/review/guidelines/#accurate-metadata) | Yes. Two TestFlight texts are stale |
| Depth and face data cannot be used for ads or data mining | [Guideline 5.1.2](https://developer.apple.com/app-store/review/guidelines/#data-use-and-sharing) | Yes. The policy says this |
| No downloaded code that changes features | [Guideline 2.5.2](https://developer.apple.com/app-store/review/guidelines/#software-requirements) | Yes. Sets the OTA policy below |
| Screenshots, name, subtitle, description, keywords, support URL, category, copyright, price, availability | [Required properties](https://developer.apple.com/help/app-store-connect/reference/app-information/required-localizable-and-editable-properties/), [Screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) | Yes |
| Paid Apps Agreement, tax, and banking | [App Store Connect workflow](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-workflow/) | No. The first listing is free with no purchases |

## Goals and non-goals

**Goals**

- One ordered checklist with an owner on every line.
- An audit of every item as done, partial, missing, or unknown, with evidence.
- The release path: build, version, `dev` to `main`, update alert, OTA policy, monitoring.
- The listing points at `reproyale.app` pages, and `help@reproyale.app` is the only contact.

**Non-goals**

- Sending anything to App Store Connect, accepting agreements, or starting a build from this PR.
- Writing the listing text, screenshots, or policy pages here. That is launch work after acceptance.
- Backend scale, stress tests, and free-plan limits. They belong to [#169](https://github.com/jackroseman/pushup-counter/issues/169) and keep their own RFC because they involve spending decisions.
- Android, other app stores, paid features, and a legal opinion on trader status or trademark.

## User experience

### What a new customer sees

1. They find **Rep Royale: Push-up Battles** on the App Store with a subtitle, description, screenshots of the real app, a privacy label, and working privacy and support links.
2. They download a free app. It is available in the United States only.
3. On first launch they sign in with Apple, pick a username, and can count push-ups. Notifications stay optional.
4. In Settings they find Privacy Policy, Support, and Contact support, report and block on other people, and Delete account.
5. If their copy is ever too old for the server, they see the RFC 0012 alert with one **Update** button that opens the App Store.

### What Jack sees before the send

1. Each piece of listing text and each screenshot, for his approval.
2. A production build he tested on his own iPhone.
3. The declarations only he can make, done.
4. A short final summary from the assistant, then his go-ahead.

## Proposal

### Audit

Status values: **Done** has evidence in the repo or App Store Connect. **Partial** is started but not enough. **Missing** is required and absent. **Unknown** could not be confirmed with read-only access. **N/A** is not needed for this launch.

| Area | Item | Status | Evidence |
| --- | --- | --- | --- |
| Agreements | Apple Developer Program License Agreement | Unknown | TestFlight works, so it was accepted once. The API cannot show whether new terms wait for the Account Holder |
| Agreements | Paid Apps Agreement, tax, banking | N/A | Free app, no purchases |
| Agreements | DSA trader status | Missing | Needs Jack's declaration |
| Agreements | Content rights declaration | Missing | `contentRightsDeclaration` is empty on the app record |
| Listing | Name | Done | **Rep Royale: Push-up Battles**, 28 characters, locale `en-US` |
| Listing | Subtitle, description, keywords | Missing | All empty on the 1.0 version and app info |
| Listing | Support URL | Missing in App Store Connect | Empty there. The page is live at `https://reproyale.app/support` and shows `help@reproyale.app` |
| Listing | Privacy policy URL | Missing in App Store Connect | Empty there. The page is live at `https://reproyale.app/privacy`, last updated December 3, 2026 |
| Listing | Marketing URL | Missing, optional | Empty. Set it to `https://reproyale.app` |
| Listing | Screenshots | Missing | The 1.0 localization has zero screenshot sets. Needs the iPhone Dynamic Island size, 1179 by 2556 or 1206 by 2622 pixels, at least one and up to ten |
| Listing | App preview video | N/A | Jack decided screenshots only for the first listing |
| Listing | Categories | Missing | Primary and secondary are empty. Decided: Health & Fitness, then Sports |
| Listing | Age rating | Missing | Every answer is empty |
| Listing | Copyright | Missing | Empty on version 1.0 |
| Listing | Price and countries | Partial | A price schedule record exists, but its price points and availability are not readable with this key. Decided: free, United States only |
| Listing | Version string and build | Missing | The only version is 1.0 with no build. Binary is 1.3.3. The version string must change to match the build |
| Listing | Release setting | Partial | `AFTER_APPROVAL` today. See question 3 |
| Review | Review notes | Missing | The store version has none. The TestFlight notes still say no account is needed, which is false since RFC 0004 |
| Review | TestFlight description | Stale | Still says the app uses the proximity sensor. RFC 0002 replaced that with the TrueDepth camera |
| Review | TestFlight contact fields | Stale | Feedback email and beta contact are a personal address. Privacy URL is empty. They move to `help@reproyale.app` and `https://reproyale.app/privacy` |
| Privacy | Privacy label answers | Partial | A draft exists for Jack's sign-off. Nothing is entered in App Store Connect |
| Privacy | In-app privacy and support links | Done | Settings has Privacy Policy, Support, and Contact support, all pointing at `reproyale.app` and `help@reproyale.app` through `src/config/site.json` |
| Privacy | Camera purpose string | Done | `NSCameraUsageDescription` in `app.json` matches what the TrueDepth module does |
| Privacy | Face-distance data disclosure | Done in the policy | The policy says distance measurements are uploaded with each set and never used for ads or data mining. The label must say the same |
| Privacy | Encryption export answer | Partial | `ITSAppUsesNonExemptEncryption` is `false` and builds report no non-exempt encryption. The store version still needs the answer entered |
| Privacy | Tracking | N/A | No ad SDK, no tracking prompt |
| Accounts | Sign in with Apple only | Partial | The app offers only Sign in with Apple. The Supabase email provider setting is a dashboard toggle and is Unknown from here |
| Accounts | Account deletion with token revoke | Done in the app, partial in production | Shipped in 1.3.3. The four `APPLE_*` function secrets and the report email secrets exist on production, by name, set December 3. This audit did not run a live deletion on production |
| Safety | Filter, report, block, contact | Done | Username and display name filter ([#154](https://github.com/jackroseman/pushup-counter/pull/154)), report with email alert and block ([#155](https://github.com/jackroseman/pushup-counter/pull/155)), published contact |
| Release | Minimum iOS | Done | `ios.deploymentTarget` is 26.0 and builds 5 to 8 report 26.0. Builds 2 and 3 from November 1 report 16.4 and are not used |
| Release | Update alert | Partial | RFC 0012 is accepted. [PR #198](https://github.com/jackroseman/pushup-counter/pull/198) is open with checks passing. Its App Store URL setting is empty |
| Release | Monitoring | Partial | No crash SDK. The admin dashboard ([RFC 0014](0014-admin-dashboard.md)) and App Store Connect crash reports exist |
| Scale | Backend limits and stress test | Missing | [#169](https://github.com/jackroseman/pushup-counter/issues/169) has no RFC yet |

### Release engineering

**Build.** The production profile in `eas.json` uploads to App Store Connect app `6829467517`. Every build needs Jack's OK, and the assistant reports the iOS build count first. December has used 7 of 15 iOS builds on the free plan, so 8 are left.

**Version.** The first store version string is the version of the binary we send, not 1.0. Today that is 1.3.3. The release workflows bump the patch only when a native change lands on a version that already has a store build. Nobody bumps by hand.

**The update alert in the review build.** [RFC 0012](0012-update-prompt.md) says the alert ships in the App Store review build. The App Store listing URL is already known, because the app record exists: `https://apps.apple.com/app/id6829467517`. So the URL is set in `src/config/site.json` in PR #198, with the web config kept in step, and nothing waits for the listing. Install type picks the destination, so TestFlight installs still open TestFlight. The alert never shows for a version at or above the minimum, and the minimum starts at 1.0.0. Question 1 decides which binary Apple reviews.

**`dev` to `main`.** `scripts/release.sh` opens the release PR. The assistant explains what merging triggers: the production build or OTA, the TestFlight upload, and production database changes. Jack merges with a merge commit. The release PR body carries `Closes #N` lines. #104 closes only when the release that completes the launch merges, not when the app is approved.

**OTA policy after launch.** Over-the-air updates on the production channel carry only bug fixes, copy, and layout inside functionality App Review already saw ([Guideline 2.5.2](https://developer.apple.com/app-store/review/guidelines/#software-requirements)). A new feature, a new permission, or anything that changes what Review saw ships in a new store version. The assistant uses `eas update --rollout` for riskier fixes. Development channel updates are unchanged.

**Monitoring.** After launch the assistant watches App Store Connect crash reports, the Expo updates dashboard, and the admin dashboard. No crash SDK is added for the first launch. Question 5 asks Jack to confirm.

**Review timing.** Apple publishes goals only. It aims to review at least 50 percent of submissions in 24 hours and 90 percent in 48 hours. After approval, the app can take up to 24 hours to appear in all selected storefronts ([review status](https://developer.apple.com/help/app-review/after-submitting-for-review/review-status/)). This RFC adds no other time estimate.

### Go-live checklist

Work the list in order. A step marked **Jack** needs his decision, his Apple sign-in, or his legal say. A step marked **Assistant** is the assistant's work, and Jack approves what it produces before it goes anywhere. This is an order, not a schedule.

| # | Step | Owner |
| --- | --- | --- |
| 1 | Answer the open questions in this PR, then merge it | Jack |
| 2 | Finish RFC 0012: set the App Store URL in PR #198, test the private preview, merge to `dev` | Assistant builds, Jack tests and approves |
| 3 | **Backend readiness, [#169](https://github.com/jackroseman/pushup-counter/issues/169). Required. Blocks sending to Apple.** It checks that the free services we run on can take public traffic and decides what, if anything, to pay for. It has its own RFC | Assistant writes it, Jack decides spending |
| 4 | Check the Account Holder has no pending agreement in App Store Connect, under Business | Jack |
| 5 | Declare EU trader status, and the content rights declaration | Jack |
| 6 | Confirm the Supabase email sign-in provider is off on production and staging | Jack, with the assistant's step-by-step |
| 7 | Draft subtitle, description, keywords, age rating answers, privacy label answers, and review notes that explain the required account | Assistant drafts, Jack approves each |
| 8 | Capture and size the store screenshots | See question 2 |
| 9 | In TestFlight Test Information, set the feedback email and beta contact to `help@reproyale.app`, add the `https://reproyale.app/privacy` URL, and replace the stale description | Jack signs in, assistant supplies the text |
| 10 | Open the `dev` to `main` release PR and explain what merging does | Assistant opens, Jack merges |
| 11 | Start one production build, with Jack's OK, and the build count checked first | Assistant, after Jack's OK |
| 12 | Install that exact build from TestFlight and run the test list below | Jack |
| 13 | Fill the 1.0 store version: version string, build, text, URLs, screenshots, categories, age rating, privacy answers, free price, United States, copyright, release setting, review notes | Assistant fills, Jack approves each piece |
| 14 | Final summary, then Jack's go-ahead. Submit for review. If Apple asks for Jack's sign-in or two-factor code at Submit, Jack does that click | Assistant prepares, Jack approves and clicks if asked |
| 15 | After approval, release, check the listing and the Update button, watch crash reports, and keep the OTA policy | Jack releases if manual, assistant checks |

Step 9 can happen any time and does not wait for the rest.

### Test list for step 12

- A new install is gated on Sign in with Apple and a username. There is no signed-out path into Today.
- A set uploads, and Recent, All Sets, and Today agree.
- Camera permission shows the TrueDepth text. Declining the camera fails with a clear message.
- The app works with notifications off.
- Settings, Delete account removes the account and the app confirms it.
- Privacy Policy, Support, and Contact support open from Settings.
- Report and block both work on another person.
- The review notes work as written: sign in with Apple, then place the phone face up on the floor and do push-ups over it.

## Data model and RPC/view changes

This RFC changes no database object. Business rules stay where they are. The listing, review notes, and declarations live in App Store Connect and in this checklist.

## Testing

The test list above runs on the exact build Apple will review. Behavior tests for deletion, block, report, and the update check already live in CI with their own RFCs. This RFC adds no new test code.

## Rollout and migration

- Merging this RFC changes only documentation.
- The assistant sends nothing to Apple until step 14 and Jack's go-ahead. Jack makes the declarations in steps 4 and 5.
- A production build is required unless question 1 says otherwise. The assistant checks the month's iOS build count first and does not start a build without Jack's OK.
- Production database changes ship only when the release PR merges to `main`.
- TestFlight testers keep their installs. The App Store app is the same bundle id.
- `reproyale.vercel.app` keeps serving older builds, and nothing new points at it.

## Alternatives

- **Stay on TestFlight only.** TestFlight remains the place to test, but it does not meet the goal of #104.
- **Submit the 1.0 placeholder as it is.** Rejected. Its URLs, screenshots, age rating, categories, and privacy answers are empty, and its version does not match the binary.
- **Fold #169 into this RFC.** Rejected. It makes spending decisions and needs its own review. This RFC lists it as a required step.
- **Add a crash reporting SDK first.** Rejected for the first launch. It adds a third party to the privacy label and policy and something to maintain.
- **Drop steps to shorten the list.** Review notes, the privacy label, the age rating, and the declarations are required by Apple, so none can go. The checklist holds only steps Apple or the app needs.

## Open questions

1. **Which build does Apple review?**
   - Options: (a) Send build 8 as it is, and let the update alert arrive as an over-the-air update. No new build. Apple reviews a binary that lacks the alert code. (b) Make one new production build of 1.3.3 that contains the alert and the App Store URL, and send that.
   - Recommended: (b). Apple reviews exactly what people install, and RFC 0012 says the alert ships in the review build. It uses 1 of the 8 remaining December iOS builds.
2. **Who takes the screenshots?**
   - Options: (a) Jack takes them on his iPhone from a test account, and the assistant checks the size and crops. (b) The assistant builds them from design frames.
   - Recommended: (a). This box has no iPhone or simulator, and Apple wants screenshots of the app in use. The assistant gives Jack the list of screens to capture.
3. **Who releases the app after Apple approves it?**
   - Options: (a) It goes live the moment Apple approves. (b) Jack presses a release button after approval.
   - Recommended: (b). Approval time is not under our control, and one tap keeps the go-live day his choice. It is one setting on the version, with nothing to maintain.
4. **What is the EU trader status?**
   - Options: (a) Not a trader, because the app is free and earns nothing. (b) Trader, which means giving Apple a business address and phone number.
   - Recommended: (a) while the app is free and has no income, and revisit if that changes. Apple does not decide this for us. Ask a lawyer if unsure.
5. **Do we add a crash reporting tool before launch?**
   - Options: (a) No. Use App Store Connect crash reports and the admin dashboard. (b) Yes, add one.
   - Recommended: (a). A tool adds a new data recipient to the privacy label and policy and one more thing to maintain.
6. **What name goes on the copyright line?**
   - Options: (a) "2026 Jack Roseman". (b) A business name.
   - Recommended: (a), since the app is run under Jack's name, as the privacy policy says.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-29 | Draft opened from #104 with an audit of `origin/dev` and a read-only App Store Connect look. | Grok Bot |
| 2026-11-29 | Required Sign in with Apple accepted in [RFC 0004](0004-require-account-creation.md) and implemented. Review notes carry the RFC 0004 justification. | Jack |
| 2026-11-29 | Sign in with Apple token revoke is tracked in [#107](https://github.com/jackroseman/pushup-counter/issues/107) and is needed before the first submission. It has shipped. | Jack |
| 2026-12-01 | First listing: free, no purchases. United States only. Name stays **Rep Royale: Push-up Battles**. Minimum iOS stays 26. Screenshots only, no app preview video. Health & Fitness primary, Sports secondary. | Jack |
| 2026-12-01 | The assistant does the launch work. Jack signs off on each piece, including the final submit, and does the steps that need his Apple sign-in, two-factor code, or a new legal agreement. | Jack |
| 2026-12-03 | The public site moved to `reproyale.app` and the public contact became `help@reproyale.app`. | Jack |
| 2026-12-06 | `help@reproyale.app` is the only contact address. The listing privacy, support, and marketing URLs use `reproyale.app` pages. TestFlight contact fields move to `help@reproyale.app`. `reproyale.vercel.app` keeps serving older builds and nothing new uses it. | Jack |
| 2026-12-06 | RFC 0012 update alert ships in the App Store review build. The App Store URL is set once, in the app. | Jack |
| 2026-12-06 | [#169](https://github.com/jackroseman/pushup-counter/issues/169) stays a separate RFC and is a required step that blocks the submission. Merging this RFC confirms it. | Grok Bot |
| 2026-12-06 | Revision: re-audit of `origin/dev` at `265a777`, `origin/main` at `4e4d619`, the public pages, and App Store Connect (GET only). Checklist reordered with owners. No agreements accepted, no builds started, nothing submitted. | Grok Bot |
