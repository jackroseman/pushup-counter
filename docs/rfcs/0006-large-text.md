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

Make every screen in Rep Royale hold up when someone uses a large iOS text size, including the largest accessibility size. This is the design for [#98](https://github.com/jackroseman/pushup-counter/issues/98), logged from Sunny's mom: she uses very large text and says the app looks terrible.

The app already lets iOS scale its type. It never turns scaling off (`allowFontScaling` and `maxFontSizeMultiplier` are unused). What it does not do is let the layout grow and wrap with that type. Fixed-height buttons, 44 pt nav bars, single-line rows, and already-huge hero numbers (the 180 pt live counter, the Today ring, the 3-2-1 countdown) break once the text is large.

This RFC proposes to reflow layouts: labels wrap, rows stack vertically when they no longer fit side by side, and heights are minimums rather than caps. The only places we cap scaling are elements that are already large and cannot reflow, such as the live rep counter, the numbers inside the Today ring and the countdown ring, charts, and avatar initials. We should not cap type app-wide.

This is an over-the-air app change. It does not need a new native build, and it does not change the database. Production stays untouched until a later release to `main`.

## Problem and evidence

[#98](https://github.com/jackroseman/pushup-counter/issues/98) is a feature request from Sunny's mom, a TestFlight tester, relayed by Sunny:

> Create an FR to improve the app experience for users with large font. My mom has very large font and the app looks terrible

We do not have her exact text size, device, or screenshots. "Very large font" on iPhone usually means the Accessibility Larger Text slider, not only the standard Text Size slider, but that is an inference.

### How iOS text sizes work, and what the app does today

iOS typography is Dynamic Type. The default size is Large (body text is 17 pt). The standard slider goes up to xxxLarge (body 23 pt, about 1.35×). With Accessibility Larger Text on, it goes up to Accessibility 5, often called AX5 (body 53 pt, about 3.12×).

On iPhone, UIKit scales each text style with its own curve: body grows a lot, large titles grow less. React Native does not do that. It applies one multiplier, `PixelRatio.getFontScale()`, to every `Text` font size. At AX5 that multiplier is about 3.12, so a 17 pt body becomes about 53 pt (similar to Apple), a 34 pt large title becomes about 106 pt (larger than Apple's large title at that size), and the 180 pt live counter becomes about 560 pt.

The design tokens in `src/ui/tokens.ts` are the default-size values (body 17, large title 34, counter 180, and so on). The shared `Text` component does not cap scaling, and neither do the raw React Native `Text` views in `Button`, `Pill`, and `Avatar`. So on a real iPhone the type already grows. The containers often do not.

### What this audit is, and what it is not

This is a **code audit of `origin/dev`**, plus **approximate web previews** of the current app at a 3.12× font scale, the same uniform multiplier React Native applies at AX5.

The pictures were made with the existing UI preview (`tools/preview/`): the app's own screens, in an iPhone-sized window (402 × 874 pt), with canned data. For this audit only, font sizes were multiplied by 3.12 at build time, then those preview-only changes were thrown away. They are **not iPhone screenshots**. They are labeled APPROXIMATE. Gaps, which the preview docs already call out:

- The preview uses Inter, not SF Pro, and has no status bar or home indicator.
- It uses the JS tab bar, not the native iOS 26 tab bar that ships on the phone. Tab labels in these pictures did not grow; on a real iPhone the native tab bar will.
- Native segmented controls, date pickers, and Sign in with Apple are not the real iOS controls here.
- React Native's uniform multiplier is slightly harsher on large titles and hero numbers than UIKit's per-style metrics. That is also what the iPhone app does today, so the over-scaling of the 180 pt counter is real, not a preview artifact.

We did not render the largest standard size (xxxLarge, 1.35×) as pictures. At that size many buttons would still fit their fixed 56 pt height, but tight single-line rows, 44 pt nav titles, pills, and the already-large counter would start to strain. The pictures below are the accessibility extreme, which is the bar this RFC aims at.

### What likely breaks, from the code

These patterns repeat across the app:

| Pattern | Where | What happens at a large size |
| --- | --- | --- |
| Fixed `height` (not `minHeight`) on text containers | `Button` (56 / 48 / 34 pt), `Pill` (22–32 pt), "Set a daily goal" chip (30 pt), reminder time pill (32 pt) | The type grows and is clipped or overflows the capsule. |
| 44 pt nav / sheet / set bars, often with an absolutely positioned title | `Screen`, `SessionScreen` SetBar, `OnboardingBar`, `SheetHeader`, `GoalSheet`, `NewChallengeSheet`, `SetDetailsScreen` | The title collides with the close and action buttons, or is clipped. |
| `TabHeader` with `numberOfLines={1}` and trailing actions | Today, Compete, You | "Today" and "Compete" truncate ("To…", "Co…") next to the streak chip or the friends / + buttons. "You" still fits. |
| Single-line horizontal rows (`numberOfLines={1}`) | `ListRow`, Settings, Your turn cards, league podium and rows, challenge standings, friend names | Titles and values truncate to a letter or two, or a side button covers the label. |
| Already-huge hero numbers, uncapped | Live counter 180 pt, Today ring 84 pt inside a 224 pt ring, countdown ~160 pt inside a 250 pt ring, summary / You stat numbers | The number overflows the ring or the screen and covers the chrome around it. |
| Fixed, tight graphics that also scale their text | `Avatar` initials, `WeekStrip` 30 pt dots, chart SVG labels (which do not scale) | Initials spill out of the circle; day counts overflow the dots; chart labels stay small while nearby type grows. |
| Non-scrolling or footer-overlaid layouts | Welcome (no `ScrollView`, `marginTop: 150` on the hero), countdown / summary / How it works with a button over the copy | Primary actions sit on top of text, or drop below the screen. |

`Segmented` already uses the native control, `Switch` and `DateTimePicker` are native, and the iPhone tab bar is the native one (`NATIVE_TABS` in `src/navigation/tabs.ts`). Those are the right building blocks. The damage is in our custom layout around them.

### Approximate previews at the largest accessibility size

Each picture is the current app, at a 3.12× font scale. These are APPROXIMATE web previews, not iPhone screenshots.

**Welcome.** The 40 pt wordmark becomes huge. "Push-ups every day. Your phone counts every rep." wraps, and **Get started** and **I already have an account** are pushed off the bottom of a layout that does not scroll. On a phone, a first-time user may not be able to start.

![APPROXIMATE: Welcome at the largest accessibility text size](assets/0006/approx-ax5-welcome.png)

**Today.** The title truncates to "To…". The 84 pt ring count overflows the 224 pt ring and covers "of 50 today" and "28 to go". The streak chip cannot hold "12". The Start a set button is barely holding its 56 pt height. League and Your turn cards are pushed down, mostly off screen.

![APPROXIMATE: Today at the largest accessibility text size](assets/0006/approx-ax5-today.png)

**Counting.** The 180 pt counter fills the screen and covers the "Set 2 · 0:09" title. **End set** sits on top of the live depth chart. "Live depth" and "Face centered" wrap. The Full pill overflows its capsule.

![APPROXIMATE: Counting at the largest accessibility text size](assets/0006/approx-ax5-counting.png)

**Ready / 3-2-1.** The countdown digit overflows its ring. "Start over" sits on top of "Keep looking down at your phone."

![APPROXIMATE: Ready countdown at the largest accessibility text size](assets/0006/approx-ax5-countdown.png)

**Lay your phone flat** is a useful contrast: the instruction wraps cleanly, the level graphic does not contain type, and the screen still reads. The 44 pt "Get set" bar is tight, but this is close to how a screen should behave.

![APPROXIMATE: Lay your phone flat at the largest accessibility text size](assets/0006/approx-ax5-lay-flat.png)

**Set summary.** The "New best month" pill clips. The big 7 fills the screen. **Done** covers the challenge line and **Set details**.

![APPROXIMATE: Set summary at the largest accessibility text size](assets/0006/approx-ax5-summary.png)

**Set details.** The absolutely centered "Set details" title overflows the 44 pt bar and covers the date. Tile values clip ("3." instead of 38). The depth card's "Average depth" label is crushed next to "100%".

![APPROXIMATE: Set details at the largest accessibility text size](assets/0006/approx-ax5-set-details.png)

**You.** The avatar initial overflows the circle. "@sunny · Since …" truncates. Lifetime reps become "1..". The lower record tiles are cut off.

![APPROXIMATE: You at the largest accessibility text size](assets/0006/approx-ax5-you.png)

**Settings.** "Daily goal" is squeezed to a scrap next to "40 a day". "Count out loud" becomes "Count …". The Notifications row is unreadable, with **Turn on** on top of the title.

![APPROXIMATE: Settings at the largest accessibility text size](assets/0006/approx-ax5-settings.png)

**League.** "Compete" truncates to "Co…". The week line wraps under the "Total" control. Podium names become "Ja…" and "Br…". Rows below the podium are truncated.

![APPROXIMATE: League at the largest accessibility text size](assets/0006/approx-ax5-league.png)

**Challenges.** Invite titles truncate. **Decline** and **Accept** become "De…" and "Ac…". **Play** and **Start a set** cover the challenge names.

![APPROXIMATE: Challenges at the largest accessibility text size](assets/0006/approx-ax5-challenges.png)

**Challenge detail.** The standings still read, but "Kind" and "Length" become "K.." and "Len…".

![APPROXIMATE: Challenge detail at the largest accessibility text size](assets/0006/approx-ax5-challenge-detail.png)

**New challenge.** The sheet title covers Cancel and the "Kind" heading. **Send challenge** overlaps the type tiles. The tiles themselves wrap, which is the right idea.

![APPROXIMATE: New challenge at the largest accessibility text size](assets/0006/approx-ax5-new-challenge.png)

**How it works** and **Pick a daily goal** wrap their titles reasonably, but the bottom buttons cover the last lines and the first goal row.

![APPROXIMATE: How it works at the largest accessibility text size](assets/0006/approx-ax5-how-it-works.png)

![APPROXIMATE: Pick a daily goal at the largest accessibility text size](assets/0006/approx-ax5-pick-goal.png)

The worst screens, from this audit, are **Today** (title plus ring), **Counting** (the live counter), **Settings** and **Challenges** (single-line rows and buttons), **Welcome** (primary actions off screen), and **Set summary / Set details**.

## Goals and non-goals

**Goals**

- Every shipped screen remains usable at the largest standard size and at the largest accessibility size (AX5): you can read the labels, reach the primary actions, and nothing important is clipped or covered.
- Layouts reflow. Labels wrap. Rows stack vertically when a side-by-side row no longer fits. Heights are minimums, not caps.
- Caps are used only on elements that are already large and cannot reflow (live counter, ring and countdown digits, chart plot, avatar initials).
- Prefer Apple-native controls that already follow Dynamic Type, where we already have them (tab bar, switch, date picker, action sheet, segmented control). New custom controls should behave the same way.
- A check exists so a later layout change that breaks the largest size is caught.

**Non-goals**

- Capping type app-wide, or adding an in-app text-size control. iOS Settings remains the control.
- Matching UIKit's per-style metrics exactly. We can cap hero numbers and leave body type on React Native's multiplier. A later change could adopt per-style metrics; this RFC does not require it.
- Redesigning the product, changing copy, or changing how reps are counted.
- A new native build, new font files, or new native modules.
- Android, or the invite website, in this pass. The feedback is from an iPhone.
- Making the web preview a perfect stand-in for an iPhone. Device QA still happens on a phone.

## User experience

There is no new screen and no new setting. The person keeps using iOS Settings → Display & Brightness → Text Size, or Settings → Accessibility → Display & Text Size → Larger Text. The app should just look like the same Rep Royale, at a larger size, in the existing style (monochrome, SF Pro, the current tokens).

What they should see, at a large size:

- **Tab titles.** "Today", "Compete", and "You" are fully visible. If the title and the trailing actions (streak, gear, friends, +) cannot sit on one line, the title wraps or the actions move onto the next row. They are never trimmed to "To…" or "Co…".
- **Today.** The ring stays 224 pt. The number inside it stays at its designed 84 pt, so it remains in the ring. "of 50 today", "28 to go", and **Start a set** sit below, at the user's type size, and wrap if needed. League and Your turn cards wrap; the Play / Start a set / Accept / Decline actions move under the title when they no longer fit beside it. The week strip stays readable, with day letters and counts that are not clipped inside 30 pt dots.
- **Counting.** The live count stays at its designed 180 pt, so it remains a big number you can see from the floor without filling the phone. The set title, close, and mute stay usable. "reps", the quality pill, and "N to beat" wrap or stack under the number. The live depth chart keeps a fixed plot height; its "Live depth" / "Face centered" header wraps or stacks. **End set** stays below the chart, not on top of it.
- **Ready, summary, set details, You stats.** Countdown and summary digits that live inside a ring or a tight card stay at their designed size (or shrink only enough to stay inside that shape). Other type on those screens scales and wraps. "New best month" pills grow with their label instead of clipping it. Set details' title is not absolutely centered in a 44 pt bar. Stat tiles may use `adjustsFontSizeToFit` for a long number, but the label ("Lifetime", "Average depth") wraps.
- **Settings, lists, and challenge rows.** A row is title, then value or switch, and it can grow. At large accessibility sizes the value moves under the title, as iOS Settings does, so "Daily goal" and "40 a day" are both fully visible, and **Turn on** does not cover "Notifications". Challenge cards do the same: the name wraps, and **Play** / **Start a set** / **Accept** / **Decline** sit under it, full words, still easy to tap (at least 44 pt).
- **League and podiums.** Names wrap or take a second line rather than becoming "Ja…". The "This week · ends in 3d 7h" line and the Total control stack if they collide.
- **Sheets (New challenge, goals, invites).** Sheet titles wrap or sit on their own row, not on top of Cancel. Primary actions stay pinned to the bottom and do not cover the content; the content scrolls.
- **Onboarding.** Welcome scrolls if needed, and **Get started** stays on screen or becomes reachable by scrolling. How it works and Pick a daily goal already wrap their titles; the bottom buttons no longer cover the last step or the first goal.
- **Tab bar, switches, pickers.** The native iOS controls keep doing what the system does at large sizes.

No MOCKUP frames are attached. The pictures above are the current app (approximate). The changes are reflow, not a new visual design. Implementation should be checked against these same screens at AX5, and against the style guide frames at the default size so the default look does not drift.

## Proposal

If this is accepted, implementation follows the experience above, in this order, without changing product rules.

### 1. Shared components first

Most of the damage is in a handful of primitives used on every screen.

- **`Button`.** Use `minHeight` (56 / 48 / 34 pt) plus vertical padding, not a fixed `height`. Allow the title to wrap to two lines. Keep the monochrome capsule look.
- **`ListRow` / `SectionHeader`.** Let title and subtitle wrap. Grow the row. When the title and the value or a trailing control no longer fit side by side (at large accessibility sizes, or when the text does not fit), stack the value under the title. Keep the switch or button tappable and at least 44 pt.
- **`TabHeader` and every 44 pt bar** (`Screen` navbar, SetBar, OnboardingBar, sheet headers, Set details). Use `minHeight: 44`, not `height: 44`. Stop absolutely centering titles between icon buttons. The title wraps; actions stay visible.
- **`Pill` and similar chips** (streak, quality, "Set a daily goal", "New best …"). Use `minHeight` and horizontal/vertical padding so the label is not clipped. Prefer one line, but grow the chip rather than clip.
- **`Avatar`.** Stop scaling the initial with Dynamic Type (`maxFontSizeMultiplier={1}` or equivalent). The circle is a graphic, not a sentence.
- **`StatTile`.** Keep `adjustsFontSizeToFit` for the number. Let the label and caption wrap.
- **`YourTurnList`, `LeaderRow`, `Podium`, `WeekStrip`.** Same stacking / wrapping rule as list rows. Week-strip dots grow with their content, or the count sits under the dot, so "off" and a two-digit count are not clipped.

### 2. Cap only the fixed hero elements

Use `maxFontSizeMultiplier={1}` (stay at the designed size), or a small cap that still fits the shape:

- The live set counter (`type.counter`, 180 pt).
- The number inside the Today ring (84 pt in a 224 pt ring).
- The 3-2-1 digit inside the countdown ring.
- Chart plot height and SVG axis labels, which are part of a graphic. Nearby titles ("Live depth") still scale and wrap.

Everything else, including "reps", "of 50 today", nav titles, settings, and buttons, keeps full Dynamic Type.

### 3. Make every screen scroll or pin its footer safely

Welcome, set flow, summary, and sheets that can overflow must scroll, or must pin their primary button below scrolling content, so a button never covers copy and never sits off screen. Do not keep a large fixed `marginTop` (Welcome's 150 pt) that fights large type.

### 4. Keep native controls, and watch them

Leave the native tab bar on. Leave native `Switch`, `DateTimePicker`, action sheets, and `Segmented`. If the native segmented control truncates badly at AX5 (the preview cannot show this faithfully), switch that one control at large sizes to a stacked list or a native menu (`MenuPicker`), rather than drawing a custom segment.

### 5. Do this in the existing typography

Keep the tokens in `src/ui/tokens.ts` as the default-size scale. Do not add an in-app font setting. Do not introduce a second type ramp. A small helper to read `fontScale` (or `PixelRatio.getFontScale()`) is enough for "stack this row when the scale is large."

## Data model and RPC/view changes

None. This is layout and typography in the app. Counting, scoring, challenges, and records do not change. There is no migration.

## Testing

Follow the testing philosophy in [docs/developer-guide.md](../developer-guide.md#testing-philosophy): test behavior, not plumbing.

- **Preview capture at the largest accessibility size.** Extend `tools/preview` with a font-scale option (for example `--font-scale 3.12`) and a small flow that opens Today, Counting, You, Settings, League, and Challenges. This is the same tool already used for Reduce Motion. The check fails if a scripted step cannot find or tap a primary action (**Start a set**, **End set**, **Get started**, **Done**, **Turn on**, **Play**, **Accept**) or if a required title such as "Today" or "Compete" is missing from the accessibility tree as a full word. That is a behavior check, not a screenshot-diff for its own sake. Keep this under `tools/preview` so it does not change the native fingerprint.
- **Component tests for the primitives that caused the breakage:** `Button` does not use a fixed `height`; `ListRow` wraps or stacks rather than clipping the title; `TabHeader` does not force `numberOfLines={1}` in a way that drops "Today". Assert the layout rule, not that a function was called.
- **Manual check on an iPhone**, in Pushup Dev, at xxxLarge and at AX5 (Settings → Accessibility → Display & Text Size → Larger Text, slider all the way up). Confirm Welcome, Today, a full set, summary, set details, You, Settings, League, Challenges, and New challenge. The native tab bar, segmented control, and date picker can only be judged here.
- Do not add tests whose only job is to touch a typography helper.

## Rollout and migration

- No database migration.
- **OTA-safe.** This is JavaScript layout and typography. It does not add or change native modules, fonts, or the app config, so the native fingerprint should not change. Do not start an EAS build unless something unexpected in implementation would change native code, and only with Sunny's OK.
- Already-installed 1.3.1 (and later) builds pick this up on the matching update channel. There is no backwards-compatibility issue: older app versions keep their current (broken) large-text layout until they receive the update.
- Production is unchanged until a later `dev` → `main` release. The completing implementation PR, and the release PR, should say `Closes #98`. This RFC PR must not.

## Alternatives

- **Cap font scaling app-wide** (`maxFontSizeMultiplier` of about 1.3, or `allowFontScaling={false}`). This is the alternative in #98. It is much less work and would stop the overflow, but people who need larger text, including Sunny's mom, would still be stuck at near-default sizes. That goes against Apple's guidance and does not answer the feedback. Rejected as the main approach; caps stay limited to hero graphics.
- **Do nothing.** The app stays hard to use at large sizes. Rejected; we have a direct report and a clear audit.
- **Fix only the worst two or three screens.** Faster, but Settings, Challenges, Welcome, and the set flow would still fail. The shared primitives are the right place to start, and the work is not done until every shipped screen holds up.
- **Rebuild the UI in SwiftUI** so type follows UIFontMetrics automatically. That would be a native rebuild of the app, not an OTA typography pass, and it is out of scope.
- **Adopt per-style Dynamic Type metrics** (body grows more than large titles, as UIKit does). Nicer, and it would shrink some of the large-title overflow. It is not required if we cap hero numbers and let titles wrap. It can be a follow-up.

## Open questions

1. **Is the largest accessibility size (AX5) the bar, including design and the regression check?** We do not know mom's exact setting. "Very large font" often means the Accessibility Larger Text slider.
   - Options: AX5 is the bar (standard xxxLarge is also checked); only the largest standard size (xxxLarge, 1.35×) is in scope
   - Recommended: AX5 is the bar. That is the size the pictures use, and it is the one that makes the app look terrible today.

2. **Reflow layouts, with caps only on hero graphics, rather than cap type app-wide?**
   - Options: reflow, with caps only on the live counter, ring and countdown digits, charts, and avatar initials; cap type app-wide to something like 1.3×
   - Recommended: reflow, with those limited caps. An app-wide cap is easier and would not help mom.

3. **Should the live counter, the Today ring number, and the 3-2-1 digit stay at their designed sizes?** They are already as large as the default layout allows (180 pt, 84 pt in a 224 pt ring, about 160 pt in a 250 pt ring).
   - Options: stay at the designed size (`maxFontSizeMultiplier={1}`); allow modest growth until the number still fits its ring or screen; let them scale fully
   - Recommended: stay at the designed size. Letting them scale fully is what fills the screen in the pictures. Labels around them still scale.

4. **At large accessibility sizes, should list and card rows stack the value or action under the title?**
   - Options: stack when the side-by-side row no longer fits (like iOS Settings); keep one horizontal row and truncate; keep one horizontal row and shrink the type
   - Recommended: stack when it no longer fits. Truncating "Daily goal" or covering "Jack invited you" with a button is the failure in the pictures. Shrinking the type fights the user's setting.

5. **Is a `tools/preview --font-scale` flow the right regression check?**
   - Options: preview flow at AX5 that must still find and tap primary actions; Jest-only layout tests; device-only manual QA, no automated check
   - Recommended: the preview flow, plus a few primitive tests, plus a manual iPhone pass. The preview is how this audit was done, it already exists, and it will not change the fingerprint.

6. **Do we need screenshots from mom's phone before implementation starts?**
   - Options: start from this audit and verify on a phone (and with her) during QA; wait for her screenshots first
   - Recommended: start from this audit. We should still check a real iPhone at AX5 before calling the work done, and a preview build for her is the best confirmation.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-29 | RFC opened for review. | Grok Bot |
