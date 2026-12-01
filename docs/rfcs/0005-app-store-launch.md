---
rfc: 5
title: "Launch Rep Royale on the App Store"
status: Draft
author: "Grok Bot"
created: 2026-11-29
updated: 2026-11-29
issues: [104]
owner: "Sunny (Jack Roseman)"
---

# RFC 0005: Launch Rep Royale on the App Store

## In plain words

This is the plan for listing Rep Royale on the public App Store. The app is already on TestFlight, but it has never been submitted for App Store review, and the store listing is still mostly empty. Accepting this RFC does not submit the app, start a build, or change anything in the app you use today. Each irreversible store step still needs Jack's OK.

## Summary

This is the go-live plan and checklist for listing Rep Royale on the public App Store. It is a process and compliance RFC, not a new feature. It records the current Apple requirements, with links to official sources, and an audit of the repo and App Store Connect as of the afternoon of November 29, 2026 (America/New_York).

The app is already in App Store Connect (id `6829467517`, bundle `com.jackroseman.pushupcounter`) and on TestFlight. It has never been submitted for App Store review. The store listing is still version 1.0 in `PREPARE_FOR_SUBMISSION`, with almost all required metadata empty. TestFlight is on 1.3.1 build 6, which is waiting for external Beta App Review.

This RFC does not submit anything to App Store Connect, accept any agreement, start a build, or merge itself. Implementation and the first store submission happen only after this RFC is accepted and Sunny has agreed to each irreversible step.

Related work already in flight, which this RFC does not take over: [#100](https://github.com/jackroseman/pushup-counter/issues/100) (require Sign in with Apple during onboarding; RFC in progress) and [#102](https://github.com/jackroseman/pushup-counter/issues/102) / [PR #103](https://github.com/jackroseman/pushup-counter/pull/103) (database hardening, including Sign in with Apple only).

## Problem and evidence

Sunny asked for a launch ticket and an RFC after the required-account discussion on #100 raised App Store Review as a go-live concern:

> That’s a great point about go live. Let’s create a ticket for launching in the App Store. This will be our go live plan and checklist. I do not know the requirements to get in the App Store so this ticket will require an RFC on how to get there

That request is logged as [#104](https://github.com/jackroseman/pushup-counter/issues/104). No earlier issue is a public App Store launch plan.

Evidence for the current state comes from three places, all checked on November 29, 2026 (America/New_York):

- Apple’s official documentation, cited inline. Guidelines last updated October 16, 2026.
- The repo on `origin/dev` at `36c3abc` (merge of PR #97).
- A read-only look at App Store Connect through the existing API helper. Nothing was created, edited, or submitted.

## Goals and non-goals

**Goals**

- Give Sunny a single checklist of what Apple requires, what we already have, and what is still missing, with owners.
- Agree the product decisions that change the store listing or the binary we submit (price, countries, name, whether #100 is a launch blocker, minimum iOS).
- Describe the release path from `dev` to a public listing, including builds, versioning, OTA policy after launch, and monitoring.
- Name the steps only Sunny can do (agreements, banking if needed, trader self-assessment, Apple two-factor authentication, the actual Submit for Review click unless he later asks otherwise).

**Non-goals**

- Submitting the app, accepting agreements, or starting an EAS build in this PR or as a side effect of merging it.
- Writing the final privacy policy, support page, store description, or screenshots in this PR. Those are implementation work after acceptance.
- Replacing the RFCs for #100 or #102.
- Android, alternative app marketplaces, or a paid/IAP business model, unless a question below changes that.
- Legal advice. Where EU trader status, trademark, or privacy law comes up, this RFC flags the decision and points at Apple’s pages; Sunny should use counsel if he is unsure.

## User experience

### What a new customer should see

1. They find **Rep Royale** (or the agreed name) on the App Store, with an accurate name, subtitle, icon, description, screenshots that show the app in use, a privacy nutrition label, a privacy policy link, and a support link.
2. They download a free app (if question 1 is accepted) in the countries we selected.
3. On first launch they can count push-ups on a supported iPhone, with a clear camera permission string. Notifications stay optional.
4. If they create an account (or are required to, if #100 ships first), they sign in only with Apple, can pick a username, and can delete that account from Settings. A privacy policy link is easy to find in the app, not only on the store page.
5. Friends, challenges, usernames, and display names are covered by block, report, and a published way to reach us.

### What Sunny should see when we are ready to submit

1. A production build of the agreed version is in TestFlight, and Sunny has tested it.
2. App Store Connect version metadata is complete: listing, privacy answers, age rating, category, copyright, content rights, URLs, screenshots, and review notes.
3. Sunny reviews the filled-in listing, completes the items only he can complete, then submits for App Review. This RFC does not do that step.

## Proposal

Work through the checklist below. Status values:

| Status | Meaning |
| --- | --- |
| Done | In the repo, in App Store Connect, or both, with evidence |
| Partial | Started, but not enough to submit |
| Missing | Required or strongly needed, and not present |
| Unknown | Could not confirm from the repo or a read-only App Store Connect look |
| N/A | Not required unless a decision below changes it |

Owners: **Sunny** or **Assistant**. Some items are “Assistant drafts, Sunny approves.” Items that need Apple two-factor authentication, a legal self-assessment, or an Account Holder action are Sunny’s.

### A. Agreements, pricing, availability, and compliance

| Item | Status | Owner | Evidence and notes |
| --- | --- | --- | --- |
| Apple Developer Program License Agreement (free apps) | Partial | Sunny | The app is already on TestFlight, so the developer program agreement has been accepted at some point. Sunny should confirm in App Store Connect → Business that no updated terms are waiting for the Account Holder. [Sign and update agreements](https://developer.apple.com/help/app-store-connect/manage-agreements/sign-and-update-agreements/) |
| Paid Apps Agreement, tax, and banking | N/A unless paid or IAP | Sunny only | Required only to sell the app or offer In-App Purchases. [Workflow: accept the agreement, and enter tax and banking information](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-workflow/). Recommend launching free with no IAP (question 1), in which case this stays N/A |
| EU Digital Services Act trader status | Missing / Sunny must declare | Sunny only | Apple requires a trader-status declaration even if the app is not sold in the EU. If we are a trader and we distribute in the EU, Apple publishes verified contact information on the product page. Verification uses two-factor authentication. Apple cannot decide the status for us. [DSA trader requirements](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/) |
| App availability (countries) | Unknown | Sunny | The availability API returned no configured resource. Question 2. Extra forms apply for some regions (South Korea organization enrollment, China mainland, Vietnam). [Required properties](https://developer.apple.com/help/app-store-connect/reference/app-information/required-localizable-and-editable-properties/) |
| Price | Unknown (no schedule detail readable) | Sunny | An `appPriceSchedule` exists for the app, but the price points could not be read from this API key. Confirm it is free if question 1 is accepted |
| Content rights | Missing | Sunny | `contentRightsDeclaration` is empty on the app. Sunny must declare that we have the rights to the icon, name, and in-app content. [Guideline 5.2](https://developer.apple.com/app-store/review/guidelines/#intellectual-property) |
| Export compliance (encryption) | Partial | Assistant prepares, Sunny confirms | `ITSAppUsesNonExemptEncryption` is `false` in `app.json`, and every TestFlight build has `usesNonExemptEncryption: False`. We still have to answer the questionnaire in App Store Connect for the store version. Typical HTTPS-only apps use Apple’s exempt path. [Determine and upload app encryption documentation](https://developer.apple.com/help/app-store-connect/manage-app-information/determine-and-upload-app-encryption-documentation/) |
| Age rating questionnaire | Missing | Sunny, Assistant can draft answers | Every field on `ageRatingDeclarations` is empty, so there is no rating yet. This is required. Answers should reflect usernames, friends, challenges, and (if shipped) user-generated content controls. [Set an app age rating](https://developer.apple.com/help/app-store-connect/manage-app-information/set-an-app-age-rating/) |
| Primary / secondary category | Missing | Sunny | Both category relationships are empty. Question 11 |
| Copyright | Missing | Sunny | Version 1.0 `copyright` is empty. Needs a year and the legal name Sunny wants shown |
| Standard Apple EULA vs custom | Done enough | Sunny if he wants a custom license | No custom EULA is attached, so Apple’s standard EULA would apply. That is acceptable for launch |

### B. App Store listing metadata

Sources: [Required, localizable, and editable properties](https://developer.apple.com/help/app-store-connect/reference/app-information/required-localizable-and-editable-properties/), [Platform version information](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/), [Guideline 2.3 Accurate Metadata](https://developer.apple.com/app-store/review/guidelines/#accurate-metadata), [Submit an app](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-app/).

| Item | Status | Owner | Evidence and notes |
| --- | --- | --- | --- |
| App name (max 30 characters) | Partial | Sunny | App Store Connect name is **Rep Royale: Push-up Battles** (28 characters, locale `en-US`). `app.json` uses **Rep Royale**. Question 3 |
| Subtitle | Missing | Assistant drafts, Sunny approves | `subtitle` is empty |
| Description (max 4,000 characters, plain text) | Missing | Assistant drafts, Sunny approves | Store version description is empty. The TestFlight description still says the app uses the “proximity sensor”, which is outdated after RFC 0002 / PR #97 and would fail Guideline 2.3 if copied over |
| Keywords (100 bytes) | Missing | Assistant drafts, Sunny approves | Empty. Do not include other apps’ or companies’ names, or repeat the app or developer name |
| Support URL | Missing | Assistant builds the page, Sunny chooses the public contact | Store `supportUrl` is empty. The Vercel site (`https://reproyale.vercel.app`) is only the invite landing and TestFlight join page. There is no `/support` page |
| Marketing URL | Optional | Sunny | Empty. Not required |
| Privacy policy URL | Missing | Assistant drafts, Sunny approves | Empty on the App Store listing and on the TestFlight localization. Also required inside the app (section C) |
| Privacy choices URL | Optional | — | Empty. Not required |
| Screenshots | Missing | Assistant produces, Sunny approves | The 1.0 localization has **zero** screenshot sets. Apple currently requires at least one screenshot for **iPhone with Dynamic Island (medium display)**. Accepted portrait sizes include 1179 × 2556 and 1206 × 2622. Up to 10 images, JPEG or PNG, no alpha. iPad screenshots are not required because `supportsTablet` is `false`. iPhone Duo screenshots are not required until April 2027 for apps using the iOS 27.1 SDK. [Screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/). Guideline 2.3.3: screenshots must show the app in use, not only a logo or splash. `docs/rebrand/frames/` are design frames, not store-sized screenshots |
| App preview video | Optional / Missing | Assistant if we decide to make one | Zero preview sets. Up to three per localization per device size. Question 7 |
| Icon | Partial | Assistant, Sunny reviews | `assets/icon.png` is 1024 × 1024 RGB PNG (no alpha). Human Interface Guidelines still need a pass for marketing quality (no baked-in rounded corners, no extra effects that fight the system mask) |
| What’s New | N/A for a first release | Assistant on later updates | Required for version updates only |
| App review information and notes | Partial | Assistant drafts, Sunny confirms | The App Store version has no review detail. TestFlight already has contact fields and notes that say no account is needed and describe the floor-phone setup. Those notes must be rewritten if #100 ships, and should mention TrueDepth/ARKit face distance (not images), and that proximity is no longer used |
| Demo account | N/A unless sign-in is required | Sunny creates if needed | TestFlight has `demoAccountRequired: false`. If #100 ships, Guideline “Before You Submit” requires a demo account or a fully featured demo mode. [Before You Submit](https://developer.apple.com/app-store/review/guidelines/#before-you-submit) |
| Store version number vs shipping binary | Missing | Assistant, Sunny approves the number | The only App Store version is **1.0**, created November 1, 2026, with no build attached. TestFlight is on **1.3.1**. Do not submit 1.0. Edit the existing version’s version string to the build we actually ship, or create a new version; then attach that build |

### C. Privacy, Sign in with Apple, and account deletion

Sources: [Guideline 5.1](https://developer.apple.com/app-store/review/guidelines/#privacy), [5.1.1(v) account deletion help](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/), [App Privacy details](https://developer.apple.com/app-store/app-privacy-details/), [Manage app privacy](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/), [Sign in with Apple HIG](https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple).

| Item | Status | Owner | Evidence and notes |
| --- | --- | --- | --- |
| Privacy policy URL in App Store Connect | Missing | Assistant drafts, Sunny approves | Required to submit. Policy must say what we collect, how, all uses, third parties (at least Supabase, Expo, and Apple), retention and deletion, and how to revoke consent. [Guideline 5.1.1(i)](https://developer.apple.com/app-store/review/guidelines/#privacy) |
| Privacy policy link inside the app | Missing | Assistant | Settings has Sign out and Delete account, and no privacy or support link. 5.1.1(i) requires a link in the app in an easily accessible place, not only on the store page |
| App Privacy “nutrition label” | Missing | Assistant drafts answers, Sunny approves | Required to submit a new app. Could not read any privacy answers through the API, and the listing has no policy URL, so treat this as unfilled. Draft must cover data we actually collect (below) and any third-party SDK practice |
| Camera / TrueDepth purpose string | Done | Assistant (already in repo) | `NSCameraUsageDescription` in `app.json`: the front TrueDepth camera measures how far the face is from the phone to score depth; “No images are stored or uploaded.” That matches the native module (`modules/pushup-sensors/ios`, `ARFaceTrackingConfiguration`) |
| Face / depth data leaving the device | Partial (must be disclosed) | Assistant documents, Sunny approves the policy and label | Images are not uploaded. Signed-in set backup does upload face-distance traces and per-rep distances (`toSetPayload` in `src/backend/sync.ts`, `uploadReps` / `uploadTrace` in `src/core/counting.ts`): timestamps, bottom/top distance in meters, `faceLostAtBottom`, `depthInferred`, a downsampled distance trace, and a calibrated top distance. That is depth / facial-mapping data. [Guideline 5.1.2(vi)](https://developer.apple.com/app-store/review/guidelines/#data-use-and-sharing) forbids using ARKit, Camera, or depth data for marketing, advertising, or use-based data mining. The policy and nutrition label must say this data is for scoring and backup only. Likely nutrition-label types include identifiers, user ID, (if collected) name and email from Sign in with Apple, fitness / workout history, and other data for the distance trace. Confirm against Apple’s [data type list](https://developer.apple.com/app-store/app-privacy-details/) when filling the form. No analytics SDK is in `package.json` |
| Account deletion in the app | Partial | Assistant to close the Sign in with Apple gap | Settings → Delete account calls `delete_my_account()`, which deletes the `auth.users` row and cascades profile data. The confirmation copy explains what is removed. Apple also says apps that use Sign in with Apple should revoke tokens with the Sign in with Apple REST API and handle server-to-server notifications. `delete_my_account` does not do that today |
| Sign in with Apple as the login | Done in the app; Auth settings still open | Assistant via #102 / RFC 0003 | The app only offers Sign in with Apple (`usesAppleSignIn`, `expo-apple-authentication`). Guideline 4.8 is satisfied because we do not use a third-party social login that would also require another equivalent option. RFC 0003 already records Sunny’s decision to disable email/password in Supabase Auth; that should land before a public listing (question 6) |
| Required account at launch (#100) | Open product decision | Sunny | See question 4. Current TestFlight review notes say no account is needed and solo counting works signed out, which is true today and is the safer reading of Guideline 5.1.1(v) |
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
| Published contact information | Missing | Assistant + Sunny | No support URL, no in-app contact, no contact on `reproyale.vercel.app` |
| Health / fitness claims | Partial | Assistant, Sunny approves copy | Counting push-ups and describing form (Full / Good / didn’t count) is a fitness feature, not a medical device. Guideline 1.4.1 is about medical accuracy claims (blood pressure, and so on). Store copy and the in-app voice should not claim medical diagnosis or treatment, and should not overstate accuracy. Prefer “counts and scores depth from the TrueDepth camera” over medical language. Question 11 on category |

### E. Product and review readiness

| Item | Status | Owner | Evidence and notes |
| --- | --- | --- | --- |
| App completeness (Guideline 2.1) | Partial | Assistant + Sunny | The app works on TestFlight. Backend services must be up during review. Review notes should explain the floor-phone setup and TrueDepth |
| Minimum iOS | Done in current binaries, product question | Sunny | `ios.deploymentTarget` is `26.0`. TestFlight 1.3.0 build 5 and 1.3.1 build 6 report `minOsVersion: 26.0`. Earlier 1.2.0 builds were 16.4. Question 5 |
| Hidden or unpublished features (2.5.19) | Attention at submit time | Assistant | Review notes and the binary should match. Post-launch OTAs must not add hidden features (section F) |
| Accessibility nutrition label | Unknown / likely optional | Assistant can draft later | App Store Connect has accessibility fields. They were not filled. #98 (large text) is a separate feature request and is not treated as a launch blocker here |
| TestFlight beta status | Partial | Sunny watches, Assistant can re-check | **1.3.1 build 6**: uploaded November 27, 2026 at 11:51 PM Eastern; submitted for Beta App Review November 28, 2026 at 4:37 PM Eastern; still `WAITING_FOR_REVIEW` / `WAITING_FOR_BETA_REVIEW` as of this audit. 1.2.0 builds 2 and 3, and 1.3.0 build 5, were approved and are in external beta testing. A store submission should use a production build Sunny has actually tested, which may be this build or a later one after launch blockers land |

### F. Release engineering

Source in the repo: [docs/RELEASING.md](../RELEASING.md).

| Item | Status | Owner | Evidence and notes |
| --- | --- | --- | --- |
| Production build via EAS | Done as a path; each build needs a new OK | Sunny must OK every build | `eas.json` production profile uploads to App Store Connect app `6829467517`. Merges to `main` run `scripts/eas-ship.sh production` after `checks`. A native change starts `.eas/workflows/build-production.yml` (1 of 15 monthly free-plan builds) and an upload to TestFlight, then an OTA for the new runtime. A JS-only change is an OTA only. The Expo team is `jackroseman33s-team` on the free plan. **Do not start a build unless Sunny has agreed to that build** |
| Version strategy | Done as a path | Assistant, automated on release PRs | Production `runtimeVersion` is `appVersion` (`expo.version` in `app.json`, currently `1.3.1`). A native change on a version that already has a store build must bump the patch; the release-PR workflow does that. Do not bump by hand. The first App Store version string should match the binary we submit (not 1.0) |
| `dev` → `main` release | Done as a path | Sunny merges the release PR | `scripts/release.sh` opens or updates the release PR and never merges it. Sunny merges with a **merge commit** after `checks`. The release PR must list `Closes #N` for issues it ships, including #104 when the launch work actually ships. Staging migrations already apply on `dev`; production migrations apply when that release merges to `main`. Prod data is not touched until then |
| First store submission | Missing (manual, after metadata) | Sunny submits, unless he later asks the assistant to click Submit | CI ships to TestFlight, not to the App Store. After the production build is in App Store Connect, someone attaches it to the store version, completes metadata, clicks Add for Review, then Submit for Review. [Submit an app](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-app/). Required role: Account Holder, Admin, or App Manager |
| Review timeline (Apple’s published figures only) | n/a | — | “App Review works around the clock with the goal of reviewing at least 50% of submissions in less than 24 hours and 90% in less than 48 hours.” Submissions with little prior review history, required documentation, or complex issues may take longer. After approval, “it can take up to 24-hours for your app to appear on all selected storefronts.” [Track a submission’s review status](https://developer.apple.com/help/app-review/after-submitting-for-review/review-status/), [After You Submit](https://developer.apple.com/app-store/review/guidelines/#after-you-submit). This RFC does not add any other time estimate |
| Version release and phased release | Configured default: after approval | Sunny | The 1.0 version is `releaseType: AFTER_APPROVAL` (it goes live when approved, unless we change this). [Phased release](https://developer.apple.com/help/app-store-connect/update-your-app/release-a-version-update-in-phases/) is for automatic updates of a version already on the store, over seven days, and can be paused. It is not a substitute for the first listing. Recommend using it on later updates |
| Post-launch OTA policy | Proposal, not yet a written policy | Sunny approves the policy | [Guideline 2.5.2](https://developer.apple.com/app-store/review/guidelines/#software-requirements) says apps may not download or execute code that introduces or changes features or functionality. [Guideline 2.5.19](https://developer.apple.com/app-store/review/guidelines/#software-requirements) forbids hidden or undocumented features. **Proposed policy:** after launch, OTAs on the production channel are limited to bug fixes, copy, and layout within already-reviewed functionality. New features, new permission usage, or anything that would have changed what App Review saw go in a new store version. Rollouts may use `eas update --rollout`. Do not publish a production OTA that would surprise Review. Dev-channel OTAs stay unchanged |
| Monitoring | Partial | Assistant can extend later | No crash or analytics SDK is in `package.json`. After launch, use App Store Connect / Xcode crash reports and the Expo updates dashboard at minimum. Adding a crash reporter is not required to submit, but we will have little signal without it |

### G. Recommended order of work (after this RFC is accepted)

This is an order, not a schedule.

1. Sunny answers the questions below.
2. Land accepted work that we agree is needed before the public listing (likely: privacy and support pages, in-app privacy link, Sign in with Apple token revocation, a minimal Guideline 1.2 report/contact/filter package, RFC 0003 Auth lock-down, and #100 only if question 4 says it is a blocker).
3. Draft store metadata, nutrition-label answers, age-rating answers, and review notes. Sunny approves the words.
4. Take store-sized iPhone screenshots from a current production or TestFlight build.
5. When the binary is the one we want to ship, get Sunny’s OK, merge the `dev` → `main` release PR if needed, and let CI produce or reuse the production build.
6. Fill App Store Connect (edit the 1.0 version to the shipping version, or add a new version). Sunny completes agreements, DSA, content rights, copyright, and availability.
7. Sunny tests the exact build, then submits for App Review.
8. After approval, confirm the app appears on the selected storefronts, watch crash reports, and follow the OTA policy.

## Data model and RPC/view changes

This RFC does not change the database. Launch metadata, store pages, and review notes live outside the schema.

Follow-up implementation, if accepted, may need small changes:

- Sign in with Apple token revocation when `delete_my_account` runs (server-side; exact shape in a later PR).
- A report RPC and a place to store and review reports, if we do not reuse `set_flags`.
- No change to counting rules.

Business rules stay in the database. The client only fetches, formats, and submits.

## Testing

Before Submit for Review, on the exact production build we will attach:

- A signed-out set still counts (unless #100 has removed that path).
- A signed-in set uploads, and Recent / All Sets / Today agree.
- Camera permission shows the TrueDepth purpose string; declining the camera fails clearly.
- Notifications can stay off and the app still works.
- Settings → Delete account removes the account, with the promised copy; after the SIWA fix, the Apple credential is revoked.
- Privacy and support links open from the store listing and from the app.
- Block still works; the new report path (if built) files a report.
- Store screenshots and description match the build (no proximity-sensor copy).
- App Review can follow the notes: place the phone face-up on the floor and do push-ups over it.

Database tests already cover `delete_my_account` and `block_user`. New report or revocation behavior gets tests in the same style.

## Rollout and migration

- Pages on `reproyale.vercel.app` can go live before the store submission.
- In-app privacy links, report UI, and SIWA revocation need a release to `main`. Whether that is a native build or an OTA depends on the fingerprint; do not start a build without Sunny’s OK.
- Production database changes, if any, land only when the release PR merges to `main`.
- The first public listing happens only after App Review approval and the chosen release setting.
- Existing TestFlight testers keep the TestFlight app; the store app is the same bundle id, so they do not get a second install.

## Alternatives

- **Stay on TestFlight only.** Rejected as the goal of #104. TestFlight is the right place to keep testing until the checklist is green.
- **Submit the current 1.0 listing as-is.** Rejected. Required URLs, screenshots, age rating, categories, and privacy answers are empty, and the version number does not match the shipping app.
- **Fill App Store Connect ad hoc without an RFC.** Rejected. Sunny asked for a plan and does not want to discover requirements during submission.
- **Treat #100 as an automatic launch blocker.** Not assumed. It is question 4, because Guideline 5.1.1(v) cuts the other way if counting already works signed out.

## Open questions

1. **Free or paid at launch?**
   - Options: free with no In-App Purchases; paid up front; free with IAP later.
   - Recommended: free with no IAP. That matches how TestFlight works today, and it means the Paid Apps Agreement, tax, and banking are not required for launch.

2. **Which countries should the first listing cover?**
   - Options: United States only; United States and a short list Sunny names; all App Store territories.
   - Recommended: United States only for the first listing. Trader status must still be declared. A narrower storefront list avoids extra regional forms (China mainland, Vietnam, South Korea organization rules) until we are ready. We can add territories later.

3. **What should the App Store name be?**
   - Options: keep **Rep Royale: Push-up Battles** (already in App Store Connect, 28 characters); shorten to **Rep Royale** with a subtitle such as “Push-up counter and challenges”.
   - Recommended: keep **Rep Royale: Push-up Battles** unless you prefer the short name. The short name is also within the 30-character limit. This is not a trademark opinion; the words “Rep Royale” also appear on gym apparel from other sellers, so consider that when you choose. The assistant cannot promise the short name is unused on the store.

4. **Is requiring an account (#100) a launch blocker?**
   - Options: no, launch with optional Sign in with Apple (today’s behavior); yes, accept and ship #100 before the first store submission.
   - Recommended: **not a launch blocker.** Guideline 5.1.1(v) says that if the app does not include significant account-based features, people should be able to use it without a login. Solo counting works signed out. Friends, challenges, the league, and cloud backup are the account-based features; they can stay behind Sign in with Apple. If you want a required account at launch anyway, accept the #100 RFC first, ship it in the store binary, give App Review a demo account, and rewrite the review notes (today they say no account is needed). That path has a real rejection risk.

5. **Keep iOS 26 as the minimum for the first store version?**
   - Options: keep 26.0 (current production builds); lower the deployment target to reach older iPhones (a product and native-build decision).
   - Recommended: keep 26.0 for the first listing, because 1.3.0 and 1.3.1 production builds already require it. Say so in the listing if you want to be explicit. Lowering it later is a separate, native change.

6. **Must #102 / RFC 0003 land before the public listing?**
   - Options: yes, especially disabling email/password in Auth; no, treat it as follow-up.
   - Recommended: yes, land the accepted Auth lock-down before a public listing, so people cannot create email/password accounts around the app. The SQL hardening can ship in the same or an earlier `dev` → `main` release. It is not store metadata.

7. **Include an app preview video in the first listing?**
   - Options: screenshots only; also shoot a short preview.
   - Recommended: screenshots only for the first listing. A preview is optional and can be added later without blocking URLs and privacy work.

8. **Where should the privacy policy and support pages live, and what public contact should they use?**
   - Options: add `/privacy` and `/support` on `reproyale.vercel.app`; use a different domain you already own.
   - Recommended: add both pages on `reproyale.vercel.app`, which already serves production invite links. You choose the public contact method that will appear there and in App Store Connect. The assistant can draft the pages after you pick the contact.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-29 | Draft opened from #104. Audit of `origin/dev` at `36c3abc` and a read-only App Store Connect look. No agreements accepted, no builds started, nothing submitted. | Grok Bot |
