---
rfc: 6
title: "Support large text sizes (Dynamic Type)"
status: Implemented
author: "Grok Bot"
created: 2026-11-29
updated: 2026-11-29
issues: [98]
owner: "Jack Roseman"
---

# RFC 0006: Support large text sizes (Dynamic Type)

## In plain words

If your iPhone text size is larger than the default, the app's type no longer grows with it. That stops the overflow that made screens look broken. Type stays at the designed size, including the big numbers like the live counter. Smaller text sizes still shrink.

## Summary

Cap font scaling at the default iOS size, Large (`maxFontSizeMultiplier={1}`), app-wide. Type does not grow past the designed size, so xLarge through the accessibility sizes (AX1–AX5) render like today's default layout. No layout fixes for xLarge or larger are needed. This is the design for [#98](https://github.com/jackroseman/pushup-counter/issues/98), logged from Jack's mom: she uses very large text and says the app looks terrible.

This cap stops the overflow that makes the app look broken at large sizes. It does not give people larger type; they see the designed size. That supersedes the earlier choice to cap at xxxLarge and reflow three screens.

Hero and display numbers (the live counter, the Today ring number, the 3-2-1 countdown, and the same kind of figure elsewhere) never scale with Dynamic Type (`allowFontScaling={false}`), so they stay at their designed size. The live counter's layout must not shift when the count goes from 1 to 2 to 3 digits: 9 to 10 should not move the box.

`maxFontSizeMultiplier={1}` only caps growth. Jack chose to allow xSmall, Small, and Medium to still shrink. Layouts stay fine at those sizes (see below).

This is an over-the-air app change. It does not need a new native build, and it does not change the database. Production stays untouched until a later release to `main`.

## Problem and evidence

[#98](https://github.com/jackroseman/pushup-counter/issues/98) is a feature request from Jack's mom, a TestFlight tester, relayed by Jack:

> Create an FR to improve the app experience for users with large font. My mom has very large font and the app looks terrible

We do not have her exact text size or device screenshots. "Very large font" on iPhone often means the Accessibility Larger Text slider, but that is an inference.

### How iOS text sizes work, and what the app does today

iOS typography is Dynamic Type. The default is Large (body text is 17 pt). The standard slider has seven sizes, from xSmall (body 14 pt, about 0.82×) to xxxLarge (body 23 pt, about 1.35×). With Accessibility Larger Text on, it continues through AX1–AX5 (body 28–53 pt, about 1.65× to 3.12×).

On iPhone, UIKit scales each text style with its own curve. React Native applies one multiplier, `PixelRatio.getFontScale()`, to every `Text` font size. At xxxLarge that multiplier is 23/17 (about 1.35). At AX5 it is about 3.12, so the 180 pt live counter becomes about 560 pt.

The design tokens in `src/ui/tokens.ts` are the default-size values. The shared `Text` component does not cap scaling, and neither do the raw React Native `Text` views in `Button`, `Pill`, and `Avatar`. So on a real iPhone the type already grows and shrinks with the system setting. The containers often do not grow with it.

React Native has no `minFontSizeMultiplier`. `maxFontSizeMultiplier={1}` stops growth at Large but still lets the scale fall below 1.0. To stop shrinking as well, the app would have to set `allowFontScaling={false}` app-wide.

### What this audit is, and what it is not

This is a **code audit of `origin/dev`**, plus **approximate web previews** of the current app at standard sizes above the default (xLarge, xxLarge, xxxLarge), at AX1, and at AX5. The pictures use the existing UI preview (`tools/preview/`): the app's own screens, in an iPhone-sized window (402 × 874 pt), with canned data. Font sizes were multiplied by the same uniform ratio React Native uses at that Dynamic Type size. Those preview-only changes were not kept. The pictures are **not iPhone screenshots**. They are labeled APPROXIMATE.

Gaps, which the preview docs already call out: Inter instead of SF Pro; no status bar; the JS tab bar instead of the native iOS 26 tab bar (tab labels in these pictures did not grow; on a real iPhone the native tab bar will); native segmented controls and date pickers are not the real iOS controls. React Native's uniform multiplier is also slightly harsher on large titles and hero numbers than UIKit; that is what the iPhone app does today.

The large-size pictures below are evidence of what a cap at Large avoids. We are not going to reflow those screens.

### What already slips above Large

At xLarge, long Your-turn titles next to **Start a set** already ellipsize. At xxLarge and xxxLarge, Settings row titles and the Notifications subtitle trim, and New challenge's **Cancel** wraps and collides with the title in the 44 pt header. At AX5, Today, Counting, Settings, Welcome, and Challenges fall apart: titles become "To…", the counter fills the screen, and **Get started** can sit off a non-scrolling Welcome. That is the "looks terrible" report.

![APPROXIMATE: Challenges at the default size (Large), titles fully visible](assets/0006/approx-large-challenges.png)

![APPROXIMATE: Challenges at xxxLarge](assets/0006/approx-xxxl-challenges.png)

![APPROXIMATE: Settings at xxxLarge](assets/0006/approx-xxxl-settings.png)

![APPROXIMATE: New challenge at xxxLarge, Cancel is broken](assets/0006/approx-xxxl-new-challenge.png)

![APPROXIMATE: Today at AX5, the largest accessibility size](assets/0006/approx-ax5-today.png)

A cap at Large means those layouts never have to hold a larger type size. People on xLarge through AX5, including mom if she is on an accessibility size, see the designed (Large) layout instead.

### Smaller than default: layouts stay fine

xSmall, Small, and Medium (about 0.82×, 0.88×, and 0.94×) were not recaptured in the web preview. A code pass of the layout is enough to say they should stay clean:

- Primary chrome already uses fixed or minimum heights: large buttons are 56 pt, text-only buttons 48 pt, small buttons 34 pt, list rows 52 pt, tab headers a minimum row height, week-strip dots 30 pt. Hit targets do not shrink with the type.
- Pills, the Today goal chip, and similar chips have fixed heights; smaller labels just sit in the same box with a little more padding.
- The All Sets day-label row uses a fixed 16 pt height. That was tight at xxxLarge; at xSmall the caption is about 10 pt and has room.
- Nothing in the layout depends on type staying at the designed size. The usual large-type failures (clipping, wrapping in a 44 pt header, ellipsized row titles) do not appear when type gets smaller.

The visible effect is slightly smaller labels and slightly more padding. Caption text at xSmall is about 10 pt, which is small, but that is the size the person asked for. Hero and display numbers stay at their designed size either way, so the live counter and the Today ring number will look large next to shrunken labels; that is already implied by the hero decision.

Jack chose to allow xSmall, Small, and Medium. Use `maxFontSizeMultiplier={1}` only; do not also set `allowFontScaling={false}` app-wide.

## Why the live counter glitches at 9 → 10

This happens at the default text size, not only at large type. The in-set count is drawn by `RollingNumber` in `src/ui/RollingNumber.tsx`, used from `SessionScreen`. The wrapper is an unsized `View`. The new value is in document flow and, by design, "is on screen at once," so it becomes the box's width immediately. The outgoing value is `position: 'absolute'` with `left: 0; right: 0; alignItems: 'center'`.

`type.counter` already sets `fontVariant: ['tabular-nums']` (and `letterSpacing: -4`). Tabular numbers only make each *digit* the same width. They do not reserve a second or third digit, so "10" is still about twice as wide as "9". At the 9 → 10 tick the box jumps from one digit wide to two. The parent column is `alignItems: 'center'`, so the wider box stays centered and the outgoing "9" is recentered inside it: the glyph shifts sideways during the 180 ms roll. The same jump happens at 99 → 100. Going down (10 → 9) is rougher: the in-flow width shrinks to one digit at once, and the outgoing "10" is constrained to that narrower box.

Today's ring and no-goal count use the same `RollingNumber` pattern, so they can jump the same way when the daily total crosses 9 or 99. The 3-2-1 digit only ever shows one digit, so it does not have this problem.

## Goals and non-goals

**Goals**

- Font scaling is capped at Large (`maxFontSizeMultiplier={1}`) app-wide, so type never grows past the designed size.
- Hero and display numbers never scale with Dynamic Type (`allowFontScaling={false}`): the live set counter (180 pt), the number inside the Today ring (84 pt in a 224 pt ring), the 3-2-1 digit, and the other `hero` / `counter` figures.
- The live counter's layout does not shift between 1, 2, and 3 digits. Going from 9 to 10 (or 99 to 100) leaves the box where it is.
- At xSmall, Small, and Medium, layouts stay usable: labels are readable, primary actions are reachable, and nothing important is clipped or covered.
- A check exists so a later change that removes the cap, or reintroduces the 9 → 10 jump, is caught.

**Non-goals**

- Reflowing layouts for xLarge–xxxLarge or for AX1–AX5. Jack first decided not to support accessibility sizes as a target, and then chose to cap at Large, so those larger-size layout fixes are out of scope.
- An in-app text-size control. iOS Settings remains the control.
- Matching UIKit's per-style metrics exactly.
- Redesigning the product, changing copy, or changing how reps are counted.
- A new native build, new font files, or new native modules.
- Android, or the invite website, in this pass.

## User experience

There is no new screen and no new setting. The person keeps using iOS Settings → Display & Brightness → Text Size, or Settings → Accessibility → Display & Text Size → Larger Text.

At Large and above, including the accessibility sizes, the app looks like today's designed (Large) layout. Type does not grow. Someone who has the accessibility slider all the way up, as mom likely does, gets the default design instead of the broken AX5 layout. They do not get larger type.

Below Large, labels shrink a little and the chrome stays the same size. The live counter and the other hero and display numbers stay at the size they are today at the default text setting, so they remain easy to see from the floor. Counting through 9 to 10, or 99 to 100, should not nudge the number or the layout around it.

No MOCKUP frames are attached. The pictures above are the current app (approximate) at the large sizes we measured, which the cap will no longer show.

## Proposal

Cap font scaling at Large, never scale hero and display numbers, and keep the live counter still between 1, 2, and 3 digits. Do not reflow screens for larger type.

### 1. Cap font scaling at Large

Set `maxFontSizeMultiplier={1}` on the shared `Text` component, and on the raw React Native `Text` and `TextInput` uses that do not go through it (`Button`, `Pill`, and the username / search fields). xLarge through AX5 then render like Large, not like the pictures above.

### 2. Hero and display numbers never scale

Set `allowFontScaling={false}` on hero and display numbers so they stay at their designed size at every Dynamic Type setting: the live set counter, the Today ring number, the Today no-goal count, the 3-2-1 digit, the set-summary and set-ended totals, and the other `hero` / `counter` figures. Labels around these numbers ("reps", "of 50 today") follow the app-wide cap, so they can still shrink at xSmall, Small, and Medium.

The live counter is easy to miss: it uses the shared `Text` with `style={styles.count}` and no `variant="hero"`, so a flag on the hero variant alone would not cover it. Avatar initials should also stay unscaled; they sit in a fixed circle and are a graphic, not a sentence.

### 3. Keep the live counter still between 1, 2, and 3 digits

Give the live counter a fixed-width box sized for three tabular digits, and center the number in it, so 9, 10, and 100 occupy the same layout. Keep tabular numbers so the glyphs themselves do not jiggle inside that box. The same reserved width should be used anywhere else `RollingNumber` can cross from 1 to 2 or 3 digits (the Today ring and the no-goal count). The 3-2-1 digit does not need it.

### 4. Allow smaller-than-default sizes

Leave the floor open: do not set `allowFontScaling={false}` app-wide. People on xSmall, Small, or Medium keep slightly smaller labels.

### 5. Stay in the existing typography

Keep the tokens in `src/ui/tokens.ts` as the default-size scale. Do not add an in-app font setting or a second type ramp. Do not spend this pass reflowing Challenges, Settings, New challenge, or any other screen for larger type.

## Data model and RPC/view changes

None. This is layout and typography in the app. Counting, scoring, challenges, and records do not change. There is no migration.

## Testing

Follow the testing philosophy in [docs/developer-guide.md](../developer-guide.md#testing-philosophy): test behavior, not plumbing.

- Assert the cap itself: the shared `Text` (and Button / Pill / TextInput) use `maxFontSizeMultiplier={1}`.
- Assert hero and display numbers, including the live counter's `Text`, use `allowFontScaling={false}`.
- Assert or otherwise check that 1-, 2-, and 3-digit values of the live counter occupy the same width (a fixed, centered box). Today's ring and no-goal count should hold still the same way.
- Extend `tools/preview` with a font-scale option. At a scale above 1.0, labels should match the default size (the cap). A small flow at xSmall (about 0.82×) should still find and tap primary actions, and required titles should remain in the accessibility tree as full words. Keep this under `tools/preview` so it does not change the native fingerprint.
- Manual check on an iPhone, in Pushup Dev: the default size, xSmall, and one accessibility size to confirm the cap holds. Also count through 9 to 10, and 99 to 100 if practical, and confirm the counter does not jump.
- Do not add tests whose only job is to touch a typography helper.

## Rollout and migration

- No database migration.
- **OTA-safe.** This is JavaScript layout and typography. It does not add or change native modules, fonts, or the app config, so the native fingerprint should not change. Do not start an EAS build unless something unexpected in implementation would change native code, and only with Jack's OK.
- Already-installed 1.3.1 (and later) builds pick this up on the matching update channel.
- Production is unchanged until a later `dev` → `main` release. The completing implementation PR, and the release PR, should say `Closes #98`. This RFC PR must not.

## Alternatives

- **Cap at xxxLarge, and fix the three screens that slip** (Challenges Your-turn rows, Settings rows, and the New challenge header and friend names). This was the accepted option earlier on 2026-11-29. It would have given people on the standard slider, and mom, the largest standard size. Superseded; Jack changed the cap to Large and dropped those layout fixes.
- **Cap at xLarge, with little or no layout work.** Almost every screen is already clean at xLarge; the leftover is long Your-turn titles. Not chosen.
- **Support AX1–AX5 with a full reflow** (the first draft of this RFC). That would make the app work at mom's likely size without a cap. Jack decided not to support those sizes as a layout target. Rejected.
- **Disable scaling in both directions (`allowFontScaling={false}` app-wide).** Everyone would see the designed size, including people on xSmall–Medium. Considered as option B; Jack chose option A instead, so smaller sizes still shrink.
- **Rely on `fontVariant: ['tabular-nums']` alone to stop the 9 → 10 jump.** The counter token already does this, and the box still changes width when a digit is added. Rejected; the reserved 3-digit width is what keeps the layout still.
- **Do nothing.** The app stays hard to use at large and accessibility sizes. Rejected; we have a direct report.
- **Rebuild the UI in SwiftUI** so type follows UIFontMetrics automatically. That would be a native rebuild, not an OTA typography pass, and it is out of scope.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-29 | Do not support accessibility text sizes (AX1–AX5) as a layout target. Those sizes are capped rather than getting their own reflowed layouts. | Jack |
| 2026-11-29 | Cap font scaling at xxxLarge (23/17, about 1.35×) and fix Challenges Your-turn rows, Settings rows, and the New challenge header and friend names so those screens hold up at that size. **Superseded the same day:** the cap is now Large, and those layout fixes are not in scope. | Jack |
| 2026-11-29 | Cap font scaling at the default size, Large (`maxFontSizeMultiplier={1}`), app-wide. No layout fixes for xLarge or larger. This supersedes the xxxLarge decision. | Jack |
| 2026-11-29 | Hero and display numbers (the live set counter, the Today ring number, the 3-2-1 countdown, and the same kind of figure elsewhere) never scale with Dynamic Type (`allowFontScaling={false}`). They stay at their designed size. | Jack |
| 2026-11-29 | The live counter's layout must not shift between 1, 2, and 3 digits. Use a fixed-width container or tabular numbers, centered, so 9 to 10 does not move the layout. | Jack |
| 2026-11-29 | Allow xSmall, Small, and Medium to still shrink the type. Use `maxFontSizeMultiplier={1}` only; do not also disable scaling in both directions. | Jack |
| 2026-11-29 | Accepted by merging [PR #109](https://github.com/jackroseman/pushup-counter/pull/109) into `dev`. | Jack |
| 2026-11-29 | Implemented in [PR #110](https://github.com/jackroseman/pushup-counter/pull/110). | |
| 2026-11-29 | Native UIKit and SwiftUI controls (tab bar, navigation titles, segmented controls, menus, alerts, sheets, date pickers) also cap at Large, while smaller sizes still shrink. `maxFontSizeMultiplier` does not apply to them; use `maximumContentSizeCategory` on the window and SwiftUI `dynamicTypeSize({ max: 'large' })` on Expo UI hosts. | Jack |
