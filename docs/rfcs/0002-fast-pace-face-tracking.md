---
rfc: 2
title: "Count fast reps when face tracking drops"
status: Draft
author: "Grok Bot"
created: 2026-11-28
updated: 2026-11-28
issues: [82]
owner: "Sunny (Jack Roseman)"
---

# RFC 0002: Count fast reps when face tracking drops

## Summary

At a fast pace, ARKit sometimes loses the face early in the descent and only finds it again near the top. The rep detector only counts a rep if a *tracked* sample reached the count depth, so those reps are thrown away as shallow dips. This RFC proposes counting a rep through a short tracking gap when the face was clearly on its way down and comes back at the top. The database records that the depth was inferred and decides how such reps score. The RFC also proposes judging depth on raw samples as well as the smoothed one, recording the real sample rate and full gaps in the trace, and drawing short gaps on the live chart instead of breaking the line.

The first phase is JavaScript plus a migration, so it can ship over the air.

A closer look at the traces shows that face tracking stops at about 7 in (17–18 cm) for every tester, and only picks the face up again around 18 in (46 cm) on the way up. Today's scoring scale runs down to a floor of 0.08 m (3.1 in) that the phone never reaches, so a rep can only grade Full if the face is still tracked within about 2 in (5 cm) of where tracking gives out. Sunny confirmed that scoring should be based on the face anchor's distance, so the RFC proposes framing the scale in anchor terms: from each person's calibrated top anchor distance down to a reachable anchor bottom near that ~7 in (17–18 cm) limit. The RFC therefore also plans how to use the TrueDepth sensor's raw depth map, which measures distance without needing to recognize a face. The recommended approach is a hybrid: the face mesh calibrates which part of the depth map is the user's face, and the app follows that region in raw depth when the mesh drops. Before anything is built, a small spike on one dev build measures it on real push-ups. The real version would need a new build, and would carry the earlier sample-rate fix with it. A production experiment the same morning, in which Sunny went slowly until his nose touched the phone and then did six fast reps, matches the 7 in (17–18 cm) floor and shows the proximity sensor did not fire even on a nose touch.

## Problem and evidence

[Issue #82](https://github.com/jackroseman/pushup-counter/issues/82) logs feedback from Jesse Gold, a beta tester: "At a fast push-up pace, face tracking is lost and push-ups get missed." He also noticed that the line in his depth chart "skips" on the way up, as his face accelerates away from the phone.

### How counting works today

- The native module (`modules/pushup-sensors/ios/PushupSensorsModule.swift`) runs `ARFaceTrackingConfiguration` and sends `{ distance, tracked, timestamp }` to JavaScript. It is throttled to `FACE_HZ = 30` (`src/session/useSession.ts`). During a gap it sends **only the first** "lost" sample, then nothing until the face is back.
- `RepDetector` (`src/core/repDetector.ts`) takes a 3-sample median of face distance. A rep starts when the smoothed distance leaves the top zone (`topZoneRatio` 0.2). It counts when the face returns to the top zone **and** a tracked, smoothed sample reached `minCountRatio` (0.3) on the way, or when the proximity sensor fired. When tracking drops, the median window is cleared. The `lostSpan` / `faceLostAtBottom` logic only affects quality. It never makes a rep count.
- `TraceRecorder` (`src/core/trace.ts`) stores a 10 Hz trace (mean per 100 ms bucket). Because the native side sends one lost sample per gap, a gap shows up as one `null` bucket followed by **missing** buckets until the face returns.
- The live chart (`src/components/charts.tsx`) breaks the line wherever the face was not tracked. That break is the "skip" Jesse sees.
- On the server, `rep_metrics` marks a rep `below_count_threshold` (not counted in challenges) when its tracked depth is under `min_count_ratio` and the proximity sensor did not fire.

### What the traces show

This comes from a read-only look at staging on 2026-11-28 (a copy of production data that includes sets up to 2026-11-27 7:05 PM ET). It covers 47 sets with traces (`data_version` 2) from six testers.

- **Losing the face near the bottom is normal for everyone.** Across 811 tracking gaps, the median gap is 500 ms (90th percentile 800 ms). The face is typically lost at about 71% of the available depth and found again at about 7%, which is almost back at the top. Most of the way up is untracked on every rep, for every tester. That is why the live chart breaks on the way up.
- **Missed reps cluster where the face is lost early.** Counting trace dips that left the top zone, had a tracking gap of at least 300 ms, came back to the top, and have no counted rep:

| Tester | Dips in traces | Counted | Dips with a gap and no rep |
| --- | --- | --- | --- |
| Jesse | 36 | 32 | 4 |
| Brett | 204 | 201 | 3 |
| Dean | 160 | 150 | 1 (plus 9 fully tracked shallow dips) |
| Sunny | 353 | 349 | 1 |
| Aaron | 101 | 101 | 0 |
| Lizzy | 10 | 10 | 0 |

- **Jesse's misses all look the same.** In each one, the last tracked bucket is only about 26–38% of the way down. Tracking then drops for 700 ms to 2 s, and comes back at or above his calibrated top:
  - Set `72e6ab3d` (17 reps counted, about 1 rep per second): at 13.6 s the last tracked bucket is 0.42 m (31% depth), lost for 700 ms, back at 0.62 m. No rep counted between reps 11 and 12.
  - Set `6cdd7f95`: at 3.9 s, last tracked 0.39 m (38%), lost 700 ms, back at 0.64 m. No rep.
  - Set `667c9bea`: at 12.0 s, last tracked 0.40 m (33%), lost 2.0 s. No rep. A fourth candidate at 27.6 s (26%, 800 ms) may be the end of the set.
- **Pace alone does not explain it.** Sunny's and Brett's sets run at a similar or faster pace (median rep cycle 750–900 ms) and miss far fewer. The difference is *where* the face is lost: early in the descent instead of near the bottom. It may depend on the device, head angle, or lighting; the app does not record the device model, and Jesse's is unknown.
- **The 3-sample median adds to it.** On a fast descent, the median lags one sample behind the raw distance. When tracking drops right after the deepest tracked sample, that sample is never compared against the count line. In set `6cdd7f95`, the last bucket's mean was past the line, but no rep counted.
- **Sample rate is unmeasured.** Rep timestamps fall on a grid of about 16.7 ms, which is consistent with 60 fps camera frames. The native throttle skips a frame whenever `frame.timestamp - lastEmit` falls just under 1/30 s, so the real rate may be closer to 20 Hz than 30 Hz on some frames. We do not record the rate today, so this is a hypothesis, not a finding.
- **The proximity sensor does not help in practice.** Across these sets, it fired on one counted rep.

Caveats: the trace is 10 Hz bucket means, not the raw samples, and "dip with no rep" is a heuristic. It could include movement that was not a push-up, such as getting up at the end of a set.

### Where face tracking holds and drops

A second read-only pass over the same 47 staging sets measured the face distance at the edges of every tracking gap. Every distance in these traces, and in the case study below, is what ARKit reports today: from the camera to the face anchor, whose origin Apple places "centered behind the face" ([ARFaceAnchor](https://developer.apple.com/documentation/arkit/arfaceanchor)). The skin — the nose, forehead, and the face mesh drawn on the screen — is closer to the lens than these numbers. During calibration, Sunny could see the mesh still tracking quite close to the phone, which matches that: the mesh sits on the skin, while the stored distances are to a point behind the face. A loss is a gap of more than 150 ms between tracked trace buckets. That gives 808 losses (the earlier count of 811 used a slightly different gap rule). Testers are masked as T1–T6. T5 is the reporter of #82.

| Tester | Sets | Top (median) | Closest tracked | Last tracked before a loss (median) | First distance on reacquire (median) | Median gap | Losses that start at 10 in or farther |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | 9 | 19.1 in (48.4 cm) | 6.8 in (17.2 cm) | 8.3 in (21.0 cm) | 15.0 in (38.2 cm) | 500 ms | 34 of 160 (21%) |
| T2 | 3 | 17.9 in (45.4 cm) | 7.0 in (17.7 cm) | 7.2 in (18.4 cm) | 9.9 in (25.1 cm) | 600 ms | 3 of 13 (23%) |
| T3 | 10 | 22.4 in (56.8 cm) | 6.9 in (17.5 cm) | 9.6 in (24.3 cm) | 23.5 in (59.8 cm) | 700 ms | 61 of 154 (40%) |
| T4 | 6 | 21.7 in (55.1 cm) | 6.8 in (17.3 cm) | 7.8 in (19.8 cm) | 21.2 in (53.8 cm) | 700 ms | 2 of 91 (2%) |
| T5 (#82) | 3 | 22.4 in (56.8 cm) | 7.1 in (18.1 cm) | 11.8 in (30.0 cm) | 24.5 in (62.3 cm) | 700 ms | 24 of 38 (63%) |
| T6 | 16 | 19.5 in (49.5 cm) | 6.7 in (17.1 cm) | 7.6 in (19.4 cm) | 17.3 in (43.9 cm) | 500 ms | 4 of 352 (1%) |

Last tracked distance before a loss, all 808 losses:

| Last tracked distance | Losses | Share | Cumulative |
| --- | --- | --- | --- |
| under 7 in (17.8 cm) | 54 | 6.7% | 6.7% |
| 7–8 in (17.8–20.3 cm) | 351 | 43.4% | 50.1% |
| 8–9 in (20.3–22.9 cm) | 224 | 27.7% | 77.8% |
| 9–10 in (22.9–25.4 cm) | 51 | 6.3% | 84.2% |
| 10–12 in (25.4–30.5 cm) | 53 | 6.6% | 90.7% |
| 12–14 in (30.5–35.6 cm) | 27 | 3.3% | 94.1% |
| 14–16 in (35.6–40.6 cm) | 11 | 1.4% | 95.4% |
| 16–20 in (40.6–50.8 cm) | 10 | 1.2% | 96.7% |
| 20 in (50.8 cm) or more | 27 | 3.3% | 100% |

First tracked distance when the face is found again: 17 of 808 (2.1%) under 10 in (25.4 cm), 81 (10.0%) under 12 in (30.5 cm), and 294 (36.4%) at 20 in (50.8 cm) or more. The closest reacquire for each tester was 7.2, 8.7, 10.1, 9.2, 23.6, and 8.8 in (18.3, 22.1, 25.7, 23.4, 59.9, and 22.4 cm).

What this shows:

- **Face tracking has a floor at about 7 in (17–18 cm), the same for everyone.** Every tester's closest tracked distance is 6.7–7.1 in (17.1–18.1 cm), even though their top positions differ by 4.5 in (11 cm). Half of all losses start under 8 in (20.3 cm). A floor that is fixed in distance rather than relative to each person's top looks like a sensing limit, not how people move. Whether it is ARKit's range, the face partly leaving the camera's view, or the head tilting is unverified.
- **Once lost, the face is only found again much farther away.** The median reacquire is around 18 in (46 cm), and almost never under 10 in (25 cm). Losing the face takes a moment at the bottom; finding it again waits until the face is most of the way back up. That is the skip on the way up in every tester's chart.
- **The scale reaches below anything the phone measures.** With today's floor setting of 0.08 m (3.1 in), the deepest depth ratio tracked in any of the 47 sets is 0.81, and Full needs 0.70. Depending on a tester's top, the Full line sits at about 7.6–8.9 in (19–23 cm) from the anchor, so a rep only grades Full if the face is still tracked within about 0.7–1.9 in (2–5 cm) of the tracking floor. That supports Sunny's sense that Full reps are hard to get because of face loss.
- **T5 (the #82 reporter) is the outlier.** 63% of T5's losses start at 10 in (25 cm) or farther, against 1–2% for T4 and T6. Those early losses happen well inside the range where the sensor works for everyone else, which is the case raw depth could cover.

Limits of this data:

- Nothing is recorded while the face is lost, so the true bottom of each rep is unknown. "Closest tracked" is the closest the phone saw, not the closest the person got.
- The trace is 100 ms bucket means. A raw sample can be closer than its bucket's mean, and fast motion smears several centimeters into one bucket.
- The distances are to the face anchor (behind the face), not to the skin, and they depend on phone placement and body size.
- Six testers and 47 sets, on unknown device models (the app does not record the model). Some gaps may be the end of a set or movement that is not a push-up.

### Case study: Sunny's 11-rep experiment (production, 2026-11-28)

On 28 November 2026 at 10:00 AM Eastern (America/New_York), Sunny did a production set of 11 reps on app 1.3.1 (set `9bd6797e`) and described it as he did it: reps 1–5 were slow, all the way down, with his nose touching the phone at the bottom; reps 6–11 were fast, and the app counted all 11. This is a read-only look at that production set. Nothing was copied off production.

The set ran from 10:00:55 to 10:01:36 AM Eastern, about 41 seconds, with a calibrated top of 18.5 in (46.9 cm). With the usual 0.08 m (3.1 in) floor, the Full line sits at 7.7 in (19.7 cm), Good at 11.6 in (29.4 cm), and the count line at 13.9 in (35.2 cm). The closest tracked bucket in the whole set is 6.8 in (17.2 cm), the same ~7 in floor as in the 47 staging sets. Face tracking was lost on every rep (`face_lost_at_bottom` is true on all 11). The proximity sensor did not fire on any of them (`proximity_touched` is false), including the five where the nose touched the phone. (The set's `proximity_available` flag is unset, so we cannot prove monitoring was on, but each rep stores a definite false, not a null.)

| Rep | Pace | Last tracked before loss | Gap | Reacquire | Recorded bottom | Quality |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Slow, 5.1 s | 6.8 in (17.2 cm) | 2.5 s | 8.9 in (22.5 cm) | 6.9 in (17.5 cm) | Full (75%) |
| 2 | Slow, 4.1 s | 7.1 in (18.1 cm) | 2.0 s | 8.5 in (21.6 cm) | 7.2 in (18.4 cm) | Full (73%) |
| 3 | Slow, 3.2 s | 7.2 in (18.3 cm) | 1.7 s | 9.7 in (24.7 cm) | 7.4 in (18.7 cm) | Full (73%) |
| 4 | Slow, 3.1 s | 7.3 in (18.4 cm) | 2.0 s | 10.8 in (27.5 cm) | 7.3 in (18.4 cm) | Full (73%) |
| 5 | Slow, 2.9 s | 7.5 in (19.1 cm) | 1.7 s | 10.9 in (27.6 cm) | 7.6 in (19.2 cm) | Full (71%) |
| 6 | Fast, 0.95 s | 7.8 in (19.8 cm) | 0.7 s | 17.4 in (44.2 cm) | 8.3 in (21.1 cm) | Good (66%) |
| 7 | Fast, 0.70 s | 6.9 in (17.5 cm) | 0.5 s | 17.5 in (44.5 cm) | 8.3 in (21.1 cm) | Good (66%) |
| 8 | Fast, 0.67 s | 7.3 in (18.5 cm) | 0.5 s | 17.7 in (45.0 cm) | 8.7 in (22.1 cm) | Good (64%) |
| 9 | Fast, 0.63 s | 9.1 in (23.1 cm) | 0.5 s | 18.1 in (46.0 cm) | 9.1 in (23.1 cm) | Good (61%) |
| 10 | Fast, 0.67 s | 8.0 in (20.4 cm) | 0.5 s | 18.1 in (46.0 cm) | 8.8 in (22.4 cm) | Good (63%) |
| 11 | Fast, 0.67 s | 7.6 in (19.3 cm) | 0.5 s | 19.5 in (49.5 cm) | 8.3 in (21.1 cm) | Good (66%) |

What this shows:

- **Even with the nose on the phone, the recorded distance still stops at about 7 in (17–18 cm).** Reps 1–5 are the first traces we can attach to a known true bottom (skin on the lens). The last tracked *anchor* distances, 6.8–7.5 in (17.2–19.1 cm), match the floor in the 47 staging sets. That 7 in figure is not the distance to the skin. The face mesh, which sits on the skin, was still tracking quite close to the phone during calibration, so the mesh can remain visible after the anchor number has gotten small. The last several inches of a full-depth rep may therefore be a lag in the reported anchor, a loss caused by motion or head tilt, or a real sensing limit — the traces alone cannot tell those apart. The spike compares a close, still, centered hold (like calibration) with a close, moving, tilting descent to separate a distance limit from a pose or motion loss.
- **The proximity sensor did not help, even on a nose touch.** It did not fire on any of the five slow reps. That matches the staging finding (it fired on one counted rep across 47 sets). The earpiece sensor may not be covered when the nose hits the screen, or monitoring may not have been on (`proximity_available` is unset). Either way, we cannot count on it to mark Full or to fill in a lost bottom.
- **On a slow descent, the face is found again while still low.** Reacquire on reps 1–5 is 8.5–10.9 in (21.6–27.6 cm), not back at the top. The long 1.7–2.5 s gaps are the hold at the bottom, plus the start of a slow ascent. Once the face is back, the rest of the way up is tracked.
- **On a fast descent, the face is only found again at the top.** Reacquire on reps 6–11 is 17.4–19.5 in (44.2–49.5 cm), at or above the 18.5 in (46.9 cm) top, after a 500–700 ms gap. That is the usual skip on the way up.
- **The fast reps all counted because the face was lost late, not early.** Last tracked distances, 6.9–9.1 in (17.5–23.1 cm), are well past the 13.9 in (35.2 cm) count line, so the detector already had a deep enough sample. This is the common pattern from the staging sets, not Jesse's early-loss misses (those drop at 10 in / 25 cm or farther, before the count line). Sunny's fast pace here (about 0.63–0.70 s per rep, except the first at 0.95 s) is as fast as, or faster than, Jesse's, and still counted. Pace alone is not the problem; *where* tracking drops is.
- **Full vs Good lines up with how close tracking got, not with whether the nose touched.** The five slow reps graded Full because their last tracked samples, and their recorded bottoms, sat at or past the 7.7 in (19.7 cm) Full line. The six fast reps graded Good (61–66%) because their recorded bottoms were 8.3–9.1 in (21.1–23.1 cm), just short of Full. Some 10 Hz buckets on the fast reps were actually closer than that (rep 7's last bucket is 6.9 in / 17.5 cm, which would be Full), but the detector's smoothed bottom stayed shallower. Whether those fast reps also went all the way to the phone is unknown; the true bottom is not in the trace. This is the "Full is hard to get" effect: at this top height, a Full grade needs the face to stay tracked to within about 1 in (2–3 cm) of the tracking floor, and a fast ascent can lose the face before that sample is settled. On an anchor-based scale (next section) these same reps would all grade Full.

Limits: one person, one phone, one set; 10 Hz bucket means, with some gap buckets omitted (the usual trace shape); nose-on-phone is Sunny's report, not a measured distance; `proximity_available` is unset.

## Goals and non-goals

**Goals**

- A rep where the face was clearly descending, tracking dropped, and the face came back at the top counts, at any pace the detector already allows.
- No new reps from losing the face at the top, from covering the camera, or from long pauses.
- The database knows which reps were counted through a gap and decides how they score in challenges. The phone does not decide scoring.
- Traces record gaps fully and the real sample rate, so we can check fast sets from data instead of guessing.
- The live chart shows a short gap as part of the rep, not a broken line.
- A measured plan for TrueDepth depth data, tested on real push-ups before any of it is built.

**Non-goals**

- Replacing ARKit face tracking. Phase 3 adds depth inside the same ARKit session. A second camera pipeline (option D) is only a fallback.
- Changing the depth thresholds (`minCountRatio`, `topZoneRatio`, `fullRatio`, `goodRatio`) or the minimum rep interval in phase 1. The scoring scale (the anchor-based bottom, proposal section 5) is a separate decision with its own config row (open question 7). In these traces the tops between reps always come back into the top zone, and the 400 ms debounce never blocks a real rep at these paces.
- Re-scoring past sets or frozen challenge results.
- Recording the device model (a separate privacy and product question).
- A coaching feature that tells people to slow down.

## User experience

The set screen looks the same. The changes are in behavior:

- **Counting.** Fast reps that lose the face partway down now count, with the same spoken count and the same count roll as any other rep. No new copy.
- **Live chart.** When tracking drops for a short time during a rep (proposed: up to 1 s), the chart joins the last tracked point to the point where tracking returns with a **dashed** segment in the same color, instead of leaving a gap. Longer gaps, and gaps while at the top, still show as a break. Nothing is labeled. The dashed segment simply shows that the phone did not see that part. (Open question 2.)
- **"Can't see your face" caption.** Unchanged. It still follows tracking sample by sample.
- **After the set.** Summary, set details, and history show these reps like any other. Their quality label comes from the same rule the database uses (open question 1).

No mockup is included. The only visual change is a dashed segment on an existing chart, using the existing chart color from the [style guide](../rebrand/).

## Proposal

### 1. Count through a short gap (phone, `RepDetector`)

When tracking drops while a rep is in progress (phase `down`):

- Remember the last **raw** tracked distance, its depth ratio, and the direction of travel over the last few raw samples (toward the camera or away).
- When tracking returns, the rep counts if it has not already reached the count depth and **all** of these are true:
  - the face had left the top zone and was moving toward the camera when tracking dropped;
  - the gap lasted between a minimum and a maximum (starting values to validate: 150 ms and 2,500 ms; the 90th-percentile gap in the data is 800 ms);
  - the face comes back in the top zone, or moving away from the camera and then reaches the top zone, and the usual debounce (`minRepIntervalMs`) passes.
- Such a rep is marked `depthInferred: true`. Its `bottomDistance` stays the deepest *tracked* distance (honest data), and `faceLostAtBottom` is true.
- Unchanged guards: losing the face while in the top zone never starts a rep. A dip that stays tracked and shallow is still discarded. A rep can never count twice.

### 2. Judge depth on raw samples too (phone)

Mark `bottomReached` when either the smoothed **or the raw** sample reaches `minCountRatio`. Smoothing still controls when a rep starts and ends (so jitter does not start reps), but the deepest raw sample before a gap is no longer dropped. The minimum depth (`cycleMin`) stays smoothed, so a single noisy sample does not set a rep's depth.

### 3. Measure and record the sample rate and full gaps (phone + database)

- `TraceRecorder` writes a `null` for **every** untracked bucket, not only the first one, so a gap has a visible length in the stored trace.
- The set payload gains `faceSampleHz`: tracked plus lost samples received while counting, divided by counting time. It is a raw fact about the device and session.
- Bump `DETECTOR_ALGORITHM_VERSION` to 3. The existing `detector_configs` lookup records the new detector; config values are unchanged.

### 4. Sample rate (native, rides with the phase 3 build)

If `faceSampleHz` in phase 1 shows rates well below 30 Hz, or shows that fast sets still miss reps, the native module changes:

- Throttle on frame count, or with a small tolerance on `frame.timestamp`, so a 60 fps feed reliably gives the requested rate. Then consider asking for every frame (60 Hz).
- Stamp each sample with the ARKit frame time converted to wall-clock, not the time the event was sent, so timing is not affected by bridge delays.

This changes the native fingerprint and needs a new build. It is not part of phase 1. If phase 3 (TrueDepth) goes ahead, this ships in the same build. No build starts without Sunny's OK (open question 4).

### 5. Scoring scale in anchor terms (database config)

Sunny confirmed that scoring is based on the **face anchor's distance**, the same number the phone and the traces use. It is not skin distance, and it is not the 0.08 m floor, which is a distance the phone never measures.

- **Top: per set, per person.** Each set's own calibrated top, as an anchor distance. It depends on the person, mostly arm length and body size, and where the phone sits. In the 47 staging sets the calibrated tops run from 11.4 to 23.4 in (29.0–59.4 cm), and the median per tester from 16.3 to 22.4 in (41.4–56.9 cm). Sunny's production set is 18.5 in (46.9 cm).
- **Bottom: one shared value.** A reachable anchor bottom near the tracking limit. It comes from the sensor, not from arm length, so it is about the same for everyone: the closest tracked bucket is 6.7–7.1 in (17.1–18.1 cm) for every tester, and the closest recorded rep bottom is 6.8–7.1 in (17.3–18.0 cm) for five of the six testers, 8.4 in (21.3 cm) for T5. Sunny's nose-touch set reached 6.8 in (17.2 cm). A starting value of about 7 in (about 17.8 cm) would be confirmed from the spike and more data before it is set.
- **So the scale is each person's own top down to the shared bottom.** Someone with long arms has more inches between top and bottom, and the ratio spreads them over the same 0 to 1 range as someone with a short top.
- **Depth ratio:** (top − anchor distance) ÷ (top − anchor bottom), as today, with the anchor bottom in place of `floor_distance_m`. It is one new `detector_configs` row, so past sets keep their grades. `depth_ratio()` and `rep_metrics` need no logic change.
- **Stays consistent with TrueDepth.** If phase 3 follows the face region in raw depth, the calibration offset converts those readings back to anchor distance, so the scale means the same thing for either signal and no reading ever has to be "skin" distance.

How it works across testers with different tops (staging, anchor bottom 7.0 in / 17.8 cm, today's thresholds unchanged):

| Tester | Sets | Reps | Calibrated top (median; range) | Closest rep bottom | Median top-to-bottom range | Median ratio today → anchor scale | Full today → anchor scale |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | 9 | 150 | 16.3 in (41.4 cm); 12.4–19.8 in | 6.9 in (17.5 cm) | 9.3 in (23.6 cm) | 0.61 → 0.84 | 15% → 90% |
| T2 | 3 | 10 | 17.9 in (45.5 cm); 17.5–20.6 in | 7.1 in (18.0 cm) | 10.9 in (27.7 cm) | 0.72 → 0.97 | 70% → 100% |
| T3 | 10 | 202 | 22.0 in (55.9 cm); 19.7–23.3 in | 6.8 in (17.3 cm) | 15.0 in (38.1 cm) | 0.70 → 0.87 | 48% → 86% |
| T4 | 6 | 101 | 21.7 in (55.1 cm); 21.4–23.4 in | 6.9 in (17.5 cm) | 14.7 in (37.3 cm) | 0.74 → 0.92 | 86% → 99% |
| T5 (#82) | 3 | 32 | 22.4 in (56.9 cm); 22.0–22.7 in | 8.4 in (21.3 cm) | 15.4 in (39.1 cm) | 0.55 → 0.69 | 6% → 44% |
| T6 | 16 | 350 | 19.5 in (49.5 cm); 11.4–20.4 in | 7.0 in (17.8 cm) | 12.5 in (31.8 cm) | 0.70 → 0.91 | 41% → 100% |

- **Different tops, same reachable bottom.** Medians run from a 16.3 in (41.4 cm) top for T1 to 22.4 in (56.9 cm) for T5, and every tester's closest recorded rep bottom is still 6.8–7.1 in (17.3–18.0 cm), except T5's 8.4 in (21.3 cm). Today's grades split by top height: T4 (long top) is Full on 86% of reps, T1 (short top) on 15%. On a per-set top and shared bottom, the short-top testers' reps get a fair share of the 0–1 range instead of being capped by a floor they could never reach.
- **T5 stays the outlier, which is the tracking problem, not the scale.** Jesse's median recorded bottom is 11.8 in (30.0 cm), because he loses the face early. The scale cannot fix that; phase 1 and TrueDepth are for it.
- **Short tops are noisier.** A set calibrated at 11.4 in (29.0 cm) has only 4.4 in (11.2 cm) to the bottom, so one inch is 23% of the scale, against about 7% for a 22 in (56 cm) top. Two of the 47 sets have a top under 14 in (35.6 cm), one under 12 in (30.5 cm). The database should decide, with data, whether a set whose top is too close to the bottom is flagged for review.
- These numbers are an illustration on staging with the thresholds unchanged. Per-tester samples are small (T2 has 10 reps) and the testers are six people on unknown phones.

What it would change on Sunny's set (top 18.5 in / 46.9 cm), with the same thresholds (Full 0.70, Good 0.45, count 0.30, top zone 0.20):

| Line | Today (floor 3.1 in / 8 cm) | Anchor scale (bottom about 7 in / 17.8 cm) |
| --- | --- | --- |
| Full | 7.7 in (19.7 cm) | 10.4 in (26.5 cm) |
| Good | 11.6 in (29.4 cm) | 13.3 in (33.8 cm) |
| Count | 13.9 in (35.2 cm) | 15.0 in (38.2 cm) |
| Top zone | 15.4 in (39.1 cm) | 16.2 in (41.1 cm) |

Sunny's reps: slow reps 1–5 grade 0.95–1.01 (today 0.71–0.75, Full), fast reps 6–11 grade 0.82–0.89 (today 0.61–0.66, Good), so all 11 would be Full. Across the 845 staging reps with a recorded bottom, 781 (92%) would be Full, 57 Good, and 7 Shallow, against 360 Full (43%), 453 Good, and 32 Shallow today. The median ratio moves from 0.69 to 0.90, and 6 reps would land just over 1.0 (the most is 1.01).

So moving only the bottom changes more than reachability. The 0.70 / 0.45 / 0.30 / 0.20 thresholds were chosen against the old scale, and on the anchor scale they would make Full almost automatic, and bring the count line and top zone about 1 in (2–3 cm) closer to the top, which could count smaller dips and shakes. The thresholds should be re-chosen with the scale, as one new config row, before it applies to new sets. This is the main decision in open question 7. Phase 1's detector keeps today's config until then.

### Where the logic lives

Rep counting has to happen live on the phone, so the detector stays in `src/core`. The database stays the judge of anything shared: it stores the raw facts (`depth_inferred`, `face_sample_hz`, the trace) and decides quality and plausibility in `rep_metrics`, as it already does for tracked depth.

## Data model and RPC/view changes (phase 1)

All additive, and backwards compatible with installed app versions.

- `reps.depth_inferred boolean not null default false`. The phone counted this rep through a tracking gap without a tracked sample at the count depth. Older apps never send it, so their reps stay `false`.
- `sets.face_sample_hz real` (nullable; check `between 1 and 120`). Older apps leave it null.
- `submit_set` (called directly for solo set backups, and through the `submit-set` Edge Function for challenge sets) reads `depthInferred` per rep and `faceSampleHz` per set, defaulting to false and null. `validateBattleSet` passes the new fields through unchanged.
- `rep_metrics`:
  - Treat a `depth_inferred` rep like a proximity touch for the `below_count_threshold` rule: it is not implausible just because its tracked depth is under the count line.
  - New plausibility rule `inferred_without_gap`: an inferred rep is implausible unless its set trace has `null` points between `started_ms` and `completed_ms`. The database checks the phone's claim against the raw trace, the same way `not_in_trace` checks tracked bottoms.
  - Quality for inferred reps follows open question 1. Expose `depth_inferred` as a column so set details and review can show it.
- `set_metrics` gains a count of inferred reps per set, for review and validation.

No change to `set_traces`. It already allows `null` elements, and filling every gap bucket stays far below the 3,000-point cap for a normal set.

## How to validate phase 1 against fast-set traces

1. **Replay tool.** Add a small script under `tools/` that reads `set_traces` and `reps` from **staging** (read-only, anonymous key plus a signed-in test user, or a read-only role) and replays each trace through the old and new detector. It reports, per set: reps counted then, reps counted now, inferred reps, and dips with a gap and no rep. Replaying 10 Hz bucket means is an approximation of the live 30 Hz stream, so it is a screen, not proof.
2. **Fixtures.** Check in anonymized copies of a few traces (no user or set ids): Jesse's three sets, plus one clean fast set each from Sunny and Aaron as "must not change" controls. Jest replays them.
3. **Acceptance on the replay:**
   - Jesse's three early-loss dips at 13.6 s (`72e6ab3d`), 3.9 s (`6cdd7f95`), and 12.0 s (`667c9bea`) count.
   - Aaron's and Lizzy's sets count exactly what they counted before. Across all 47 sets, every new rep sits on a dip with a tracking gap.
   - No new rep where the face was lost at the top or at the end of a set.
4. **On a phone.** After phase 1 is on a dev build or TestFlight, Jesse (and Sunny) each do a fast set and count it by hand or from a video. Compare that with the app's count and with the stored `face_sample_hz` and inferred-rep count on staging or production (read-only).

## Testing (phase 1)

Behavioral tests that pin down the decisions:

**Detector (`__tests__/repDetector.test.ts`)**

- Face moving down, lost at 25% depth, back in the top zone 500 ms later: counts 1, `depthInferred` true, `faceLostAtBottom` true.
- Face lost while in the top zone for 1 s, then back: no rep.
- Face lost on the way down for longer than the maximum gap: no rep.
- Face lost while moving *away* from the camera (on the way up after a tracked shallow dip): no rep.
- Fully tracked shallow dip (15% depth): no rep (unchanged).
- Raw sample crosses the count line but the 3-sample median does not before tracking drops: counts, and is **not** inferred.
- Lost and found again while still deep, then up to the top: counts once.
- Two fast reps 600 ms apart, both through gaps: counts 2. Two "reps" closer than the debounce: counts 1.

**Trace (`TraceRecorder`)**

- A 700 ms gap writes seven `null` buckets, and the points stay in time order.
- Decimation of long traces keeps gaps as `null`.

**Replay fixtures**

- Jesse's fixtures gain exactly the expected reps; the control fixtures do not change.

**Database (`supabase/tests`)**

- Recording a set with `depthInferred` and `faceSampleHz` stores both. Omitting them stores `false` and null (old app).
- An inferred rep under the count line is not `below_count_threshold`; the same rep without `depth_inferred` still is.
- An inferred rep whose trace has no `null` points in its time span is `inferred_without_gap`, and challenge scoring ignores it.
- Quality of an inferred rep matches the decision on open question 1, and whether it counts toward a challenge with minimum quality Good follows from that.
- Reps from algorithm version 2 sets score exactly as before.

The coverage check already requires a real test for `rep_metrics` and `set_metrics`. These assertions extend those tests.

## TrueDepth: what it is and what it can do

TrueDepth is the front sensor system that runs Face ID. It projects more than 30,000 infrared dots and reads them with an infrared camera to build a depth map: a distance for every point in view ([Beltrán et al. 2025](https://link.springer.com/article/10.1007/s00170-025-15968-z); [WWDC 2018, session 503](https://nonstrict.eu/wwdcindex/wwdc2018/503/)). ARKit face tracking runs on top of that sensor and fits a face mesh. When ARKit cannot fit a face, the app gets no distance today, even though the sensor may still be measuring.

### What the research says

| Property | What we found | Source |
| --- | --- | --- |
| Depth map size | 640×480 for a 4:3 video format, 640×360 for 16:9. The map covers the whole field of view of the color image. | Apple, [WWDC 2018 session 503](https://nonstrict.eu/wwdcindex/wwdc2018/503/) |
| Rate, AVFoundation stream | 30 frames per second, registered to the video stream. Depth rate follows the video rate, and may be lower if the system cannot keep up. | WWDC 2018 session 503; [activeDepthDataFormat](https://apple-docs.everest.mt/docs/avfoundation/avcapturedevice/activedepthdataformat/) |
| Rate, inside ARKit face tracking | Depth arrives as `ARFrame.capturedDepthData` at 15 Hz, while the color image and face tracking run at 60 Hz. Frames without fresh depth have `nil`. The 15 Hz figure is from Apple's 2017 talk; whether newer iPhones differ is **unverified**. | [capturedDepthData](https://developer.apple.com/documentation/arkit/arframe/captureddepthdata); [Face Tracking with ARKit tech talk](https://developer.apple.com/videos/play/tech-talks/601/) |
| Closest usable distance | No depth values below about 140–150 mm (5.5–5.9 in) on an iPhone X. Usable from 150 mm (5.9 in). Readings were noisier up to about 300 mm (11.8 in). Newer models are **unverified**. | [Breitbarth et al. 2019, SPIE](https://doi.org/10.1117/12.2530544) |
| Recommended range | 250–500 mm (9.8–19.7 in) for Face ID, attributed to Apple by Beltrán et al. We did not find Apple's own page for this, so treat it as **unverified**. | Beltrán et al. 2025 |
| Far range | Detects objects up to about 5 m. | WWDC 2018 session 503 |
| Noise | On flat test targets, the spread of points grew from 0.29 mm at 175 mm to 0.74 mm at 450 mm (6.9 to 17.7 in). Depth error grows with the square of distance. Static lab targets, not a moving face. | Beltrán et al. 2025; WWDC 2018 session 503 |
| Holes | Pixels with no reading are 0, not a distance. Holes come from dark or shiny materials, hair, and parallax shadows between the projector and the camera. AVFoundation's filtering (on by default) fills holes from the color image and smooths over time. For measurement, Apple suggests raw data and not averaging zeros in. | WWDC 2018 session 503; [isDepthDataFiltered](https://apple-docs.everest.mt/docs/avfoundation/avdepthdata/isdepthdatafiltered/) |
| Field of view | Same as the front color camera's image. We did not find a published angle. The spike reads it from the depth data's camera calibration. | WWDC 2018 session 503 |
| Rear depth | `ARFrame.sceneDepth` is the rear LiDAR scanner only, so it does not apply. | [sceneDepth](https://developer.apple.com/documentation/arkit/arframe/scenedepth) |
| Face mesh | `ARFaceGeometry` is a mesh of 1,220 vertices (a third-party count; Apple's docs do not state it), placed relative to the face anchor. | [ARFaceAnchor](https://developer.apple.com/documentation/arkit/arfaceanchor); [Oxford Echoes](https://www.oxfordechoes.com/ios-arkit-face-tracking-vertices/) |
| Heat and battery | iOS reports a depth-module temperature factor. As pressure rises, depth quality may degrade, and Apple's advice is to lower the depth frame rate. Depth delivery can also lower the video frame rate to stay sustainable. ARKit face tracking already runs the sensor, so the extra cost would be our own processing, which is **unmeasured**. | [depthModuleTemperature](https://developer.apple.com/documentation/avfoundation/avcapturedevice/systempressurestate-swift.class/factors-swift.struct/depthmoduletemperature); activeDepthDataFormat; [activeDepthDataMinFrameDuration](https://apple-docs.everest.mt/docs/avfoundation/avcapturedevice/activedepthdataminframeduration/) |
| Devices | The app targets iOS 26, which runs on iPhone 11 and later and on iPhone SE (2nd and 3rd generation). The SE models have Touch ID, not TrueDepth. Since iOS 14, ARKit face tracking also runs on devices without TrueDepth, but depth data comes only from the TrueDepth camera, so on an SE we would get none. | [Apple: iOS 26 compatibility](https://support.apple.com/en-us/123705); [ARFaceTrackingConfiguration](https://developer.apple.com/documentation/arkit/arfacetrackingconfiguration); capturedDepthData |

### Running depth and face tracking together

- **Inside ARKit: yes.** `capturedDepthData` is delivered on the same `ARFrame` as the face anchor, in the same session the app already runs. It is the supported way to get both at once. A third-party report says the depth map can look slightly offset from the color image in face tracking ([Stack Overflow](https://stackoverflow.com/questions/64809643/arfacetrackingconfiguration-depth-map-not-aligned)); the spike checks this.
- **A separate AVFoundation session at the same time:** ARKit runs its own camera capture, and we found no supported way to attach an `AVCaptureDepthDataOutput` to it. We expect a second session on the front camera not to run alongside ARKit, but have not confirmed it (**unverified**). The plan below does not depend on it.

### How the app would get at it

- **Our own Expo module, `modules/pushup-sensors`.** It already owns the `ARSession` (`FaceSessionHub`) and gets every `ARFrame` in `FaceDistanceTracker.session(_:didUpdate:)`. Reading `frame.capturedDepthData` there and reducing it to one number in Swift is the smallest change. Depth maps never cross the bridge to JavaScript; only the distance, its source, and a few quality numbers do, in the existing `onFaceDistance` event. This changes the native fingerprint, so it needs a new build and a version bump (the auto-bump from #88 handles the bump).
- **react-native-vision-camera V5** can now stream depth frames to a JavaScript worklet ([docs](https://visioncamera.margelo.com/docs/depth-output); [V5 announcement](https://margelo.com/blog/whats-new-in-visioncamera-v5)). It runs its own AVFoundation session, so it cannot share ARKit's camera, and it adds the library plus worklets dependencies. It only fits option D, and even there the module above is less code.
- **expo-camera:** we found no depth API in it (**unverified** beyond its public docs).

## Options for a better distance signal

| | A. Face tracking + gap bridging (phase 1) | B. Nearest object in raw depth | C. Hybrid: face mesh calibrates, depth follows | D. AVFoundation depth + Vision face box | E. Anchor-based scoring scale |
| --- | --- | --- | --- | --- | --- |
| New build | No (OTA) | Yes | Yes | Yes, and a rewrite of the camera code | No (database config) |
| Signal rate | About 30 Hz face (60 Hz possible) | 15 Hz in ARKit (Apple's figure) | 30–60 Hz face, 15 Hz depth | 30 Hz depth | Unchanged |
| Early losses in the descent (T5) | Inferred, not measured | Measured | Measured | Measured | No help |
| The skip on the way up | Bridged visually | Measured once back in depth range | Measured once back in depth range | Measured | No help |
| Sees closer than the face-tracking floor | No | Maybe, down to the sensor's limit (unverified) | Maybe, down to the sensor's limit (unverified) | Maybe | No, but scores within what is seen, in anchor terms |
| Risk of following the wrong thing | None | High: hands, arms, chest, hat brim | Low: locked to the region the mesh said is the face | Medium | None |
| Keeps the face mesh view and setup guidance | Yes | Yes | Yes | No (they depend on ARKit) | Yes |

- **A** stays the base layer in every plan. It is the only option for devices without TrueDepth and for moments when depth is blank too.
- **B** is Sunny's idea in its simplest form. The nearest valid pixel in a push-up is often a hand or forearm near the phone, or hair. Without knowing which pixels are the user's face, it is easy to follow the wrong thing.
- **C** answers the calibration question with a yes. The mesh tells us exactly which depth pixels are the face and how depth readings relate to today's distance, so the detector keeps one signal in the same units, and the database thresholds keep their meaning.
- **D** is the fallback if ARKit's depth rate is too slow for fast reps. It drops ARKit, so the face mesh view and pose guidance would need replacing.
- **E** is about scoring, not counting. The scale runs to 0.08 m, a distance the phone never sees, so Full sits close to the tracking floor. Re-basing it on a reachable anchor bottom (proposal section 5) is a database decision and combines with any of A–D (open question 7).

**Recommendation:** keep phase 1 (A) as planned. Run a small spike on one dev build to measure B and C on real push-ups. If the spike passes, build C, with D only if the 15 Hz rate turns out to be the limit.

## Plan for TrueDepth

### How calibration with the face mesh would work (option C)

1. **During the existing calibration hold at the top**, with the face tracked and still, for every frame that has fresh depth:
   - Project the mesh vertices into the depth map: vertex to world space with the anchor's transform, to image coordinates with `ARCamera.projectPoint`, then scaled to the depth map's size and orientation.
   - Take the central face region (nose, cheeks, forehead), shrunk away from the edges to avoid hair and the face outline.
   - Read the valid depth pixels in it (zeros ignored). Keep a low percentile (nearest skin) and the median.
2. **Learn the offset** between today's distance and the depth reading: anchor distance minus region depth, as a median over the hold. Today's distance is to a point behind the face, so this offset is positive and roughly the depth of the head in front of the anchor.
3. **Check the match.** The mesh predicts a distance for each projected vertex. If the measured depth disagrees by more than a tolerance, or too few pixels are valid, depth is marked unusable for this set, and the set runs on A alone.
4. **Record** the top in both terms, the offset, and the region size, as calibration facts.

### During a rep

- **Face tracked:** the region moves with the projected mesh on every depth frame, and the offset is refreshed slowly. The output distance is the face distance, as today.
- **Face lost:** keep following the region in raw depth. The next region is the last one, scaled for the change in distance and re-centered on the nearest connected patch within a small search window. Reject a reading if it jumps farther than a face can move between frames, or if too few pixels in the region are valid (too close, covered, or out of view).
- **Output** per sample: distance in today's units (region depth plus offset), its source (`face`, `depth`, or `none`), and the valid-pixel fraction. When the source is `none`, phase 1 gap bridging still applies.

### Where the logic lives

- **Native (Swift):** turns each depth frame into one distance plus its source and quality numbers. No depth image leaves the module, and none is stored or uploaded, which matches the camera permission text.
- **Phone (JavaScript):** `RepDetector` consumes that signal as it does today. Counting has to happen live on the phone.
- **Database:** stays the judge. It stores which source each rep's bottom came from and decides in `rep_metrics` how depth-sourced bottoms score and what counts as plausible (for example, a depth bottom must appear in the trace, like `not_in_trace` today). Thresholds and the anchor-based top-to-bottom scale stay in `detector_configs`.

### Data model, sketched for phase 3

Final shapes are settled in an update to this RFC after the spike. All additive:

- `set_traces` gains a per-point source array, parallel to `distance_m` (null for older apps).
- `reps.bottom_source` (`face` or `depth`, null for older apps).
- `sets.depth_sample_hz` and the calibration offset.
- A new `detector_configs` row for the hybrid signal, with the anchor-based bottom and thresholds, so older sets keep their scoring.

### Spike: measure before building (phase 2)

**What:** a throwaway branch (`spike/truedepth-logging`) with one EAS development build. It is never merged and is deleted after the analysis, so it leaves nothing behind. It needs Sunny's OK, because it uses one of the 15 builds a month.

**What it logs**, per ARKit frame, to a CSV on the phone that the tester exports with the share sheet (nothing is uploaded, no images saved):

- frame time; face tracked; anchor distance; nearest mesh vertex distance;
- whether depth arrived, its timestamp, map size, pixel format, `isDepthDataFiltered`, and accuracy;
- region depth (low percentile and median) and valid-pixel fraction; nearest valid depth in a fixed central window (option B); valid fraction for the whole map;
- the camera intrinsics once per session (for field of view), and system pressure level and factors, thermal state, and battery level at start and end.

An on-screen debug view draws the projected mesh over the depth map, so the tester can see whether the two line up.

**Protocol** (Sunny, Jesse, and ideally one tester with a different iPhone; models written down in the test notes, not recorded by the app):

1. **Range sweep:** phone flat, lower the face slowly from about 24 in (61 cm) to touching the screen and back, three times. Find where face tracking drops, where the region goes blank, the nearest valid reading, and where each comes back on the way up.
2. **Close-and-still vs close-and-moving.** This is meant to tell a hard distance limit from a loss caused by motion or head tilt, after Sunny saw the mesh still tracking quite close during calibration.
   - **Close-and-still:** like calibration — face centered in the frame, hold still, lower slowly to the screen and back. Record how close the mesh stays on the face, how small the anchor distance gets while it is still tracked, and how close the depth region stays valid.
   - **Close-and-moving:** a descent and ascent with the usual head tilt of a push-up, at a slow pace and at a fast pace.
   - Compare where each signal drops. If still-and-centered stays tracked much closer than a moving, tilting descent, the ~7 in (17–18 cm) floor in the traces is a motion or pose loss, not a hard range limit. If both drop at the same anchor distance, it is a range limit. Also compare the mesh (skin) and the anchor number on the same frames, so the offset is measured, not assumed.
3. **Push-ups:** 10 slow, 10 normal, and 20 fast (Jesse's pace), filmed from the side to get the true count and see the bottom.
4. **Conditions:** phone under the face vs under the chest; glasses; hair down or a cap; a bright window or outdoors (sunlight against infrared is **unverified**); a dark room; hands placed close to the phone.
5. **Five minutes continuous**, to see whether the depth rate and system pressure hold.

**Analysis** on the box: replay each CSV through A, B, and C and compare with the video counts.

**Go to phase 3 (option C) only if all of these hold:**

- C counts every video-confirmed rep that A missed in the fast sets, and adds none the video does not show.
- Depth in the region stays valid at least until face tracking drops on the way down, and comes back on the way up before face tracking does (this closes the skip).
- On fast reps there are at least 3 valid depth samples between leaving the top zone and the bottom, enough for the detector's median-of-3 smoothing.
- While both are present, the offset stays stable through the rep: within 2 cm (0.8 in), a starting value well inside the 9–12 cm (3.7–4.8 in) band between Good and Full at the testers' tops.
- No elevated system pressure from the depth module during the five-minute run.

**Other outcomes:**

- If the depth rate is the only failure, look at D.
- If depth goes blank as early as face tracking and comes back no sooner, stop the TrueDepth path and keep A.
- Either way, the measured closest anchor distance, from both the still and moving comparisons, informs the anchor bottom in open question 7.

### Risks

- **The bottom may be beyond both sensors.** Face tracking stops at about 7 in (17–18 cm) from the anchor. The skin is closer than that, and iPhone X depth stops at about 5.9 in (15 cm). Depth may only add a little at the very bottom. Its clearer wins are early losses and the slow reacquire.
- **15 Hz** inside ARKit is Apple's 2017 figure; the current rate is unverified.
- **Depth and image alignment** in face tracking may be slightly off (third-party report).
- **Following the wrong thing:** hands, chest, hair, hat brims. Holes on dark or shiny surfaces and glasses.
- **Sunlight** may wash out the infrared dots (unverified).
- **Heat and battery** cost of our processing is unmeasured.
- **Devices:** iPhone SE models have no TrueDepth and stay on A. The app does not record device model.
- **Head tilt** during a rep may shift the offset (the spike measures it).
- **Builds:** the spike build plus a phase 3 build, both with Sunny's OK.

### How the phases relate

1. **Phase 1, over the air (JavaScript and a migration):** gap bridging, judging depth on raw samples, full gaps in the trace, `face_sample_hz`. It ships whatever the spike finds, and stays the fallback layer afterward.
2. **Phase 2, the spike (one dev build, throwaway):** measures options B and C on real push-ups. It can run alongside phase 1.
3. **Phase 3, a native build (after the spike passes and Sunny agrees):** the hybrid depth signal (C), together with the frame-throttle and timestamp fix from proposal section 4, so both ride one build. Version bump, then the data model changes above.
4. **The scoring scale (proposal section 5, open question 7):** a database config row, timed by Sunny's answer. It does not need a build.

## Rollout and migration

- **Phase 1 is OTA-safe.** The detector, trace, chart, and payload changes are JavaScript only. The native fingerprint does not change, so production (`runtimeVersion` policy `appVersion`) and dev builds can receive it as an update.
- The migration lands on staging when the work merges to `dev`, and on production when the release merges to `main`. Ship the migration in the same release as, or before, the app update. `submit_set` reads reps by named fields and ignores unknown keys, so an app that sends `depthInferred` before the column exists does not fail; the flag would just be lost.
- Older app versions keep detector version 2 and send neither field, and their reps score exactly as today.
- **Phase 2 (the TrueDepth spike)** is one development build from a throwaway branch. It is never merged and never reaches TestFlight.
- **Phase 3 (TrueDepth hybrid plus the sample-rate fix) needs a new build** and a version bump, which the auto-bump from #88 opens. No build starts until Sunny agrees, after the spike results.
- Devices without TrueDepth (iPhone SE) and older app versions keep phase 1 behavior.

## Alternatives

- **Lower `minCountRatio`.** It would count Jesse's reps, but also every real shallow rep for everyone, and it runs into the 20% top zone. Rejected.
- **Predict through the gap (Kalman or extrapolation) and count when the prediction crosses the line.** More complex, and a 500 ms prediction during a direction change is guesswork. The gap rule above uses only what we saw before and after.
- **Lean on the proximity sensor.** It fired on one rep across these sets, and it turns the screen off while near.
- **Native sample-rate fix first.** It may help, but it needs a build, and nothing yet shows the rate is the cause. Measure first (phase 1), then decide. It now rides with the phase 3 build.
- **A different tracker (Vision on a raw camera feed).** This is option D above: a rewrite that drops ARKit. Kept only as a fallback if ARKit's depth rate is too slow.
- **Raw nearest-object depth (option B) on its own.** Simple, but likely to follow hands, arms, or hair. The spike measures it alongside C.
- **react-native-vision-camera V5 depth output.** It runs its own camera session, so it cannot share ARKit's, and it adds dependencies. Our own module is less code.
- **Do nothing.** Fast reps keep getting dropped for some testers, and challenges can be lost on reps they did.

## Open questions

1. **How should a rep counted through a tracking gap score?** The phone did not see the bottom. Challenges default to a minimum quality of Good.
   - Options: Good (counts everywhere, including challenges that need Good); Shallow (counts in totals, not in challenges that need Good); counts in personal totals only, never in challenges
   - Recommended: Good. Jesse's missed reps were full-speed reps that came all the way back up, and the database can tighten the rule later for new results, because quality is computed at query time.
2. **How should the live chart show a short tracking gap during a rep?**
   - Options: keep the break; dashed segment across gaps up to 1 s; solid interpolated line
   - Recommended: dashed segment, so the line no longer "skips" without pretending the phone saw that part
3. **Can we check in anonymized copies of Jesse's traces as test fixtures?** They contain only times and distances, with user and set ids removed.
   - Options: yes, anonymized; synthetic traces only
   - Recommended: yes, anonymized. Real fast-set traces are the best regression test for this bug.
4. **If phase 1 data shows a low sample rate, may we do the native sample-rate fix (proposal section 4) with a new build?**
   - Options: yes, if the data shows it; not now
   - Recommended: if phase 3 goes ahead, include it in that build so it costs no extra build. Otherwise decide after phase 1, with the `face_sample_hz` numbers in hand. This RFC does not start a build.
5. **May we run the TrueDepth spike on one development build?** It is a throwaway branch that logs depth against face distance to a file on the phone, and is never merged. It uses one of the 15 builds this month.
   - Options: yes, now, alongside phase 1; after phase 1 ships; no
   - Recommended: yes, now. It does not block phase 1, and it is the only way to know whether depth sees what face tracking misses.
6. **If the spike passes, which approach should phase 3 build?**
   - Options: C, hybrid (face mesh calibrates, depth follows the face region); B, nearest object in raw depth; D, AVFoundation depth with a Vision face box (drops ARKit)
   - Recommended: C. It keeps ARKit, the mesh view, and today's units, and it locks onto the face instead of whatever is nearest. D only if the depth rate is the problem.
7. **Scoring is based on the face anchor distance (confirmed). What anchor bottom and thresholds should the scale use?** Today's scale runs from the top to a 0.08 m (3.1 in) floor the phone never reaches. Moving the bottom to about 7 in (17.8 cm) alone would grade 92% of staging reps Full, so the thresholds need to move with it.
   - Options: re-base now with phase 1, bottom about 7 in (17.8 cm), with thresholds re-chosen from the staging data; wait for the spike, then set bottom and thresholds once for the signal that ships; keep 0.08 m
   - Recommended: wait for the spike, then set the bottom and thresholds together as one new `detector_configs` row so past sets keep their grades. If waiting feels too long, doing it now with phase 1 is safe for the same reason, as long as the thresholds are re-chosen with the bottom.
8. **Who runs the spike?**
   - Options: Sunny and Jesse; Sunny, Jesse, and one tester with a different iPhone
   - Recommended: Sunny, Jesse, and one more tester with a different iPhone model, with the models noted in the test notes, not recorded by the app.
9. **Does the camera permission text need to change?** It says the app measures how far your face is from the phone, and that no images are stored or uploaded.
   - Options: keep it; reword it to cover depth in general
   - Recommended: keep it for option C, which measures the face region and saves no images. Revisit only if we choose B, which may measure the chest.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-28 | Write the RFC from issue #82 (Jesse's report). Status: Draft. | Saturday RFC review |
| 2026-11-28 | Add tracking-range evidence from staging traces and a TrueDepth plan (options, face-mesh calibration, spike, phases), at Sunny's request. A new build is acceptable for this. | Sunny |
| 2026-11-28 | Add a production case study of Sunny's 11-rep experiment (slow nose-touch reps, then fast reps). Read-only; nothing copied off production. | Sunny |
| 2026-11-28 | Scoring is based on the face anchor distance, not skin distance or the 0.08 m floor. Frame the scale from calibrated top to a reachable anchor bottom near ~7 in. Bottom and thresholds still to be chosen (question 7). | Sunny |
| 2026-11-28 | Note that trace distances are to the face anchor, not the skin, after Sunny saw the mesh track close during calibration. Add a close-and-still vs close-and-moving comparison to the spike. | Sunny |
