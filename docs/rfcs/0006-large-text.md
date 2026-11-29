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

Support the seven standard iOS text sizes (xSmall through xxxLarge) in Rep Royale, and cap font scaling so accessibility sizes (AX1–AX5) render at xxxLarge instead of breaking the layout. This is the design for [#98](https://github.com/jackroseman/pushup-counter/issues/98), logged from Sunny's mom: she uses very large text and says the app looks terrible.

Sunny decided not to support the accessibility sizes as a layout target ("Let's not support it"), and then chose to cap font scaling at xxxLarge (about 1.35×) and fix the three screens that slip at that size: Challenges Your-turn rows, Settings, and New challenge. Hero and display numbers (the live counter, the Today ring number, the 3-2-1 countdown, and the same kind of figure elsewhere) never scale with Dynamic Type (`allowFontScaling={false}`), so they stay at their designed size. The live counter's layout must not shift when the count goes from 1 to 2 to 3 digits: 9 to 10 should not move the box. Accessibility sizes (AX1–AX5) render like xxxLarge instead of breaking the layout.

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

- The seven standard iOS text sizes, up through xxxLarge, look and work like the same Rep Royale: labels are readable, primary actions are reachable, and nothing important is clipped or covered.
- Accessibility sizes (AX1–AX5) are capped so they look like xxxLarge, not like a broken layout.
- Hero and display numbers never scale with Dynamic Type (`allowFontScaling={false}`): the live set counter (180 pt), the number inside the Today ring (84 pt in a 224 pt ring), the 3-2-1 digit, and the other `hero` / `counter` figures.
- The live counter's layout does not shift between 1, 2, and 3 digits. Going from 9 to 10 (or 99 to 100) leaves the box where it is.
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

Up through xxxLarge, the app should look like the same monochrome Rep Royale, just with larger type. Labels wrap where they need to, and a tight row (a title next to a value or a button) stacks rather than truncating. The live counter and the other hero and display numbers stay at the size they are today at the default text setting, so they remain easy to see from the floor without filling the phone. Counting through 9 to 10, or 99 to 100, should not nudge the number or the layout around it.

Above xxxLarge, including the accessibility sizes, type stops growing. The layout is the same as xxxLarge. Someone who has the accessibility slider all the way up, as mom likely does, gets xxxLarge instead of the broken AX5 layout.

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

With the cap at xxxLarge and the fixes below, every standard size through xxxLarge is clean, and AX1–AX5 look like xxxLarge instead of like the AX5 picture.

## Why the live counter glitches at 9 → 10

This happens at the default text size, not only at large type. The in-set count is drawn by `RollingNumber` in `src/ui/RollingNumber.tsx`, used from `SessionScreen`. The wrapper is an unsized `View`. The new value is in document flow and, by design, "is on screen at once," so it becomes the box's width immediately. The outgoing value is `position: 'absolute'` with `left: 0; right: 0; alignItems: 'center'`.

`type.counter` already sets `fontVariant: ['tabular-nums']` (and `letterSpacing: -4`). Tabular numbers only make each *digit* the same width. They do not reserve a second or third digit, so "10" is still about twice as wide as "9". At the 9 → 10 tick the box jumps from one digit wide to two. The parent column is `alignItems: 'center'`, so the wider box stays centered and the outgoing "9" is recentered inside it: the glyph shifts sideways during the 180 ms roll. The same jump happens at 99 → 100. Going down (10 → 9) is rougher: the in-flow width shrinks to one digit at once, and the outgoing "10" is constrained to that narrower box.

Today's ring and no-goal count use the same `RollingNumber` pattern, so they can jump the same way when the daily total crosses 9 or 99. The 3-2-1 digit only ever shows one digit, so it does not have this problem.

## Proposal

Cap font scaling at xxxLarge (23/17, about 1.35×), never scale hero and display numbers, keep the live counter still between 1, 2, and 3 digits, and fix only the three screens that slip at xxxLarge.

### 1. Cap font scaling at xxxLarge

Set `maxFontSizeMultiplier` to 23/17 (about 1.35) on the shared `Text` component, and on the raw React Native `Text` and `TextInput` uses that do not go through it (`Button`, `Pill`, and the username / search fields). Accessibility sizes then render like xxxLarge, not like AX5.

### 2. Hero and display numbers never scale

Set `allowFontScaling={false}` on hero and display numbers so they stay at their designed size at every Dynamic Type setting: the live set counter, the Today ring number, the Today no-goal count, the 3-2-1 digit, the set-summary and set-ended totals, and the other `hero` / `counter` figures. Labels around these numbers ("reps", "of 50 today") still follow the xxxLarge cap.

The live counter is easy to miss: it uses the shared `Text` with `style={styles.count}` and no `variant="hero"`, so a flag on the hero variant alone would not cover it. Avatar initials should also stay unscaled; they sit in a fixed circle and are a graphic, not a sentence.

### 3. Keep the live counter still between 1, 2, and 3 digits

Give the live counter a fixed-width box sized for three tabular digits, and center the number in it, so 9, 10, and 100 occupy the same layout. Keep tabular numbers so the glyphs themselves do not jiggle inside that box. The same reserved width should be used anywhere else `RollingNumber` can cross from 1 to 2 or 3 digits (the Today ring and the no-goal count). The 3-2-1 digit does not need it.

### 4. Fix the three screens that slip at xxxLarge

These are layout changes, not a visual redesign:

- **Your turn rows** (Today and Challenges). When the title and **Play** / **Start a set** no longer fit side by side, put the button under the title and let the title wrap, so "Most reps this week" stays whole.
- **Settings (and the same `ListRow`).** Let titles wrap, and stack the value or **Turn on** under the title when the row no longer fits, so "Daily reminder" and "Quiet hours" stay whole.
- **New challenge.** Give the sheet header a `minHeight` of 44 pt, not a fixed height, so **Cancel** does not wrap onto "Kind". Let friend names under the avatars wrap or take two lines ("Maya R").

Do not spend this pass reflowing Welcome, the set flow, You, or League; they already hold up at xxxLarge. Native tab bar, switches, date pickers, action sheets, and the segmented control stay as they are.

### 5. Stay in the existing typography

Keep the tokens in `src/ui/tokens.ts` as the default-size scale. Do not add an in-app font setting or a second type ramp.

## Data model and RPC/view changes

None. This is layout and typography in the app. Counting, scoring, challenges, and records do not change. There is no migration.

## Testing

Follow the testing philosophy in [docs/developer-guide.md](../developer-guide.md#testing-philosophy): test behavior, not plumbing.

- Assert the cap itself: the shared `Text` (and Button / Pill / TextInput) use `maxFontSizeMultiplier` of 23/17 (about 1.35).
- Assert hero and display numbers, including the live counter's `Text`, use `allowFontScaling={false}`.
- Assert or otherwise check that 1-, 2-, and 3-digit values of the live counter occupy the same width (a fixed, centered box). Today's ring and no-goal count should hold still the same way.
- Extend `tools/preview` with a font-scale option and a small flow at xxxLarge that opens Today, Counting, You, Settings, League, Challenges, and New challenge. The check fails if a scripted step cannot find or tap a primary action, or if a required title such as "Today", "Daily reminder", or "Cancel" is missing from the accessibility tree as a full word. Keep this under `tools/preview` so it does not change the native fingerprint.
- Manual check on an iPhone, in Pushup Dev: the default size, xxxLarge, and one accessibility size to confirm the cap holds. Also count through 9 to 10, and 99 to 100 if practical, and confirm the counter does not jump.
- Do not add tests whose only job is to touch a typography helper.

## Rollout and migration

- No database migration.
- **OTA-safe.** This is JavaScript layout and typography. It does not add or change native modules, fonts, or the app config, so the native fingerprint should not change. Do not start an EAS build unless something unexpected in implementation would change native code, and only with Sunny's OK.
- Already-installed 1.3.1 (and later) builds pick this up on the matching update channel.
- Production is unchanged until a later `dev` → `main` release. The completing implementation PR, and the release PR, should say `Closes #98`. This RFC PR must not.

## Alternatives

- **Support AX1–AX5 with a full reflow** (the first draft of this RFC). That would make the app work at mom's likely size without a cap. Sunny decided not to support those sizes as a layout target. Rejected.
- **Cap at Large (`maxFontSizeMultiplier={1}`).** That is the only size that is fully clean on every screen today, but it turns Dynamic Type off. People on the standard slider, and mom, would see the default size. It would not really answer #98.
- **Cap at xLarge, with little or no layout work.** Almost every screen is already clean. The leftover is long Your-turn titles next to **Start a set**. Considered as option A; Sunny chose option B instead.
- **Cap at xxxLarge, and fix the three screens that slip.** Most of the app already looks good at the largest standard size. The leftover work is Your-turn rows, Settings rows, and the New challenge header and friend names, plus the hero cap. Accessibility sizes then look like xxxLarge. This is the accepted option.
- **Rely on `fontVariant: ['tabular-nums']` alone to stop the 9 → 10 jump.** The counter token already does this, and the box still changes width when a digit is added. Rejected; the reserved 3-digit width is what keeps the layout still.
- **Do nothing.** The app stays hard to use at accessibility sizes. Rejected; we have a direct report.
- **Rebuild the UI in SwiftUI** so type follows UIFontMetrics automatically. That would be a native rebuild, not an OTA typography pass, and it is out of scope.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-29 | Do not support accessibility text sizes (AX1–AX5) as a layout target. Those sizes are capped so they render like xxxLarge, rather than getting their own reflowed layouts. | Sunny |
| 2026-11-29 | Cap font scaling at xxxLarge (23/17, about 1.35×) and fix Challenges Your-turn rows, Settings rows, and the New challenge header and friend names so those screens hold up at that size. | Sunny |
| 2026-11-29 | Hero and display numbers (the live set counter, the Today ring number, the 3-2-1 countdown, and the same kind of figure elsewhere) never scale with Dynamic Type (`allowFontScaling={false}`). They stay at their designed size. | Sunny |
| 2026-11-29 | The live counter's layout must not shift between 1, 2, and 3 digits. Use a fixed-width container or tabular numbers, centered, so 9 to 10 does not move the layout. | Sunny |
