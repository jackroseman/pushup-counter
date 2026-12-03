---
rfc: 2
title: "Improve push-up counting reliability"
status: Draft
author: "Grok Bot"
created: 2026-11-28
updated: 2026-11-29
issues: [82, 99]
owner: "Jack Roseman"
---

# RFC 0002: Improve push-up counting reliability

## In plain words

Fast push-ups sometimes do not count today, because the phone loses your face mid-rep and throws the rep away. The first change counts that rep when you were clearly going down and come back up. It also scores depth against a bottom the phone can actually reach, about 7 inches. A later change removes the proximity sensor, which can count a full rep with no real descent, and makes the phone and the server count the same way.

## Summary

This RFC is about making push-up counting more reliable. Issue #82 started as "fast reps get missed when ARKit loses the face." Looking into it showed a bigger picture, all in service of counting and scoring those reps correctly:

1. **Count through a short tracking gap** (the original bug). The rep detector only counts a rep if a *tracked* sample reached the count depth, so a fast rep whose face is lost early gets thrown away. The detector would count it when the face was clearly heading down and comes back at the top, and the database records that the depth was inferred.
2. **Score on the face anchor's distance (the core).** Face tracking stops at about 7 in (17–18 cm) for every tester, but today's scale runs to a 0.08 m (3.1 in) floor the phone never reaches. Jack confirmed that scoring is based on the face anchor's distance, so the scale would run from each set's calibrated top to a shared reachable anchor bottom of 7.0 in (17.8 cm). A loss near that limit can count as a bottom. It is one new `detector_configs` row, with no build.
3. **Remove the proximity sensor and count reps the same way on every screen and on the server** (phase 2, [#99](https://github.com/jackroseman/pushup-counter/issues/99)). A proximity "near" can count a Full rep with no descent, and the phone and server use four different counting rules. Phase 2 deletes proximity from the app and the database. It gives the phone one function that mirrors the database's counted-rep rule, checked by shared fixtures in CI. It needs a native build for the last step.

Phases 1 and 2 stay on face tracking. Phase 1 ships over the air: the scoring scale and gap counting. There is no TrueDepth path, no spike, no head-pose log, and no change to how the live chart draws gaps. A native sample-rate fix is not planned here; phase 1 records `face_sample_hz`, and a later build can fix the throttle if that rate is low, with Jack's OK. See "Plan."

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
| Jack | 353 | 349 | 1 |
| Aaron | 101 | 101 | 0 |
| Lizzy | 10 | 10 | 0 |

- **Jesse's misses all look the same.** In each one, the last tracked bucket is only about 26–38% of the way down. Tracking then drops for 700 ms to 2 s, and comes back at or above his calibrated top:
  - Set `72e6ab3d` (17 reps counted, about 1 rep per second): at 13.6 s the last tracked bucket is 0.42 m (31% depth), lost for 700 ms, back at 0.62 m. No rep counted between reps 11 and 12.
  - Set `6cdd7f95`: at 3.9 s, last tracked 0.39 m (38%), lost 700 ms, back at 0.64 m. No rep.
  - Set `667c9bea`: at 12.0 s, last tracked 0.40 m (33%), lost 2.0 s. No rep. A fourth candidate at 27.6 s (26%, 800 ms) may be the end of the set.
- **Pace alone does not explain it.** Jack's and Brett's sets run at a similar or faster pace (median rep cycle 750–900 ms) and miss far fewer. The difference is *where* the face is lost: early in the descent instead of near the bottom. It may depend on the device, head angle, or lighting; the app does not record the device model, and Jesse's is unknown.
- **The 3-sample median adds to it.** On a fast descent, the median lags one sample behind the raw distance. When tracking drops right after the deepest tracked sample, that sample is never compared against the count line. In set `6cdd7f95`, the last bucket's mean was past the line, but no rep counted.
- **Sample rate is unmeasured.** Rep timestamps fall on a grid of about 16.7 ms, which is consistent with 60 fps camera frames. The native throttle skips a frame whenever `frame.timestamp - lastEmit` falls just under 1/30 s, so the real rate may be closer to 20 Hz than 30 Hz on some frames. We do not record the rate today, so this is a hypothesis, not a finding.
- **The proximity sensor does not help in practice.** Across these sets, it fired on one counted rep.

Caveats: the trace is 10 Hz bucket means, not the raw samples, and "dip with no rep" is a heuristic. It could include movement that was not a push-up, such as getting up at the end of a set.

### Where face tracking holds and drops, and a production case study

Two read-only analyses of stored traces, with the full tables in [Appendix A: trace evidence](0002-appendix-a-trace-evidence.md). Every distance is to ARKit's face anchor, whose origin Apple places "centered behind the face" ([ARFaceAnchor](https://developer.apple.com/documentation/arkit/arfaceanchor)). The skin, nose, and the face mesh drawn on the screen are closer to the lens than these numbers (Jack saw the mesh track quite close to the phone during calibration). Testers are masked T1–T6; T5 is the reporter of #82.

**All 47 staging sets (808 tracking losses, a gap of more than 150 ms):**

- **Face tracking has a floor at about 7 in (17–18 cm), the same for everyone.** Every tester's closest tracked bucket is 6.7–7.1 in (17.1–18.1 cm), even though their calibrated tops differ by 4.5 in (11 cm). Half of all losses start under 8 in (20.3 cm), and 90.7% under 12 in (30.5 cm). A floor fixed in distance, not relative to each person's top, looks like a sensing limit or a pose effect, not how people move. Which one is **unverified**.
- **Once lost, the face is found again much farther up.** The median reacquire is about 18 in (46 cm), and only 2.1% come back under 10 in (25 cm). Median gaps are 500–700 ms. That is the skip in every tester's chart.
- **The scale reaches below anything the phone measures.** With today's 0.08 m (3.1 in) floor, the deepest depth ratio tracked in any set is 0.81 and Full needs 0.70, so a rep only grades Full if the face stays tracked within about 0.7–1.9 in (2–5 cm) of the tracking limit.
- **T5 (Jesse) is the outlier.** 63% of his losses start at 10 in (25 cm) or farther, against 1–2% for T4 and T6.
- **Limits:** nothing is recorded while the face is lost, so true bottoms are unknown; the trace is 100 ms bucket means; six testers on unknown phones.

**Case study: Jack's 11-rep production set (10:00 AM Eastern, Nov 28 2026, set `9bd6797e`, app 1.3.1).** Reps 1–5 slow with the nose touching the phone; reps 6–11 fast; all 11 counted.

- Even with the nose on the phone, the last tracked anchor distance on the slow reps is **6.8–7.5 in (17.2–19.1 cm)**, matching the staging floor. The face was lost on every rep, with 1.7–2.5 s gaps on the slow ones and 0.5–0.7 s on the fast ones.
- The slow reps found the face again while still low, at 8.5–10.9 in (21.6–27.6 cm). The fast reps only found it at the top, at 17.4–19.5 in (44.2–49.5 cm).
- The proximity sensor did not fire on any rep, **including the five nose touches**, so it cannot be relied on to mark Full.
- The fast reps counted because the face was lost late (last tracked 6.9–9.1 in / 17.5–23.1 cm, past the 13.9 in / 35.2 cm count line), not early like Jesse's misses. Pace alone is not the problem; *where* tracking drops is.
- Slow reps graded Full (71–75%) and fast reps Good (61–66%) because of how close tracking got, not whether the nose touched. On the proposed anchor scale (7.0 in bottom, Full 0.90, Good 0.70), the same split holds: the five slow reps stay Full (0.95–1.01) and the six fast reps stay Good (0.82–0.89).

**Case study: Brett's 25-rep production set (10:28 AM Eastern, same morning, set `e1cbb1aa`, app 1.3.0).** Full tables are in [Appendix A](0002-appendix-a-trace-evidence.md#case-study-bretts-25-rep-set-production-2026-11-28). Jack sent a photo, taken when the count was 11, in which the live depth chart looked like straight down-slopes instead of a sine wave and seemed only to catch the top. Brett then finished 25 reps in 33.5 s, all counted (15 Full, 10 Good). The face was unseen for 11.9 s (35% of the set). On reps 1–19, the face was lost late, at 7.0–8.8 in (17.8–22.4 cm), and found again at the top, 22.7–24.5 in (57.7–62.2 cm), after 600–800 ms, the same pattern as Jack's fast reps, not Jesse's early losses. That is what the chart was drawing: only the descent, then a break, then the next stroke starting at the top, because the ascent was not seen. The chart already breaks the line on a gap (`linePath` in `src/components/charts.tsx`); it is not connecting across the missing part. This RFC does not change how those gaps are drawn. In the same set, reps 20–24 kept the face through the bottom, so Brett's losses are not a fixed device limit; head angle or phone placement can change mid-set. Closest tracked point: 7.0 in (17.8 cm). Calibrated top: 21.0 in (53.3 cm). A short 5-rep set two minutes earlier (`862dc49e`) shows the same late-loss pattern.

### Rep speed and where the face is found again

Jack noticed that slow push-ups stay tracked on the way up and fast ones don't. A read-only pass over the same 845 staging reps tested that. Method, per-tester numbers, and caveats are in [Appendix A](0002-appendix-a-trace-evidence.md#rep-speed-and-where-the-face-is-found-again). Rep speed here is the peak downward speed before the face was lost, because the speed on the way up can't be measured while the face is lost.

| Speed (thirds of reps) | Reps | Lost the face at the bottom | Median height where found again | Found again while still rising |
| --- | --- | --- | --- | --- |
| Slow (31 in/s or less) | 261 | 85% | 14.3 in (36.3 cm) | 67% |
| Medium (31–35 in/s) | 261 | 90% | 17.9 in (45.5 cm) | 41% |
| Fast (over 35 in/s) | 260 | 87% | 21.3 in (54.1 cm) | 20% |

- **Faster reps get the face back higher up.** Spearman ρ = 0.47 across 683 reps with a bottom gap, and 0.40 within each person. The pattern holds inside a single person's sets. This matches Jack's 11-rep case study above, where slow reps came back at 8.5–10.9 in and fast ones at the top. On 27% of gap reps the face only comes back once the next rep has started down.
- **Speed does not change whether the face is lost.** 86% of all reps lose the face at the bottom, at a median of 7.9 in (20.1 cm), in every speed third. Reps that kept the face simply didn't get as close (closest reading 8.8 in / 22.3 cm, median).
- **The gap lasts about the same time at any speed:** a median of 400–500 ms in each third, with no correlation with speed (ρ = 0.01). Faster reps travel farther in that time, so they come back higher.
- **Our code adds no delay.** The native module sends the first tracked reading as soon as ARKit reports the face again, and `RepDetector` uses it right away. The recovery time is ARKit's, and there is no ARKit setting to shorten it.
- **Caveats:** 10 Hz trace buckets; we don't know how close the face got or how fast it moved during the gap; downward speed stands in for upward speed. Whether the cause is motion blur or a fixed recovery time in ARKit is unverified; both fit.

What this means for the plan:

- **The scoring fix is still the fix.** Counting a loss near 7 in after a clean descent as the bottom (proposal section 5) doesn't depend on when the face comes back, so it grades fast reps correctly without a build.
- **Slowing down is not a remedy.** It doesn't prevent the loss, so the app should not coach it (see non-goals).
- **The anchor-based top is supported.** When the face comes back during the next rep, that rep's own top reading is unreliable on fast sets. The calibrated top doesn't have that problem.
- A possible future option, not part of this RFC: a second face detector (Apple's Vision) that runs only while ARKit has lost the face. It is untested.

![Rep speed against the height where the face was found again](assets/0002/1_speed_vs_reacquire.png)

![Gap rate, reacquire height, and share found while rising, by speed third](assets/0002/2_speed_terciles.png)

![Example reps: slower rep tracked through, slower rep found again on the way up, fast rep found again at the top](assets/0002/3_example_traces.png)

## Goals and non-goals

**Goals**

- A rep where the face was clearly descending, tracking dropped, and the face came back at the top counts, at any pace the detector already allows.
- No new reps from losing the face at the top, from covering the camera, or from long pauses.
- The database knows which reps were counted through a gap and decides how they score in challenges. The phone does not decide scoring.
- Traces record gaps fully and the real sample rate, so we can check fast sets from data instead of guessing.
- Scoring stated in face-anchor terms: each person's calibrated top down to a shared reachable anchor bottom.
- One counted-rep rule. The live count, set summary, Recent, All Sets, Lifetime, and Today show the same number for a set, and it matches the server (phase 2).
- No proximity sensor code, config, or columns left in the app or the database (phase 2).

**Non-goals**

- Replacing ARKit face tracking. This plan stays on the face-anchor signal the app already uses.
- Changing the minimum rep interval. In these traces the tops between reps always come back into the top zone, and the 400 ms debounce never blocks a real rep at these paces. The scoring scale (proposal section 5) does change the depth thresholds, as one new `detector_configs` row (decided: yes).
- Re-scoring past sets or frozen challenge results in phase 1. Phase 2 re-scores the 26 proximity-touched production reps (decided, see the decision log). No challenge result uses them.
- Recording the device model (a separate privacy and product question).
- A coaching feature that tells people to slow down.
- Storing or uploading camera images, video, the face mesh, expressions, or blend shapes.
- A set replay screen. Jack cut it; it is not core to the app.

## User experience

The set screen looks the same. The changes are in behavior:

- **Counting.** Fast reps that lose the face partway down now count, with the same spoken count and the same count roll as any other rep. No new copy.
- **Live chart.** Unchanged. The line still breaks when the face is lost.
- **"Can't see your face" caption.** Unchanged. It still follows tracking sample by sample.
- **After the set.** Summary, set details, and history show these reps like any other. Their quality label comes from the same rule the database uses. A rep counted through a gap is Good (decided).
- **Phase 2: one number everywhere.** The live count, the set summary, Recent, All Sets, Lifetime, and Today show the same count for a set. A Shallow rep, or a rep that fails a check the phone can run, no longer adds to the live count (decided). A Shallow rep still plays its cue. Set details list the reps that didn't count.
- **Phase 2: the screen stays on.** The app no longer turns on the proximity sensor, so the screen no longer goes dark when your chest covers the top of the phone.
- **Phase 2: reps dropped after upload.** Set details, and only set details, say how many reps didn't count after upload, for example "2 reps didn't count after upload" (decided).

No mockup is included. There is no visual change to the set screen.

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

### 4. Sample rate (measure first; no planned build)

Phase 1 records `faceSampleHz`. The native throttle may yield closer to 20 Hz than 30 Hz on some frames, but that is unmeasured, and nothing yet shows the rate is why reps are missed. A native fix (throttle on frame count, or with a small tolerance on `frame.timestamp`; stamp samples with the ARKit frame time) would still make sense later if the recorded rates are well below 30 Hz and fast sets still miss reps. That change needs a new build and Jack's OK. It is not part of this RFC, and this RFC does not ask for that build.

### 5. Scoring scale in anchor terms (database config)

Jack confirmed that scoring is based on the **face anchor's distance**, the same number the phone and the traces use. It is not skin distance, and it is not the 0.08 m floor, which is a distance the phone never measures.

- **Top: per set, per person.** Each set's own calibrated top, as an anchor distance. It depends on the person, mostly arm length and body size, and where the phone sits. In the 47 staging sets the calibrated tops run from 11.4 to 23.4 in (29.0–59.4 cm), and the median per tester from 16.3 to 22.4 in (41.4–56.9 cm). Jack's production set is 18.5 in (46.9 cm).
- **Bottom: one shared value, 7.0 in (17.8 cm / 0.178 m).** A reachable anchor bottom near the tracking limit. It comes from the sensor, not from arm length, so it is about the same for everyone: the closest tracked bucket is 6.7–7.1 in (17.1–18.1 cm) for every tester, and the closest recorded rep bottom is 6.8–7.1 in (17.3–18.0 cm) for five of the six testers, 8.4 in (21.3 cm) for T5. Jack's nose-touch set reached 6.8 in (17.2 cm).
- **So the scale is each person's own top down to the shared bottom.** Someone with long arms has more inches between top and bottom, and the ratio spreads them over the same 0 to 1 range as someone with a short top.
- **Depth ratio:** (top − anchor distance) ÷ (top − anchor bottom), as today, with the 7.0 in anchor bottom in place of `floor_distance_m`. A ratio slightly over 1.0 (six staging reps, at most 1.01; Jack's first nose-touch rep) still grades Full. It is one new `detector_configs` row, so past sets keep their grades. `depth_ratio()` and `rep_metrics` need no logic change.
- **Proposed thresholds**, re-chosen from the 845 staging reps with a recorded bottom, because today's 0.70 / 0.45 / 0.30 / 0.20 on this bottom would grade 92% of those reps Full (781 Full, 57 Good, 7 Shallow) and would move the count line and top zone closer to the top:
  - Full **0.90**
  - Good **0.70**
  - Count **0.40**
  - Top zone **0.25**

On this scale, the ratio percentiles are: 10th 0.74, 25th 0.85, median 0.90, 75th 0.93, 90th 0.95. None of the 845 already-counted reps fall below the 0.40 count line.

How the mix changes (Full / Good / Shallow). The full per-tester table is in [Appendix A](0002-appendix-a-trace-evidence.md#anchor-scale-across-testers):

| Set of reps | Today (3.1 in floor, Full 0.70 / Good 0.45) | Proposed (7.0 in bottom, Full 0.90 / Good 0.70) |
| --- | --- | --- |
| 845 staging reps | 360 / 453 / 32 (43 / 54 / 4%) | 406 / 375 / 64 (48 / 44 / 8%) |
| T1 (short top, 150 reps) | 22 / 111 / 17 | 34 / 101 / 15 |
| T2 (10 reps) | 7 / 3 / 0 | 8 / 2 / 0 |
| T3 (202 reps) | 97 / 97 / 8 | 75 / 98 / 29 |
| T4 (long top, 101 reps) | 87 / 14 / 0 | 67 / 33 / 1 |
| T5, Jesse (32 reps) | 2 / 25 / 5 | 1 / 13 / 18 |
| T6 (350 reps) | 145 / 203 / 2 | 221 / 128 / 1 |
| Jack's 11-rep set (`9bd6797e`) | 5 Full / 6 Good | 5 Full / 6 Good |
| Brett's 25-rep set (`e1cbb1aa`) | 15 Full / 10 Good | 15 Full / 10 Good |
| Brett's 5-rep set (`862dc49e`) | 4 Full / 1 Good | 3 Full / 1 Good / 1 Shallow |

- **Different tops, same reachable bottom.** Per-tester median calibrated tops run from 16.3 in (41.4 cm, T1) to 22.4 in (56.9 cm, T5), and every tester's closest recorded rep bottom is 6.8–7.1 in (17.3–18.0 cm), except T5's 8.4 in (21.3 cm).
- **The new thresholds keep a real spread, and are fairer across arm lengths than today.** T1 (short top) gets more Full than today (15% → 23%). T4 (long top) gets fewer automatic Fulls (86% → 66%). T6 moves from 41% Full to 63%. Overall the mix stays close to today's 43 / 54 / 4, instead of the 92% Full that today's thresholds would produce on the new bottom.
- **T5 stays the outlier, which is the tracking problem, not the scale.** Jesse's median recorded bottom is 11.8 in (30.0 cm), because he loses the face early, so 18 of his 32 counted reps grade Shallow on the recorded depth. Gap-bridged missed reps count as Good (decided).
- **Short tops are noisier.** A set calibrated at 11.4 in (29.0 cm) has only 4.4 in (11.2 cm) to the bottom, so one inch is 23% of the scale, against about 7% for a 22 in (56 cm) top. Two of 47 sets have a top under 14 in (35.6 cm). The database should decide, with data, whether such sets are flagged for review.
- Small samples (T2 has 10 reps), six testers, unknown phones.

Other pairs considered, and rejected: Full 0.85 / Good 0.70 grades 633 / 148 / 64 (75 / 18 / 8%), with T4 and T6 almost all Full. Full 0.90 / Good 0.75 grades 406 / 342 / 97 (48 / 40 / 11%), with more Shallow, including 22% of T3.

What the lines sit at on Jack's set (top 18.5 in / 46.9 cm):

| Line | Today (floor 3.1 in / 8 cm, Full 0.70 / Good 0.45 / count 0.30 / top 0.20) | Proposed (bottom 7.0 in / 17.8 cm, Full 0.90 / Good 0.70 / count 0.40 / top 0.25) |
| --- | --- | --- |
| Full | 7.7 in (19.7 cm) | 8.2 in (20.7 cm) |
| Good | 11.6 in (29.4 cm) | 10.4 in (26.5 cm) |
| Count | 13.9 in (35.2 cm) | 13.9 in (35.3 cm) |
| Top zone | 15.4 in (39.1 cm) | 15.6 in (39.7 cm) |

Jack's slow nose-touch reps (recorded bottoms 6.9–7.6 in) stay Full. His fast reps (8.3–9.1 in) stay Good. The count line and top zone barely move. Full is still near the tracking floor (within about 1.2 in / 3 cm of 7 in). Good is a bit deeper than today.

On Brett's 25-rep set (top 21.0 in / 53.3 cm), Full sits at 8.4 in (21.3 cm), almost the same as today's 8.5 in (21.6 cm), which is why that set stays 15 Full / 10 Good. Count sits at 15.4 in (39.1 cm). His short 5-rep set's fourth rep, with a recorded bottom of 13.1 in, grades Shallow (0.63).

This ships with phase 1 as one new `detector_configs` row (decided: yes). Past sets keep the row they were scored under.

### Where the logic lives

Rep counting has to happen live on the phone, so the detector stays in `src/core`. The database stays the judge of anything shared: it stores the raw facts (`depth_inferred`, `face_sample_hz`, the trace) and decides quality and plausibility in `rep_metrics`, as it already does for tracked depth.

Phase 2 makes one documented exception: the counted-rep rule is mirrored in a phone function so the live count matches the server. Shared fixtures run against both copies in CI (see phase 2, "One rule for a counted rep").

## Data model and RPC/view changes (phase 1)

All additive, and backwards compatible with installed app versions.

- `reps.depth_inferred boolean not null default false`. The phone counted this rep through a tracking gap without a tracked sample at the count depth. Older apps never send it, so their reps stay `false`.
- `sets.face_sample_hz real` (nullable; check `between 1 and 120`). Older apps leave it null.
- `submit_set` (called directly for solo set backups, and through the `submit-set` Edge Function for challenge sets) reads `depthInferred` per rep and `faceSampleHz` per set, defaulting to false and null. `validateBattleSet` passes the new fields through unchanged.
- `rep_metrics`:
  - Treat a `depth_inferred` rep like a proximity touch for the `below_count_threshold` rule: it is not implausible just because its tracked depth is under the count line.
  - New plausibility rule `inferred_without_gap`: an inferred rep is implausible unless its set trace has `null` points between `started_ms` and `completed_ms`. The database checks the phone's claim against the raw trace, the same way `not_in_trace` checks tracked bottoms.
  - An inferred rep is Good (decided). A rep tracked to Full depth before the face was lost is not inferred and keeps its tracked grade. Expose `depth_inferred` as a column so set details and review can show it.
- `set_metrics` gains a count of inferred reps per set, for review and validation.

No change to `set_traces`. It already allows `null` elements, and filling every gap bucket stays far below the 3,000-point cap for a normal set.

## How to validate phase 1 against fast-set traces

1. **Replay tool.** Add a small script under `tools/` that reads `set_traces` and `reps` from **staging** (read-only, anonymous key plus a signed-in test user, or a read-only role) and replays each trace through the old and new detector. It reports, per set: reps counted then, reps counted now, inferred reps, and dips with a gap and no rep. Replaying 10 Hz bucket means is an approximation of the live 30 Hz stream, so it is a screen, not proof.
2. **Fixtures.** Check in anonymized copies of a few traces (no user or set ids): Jesse's three sets, plus one clean fast set each from Jack and Aaron as "must not change" controls. Jest replays them. (Decided: yes. Jack: "Copy the data to create fake test fixtures.")
3. **Acceptance on the replay:**
   - Jesse's three early-loss dips at 13.6 s (`72e6ab3d`), 3.9 s (`6cdd7f95`), and 12.0 s (`667c9bea`) count.
   - Aaron's and Lizzy's sets count exactly what they counted before. Across all 47 sets, every new rep sits on a dip with a tracking gap.
   - No new rep where the face was lost at the top or at the end of a set.
4. **On a phone.** After phase 1 is on a dev build or TestFlight, Jesse (and Jack) each do a fast set and count it by hand or from a video. Compare that with the app's count and with the stored `face_sample_hz` and inferred-rep count on staging or production (read-only).
5. **Scoring check.** Replay the 845 staging reps and the production case-study sets through the new config row, and confirm the Full / Good / Shallow mix in proposal section 5.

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
- An inferred rep is Good, so it counts toward a challenge with minimum quality Good. A rep tracked to Full depth before the face was lost is not inferred and stays Full.
- Reps from algorithm version 2 sets score exactly as before.

The coverage check already requires a real test for `rep_metrics` and `set_metrics`. These assertions extend those tests.

## Phase 2: Remove the proximity sensor and count reps the same way everywhere (#99)

[Issue #99](https://github.com/jackroseman/pushup-counter/issues/99): a tester's lifetime total said 22, but the phone had shown 35 for the same three sets. Jack's request: "Get rid of proximity sensor module, ensure the front end counts pushups in the same way the server does and also any database migrations that need to happen to ensure we don't have technical debt."

Implementing PRs use `Closes #99`.

### What happened (measured)

The numbers below come from the code on `main` and on #97's branch (`feat/0002-scoring-fix`), and from read-only queries on staging and production (29 Nov 2026).

- **A proximity "near" can count a rep with no descent.** In `RepDetector.onProximity`, a near of 80 ms or more while the detector is at the top switches it to the down phase and sets `bottomReached = true`. The next tracked face sample in the top zone then completes a rep. With `proximityImpliesFull` (on in `DEFAULT_CONFIG` on `main`, and still on in #97's version 3 config row), that rep is graded Full whatever the face did. The existing test "proximity alone never counts a rep" passes only because no face sample follows the near; it does not cover this path.
- **The tester's two sets.** Both sets were on app 1.3.0, at 8:04 AM and 9:06 AM ET on 29 Nov 2026. All 24 reps had `proximity_touched`, and all were graded Full. None reached the count depth on tracked face distance. 13 had a bottom at or above the calibrated top, which the server flags as `bottom_above_top`. 6 were tracked but stayed under the count line, and 5 had no stored bottom. 22 of the 24 had an ascent of 0 ms. The other 11 count on the server only because of the proximity rules in `rep_metrics`, which make a touched rep Full and exempt it from `below_count_threshold`.
- **Four different counts on the phone and server.**

  | Where | Code | Rule | The tester's three sets |
  | --- | --- | --- | --- |
  | Lifetime and Today (You tab, Today) | server `set_metrics.good_or_better_reps`, via `daily_totals` and the progress RPC | Good or Full, and no `implausible_reason` | 22 |
  | Recent rows (You tab) | `phoneCountedReps` / `countedRepList` in `src/progress/workouts.ts` | not Shallow, and within the timer | 12, 12, 11 (35) |
  | All Sets day total | `summary.totalReps` in `src/progress/allSets.ts` | every saved rep | 36 |
  | Live count and set summary | `rep.index` in `useSession`, `record.reps.length` in `SummaryScreen` | every rep the detector completed, Shallow too | 36 |

  A second copy of the phone rule lives in `src/battles/counting.ts` (`countedReps`) for the "you scored N" message.
- **Proximity in production data.** 26 of 2,101 reps (in 4 of 123 sets, from 3 users) have `proximity_touched`, all graded Full. 24 are the #99 sets. The other 2 reached the count depth on face distance (one Full, one Good). No challenge set has a touched rep. Staging has 1 touched rep (of 845), which reached Full depth.
- **Other columns that do nothing.** `sets.proximity_available` is null on every set (123 of 123 in production, 47 of 47 on staging). The app never sends `proximityAvailable`, even though `useSession` tracks it locally. `reps.source` is `'depth'` on every rep (2,101 in production, 845 on staging). The only `detector_configs` row in production is id 1, with `proximity_implies_full` true.

### Why removing proximity is safe now (measured, with one inference)

Phase 1 (#97) counts a rep whose face is lost after a clean descent from the tracked depth, and counts a short gap through a descent as a Good rep. Both work without proximity. In production, the only touched reps that had real depth (2 of 26) counted on depth alone. The 24 that needed proximity were the #99 reps, which never got close on the face reading.

Inferred, not verified: whatever triggered the sensor during those two sets was not a chest touch at the bottom of a push-up.

### Proposal

**1. Remove proximity from the app.**

- Native: remove `startProximity`, `stopProximity`, `onProximityChange`, and the proximity observer from `modules/pushup-sensors/ios/PushupSensorsModule.swift`. Remove the same from the Android module (`PushupSensorsModule.kt`; Android is not shipped). Update the podspec summary and description.
- Module TypeScript: remove `ProximityEvent`, `onProximityChange`, and `startProximity` / `stopProximity` from `PushupSensors.types.ts`, `PushupSensorsModule.ts`, `PushupSensorsModule.web.ts`, and `src/sensors.ts`.
- `useSession`: remove the `onProximityChange` listener, the start and stop calls, and `proximityAvailable`.
- `RepDetector`: remove `onProximity`, `near` / `isNear`, `touchedThisCycle`, `touchSpan`, and the wait for "near" to clear. Remove proximity from `faceLostAtBottom` and from quality.
- Types and config: remove `Rep.proximityTouched`, `RepSource` and `Rep.source`, and `DetectorConfig.minNearDurationMs` / `proximityImpliesFull`. Bump `DETECTOR_ALGORITHM_VERSION` to 4, because the counting rule changes.
- Payloads: remove `proximityTouched` and `source` from `toSetPayload` (`src/backend/sync.ts`). Remove the `source` check from `supabase/functions/_shared/setValidation.ts`.
- Docs: remove the proximity sections from `README.md`. That includes the note that iOS blanks the screen when your chest covers the sensor; that stops happening once the app no longer turns proximity monitoring on.

**2. One rule for a counted rep, shared by the phone and the server.**

- **The rule (database).** A rep counts when its quality is Good or Full and it has no `implausible_reason`. Both come from `rep_metrics` with the set's `detector_configs` row. After this phase, every reason except `excluded_by_review` uses only the set's own data: rep times, distances, calibrated top, set end, and trace. `excluded_by_review` needs a review after upload.
- **A documented exception to "business logic lives in the database."** Counting has to happen live on the phone, during a set and offline, so the counted-rep rule exists twice: in `rep_metrics` / `private.counted_reps`, and in one phone function. Jack: "Even though pushup counting goes against the philosophy of no opinions in the front end we likely need to duplicate logic in the front and back end." This is the only rule allowed to be duplicated. The guard is the shared fixtures in "Tests (phase 2)": CI runs the same fixtures through both copies, and a change to one copy without the other fails CI.
- **The phone mirror.** Add one pure function in `src/core` that takes a set (reps, calibrated top, start and end, trace, timer) and the config. It returns each rep's quality, its implausible reason, and whether it counts, following `rep_metrics` rule for rule. It uses the stored inputs, not the quality the phone saved at the time, so older local sets show what the server shows. It replaces `phoneCountedReps`, `countedRepList`, and `battles/counting.ts`.
- **Where the phone gets the parameters (decided).** The app keeps its bundled config, and CI checks that it equals the newest `detector_configs` row the migrations create. The phone needs the rule offline, during a set.
- **Every screen uses the counted number.** The live count, the set summary, Recent, All Sets, Lifetime, and Today all show the same number for the same set. For sets the server has, Lifetime and Today keep using the server numbers. For sets it doesn't have yet, they use the mirror. The All Sets total and best set stop summing `summary.totalReps`.
  - **The live count goes up only on a rep that will count (decided).** When the detector completes a rep, the phone runs the shared function on that rep, with the set so far.
    - The counter goes up only if the rep is Good or Full and passes every implausible check the phone can run: `faster_than_detector_allows`, `rep_too_short`, `after_set_end`, `bottom_above_top`, `below_count_threshold`, `inferred_without_gap`, and `not_in_trace` on a challenge set.
    - A Shallow rep plays the Shallow cue without changing the number.
    - A rep that fails a check doesn't change the number either, and shows under "didn't count" in set details.
    - Only `excluded_by_review` and any check that only the server can run can lower the count after upload. That is the next point.
- **Reps dropped after upload (decided).** If the server's count for a set is lower than the phone's, for example because of `excluded_by_review`, the phone shows the server number. Set details, and only set details, say so in plain words, for example "2 reps didn't count after upload."

**3. Database migration.**

- `rep_metrics`: remove the proximity rules. A rep's quality comes from its tracked depth, or is Good when `depth_inferred`, or comes from `legacy_quality` for old imports. `below_count_threshold` no longer exempts touched reps. Drop the `proximity_touched` output column. That means dropping and recreating `rep_metrics` and the views that depend on it (`set_metrics`, `challenge_entries`, `daily_totals` and the views built on it) in the same migration, with their grants and `security_invoker` unchanged.
- Drop `reps.proximity_touched`, `reps.source`, and the `public.rep_source` enum. No row uses `'proximity'`, so dropping the type is simpler than removing one value from it. Drop `sets.proximity_available`, which was never written.
- `detector_configs`: drop `proximity_implies_full` and `min_near_duration_ms`, and rebuild the unique key without them. Existing rows stay distinct by `algorithm_version`. Add the version 4 row, with the version 3 values minus the proximity fields.
  - `ensure_detector_config` ignores the dropped keys, so older apps that still send them map to their own row.
- `submit_set` and the `submit-set` Edge Function ignore `proximityTouched`, `proximityAvailable`, and `source`. Installed 1.3.x apps keep uploading without errors.
- **Historical reps: re-score (decided).** `rep_metrics` is computed when it is queried, so removing the proximity rules re-scores past reps automatically. In production that changes 13 of the 26 touched reps:
  - the 11 #99 reps that counted only because of proximity stop counting, so that tester's two sets go from 11 counted to 0, and their lifetime from 22 to 11;
  - the other 2 stay counted, but one drops from Full to Good.

  No challenge result changes, because no challenge set has a touched rep.

  The other option was keeping the old grades by copying them into a column, such as `legacy_quality`, before dropping `proximity_touched`. That would keep a second scoring path alive, which is the debt this phase removes.

### Sequencing (decided: OTA first)

Removing the native code changes the native fingerprint. That needs a new production build and a version bump, which the auto-bump from #88 handles.

1. **OTA first, so Jack can test.** An OTA update removes every JavaScript use of proximity, along with the migration and the version 4 config. That fixes #99 for 1.3.x users as soon as they update.
2. **Then the native removal**, in the next build Jack approves. Until then the native methods are unused but still in the binary.

The alternative was one build with everything. It would have had no unused native code in between, but #99 would have waited for the build.

### Tests (phase 2)

- **Parity fixtures (the main guard).** One set of checked-in JSON fixtures: rep inputs, the set context, the trace, and the expected quality, implausible reason, and counted flag for each rep. Jest runs them through the phone function, and `supabase/tests` runs them through `submit_set` and `rep_metrics` / `private.counted_reps`. Both must match the expected values, so the phone and the database can't drift apart. Cases:
  - an anonymized rep shaped like the #99 reps (no descent, bottom at or above the top);
  - one rep for each implausible reason the phone can compute (`faster_than_detector_allows`, `rep_too_short`, `after_set_end`, `bottom_above_top`, `below_count_threshold`, `inferred_without_gap`, and `not_in_trace` on a challenge set);
  - a Shallow rep;
  - a gap rep from phase 1;
  - a timed set with a rep after the timer.
- **Detector.** A trace with no descent never counts a rep. Losing the face at the top, then finding it at the top, counts nothing. The phase 1 gap and clean-descent tests still pass without proximity. The proximity tests are deleted.
- **Screens agree.** One fixture day is built into the live count, set summary, Recent, All Sets, Lifetime, and Today models, and all show the same number.
- **Database.** A 1.3.x-shaped payload (with `proximityTouched`, `proximityAvailable`, `source`, and a config with the proximity keys) still uploads and maps to its old config row. The dropped columns are gone, the version 4 row exists, and a touched historical rep now scores on depth.
- **On a phone.** One set on a dev build with the chest touching the phone: the count matches a hand count, and the screen does not blank.

## Plan

Phase 1 is over the air. Phase 2 is over the air first, so Jack can test, with the native removal in a later build (decided).

1. **Over the air (JavaScript, a migration, and a config row):** gap bridging and raw-sample depth (proposal sections 1–3), and the **anchor-based scoring scale** (section 5, the core), with the 7.0 in bottom and the thresholds Jack approved, as one new `detector_configs` row.
2. **Phase 2 (#99):** remove proximity and unify counting. The JavaScript, the migration, and the version 4 config can go over the air. Removing the native code needs a build and a version bump, with Jack's OK. OTA first (decided).
3. **A native sample-rate fix is not part of this RFC.** Proposal section 4 explains when it would still make sense later: only if `face_sample_hz` is well below 30 Hz and fast sets still miss reps, and only with Jack's OK.

## Rollout and migration

- **Jack tests each phase locally first.** Before a phase's PR merges to `dev`, Jack tests its branch himself in Pushup Dev, through a private preview update for that branch. The PR waits for his OK. Jack: "I want to test the branch locally before we merge to dev if possible."
- **Phase 1 is OTA-safe.** The detector, trace, and payload changes are JavaScript only. The native fingerprint does not change, so production (`runtimeVersion` policy `appVersion`) and dev builds can receive it as an update.
- The migration lands on staging when the work merges to `dev`, and on production when the release merges to `main`. Ship the migration in the same release as, or before, the app update. `submit_set` reads reps by named fields and ignores unknown keys, so an app that sends `depthInferred` before the column exists does not fail; the flag would just be lost.
- Older app versions keep detector version 2 and send neither field, and their reps score exactly as today.
- **The anchor scale (phase 1)** is a new `detector_configs` row used by new sets. Old sets keep the row they were scored under, and the app version that sends a detector version picks the row, so nothing is re-graded.
- **Phase 2's migration** drops columns and recreates views. It must ship with or after the app update that stops reading them. It keeps accepting the proximity keys that installed 1.3.x apps send, and ignores them. Until a user updates, their 1.3.x app can still count a proximity-only rep on the phone that the server will not count.
- **Phase 2's native removal** is the only build in this RFC. A sample-rate fix would need a build and a version bump (the auto-bump from #88) if `face_sample_hz` later shows it is needed, and only with Jack's OK.

## Alternatives

- **Lower `minCountRatio`.** It would count Jesse's reps, but also every real shallow rep for everyone, and it runs into the 20% top zone. Rejected.
- **Predict through the gap (Kalman or extrapolation) and count when the prediction crosses the line.** More complex, and a 500 ms prediction during a direction change is guesswork. The gap rule above uses only what we saw before and after.
- **Keep proximity, but only after a tracked descent** (for #99). It would stop reps with no descent, but it keeps a sensor that, in production, added nothing to the reps with real depth (2 of 26), plus its config, columns, and test paths. Jack asked to remove it.
- **Lean on the proximity sensor.** It fired on one rep across these sets, and it turns the screen off while near.
- **Native sample-rate fix first.** It may help, but it needs a build, and nothing yet shows the rate is the cause. Measure first (phase 1). It is not a planned build in this RFC.
- **TrueDepth raw depth, as a hybrid with the face mesh, plus a throwaway spike to measure it.** Researched earlier in this RFC. Jack cut it: "I don't think we need truedepth anymore." The plan is face tracking only.
- **Head-pose logging** (a diagnostic table of the anchor's 3D position and tilt with the trace, to test the chin-tuck theory). Considered earlier in this RFC. Jack cut it: "We can skip head position logging then."
- **A dashed segment on the live chart across short tracking gaps.** Considered earlier in this RFC so a set like Brett's would read as a wave instead of broken down-slopes. Jack cut it: "the dotted line I don't really care about."
- **A set replay screen.** Considered and cut: it is not core to the app. Counting reliability does not need it.
- **Do nothing.** Fast reps keep getting dropped for some testers, and challenges can be lost on reps they did.

## Open questions

None. All questions are answered; see the decision log.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-28 | Write the RFC from issue #82 (Jesse's report). Status: Draft. | Saturday RFC review |
| 2026-11-28 | Add tracking-range evidence from staging traces and a TrueDepth plan (options, face-mesh calibration, spike, phases), at Jack's request. A new build is acceptable for this. | Jack |
| 2026-11-28 | Add a production case study of Jack's 11-rep experiment (slow nose-touch reps, then fast reps). Read-only; nothing copied off production. | Jack |
| 2026-11-28 | Expand scope, at Jack's request: log the anchor's 3D position and rotation with the trace, and add a real-time Replay component (play, pause, scrub) with a MOCKUP. The anchor-based scoring scale stays the core. A build is OK for this. Phases: scoring and gap bridging over the air first, a spike, then one build with the pose log and replay. | Jack |
| 2026-11-28 | Scoring is based on the face anchor distance, not skin distance or the 0.08 m floor. Frame the scale from calibrated top to a reachable anchor bottom near ~7 in. Bottom and thresholds still to be chosen (question 7). | Jack |
| 2026-11-28 | Note that trace distances are to the face anchor, not the skin, after Jack saw the mesh track close during calibration. Add a close-and-still vs close-and-moving comparison to the spike. | Jack |
| 2026-11-28 | Add a production case study of Brett's 25-rep set (live chart looked like straight down-slopes). Read-only; the photo was not opened here. | Jack |
| 2026-11-28 | Cut the set replay (not core). Focus the RFC on counting reliability. Keep head-pose logging only as an optional behind-the-scenes diagnostic; Jack may still drop it. | Jack |
| 2026-11-28 | Cut TrueDepth entirely (the spike, the hybrid path, Appendix B, and the spike protocol in Appendix C), at Jack's request: "I don't think we need truedepth anymore." The plan is face tracking only. Propose a 7.0 in (17.8 cm) shared bottom and Full 0.90 / Good 0.70 / count 0.40 / top zone 0.25, grounded in the existing traces, shipping with phase 1. A native sample-rate fix is not a planned build; measure `face_sample_hz` first. | Jack |
| 2026-11-28 | Cut head-pose logging entirely (`set_pose_traces`, `poseTrace` on `submit_set`, related RLS, privacy text, and questions 5 and 6), at Jack's request: "We can skip head position logging then." | Jack |
| 2026-11-28 | Cut the dashed-gap live chart change and its question, at Jack's request: "the dotted line I don't really care about." The chart still breaks on a tracking gap, as today. Remaining questions: gap-rep scoring, Jesse fixtures, and the new scale. | Jack |
| 2026-11-28 | Add the rep-speed finding at Jack's request ("Add the findings to RFC"): faster reps get the face back higher, speed doesn't change whether it's lost, and ARKit's recovery time is about the same at any speed. Charts in `docs/rfcs/assets/0002/`. No plan change; a Vision-based detector is noted only as a possible future option. | Jack |
| 2026-11-29 | Add phase 2 for #99 at Jack's request: "Get rid of proximity sensor module, ensure the front end counts pushups in the same way the server does and also any database migrations that need to happen to ensure we don't have technical debt." Remove proximity from the app, native module, and database. One counted-rep rule mirrored on the phone, checked by shared fixtures. Questions 4–8 added. | Jack |
| 2026-11-29 | Jack answered questions 4–8. **4:** OTA first, so he can test; the native removal follows in a later approved build. **5:** re-score history; the 11 #99 reps that counted only through proximity stop counting, and one rep drops from Full to Good. **6:** the live count goes up only on a rep that will count. On rep completion, the phone runs the shared counted-rep function. It counts the rep only if it is Good or Full and passes every implausible check the phone can run. A Shallow rep plays its cue without counting; any other failure doesn't count and shows under "didn't count" in set details. **7:** set details only say when reps didn't count after upload. **8:** the phone's parameters are bundled, with a CI check against the newest `detector_configs` row. Counting is a documented exception to "business logic lives in the database" (Jack: "Even though pushup counting goes against the philosophy of no opinions in the front end we likely need to duplicate logic in the front and back end"), guarded by shared fixtures run against both copies. | Jack |
| 2026-11-29 | Fixed question 1's Shallow option. It said Shallow "counts in totals", but the server's daily totals (`set_metrics.good_or_better_reps`), Lifetime, and challenges all leave Shallow out. Questions 1–3 stay open. | Grok Bot |
| 2026-11-29 | Jack answered questions 2 and 3. **2:** yes: "Copy the data to create fake test fixtures" (anonymized copies of Jesse's traces, no user or set ids). **3:** yes: adopt the 7.0 in (17.8 cm) bottom with Full 0.90 / Good 0.70 / count 0.40 / top zone 0.25, as one new `detector_configs` row. Question 1 stays open while Jack tests the #97 preview update in Pushup Dev. Process: every phase is tested by Jack in Pushup Dev, through a private preview update, before its PR merges to `dev`. | Jack |
| 2026-11-29 | Jack answered question 1: a rep counted through a tracking gap (`depth_inferred`) is **Good**. It counts everywhere, including challenges that need Good. A rep tracked to Full depth before the face was lost is not inferred; it keeps its tracked grade and can be Full. No open questions remain. | Jack |
