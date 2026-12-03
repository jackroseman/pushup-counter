---
rfc: 5
title: "Launch Rep Royale on the App Store"
status: Draft
author: "Grok Bot"
created: 2026-11-29
updated: 2026-12-01
issues: [104]
owner: "Jack Roseman"
---

# RFC 0005: Launch Rep Royale on the App Store

> **Update, Dec 3, 2026.** The public host and contact in this RFC have changed. Jack bought `reproyale.app` and moved the site there (#164, #179), and the public contact is now `help@reproyale.app`. Wherever this RFC names `reproyale.vercel.app` or the earlier personal contact address, read `reproyale.app` and `help@reproyale.app`. The earlier host still serves invite links. The decision log below is kept as it was.

## In plain words

This is the plan for listing Rep Royale on the public App Store. The app is already on TestFlight as 1.3.2, and people already have to sign in with Apple, but the store listing is still an empty version 1.0 that has never been submitted for App Store review. Jack has already decided the first listing will be free with no purchases, United States only, named Rep Royale: Push-up Battles, require iOS 26, use screenshots only with no app preview video, put privacy and support pages on reproyale.vercel.app with public contact email jackroseman33@yahoo.com, and use Health & Fitness as the primary category with Sports as secondary. Jack’s hype video is for social and website marketing only, not the store listing. There are no open product questions left. After this RFC is accepted, the assistant does the launch work (listing text, screenshots, age rating, pricing and countries, privacy label answers, review notes, build selection, and submission). Jack signs off on each piece before it goes live, including the final submit. Steps that need Jack’s Apple sign-in, two-factor authentication, or a new legal agreement stay with Jack. Accepting this RFC does not submit the app, start a build, or change the app people use today.

## Summary

This is the go-live plan and checklist for listing Rep Royale on the public App Store. It is a process and compliance RFC, not a new feature. It records the current Apple requirements, with links to official sources, and an audit of the repo and App Store Connect as of the evening of December 1, 2026 (America/New_York).

The app is already in App Store Connect (id `6829467517`, bundle `com.jackroseman.pushupcounter`). It has never been submitted for App Store review. The store listing is still version **1.0** in `PREPARE_FOR_SUBMISSION`, with almost all required metadata empty. Production and TestFlight are on **1.3.2** (build 7). Required Sign in with Apple ([RFC 0004](0004-require-account-creation.md), [#100](https://github.com/jackroseman/pushup-counter/issues/100), implemented in [PR #112](https://github.com/jackroseman/pushup-counter/pull/112)) has already shipped to `main`. Database hardening ([RFC 0003](0003-database-hardening.md), [#102](https://github.com/jackroseman/pushup-counter/issues/102), implemented in [PR #111](https://github.com/jackroseman/pushup-counter/pull/111)) has also shipped.

On December 1, 2026 (America/New_York), Jack accepted the product decisions recorded in the decision log, including the public contact email and screenshots only, with no app preview video, for the first listing. The assistant does the launch work; Jack signs off on each piece before it goes live, including the final submit. Steps that need Jack’s Apple sign-in, two-factor authentication, or a new legal agreement stay with Jack. There are no open product questions left.

This RFC does not submit anything to App Store Connect, accept any agreement, start a build, or merge itself. Implementation and the first store submission happen only after this RFC is accepted and Jack has agreed to each irreversible step.

Related work, which this RFC does not take over:

- [#100](https://github.com/jackroseman/pushup-counter/issues/100) / [RFC 0004](0004-require-account-creation.md) / [PR #105](https://github.com/jackroseman/pushup-counter/pull/105) / [PR #112](https://github.com/jackroseman/pushup-counter/pull/112): required Sign in with Apple, already implemented.
- [#102](https://github.com/jackroseman/pushup-counter/issues/102) / [RFC 0003](0003-database-hardening.md) / [PR #103](https://github.com/jackroseman/pushup-counter/pull/103) / [PR #111](https://github.com/jackroseman/pushup-counter/pull/111): database hardening, already implemented.
- [#107](https://github.com/jackroseman/pushup-counter/issues/107): revoke the Sign in with Apple token when someone deletes their account. Jack has already said this is needed before the first App Store submission.
- [#130](https://github.com/jackroseman/pushup-counter/issues/130): after launch, the in-app update prompt should send people to the App Store instead of TestFlight. That is post-launch work, with its own RFC still needed.

## Problem and evidence

Jack asked for a launch ticket and an RFC after the required-account discussion on #100 raised App Store Review as a go-live concern:

> That’s a great point about go live. Let’s create a ticket for launching in the App Store. This will be our go live plan and checklist. I do not know the requirements to get in the App Store so this ticket will require an RFC on how to get there

That request is logged as [#104](https://github.com/jackroseman/pushup-counter/issues/104). No earlier issue is a public App Store launch plan.

Evidence for the current state comes from three places, all re-checked on December 1, 2026 (America/New_York):

- Apple’s official documentation, cited inline. Guidelines last updated October 16, 2026.
- The repo on `origin/dev` at `562fbcc` (merge of [PR #148](https://github.com/jackroseman/pushup-counter/pull/148)), and `origin/main` at `8caced2`, both at app version 1.3.2.
- A read-only look at App Store Connect through the existing API helper. Nothing was created, edited, or submitted.

## Goals and non-goals

**Goals**

- Give Jack a single checklist of what Apple requires, what we already have, and what is still missing, with owners.
- Record the product decisions that change the store listing. Those are now accepted. There are no open product questions left.
- Describe the release path from `dev` to a public listing, including builds, versioning, OTA policy after launch, and monitoring.
- Have the assistant do the launch work, with Jack signing off on each piece before it goes live, including the final submit. Steps that need Jack’s Apple sign-in, two-factor authentication, or a new legal agreement stay with Jack.

**Non-goals**

- Submitting the app, accepting agreements, or starting an EAS build in this PR or as a side effect of merging it.
- Writing the final privacy policy, support page, store description, or screenshots in this PR. Those are implementation work after acceptance.
- Re-opening the product decisions already made in RFC 0003 and RFC 0004.
- Implementing [#107](https://github.com/jackroseman/pushup-counter/issues/107) or [#130](https://github.com/jackroseman/pushup-counter/issues/130) in this PR.
- Android, alternative app marketplaces, or a paid/IAP business model.
- Legal advice. Where EU trader status, trademark, or privacy law comes up, this RFC flags the decision and points at Apple’s pages; Jack should use counsel if he is unsure.

## User experience

### What a new customer should see

1. They find **Rep Royale: Push-up Battles** on the App Store, with an accurate name, subtitle, icon, description, screenshots that show the app in use, a privacy nutrition label, a privacy policy link, and a support link.
2. They download a free app, with no In-App Purchases, in the United States.
3. On first launch they sign in with Apple and pick a username, then can count push-ups on a supported iPhone, with a clear camera permission string. Notifications stay optional.
4. They can delete their account from Settings. A privacy policy link is easy to find in the app, not only on the store page. Deleting the account also revokes the Sign in with Apple token once [#107](https://github.com/jackroseman/pushup-counter/issues/107) has shipped.
5. Friends, challenges, usernames, and display names are covered by block, report, and a published way to reach us.

### What Jack should see when we are ready to submit

1. A production build of the agreed version is in TestFlight, and Jack has tested it. Review notes no longer say that no account is needed.
2. App Store Connect version metadata is complete: listing, privacy answers, age rating, category, copyright, content rights, URLs, screenshots, and review notes that follow the RFC 0004 justification for required Sign in with Apple.
3. [#107](https://github.com/jackroseman/pushup-counter/issues/107) has shipped, or Jack has explicitly changed that requirement.
4. The assistant has filled in the listing. Jack has signed off on each piece, completed any Apple sign-in, two-factor, or new legal-agreement steps, and signed off on the final submit. This RFC does not do that work itself.

## Proposal

Work through the checklist below. Status values:

| Status | Meaning |
| --- | --- |
| Done | In the repo, in App Store Connect, or both, with evidence |
| Partial | Started, but not enough to submit |
| Missing | Required or strongly needed, and not present |
| Unknown | Could not confirm from the repo or a read-only App Store Connect look |
| N/A | Not required unless a decision below changes it |

Owners: the **assistant** does the launch work (listing text, screenshots, age rating, pricing and countries, privacy label answers, review notes, build selection, and submission). **Jack** signs off on each piece before it goes live, including the final submit. Steps that need Jack’s Apple sign-in, two-factor authentication, or a new legal agreement stay with Jack.

### A. Agreements, pricing, availability, and compliance

| Item | Status | Owner | Evidence and notes |
| --- | --- | --- | --- |
| Apple Developer Program License Agreement (free apps) | Partial | Jack | The app is already on TestFlight, so the developer program agreement has been accepted at some point. Jack should confirm in App Store Connect → Business that no updated terms are waiting for the Account Holder. [Sign and update agreements](https://developer.apple.com/help/app-store-connect/manage-agreements/sign-and-update-agreements/) |
| Paid Apps Agreement, tax, and banking | N/A | Jack only | Jack decided the first listing is free with no In-App Purchases, so the Paid Apps Agreement, tax, and banking are not required for launch. [Workflow: accept the agreement, and enter tax and banking information](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-workflow/) |
| EU Digital Services Act trader status | Missing / Jack must declare | Jack only | Apple requires a trader-status declaration even if the app is not sold in the EU. If we are a trader and we distribute in the EU, Apple publishes verified contact information on the product page. Verification uses two-factor authentication. Apple cannot decide the status for us. [DSA trader requirements](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/) |
| App availability (countries) | Missing (decision: United States only) | Assistant sets, Jack signs off | Jack decided the first listing is United States only. The availability API still returned no configured resource, so this must be set in App Store Connect before submit. Trader status must still be declared by Jack if that step needs his Apple sign-in or a new legal agreement. Extra forms for other regions (South Korea organization enrollment, China mainland, Vietnam) are not needed until we add territories later. [Required properties](https://developer.apple.com/help/app-store-connect/reference/app-information/required-localizable-and-editable-properties/) |
| Price | Partial (decision: free) | Assistant confirms, Jack signs off | Jack decided the first listing is free with no In-App Purchases. An `appPriceSchedule` exists for the app, but the price points could not be read from this API key. Confirm it is $0 before submit |
| Content rights | Missing | Jack | `contentRightsDeclaration` is empty on the app. Jack must declare that we have the rights to the icon, name, and in-app content. [Guideline 5.2](https://developer.apple.com/app-store/review/guidelines/#intellectual-property) |
| Export compliance (encryption) | Partial | Assistant prepares, Jack confirms | `ITSAppUsesNonExemptEncryption` is `false` in `app.json`, and every TestFlight build has `usesNonExemptEncryption: False`. We still have to answer the questionnaire in App Store Connect for the store version. Typical HTTPS-only apps use Apple’s exempt path. [Determine and upload app encryption documentation](https://developer.apple.com/help/app-store-connect/manage-app-information/determine-and-upload-app-encryption-documentation/) |
| Age rating questionnaire | Missing | Assistant fills in, Jack signs off | Every field on `ageRatingDeclarations` is empty, so there is no rating yet. This is required. Answers should reflect usernames, friends, challenges, and user-generated content controls. [Set an app age rating](https://developer.apple.com/help/app-store-connect/manage-app-information/set-an-app-age-rating/) |
| Primary / secondary category | Missing (decision recorded) | Assistant fills in, Jack confirms | Jack decided Health & Fitness as primary and Sports as secondary. Both category relationships are still empty in App Store Connect and must be filled before submit. Store copy should stay about counting and competing, not medical diagnosis or treatment |
| Copyright | Missing | Jack | Version 1.0 `copyright` is empty. Needs a year and the legal name Jack wants shown |
| Standard Apple EULA vs custom | Done enough | Jack if he wants a custom license | No custom EULA is attached, so Apple’s standard EULA would apply. That is acceptable for launch |

### B. App Store listing metadata

Sources: [Required, localizable, and editable properties](https://developer.apple.com/help/app-store-connect/reference/app-information/required-localizable-and-editable-properties/), [Platform version information](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/), [Guideline 2.3 Accurate Metadata](https://developer.apple.com/app-store/review/guidelines/#accurate-metadata), [Submit an app](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-app/).

| Item | Status | Owner | Evidence and notes |
| --- | --- | --- | --- |
| App name (max 30 characters) | Done enough (decision: keep current name) | Jack | Jack decided to keep **Rep Royale: Push-up Battles**, already in App Store Connect (28 characters, locale `en-US`). `app.json` uses **Rep Royale**. This is not a trademark opinion; the words “Rep Royale” also appear on gym apparel from other sellers |
| Subtitle | Missing | Assistant drafts, Jack approves | `subtitle` is empty |
| Description (max 4,000 characters, plain text) | Missing | Assistant drafts, Jack approves | Store version description is empty. The TestFlight description still says the app uses the “proximity sensor”, which is outdated after RFC 0002 / PR #97 and would fail Guideline 2.3 if copied over |
| Keywords (100 bytes) | Missing | Assistant drafts, Jack approves | Empty. Do not include other apps’ or companies’ names, or repeat the app or developer name |
| Support URL | Missing (host and contact decided) | Assistant builds the page, Jack approves | Store `supportUrl` is empty. Jack decided the support page will live at `https://reproyale.vercel.app/support`, with public contact email `jackroseman33@yahoo.com` (also the App Store support contact). The site today is only the invite landing and TestFlight join page |
| Marketing URL | Optional | Jack | Empty. Not required |
| Privacy policy URL | Missing (host and contact decided) | Assistant drafts, Jack approves | Empty on the App Store listing and on the TestFlight localization. Jack decided the policy will live at `https://reproyale.vercel.app/privacy`, with public contact email `jackroseman33@yahoo.com`. Also required inside the app (section C) |
| Privacy choices URL | Optional | — | Empty. Not required |
| Screenshots | Missing | Assistant produces, Jack approves | The 1.0 localization has **zero** screenshot sets. Apple currently requires at least one screenshot for **iPhone with Dynamic Island (medium display)**. Accepted portrait sizes include 1179 × 2556 and 1206 × 2622. Up to 10 images, JPEG or PNG, no alpha. iPad screenshots are not required because `supportsTablet` is `false`. iPhone Duo screenshots are not required until April 2027 for apps using the iOS 27.1 SDK. [Screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/). Guideline 2.3.3: screenshots must show the app in use, not only a logo or splash. `docs/rebrand/frames/` are design frames, not store-sized screenshots |
| App preview video | N/A for the first listing | — | Jack decided the first listing is screenshots only, with no app preview video. His 30-second hype video (1280 × 720, 60 fps, H.264) is 100% motion graphics and is for social and website marketing only, not the store listing. A preview can be added in a later store update if he wants one. [App preview specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/app-preview-specifications/) |
| Icon | Partial | Assistant, Jack reviews | `assets/icon.png` is 1024 × 1024 RGB PNG (no alpha). Human Interface Guidelines still need a pass for marketing quality (no baked-in rounded corners, no extra effects that fight the system mask) |
| What’s New | N/A for a first release | Assistant on later updates | Required for version updates only |
| App review information and notes | Missing / stale | Assistant drafts, Jack confirms | The App Store version has no review detail. TestFlight notes still say “No account is needed. Solo push-up counting works without signing in,” and `demoAccountRequired` is false. That is no longer true: RFC 0004 has shipped, and Welcome’s only action is Sign in with Apple. Those notes must be rewritten before any new Beta or App Store review, using the justification already accepted in RFC 0004 (challenges, friends, the weekly league, and history across devices). Because email/password is not a sign-in method, the notes should tell Review to use Sign in with Apple. [Before You Submit](https://developer.apple.com/app-store/review/guidelines/#before-you-submit) |
| Store version number vs shipping binary | Missing | Assistant, Jack approves the number | The only App Store version is **1.0**, created November 1, 2026, with no build attached. Production and TestFlight are on **1.3.2**. Do not submit 1.0. Edit the existing version’s version string to the build we actually ship, or create a new version; then attach that build |

### C. Privacy, Sign in with Apple, and account deletion

Sources: [Guideline 5.1](https://developer.apple.com/app-store/review/guidelines/#privacy), [5.1.1(v) account deletion help](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/), [App Privacy details](https://developer.apple.com/app-store/app-privacy-details/), [Manage app privacy](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/), [Sign in with Apple HIG](https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple).

| Item | Status | Owner | Evidence and notes |
| --- | --- | --- | --- |
| Privacy policy URL in App Store Connect | Missing | Assistant drafts, Jack approves | Required to submit. Policy must say what we collect, how, all uses, third parties (at least Supabase, Expo, and Apple), retention and deletion, and how to revoke consent. [Guideline 5.1.1(i)](https://developer.apple.com/app-store/review/guidelines/#privacy) |
| Privacy policy link inside the app | Missing | Assistant | Settings has Profile, Sign out, and Delete account, and no privacy or support link. 5.1.1(i) requires a link in the app in an easily accessible place, not only on the store page |
| App Privacy “nutrition label” | Missing | Assistant drafts answers, Jack approves | Required to submit a new app. Could not read any privacy answers through the API, and the listing has no policy URL, so treat this as unfilled. Draft must cover data we actually collect (below) and any third-party SDK practice |
| Camera / TrueDepth purpose string | Done | Assistant (already in repo) | `NSCameraUsageDescription` in `app.json`: the front TrueDepth camera measures how far the face is from the phone to score depth; “No images are stored or uploaded.” That matches the native module (`modules/pushup-sensors/ios`, `ARFaceTrackingConfiguration`) |
| Face / depth data leaving the device | Partial (must be disclosed) | Assistant documents, Jack approves the policy and label | Images are not uploaded. Signed-in set backup does upload face-distance traces and per-rep distances (`toSetPayload` in `src/backend/sync.ts`, `uploadReps` / `uploadTrace` in `src/core/counting.ts`): timestamps, bottom/top distance in meters, `faceLostAtBottom`, `depthInferred`, a downsampled distance trace, and a calibrated top distance. That is depth / facial-mapping data. [Guideline 5.1.2(vi)](https://developer.apple.com/app-store/review/guidelines/#data-use-and-sharing) forbids using ARKit, Camera, or depth data for marketing, advertising, or use-based data mining. The policy and nutrition label must say this data is for scoring and backup only. Likely nutrition-label types include identifiers, user ID, (if collected) name and email from Sign in with Apple, fitness / workout history, and other data for the distance trace. Confirm against Apple’s [data type list](https://developer.apple.com/app-store/app-privacy-details/) when filling the form. No analytics SDK is in `package.json` |
| Account deletion in the app | Partial | Assistant via [#107](https://github.com/jackroseman/pushup-counter/issues/107) | Settings → Delete account calls `delete_my_account()`, which deletes the `auth.users` row and cascades profile data. The confirmation copy explains what is removed. That meets the in-app deletion rule in 5.1.1(v). Apple also says apps that use Sign in with Apple should revoke tokens with the Sign in with Apple REST API. That is still not done. Jack already decided this is a follow-up ([RFC 0004](0004-require-account-creation.md) question 5) and later said on [#107](https://github.com/jackroseman/pushup-counter/issues/107) that it is needed before the first App Store submission |
| Sign in with Apple as the login | Done in the app; Auth dashboard not confirmed from here | Assistant confirmed the app; Jack or a later read-only check for Auth | The app only offers Sign in with Apple, and RFC 0004 made that sign-in required before Today. Guideline 4.8 is satisfied because we do not use a third-party social login that would also require another equivalent option. RFC 0003 decided to disable the email/password provider in Supabase Auth as part of [PR #111](https://github.com/jackroseman/pushup-counter/pull/111). That is a dashboard setting, not a SQL migration. This audit did not change or re-read those dashboard settings, so treat the toggle itself as **Unknown** and confirm it on staging and production before submit |
| Required account | Done in the shipping app | Already shipped | Not an open question anymore. See the decision log and section E |
| Push notification permission | Done enough | Assistant | Notifications are optional. The app must not require them to use core features ([Guideline 5.1.2(i)](https://developer.apple.com/app-store/review/guidelines/#data-use-and-sharing)). Current prompts and Settings match that |
| Tracking / ATT | N/A | — | No App Tracking Transparency usage or advertising SDK found |

### D. User-generated content, safety, and health claims

Sources: [Guideline 1.2](https://developer.apple.com/app-store/review/guidelines/#user-generated-content), [Guideline 1.4.1](https://developer.apple.com/app-store/review/guidelines/#physical-harm).

User-generated content in the app today includes usernames, display names (1–40 characters, no profanity filter), and social graph / challenge participation. Profile photos are not shipped (RFC 0001 is still a draft). Guideline 1.2 requires all four of: a filter for objectionable material, a report mechanism with timely responses, the ability to block abusive users, and published contact information.

| Item | Status | Owner | Evidence and notes |
| --- | --- | --- | --- |
| Filter objectionable material | Partial | Assistant | Usernames are limited to `^[a-z0-9_]{3,20}$`. That is a format check, not a content filter; slurs can still fit. Display names have only a length check |
| Report offensive content | Missing in the UI | Assistant | `set_flags` exists in the database so a participant can flag a set, but no screen in `src/` calls it, and there is no “Report user” or “Report content” action. Friend screens offer Remove and Block only |
| Block abusive users | Done | Assistant (already in repo) | `block_user` / `unblock_user` are in the friend screens |
| Published contact information | Missing (contact decided) | Assistant + Jack | No support URL, no in-app contact, and no contact on `reproyale.vercel.app` yet. Pages will go on that host and will use public contact email `jackroseman33@yahoo.com`, which is also the App Store support contact |
| Health / fitness claims | Partial | Assistant, Jack approves copy | Counting push-ups and describing form (Full / Good / didn’t count) is a fitness feature, not a medical device. Guideline 1.4.1 is about medical accuracy claims (blood pressure, and so on). Store copy and the in-app voice should not claim medical diagnosis or treatment, and should not overstate accuracy. Prefer “counts and scores depth from the TrueDepth camera” over medical language. Category is Health & Fitness primary, Sports secondary |

### E. Product and review readiness

| Item | Status | Owner | Evidence and notes |
| --- | --- | --- | --- |
| App completeness (Guideline 2.1) | Partial | Assistant + Jack | The app works on TestFlight. Backend services must be up during review. Review notes should explain the floor-phone setup, TrueDepth, and required Sign in with Apple |
| Required Sign in with Apple (Guideline 5.1.1(v)) | Done in the app; review notes stale | Assistant drafts notes, Jack approves | RFC 0004 is implemented on `dev` and `main`. Welcome’s only action is the native Sign in with Apple button, then a required username. The 5.1.1(v) risk is real: counting already works on the phone, and Apple may treat that as the core feature. The accepted justification is in RFC 0004: the core product is account-based competition (challenges, friends, the weekly league, and history across devices). Screenshots and the listing should show that product, not only the counter. TestFlight notes still describe the old optional sign-in and must be rewritten before a new review |
| Minimum iOS | Done in current binaries (decision: keep 26.0) | Jack | Jack decided to keep iOS 26 as the minimum for the first store version. `ios.deploymentTarget` is `26.0`. TestFlight 1.3.0 build 5, 1.3.1 build 6, and 1.3.2 build 7 all report `minOsVersion: 26.0`. Lowering it later is a separate, native change |
| Hidden or unpublished features (2.5.19) | Attention at submit time | Assistant | Review notes and the binary should match. Post-launch OTAs must not add hidden features (section F) |
| Accessibility nutrition label | Unknown / likely optional | Assistant can draft later | App Store Connect has accessibility fields. They were not filled. RFC 0006 (large text) has shipped and is not treated as a store-metadata blocker here |
| TestFlight beta status | Partial | Jack watches, Assistant can re-check | **1.3.2 build 7**: uploaded November 30, 2026 at 8:54 PM Eastern; internal testing is on; external state is `READY_FOR_BETA_SUBMISSION` (not yet submitted for external Beta App Review). **1.3.1 build 6**, which was waiting for Beta App Review when this RFC was first written, is now `APPROVED` and in external beta testing. A store submission should use a production build Jack has actually tested, which may be build 7 or a later one after launch blockers land. Do not attach build 7 to a store version while TestFlight notes still say no account is needed |

### F. Release engineering

Source in the repo: [docs/RELEASING.md](../RELEASING.md).

| Item | Status | Owner | Evidence and notes |
| --- | --- | --- | --- |
| Production build via EAS | Done as a path; each build needs a new OK | Jack must OK every build | `eas.json` production profile uploads to App Store Connect app `6829467517`. Merges to `main` run `scripts/eas-ship.sh production` after `checks`. A native change starts `.eas/workflows/build-production.yml` (1 of 15 monthly free-plan builds) and an upload to TestFlight, then an OTA for the new runtime. A JS-only change is an OTA only. The Expo team is `jackroseman33s-team` on the free plan. **Do not start a build unless Jack has agreed to that build** |
| Version strategy | Done as a path | Assistant, automated on release PRs | Production `runtimeVersion` is `appVersion` (`expo.version` in `app.json`, currently `1.3.2`). A native change on a version that already has a store build must bump the patch; the release-PR workflow does that. Do not bump by hand. The first App Store version string should match the binary we submit (not 1.0) |
| `dev` → `main` release | Done as a path | Jack merges the release PR | `scripts/release.sh` opens or updates the release PR and never merges it. Jack merges with a **merge commit** after `checks`. The release PR must list `Closes #N` for issues it ships, including #104 when the launch work actually ships. Staging migrations already apply on `dev`; production migrations apply when that release merges to `main`. Prod data is not touched until then |
| First store submission | Missing (manual, after metadata) | Assistant prepares and submits after Jack signs off | CI ships to TestFlight, not to the App Store. After the production build is in App Store Connect, the assistant attaches it, completes metadata, and prepares Add for Review / Submit for Review. Nothing is submitted until Jack has signed off on the final submit. If Apple requires Jack’s sign-in or two-factor authentication to click Submit, Jack does that click after signing off. [Submit an app](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-app/). Required role: Account Holder, Admin, or App Manager |
| Review timeline (Apple’s published figures only) | n/a | — | “App Review works around the clock with the goal of reviewing at least 50% of submissions in less than 24 hours and 90% in less than 48 hours.” Submissions with little prior review history, required documentation, or complex issues may take longer. After approval, “it can take up to 24-hours for your app to appear on all selected storefronts.” [Track a submission’s review status](https://developer.apple.com/help/app-review/after-submitting-for-review/review-status/), [After You Submit](https://developer.apple.com/app-store/review/guidelines/#after-you-submit). This RFC does not add any other time estimate |
| Version release and phased release | Configured default: after approval | Jack | The 1.0 version is `releaseType: AFTER_APPROVAL` (it goes live when approved, unless we change this). [Phased release](https://developer.apple.com/help/app-store-connect/update-your-app/release-a-version-update-in-phases/) is for automatic updates of a version already on the store, over seven days, and can be paused. It is not a substitute for the first listing. Recommend using it on later updates |
| Post-launch OTA policy | Proposal, not yet a written policy | Jack approves the policy | [Guideline 2.5.2](https://developer.apple.com/app-store/review/guidelines/#software-requirements) says apps may not download or execute code that introduces or changes features or functionality. [Guideline 2.5.19](https://developer.apple.com/app-store/review/guidelines/#software-requirements) forbids hidden or undocumented features. **Proposed policy:** after launch, OTAs on the production channel are limited to bug fixes, copy, and layout within already-reviewed functionality. New features, new permission usage, or anything that would have changed what App Review saw go in a new store version. Rollouts may use `eas update --rollout`. Do not publish a production OTA that would surprise Review. Dev-channel OTAs stay unchanged |
| Monitoring | Partial | Assistant can extend later | No crash or analytics SDK is in `package.json`. After launch, use App Store Connect / Xcode crash reports and the Expo updates dashboard at minimum. Adding a crash reporter is not required to submit, but we will have little signal without it |
| In-app update prompt after launch | Post-launch, not a submit blocker | Later RFC | [#130](https://github.com/jackroseman/pushup-counter/issues/130) should, after launch, send people to the App Store instead of TestFlight. It still needs its own RFC |

### G. Recommended order of work (after this RFC is accepted)

This is an order, not a schedule.

1. Land accepted work that we agree is needed before the public listing: privacy and support pages on `reproyale.vercel.app` (public contact `jackroseman33@yahoo.com`), an in-app privacy link, a minimal Guideline 1.2 report/contact/filter package, [#107](https://github.com/jackroseman/pushup-counter/issues/107) (Sign in with Apple token revocation), rewritten TestFlight and App Review notes, and confirmation that the email/password Auth provider is off.
2. The assistant drafts store metadata, nutrition-label answers, age-rating answers, and review notes that follow RFC 0004. Jack signs off on the words before they go into App Store Connect.
3. The assistant takes store-sized iPhone screenshots from a current production or TestFlight build. Show challenges, friends, and the league, not only the counter. Do not make an app preview for the first listing. Jack signs off before the screenshots go on the listing.
4. The assistant selects the binary to ship. If a new production build is needed, get Jack’s OK, merge the `dev` → `main` release PR if needed, and let CI produce or reuse the production build.
5. The assistant fills App Store Connect (edit the 1.0 version to the shipping version or add a new version, set the free price, United States availability, category, metadata, screenshots, and privacy answers). Jack signs off on each piece. Jack completes any step that needs his Apple sign-in, two-factor authentication, or a new legal agreement (for example agreements, DSA trader status, and content rights if they require that).
6. Jack tests the exact build and signs off on the final submit. The assistant then submits for App Review. If Apple requires Jack’s sign-in or two-factor authentication to click Submit, Jack does that click after signing off.
7. After approval, confirm the app appears on the selected storefronts, watch crash reports, follow the OTA policy, and point [#130](https://github.com/jackroseman/pushup-counter/issues/130) at the App Store.

## Data model and RPC/view changes

This RFC does not change the database. Launch metadata, store pages, and review notes live outside the schema.

Follow-up implementation, if accepted, may need small changes:

- Sign in with Apple token revocation when `delete_my_account` runs, in [#107](https://github.com/jackroseman/pushup-counter/issues/107) (server-side; exact shape in that work).
- A report RPC and a place to store and review reports, if we do not reuse `set_flags`.
- No change to counting rules, and no change to the required-account gate already shipped in RFC 0004.

Business rules stay in the database. The client only fetches, formats, and submits.

## Testing

Before Submit for Review, on the exact production build we will attach:

- A fresh install is gated on Sign in with Apple and a username; there is no signed-out path into Today.
- A signed-in set uploads, and Recent / All Sets / Today agree.
- Camera permission shows the TrueDepth purpose string; declining the camera fails clearly.
- Notifications can stay off and the app still works.
- Settings → Delete account removes the account, with the promised copy; after [#107](https://github.com/jackroseman/pushup-counter/issues/107), the Apple credential is revoked.
- Privacy and support links open from the store listing and from the app.
- Block still works; the new report path (if built) files a report.
- Store screenshots and description match the build (no proximity-sensor copy, no “sign in is optional” copy).
- App Review can follow the notes: use Sign in with Apple, then place the phone face-up on the floor and do push-ups over it.

Database tests already cover `delete_my_account` and `block_user`. New report or revocation behavior gets tests in the same style.

## Rollout and migration

- After this RFC is accepted, the assistant does all launch work: listing text, screenshots, age rating, pricing and countries, privacy label answers, review notes, build selection, and submission. Jack signs off on each piece before it goes live, including the final submit. Steps that need Jack’s Apple sign-in, two-factor authentication, or a new legal agreement stay with Jack. This PR still does not do any of that work.
- Pages on `reproyale.vercel.app` can go live before the store submission, after Jack signs off on the pages.
- In-app privacy links, report UI, and SIWA revocation need a release to `main`. Whether that is a native build or an OTA depends on the fingerprint; do not start a build without Jack’s OK.
- Production database changes, if any, land only when the release PR merges to `main`.
- The first public listing happens only after App Review approval and the chosen release setting.
- Existing TestFlight testers keep the TestFlight app; the store app is the same bundle id, so they do not get a second install.

## Alternatives

- **Stay on TestFlight only.** Rejected as the goal of #104. TestFlight is the right place to keep testing until the checklist is green.
- **Submit the current 1.0 listing as-is.** Rejected. Required URLs, screenshots, age rating, categories, and privacy answers are empty, the version number does not match the shipping app, and the TestFlight notes describe a sign-in model the shipping app no longer has.
- **Fill App Store Connect ad hoc without an RFC.** Rejected. Jack asked for a plan and does not want to discover requirements during submission.
- **Treat required Sign in with Apple as still optional at launch.** Rejected. RFC 0004 was accepted and implemented, and it is on `main`. The remaining work is accurate review notes and the 5.1.1(v) justification already written there, not a new product decision.

## Open questions

None. Jack has answered the product questions needed to accept this plan. Remaining launch work is implementation and Jack’s later OK on irreversible store steps.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-29 | Draft opened from #104. Audit of `origin/dev` at `36c3abc` and a read-only App Store Connect look. No agreements accepted, no builds started, nothing submitted. | Grok Bot |
| 2026-11-29 | Require Sign in with Apple during onboarding. Accepted in [RFC 0004](0004-require-account-creation.md) / [PR #105](https://github.com/jackroseman/pushup-counter/pull/105) and implemented in [PR #112](https://github.com/jackroseman/pushup-counter/pull/112). The earlier RFC 0005 question 4 (“is #100 a launch blocker?”) is closed: required sign-up has shipped. Launch work is the RFC 0004 review notes and 5.1.1(v) justification, not a new product choice. | Jack |
| 2026-11-29 | Sign in with Apple token revocation is not part of RFC 0004, and is tracked as [#107](https://github.com/jackroseman/pushup-counter/issues/107). | Jack |
| 2026-11-29 | On [#107](https://github.com/jackroseman/pushup-counter/issues/107), Jack said token revocation is needed before the first App Store submission. | Jack |
| 2026-11-29 | RFC 0003 database hardening, including Sign in with Apple only, accepted and later implemented in [PR #111](https://github.com/jackroseman/pushup-counter/pull/111). The earlier RFC 0005 question 6 is closed. Confirm the Auth dashboard toggle before submit. | Jack |
| 2026-12-01 | Readiness review: re-audited `origin/dev` at `562fbcc`, `origin/main` at `8caced2`, and App Store Connect read-only. Production / TestFlight are 1.3.2 build 7. Replaced remaining owner mentions that used the old first name with Jack. No agreements accepted, no builds started, nothing submitted. | Grok Bot |
| 2026-12-01 | Jack accepted the recommended product decisions: first listing is free with no In-App Purchases; United States only; keep the name **Rep Royale: Push-up Battles**; keep iOS 26 as the minimum; screenshots only for the first listing (an existing 30-second 1280 × 720, 60 fps, H.264 hype video is not a valid iPhone app preview and may be recut later to Apple’s specifications, with mostly in-app footage); privacy and support pages on `reproyale.vercel.app`; Health & Fitness primary and Sports secondary. The public contact email for those pages and the store listing remains open. | Jack |
| 2026-12-01 | Jack named `jackroseman33@yahoo.com` as the public contact email for the privacy policy, support page, and App Store support contact, closing that question. He also changed the preview decision: the first listing should include screenshots plus his 30-second hype video as an app preview if it can be re-exported to meet Apple’s specifications (accepted iPhone preview resolution, at most 30 fps, 15 to 30 seconds, H.264, mostly in-app footage). The current file is 1280 × 720 at 60 fps and needs a re-export; a content check is in progress. There are no open product questions left. | Jack |
| 2026-12-01 | Content check of the hype video: it is 100% motion graphics with scaled-down simulated app UI beside text cards, no full-screen real capture, an ending card that says “Coming soon to the App Store,” and Team / Streak / League depictions in that simulated UI. The first listing uses screenshots plus an app preview only if it is a real 15-to-30-second in-app screen recording (accepted iPhone preview resolution, at most 30 fps, H.264), for example a set and a challenge, reusing the hype video’s music and pacing. The current hype cut is for social and website marketing, not the store preview. No new open question. | Jack |
| 2026-12-01 | Final preview decision: the first listing uses screenshots only, with no app preview video. The hype video is for social and website marketing only. The earlier conditional plan to record a new in-app preview for the first listing is dropped. | Jack |
| 2026-12-01 | The assistant does all launch work (listing text, screenshots, age rating, pricing and countries, privacy label answers, review notes, build selection, and submission). Jack signs off on each piece before it goes live, including the final submit. Steps that need Jack’s Apple sign-in, two-factor authentication, or a new legal agreement stay with Jack. | Jack |
