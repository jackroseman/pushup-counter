---
rfc: 6
title: "Support large text sizes (Dynamic Type)"
status: In review
author: "Grok Bot"
created: 2026-11-29
updated: 2026-11-29
issues: [98]
owner: "Sunny (Jack Roseman)"
---

# RFC 0006: Support large text sizes (Dynamic Type)

## Summary

Support the seven standard iOS text sizes (xSmall through xxxLarge) in Rep Royale, and cap font scaling so accessibility sizes (AX1–AX5) render at the chosen standard-size cap instead of breaking the layout. This is the design for [#98](https://github.com/jackroseman/pushup-counter/issues/98), logged from Sunny's mom: she uses very large text and says the app looks terrible.

Sunny decided not to support the accessibility sizes as a layout target ("Let's not support it"). The remaining choice is where to set the cap: at the largest size that is already clean everywhere today, or at xxxLarge with a short list of layout fixes. Hero numbers (the live counter, the Today ring number, and the 3-2-1 digit) stay at their designed size either way.

This is an over-the-air app change. It does not need a new native build, and it does not change the database. Production stays untouched until a later release to `main`.

## Problem and evidence

[#98](https://github.com/jackroseman/pushup-counter/issues/98) is a feature request from Sunny's mom, a TestFlight tester, relayed by Sunny:

> Create an FR to improve the app experience for users with large font. My mom has very large font and the app looks terrible

We do not have her exact text size or device screenshots. "Very large font" on iPhone often means the Accessibility Larger Text slider, but that is an inference.

### How iOS text sizes work, and what the app does today

iOS typography is Dynamic Type. The default is Large (body text is 17 pt). The standard slider has seven sizes, from xSmall (body 14 pt, about 0.82×) to xxxLarge (body 23 pt, about 1.35×). With Accessibility Larger Text on, it continues through AX1–AX5 (body 28–53 pt, about 1.65× to 3.12×).

On iPhone, UIKit scales each text style with its own curve. React Native applies one multiplier, `PixelRatio.getFontScale()`, to every `Text` font size. At xxxLarge that multiplier is 23/17 (about 1.35). At AX5 it is about 3.12, so the 180 pt live counter becomes about 560 pt.

The design tokens in `src/ui/tokens.ts` are the default-size values. The shared `Text` component does not cap scaling, and neither do the raw React Native `Text` views in `Button`, `Pill`, and `Avatar`. So on a real iPhone the type already grows with the system setting. The containers often do not.

### What this audit is, and what it is not

This is a **code audit of `origin/dev`**, plus **approximate web previews** of the current app at each standard size above the default (xLarge, xxLarge, xxxLarge), at AX1, and at AX5. The pictures use the existing UI preview (`tools/preview/`): the app's own screens, in an iPhone-sized window (402 × 874 pt), with canned data. Font sizes were multiplied by the same uniform ratio React Native uses at that Dynamic Type size. Those preview-only changes were not kept. The pictures are **not iPhone screenshots**. They are labeled APPROXIMATE.

Gaps, which the preview docs already call out: Inter instead of SF Pro; no status bar; the JS tab bar instead of the native iOS 26 tab bar (tab labels in these pictures did not grow; on a real iPhone the native tab bar will); native segmented controls and date pickers are not the real iOS controls. React Native's uniform multiplier is also slightly harsher on large titles and hero numbers than UIKit; that is what the iPhone app does today.

xSmall, Small, and Medium are smaller than the default and were not recaptured. Nothing in the layout depends on type staying large, so those sizes should stay clean.

## Goals and non-goals

**Goals**

- The seven standard iOS text sizes, up to the cap we choose, look and work like the same Rep Royale: labels are readable, primary actions are reachable, and nothing important is clipped or covered.
- Accessibility sizes (AX1–AX5) are capped so they look like that standard-size cap, not like a broken layout.
- Hero numbers stay at their designed size: the live set counter (180 pt), the number inside the Today ring (84 pt in a 224 pt ring), and the 3-2-1 digit.
- A check exists so a later layout change that breaks the cap size is caught.

**Non-goals**

- Reflowing layouts specifically for AX1–AX5. Sunny decided not to support those sizes as a target.
- An in-app text-size control. iOS Settings remains the control.
- Matching UIKit's per-style metrics exactly.
- Redesigning the product, changing copy, or changing how reps are counted.
- A new native build, new font files, or new native modules.
- Android, or the invite website, in this pass.

## User experience

There is no new screen and no new setting. The person keeps using iOS Settings → Display & Brightness → Text Size, or Settings → Accessibility → Display & Text Size → Larger Text.

Up to the cap, the app should look like the same monochrome Rep Royale, just with larger type. Labels wrap where they need to, and a tight row (a title next to a value or a button) stacks rather than truncating. The live counter and the numbers in the Today and countdown rings stay at the size they are today at the default text setting, so they remain easy to see from the floor without filling the phone.

Above the cap, including the accessibility sizes, type stops growing. The layout is the same as the cap size. Someone who has the accessibility slider all the way up, as mom likely does, gets the cap size instead of the broken AX5 layout.

No MOCKUP frames are attached. The pictures below are the current app (approximate) at the sizes we measured.

## What is clean today, screen by screen

"Clean" here means no clipped chrome, no covered buttons, and no labels trimmed to a fragment. A long title that already sits next to a wide button can start to ellipsize before a screen as a whole falls apart.

### Most screens are already clean through xxxLarge

At the largest standard size, Welcome, How it works, Pick a daily goal, Today, Lay your phone flat, Ready / 3-2-1, Counting, Set summary, Set details, You, You > Challenges, League, and Challenge detail all still read. Primary actions stay on screen. The 180 pt counter and the ring numbers are larger than designed, but they still fit their layouts at xxxLarge.

![APPROXIMATE: Today at xxxLarge, the largest standard size](assets/0006/approx-xxxl-today.png)

![APPROXIMATE: Counting at xxxLarge](assets/0006/approx-xxxl-counting.png)

![APPROXIMATE: Welcome at xxxLarge](assets/0006/approx-xxxl-welcome.png)

### The screens that start to slip before or at xxxLarge

**Challenges (Your turn rows).** At the default size (Large), "Most reps this week" and "Jack leads · 4 days left" still fit next to **Start a set**. At xLarge those lines already ellipsize. By xxxLarge, several titles are cut off ("Most reps t…", "611 of 1,000 · 5…").

![APPROXIMATE: Challenges at the default size (Large), titles fully visible](assets/0006/approx-large-challenges.png)

![APPROXIMATE: Challenges at xLarge, long titles start to ellipsize](assets/0006/approx-xlarge-challenges.png)

![APPROXIMATE: Challenges at xxxLarge](assets/0006/approx-xxxl-challenges.png)

**Settings.** Clean at xLarge. At xxLarge, the Notifications subtitle ("Stay on top of challenges and scores without opening the app") starts to ellipsize next to **Turn on**. At xxxLarge, "Daily reminder" becomes "Daily remind…" and "Quiet hours" becomes "Quiet h…".

![APPROXIMATE: Settings at xxxLarge](assets/0006/approx-xxxl-settings.png)

**New challenge.** Clean at xLarge, including "Maya R" and **Cancel**. At xxLarge, "Maya R" becomes "Maya…". At xxxLarge, **Cancel** wraps to two lines ("Cance" / "l") in the 44 pt header and collides with the title.

![APPROXIMATE: New challenge at xxxLarge, Cancel is broken](assets/0006/approx-xxxl-new-challenge.png)

The week strip sits below the fold on Today in these captures, so it was not judged from a picture. From the code, the 30 pt day dots are likely flush at xxxLarge and would overflow at accessibility sizes. All sets was not captured (the preview step that opens it did not land there). From the code, the day-label row uses a fixed 16 pt height, which is about the scaled caption size at xxxLarge, so it may be tight.

### Accessibility sizes, which we are not targeting

At AX1 (the first accessibility size, about 1.65×), Today is already cramped: the ring number crowds "of 50 today". Settings and Challenges truncate badly. New challenge's Cancel is worse. Welcome still happens to fit. At AX5 (about 3.12×), Today, Counting, Settings, Welcome, and Challenges fall apart: titles become "To…", the counter fills the screen, and **Get started** can sit off a non-scrolling Welcome. That is the "looks terrible" report. We will not reflow for those sizes; a cap is what stops them from looking like this.

![APPROXIMATE: Today at AX1, the first accessibility size](assets/0006/approx-ax1-today.png)

![APPROXIMATE: Today at AX5, the largest accessibility size](assets/0006/approx-ax5-today.png)

### Largest clean size today, and after the xxxLarge fixes

| Screen | Largest clean size today | After the xxxLarge fixes below |
| --- | --- | --- |
| Welcome | xxxLarge (still fits at AX1; breaks by AX5) | xxxLarge |
| How it works | xxxLarge | xxxLarge |
| Pick a daily goal | xxxLarge | xxxLarge |
| Today | xxxLarge (ring gets cramped at AX1) | xxxLarge |
| Lay your phone flat | xxxLarge | xxxLarge |
| Ready / 3-2-1 | xxxLarge | xxxLarge |
| Counting | xxxLarge (usable but huge at AX1; breaks by AX5) | xxxLarge |
| Set summary | xxxLarge | xxxLarge |
| Set details | xxxLarge | xxxLarge |
| You, and You > Challenges | xxxLarge | xxxLarge |
| Settings | xLarge (subtitle ellipsizes at xxLarge; row titles at xxxLarge) | xxxLarge |
| League | xxxLarge | xxxLarge |
| Challenges (Your turn) | Large (long titles next to **Start a set** ellipsize from xLarge) | xxxLarge |
| Challenge detail | xxxLarge | xxxLarge |
| New challenge | xLarge ("Maya R" ellipsizes at xxLarge; **Cancel** breaks at xxxLarge) | xxxLarge |

The only size that is fully clean on every screen today, with no layout changes, is the default (**Large**). Capping there is the same as turning scaling off. The first size that is almost clean everywhere is **xLarge**; the leftover is those long Your-turn titles. **xxxLarge** is already clean on most of the app; three screens need work.

If we cap at xxxLarge and do the fixes below, every standard size through xxxLarge is clean, and AX1–AX5 look like xxxLarge instead of like the AX5 picture.

## Proposal

The cap itself is the open question at the end. The rest of the proposal is the same either way: apply the cap app-wide, keep hero numbers at their designed size, and if the cap is xxxLarge, do only the layout fixes those three screens need.

### 1. Cap font scaling app-wide

Set `maxFontSizeMultiplier` to the chosen cap (19/17 ≈ 1.12 for xLarge, or 23/17 ≈ 1.35 for xxxLarge) on the shared `Text` component, and on the raw React Native `Text` and `TextInput` uses that do not go through it (`Button`, `Pill`, and the username / search fields). Accessibility sizes then render like the cap, not like AX5.

### 2. Keep hero numbers at their designed size

`maxFontSizeMultiplier={1}` on the live set counter, the number inside the Today ring, and the 3-2-1 digit. Avatar initials should also stay unscaled; they sit in a fixed circle and are a graphic, not a sentence. Labels around these numbers ("reps", "of 50 today") still follow the cap.

### 3. If the cap is xxxLarge, fix the three screens that slip

These are layout changes, not a visual redesign:

- **Your turn rows** (Today and Challenges). When the title and **Play** / **Start a set** no longer fit side by side, put the button under the title and let the title wrap, so "Most reps this week" stays whole.
- **Settings (and the same `ListRow`).** Let titles wrap, and stack the value or **Turn on** under the title when the row no longer fits, so "Daily reminder" and "Quiet hours" stay whole.
- **New challenge.** Give the sheet header a `minHeight` of 44 pt, not a fixed height, so **Cancel** does not wrap onto "Kind". Let friend names under the avatars wrap or take two lines ("Maya R").

Do not spend this pass reflowing Welcome, the set flow, You, or League; they already hold up at xxxLarge. Native tab bar, switches, date pickers, action sheets, and the segmented control stay as they are.

### 4. Stay in the existing typography

Keep the tokens in `src/ui/tokens.ts` as the default-size scale. Do not add an in-app font setting or a second type ramp.

## Data model and RPC/view changes

None. This is layout and typography in the app. Counting, scoring, challenges, and records do not change. There is no migration.

## Testing

Follow the testing philosophy in [docs/developer-guide.md](../developer-guide.md#testing-philosophy): test behavior, not plumbing.

- Assert the cap itself: the shared `Text` (and Button / Pill / TextInput) use `maxFontSizeMultiplier` equal to the chosen cap, and the hero numbers use `1`.
- Extend `tools/preview` with a font-scale option and a small flow at the cap size that opens Today, Counting, You, Settings, League, Challenges, and New challenge. The check fails if a scripted step cannot find or tap a primary action, or if a required title such as "Today", "Daily reminder", or "Cancel" is missing from the accessibility tree as a full word. Keep this under `tools/preview` so it does not change the native fingerprint.
- Manual check on an iPhone, in Pushup Dev: the default size, xxxLarge (or the chosen cap), and one accessibility size to confirm the cap holds.
- Do not add tests whose only job is to touch a typography helper.

## Rollout and migration

- No database migration.
- **OTA-safe.** This is JavaScript layout and typography. It does not add or change native modules, fonts, or the app config, so the native fingerprint should not change. Do not start an EAS build unless something unexpected in implementation would change native code, and only with Sunny's OK.
- Already-installed 1.3.1 (and later) builds pick this up on the matching update channel.
- Production is unchanged until a later `dev` → `main` release. The completing implementation PR, and the release PR, should say `Closes #98`. This RFC PR must not.

## Alternatives

- **Support AX1–AX5 with a full reflow** (the first draft of this RFC). That would make the app work at mom's likely size without a cap. Sunny decided not to support those sizes as a layout target. Rejected.
- **Cap at Large (`maxFontSizeMultiplier={1}`).** That is the only size that is fully clean on every screen today, but it turns Dynamic Type off. People on the standard slider, and mom, would see the default size. It would not really answer #98.
- **Cap at xLarge, with little or no layout work.** Almost every screen is already clean. The leftover is long Your-turn titles next to **Start a set**. This is option A in the open question.
- **Cap at xxxLarge, and fix the three screens that slip.** Most of the app already looks good at the largest standard size. The leftover work is Your-turn rows, Settings rows, and the New challenge header and friend names, plus the hero cap. Accessibility sizes then look like xxxLarge. This is option B in the open question, and the recommendation.
- **Do nothing.** The app stays hard to use at accessibility sizes. Rejected; we have a direct report.
- **Rebuild the UI in SwiftUI** so type follows UIFontMetrics automatically. That would be a native rebuild, not an OTA typography pass, and it is out of scope.

## Open questions

1. **Where should the app-wide font-scale cap sit?**
   - Options:
     - **A. xLarge** (about 1.12×). Almost no layout work. Long Your-turn titles already ellipsize at this size; everything else is clean. People who use xxLarge, xxxLarge, or an accessibility size would be held at xLarge.
     - **B. xxxLarge** (about 1.35×), with the three layout fixes above and hero numbers left at their designed size. Most screens already look good at xxxLarge. Accessibility sizes would look like xxxLarge, not like the AX5 picture.
   - Recommended: **B, xxxLarge with those fixes.** A cap at Large would mean no larger text at all. A cap at xLarge is safer and cheaper, but it leaves the standard slider's top two sizes unused and only slightly helps someone on an accessibility size. xxxLarge is the top of the standard range, the remaining fixes are localized, and that is the most we can offer mom without targeting AX layouts.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-29 | Do not support accessibility text sizes (AX1–AX5) as a layout target. Those sizes will be capped so they render like the chosen standard-size cap, rather than getting their own reflowed layouts. | Sunny |
| 2026-11-29 | Hero numbers (the live set counter, the Today ring number, and the 3-2-1 digit) stay at their designed size. | Proposed in this RFC; used in both cap options |
