---
rfc: 2
title: "Count fast reps, score by face-anchor distance, and replay head movement"
status: Draft
author: "Grok Bot"
created: 2026-11-28
updated: 2026-11-28
issues: [82]
owner: "Sunny (Jack Roseman)"
---

# RFC 0002: Count fast reps, score by face-anchor distance, and replay head movement

## Summary

Issue #82 started as "fast reps get missed when ARKit loses the face." Looking into it showed a bigger picture, and Sunny asked to fold it all into this one RFC. It now covers five connected things, with the **scoring scale as the core**:

1. **Count through a short tracking gap** (the original bug). The rep detector only counts a rep if a *tracked* sample reached the count depth, so a fast rep whose face is lost early gets thrown away. The detector would count it when the face was clearly heading down and comes back at the top, and the database records that the depth was inferred.
2. **Score on the face anchor's distance (the core).** Face tracking stops at about 7 in (17–18 cm) for every tester, but today's scale runs to a 0.08 m (3.1 in) floor the phone never reaches. Sunny confirmed that scoring is based on the face anchor's distance, so the scale would run from each set's calibrated top to a shared reachable anchor bottom near that limit. It is one new `detector_configs` row, with no build.
3. **Record head movement.** Log the anchor's 3D position and its pitch, yaw, and roll with each trace sample, so we can see how the head moves and test why the face is lost (the chin-tuck theory). Numbers only, no camera images or face mesh.
4. **Replay a set.** A new Replay component on Set details plays the head path back at the pace it was recorded, with play, pause, and scrub, with rep markers and grades from the database. The mockup is below.
5. **Use TrueDepth's raw depth** (hybrid with the face mesh) to keep measuring when the face is lost, after a small throwaway spike on one dev build shows it works.

The phases: the scoring scale and gap counting ship over the air first; a spike build measures the open questions; then one build carries the pose logging, the replay, and the rest. See "How the phases relate."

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

### Where face tracking holds and drops, and a production case study

Two read-only analyses of stored traces, with the full tables in [Appendix A: trace evidence](0002-appendix-a-trace-evidence.md). Every distance is to ARKit's face anchor, whose origin Apple places "centered behind the face" ([ARFaceAnchor](https://developer.apple.com/documentation/arkit/arfaceanchor)). The skin, nose, and the face mesh drawn on the screen are closer to the lens than these numbers (Sunny saw the mesh track quite close to the phone during calibration). Testers are masked T1–T6; T5 is the reporter of #82.

**All 47 staging sets (808 tracking losses, a gap of more than 150 ms):**

- **Face tracking has a floor at about 7 in (17–18 cm), the same for everyone.** Every tester's closest tracked bucket is 6.7–7.1 in (17.1–18.1 cm), even though their calibrated tops differ by 4.5 in (11 cm). Half of all losses start under 8 in (20.3 cm), and 90.7% under 12 in (30.5 cm). A floor fixed in distance, not relative to each person's top, looks like a sensing limit or a pose effect, not how people move. Which one is **unverified**.
- **Once lost, the face is found again much farther up.** The median reacquire is about 18 in (46 cm), and only 2.1% come back under 10 in (25 cm). Median gaps are 500–700 ms. That is the skip in every tester's chart.
- **The scale reaches below anything the phone measures.** With today's 0.08 m (3.1 in) floor, the deepest depth ratio tracked in any set is 0.81 and Full needs 0.70, so a rep only grades Full if the face stays tracked within about 0.7–1.9 in (2–5 cm) of the tracking limit.
- **T5 (Jesse) is the outlier.** 63% of his losses start at 10 in (25 cm) or farther, against 1–2% for T4 and T6.
- **Limits:** nothing is recorded while the face is lost, so true bottoms are unknown; the trace is 100 ms bucket means; six testers on unknown phones.

**Case study: Sunny's 11-rep production set (10:00 AM Eastern, Nov 28 2026, set `9bd6797e`, app 1.3.1).** Reps 1–5 slow with the nose touching the phone; reps 6–11 fast; all 11 counted.

- Even with the nose on the phone, the last tracked anchor distance on the slow reps is **6.8–7.5 in (17.2–19.1 cm)**, matching the staging floor. The face was lost on every rep, with 1.7–2.5 s gaps on the slow ones and 0.5–0.7 s on the fast ones.
- The slow reps found the face again while still low, at 8.5–10.9 in (21.6–27.6 cm). The fast reps only found it at the top, at 17.4–19.5 in (44.2–49.5 cm).
- The proximity sensor did not fire on any rep, **including the five nose touches**, so it cannot be relied on to mark Full.
- The fast reps counted because the face was lost late (last tracked 6.9–9.1 in / 17.5–23.1 cm, past the 13.9 in / 35.2 cm count line), not early like Jesse's misses. Pace alone is not the problem; *where* tracking drops is.
- Slow reps graded Full (71–75%) and fast reps Good (61–66%) because of how close tracking got, not whether the nose touched. On the anchor scale below, all 11 would grade Full.

**Case study: Brett's 25-rep production set (10:28 AM Eastern, same morning, set `e1cbb1aa`, app 1.3.0).** Full tables are in [Appendix A](0002-appendix-a-trace-evidence.md#case-study-bretts-25-rep-set-production-2026-11-28). Sunny sent a photo, taken when the count was 11, in which the live depth chart looked like straight down-slopes instead of a sine wave and seemed only to catch the top. Brett then finished 25 reps in 33.5 s, all counted (15 Full, 10 Good). The face was unseen for 11.9 s (35% of the set). On reps 1–19, the face was lost late, at 7.0–8.8 in (17.8–22.4 cm), and found again at the top, 22.7–24.5 in (57.7–62.2 cm), after 600–800 ms — the same pattern as Sunny's fast reps, not Jesse's early losses. That is what the chart was drawing: only the descent, then a break, then the next stroke starting at the top, because the ascent was not seen. The chart already breaks the line on a gap (`linePath` in `src/components/charts.tsx`); it is not connecting across the missing part. A dashed segment (open question 2) would make that honest. In the same set, reps 20–24 kept the face through the bottom, so Brett's losses are not a fixed device limit; head angle or phone placement can change mid-set, which is what the pose log is for. Closest tracked point: 7.0 in (17.8 cm). Calibrated top: 21.0 in (53.3 cm). A short 5-rep set two minutes earlier (`862dc49e`) shows the same late-loss pattern.


## Goals and non-goals

**Goals**

- A rep where the face was clearly descending, tracking dropped, and the face came back at the top counts, at any pace the detector already allows.
- No new reps from losing the face at the top, from covering the camera, or from long pauses.
- The database knows which reps were counted through a gap and decides how they score in challenges. The phone does not decide scoring.
- Traces record gaps fully and the real sample rate, so we can check fast sets from data instead of guessing.
- The live chart shows a short gap as part of the rep, not a broken line.
- A measured plan for TrueDepth depth data, tested on real push-ups before any of it is built.
- Scoring stated in face-anchor terms: each person's calibrated top down to a shared reachable anchor bottom.
- Head pose (3D anchor position and tilt) recorded with the trace, private to the person who did the set, so the chin-tuck theory and other loss causes can be tested from data.
- A Replay component that plays a set back in real time, with play, pause, and scrub, and rep markers and grades taken from the database.

**Non-goals**

- Replacing ARKit face tracking. Phase 3 adds depth inside the same ARKit session. A second camera pipeline (option D) is only a fallback.
- Changing the depth thresholds (`minCountRatio`, `topZoneRatio`, `fullRatio`, `goodRatio`) or the minimum rep interval in phase 1. The scoring scale (the anchor-based bottom, proposal section 5) is a separate decision with its own config row (open question 7). In these traces the tops between reps always come back into the top zone, and the 400 ms debounce never blocks a real rep at these paces.
- Re-scoring past sets or frozen challenge results.
- Recording the device model (a separate privacy and product question).
- A coaching feature that tells people to slow down.
- Storing or uploading camera images, video, the face mesh, expressions, or blend shapes. Pose numbers only.
- Showing someone else's replay or head path (friends, challenge opponents). Own sets only (open question 9).
- Sharing or exporting a replay as video, and ghost overlays of a best set. Possible later, not here.

## User experience

The set screen looks the same. The changes are in behavior:

- **Counting.** Fast reps that lose the face partway down now count, with the same spoken count and the same count roll as any other rep. No new copy.
- **Live chart.** When tracking drops for a short time during a rep (proposed: up to 1 s), the chart joins the last tracked point to the point where tracking returns with a **dashed** segment in the same color, instead of leaving a gap. Longer gaps, and gaps while at the top, still show as a break. Nothing is labeled. The dashed segment simply shows that the phone did not see that part. (Open question 2.)
- **"Can't see your face" caption.** Unchanged. It still follows tracking sample by sample.
- **After the set.** Summary, set details, and history show these reps like any other. Their quality label comes from the same rule the database uses (open question 1).

- **Replay.** Set details gets a Replay card with a Play replay button, and a new Replay screen plays the set back. See [Set replay](#set-replay) and the mockup below.

The dashed segment on the live chart uses the existing chart color from the [style guide](../rebrand/). The Replay mockup follows the same guide (Direction A, Monochrome Precision) and is labeled MOCKUP.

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

How it works across testers with different tops (staging, anchor bottom 7.0 in / 17.8 cm, today's thresholds unchanged; the full per-tester table is in [Appendix A](0002-appendix-a-trace-evidence.md#anchor-scale-across-testers)):

- **Different tops, same reachable bottom.** Per-tester median calibrated tops run from 16.3 in (41.4 cm, T1) to 22.4 in (56.9 cm, T5), and every tester's closest recorded rep bottom is 6.8–7.1 in (17.3–18.0 cm), except T5's 8.4 in (21.3 cm).
- **Today's grades split by top height, not by effort.** Full is 86% of T4's reps (long top) and 15% of T1's (short top), because the 3.1 in floor is never reachable. On the anchor scale T1 is 90%, T2 100%, T3 86%, T4 99%, T5 44%, and T6 100%. Median ratio moves from 0.55–0.74 to 0.69–0.97.
- **T5 stays the outlier, which is the tracking problem, not the scale.** Jesse's median recorded bottom is 11.8 in (30.0 cm), because he loses the face early.
- **Short tops are noisier.** A set calibrated at 11.4 in (29.0 cm) has only 4.4 in (11.2 cm) to the bottom, so one inch is 23% of the scale, against about 7% for a 22 in (56 cm) top. Two of 47 sets have a top under 14 in (35.6 cm). The database should decide, with data, whether such sets are flagged for review.
- Small samples (T2 has 10 reps), six testers, unknown phones: an illustration, not a result.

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

Replay each staging trace through the old and new detector (a read-only script under `tools/`), check in anonymized fixtures (Jesse's three sets plus clean controls), and have Jesse and Sunny each do a fast set counted by hand or video. The steps and acceptance criteria are in [Appendix C](0002-appendix-c-spike-and-validation.md#how-to-validate-phase-1-against-fast-set-traces).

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

## Testing (pose log and replay)

Behavioral tests, written before the code:

**Database (`supabase/tests`)**

- Uploading a set with `poseTrace` stores one `set_pose_traces` row, with arrays aligned to the set's trace. Omitting it stores none, and the set is valid (older apps).
- A `poseTrace` with a length that differs from the trace is rejected without losing the set.
- The owner can read their pose trace. Another user, a friend, and a challenge opponent cannot, though the opponent can still read the distance trace as before.
- Deleting the set deletes its pose trace. Deleting the account does too.
- `get_set_replay` returns per-point depth ratios that equal what `rep_metrics` computes for the same distances under the set's config, and per-rep quality equal to `rep_metrics`. Changing the scale in `detector_configs` changes both together.
- For a set without a pose trace, `get_set_replay` returns the distance path and marks position and tilt unavailable. For someone else's set it returns nothing.

**Phone**

- The pose recorder buckets samples like the distance trace, writes null for untracked buckets, and keeps every array the same length as the trace.
- Replay clock: playing for 5 s of wall time advances 5 s of set time at 1× and 2.5 s at 0.5×. Pause holds the position. Scrubbing to *t* shows the point at *t*, then continues from there. At the end it stops and offers replay from the start.
- Interpolation lands on the recorded points at their times, and passes through a gap as a dashed segment without inventing a tracked point.
- The grade chip, depth, and rep number shown at any time equal the values the RPC returned for that moment, never recomputed.
- An older set without pose data shows the Side view only, with no tilt readout.
- Reduce Motion: nothing plays until pressed, and no trail fade.

## TrueDepth: what it is and what it can do

TrueDepth is the front sensor system that runs Face ID. It projects more than 30,000 infrared dots and reads them with an infrared camera to build a depth map: a distance for every point in view ([Beltrán et al. 2025](https://link.springer.com/article/10.1007/s00170-025-15968-z); [WWDC 2018, session 503](https://nonstrict.eu/wwdcindex/wwdc2018/503/)). ARKit face tracking runs on top of that sensor and fits a face mesh. When ARKit cannot fit a face, the app gets no distance today, even though the sensor may still be measuring.

### What the research says

The sources and numbers are in [Appendix B: TrueDepth research](0002-appendix-b-truedepth-research.md). The ones that matter here, with anything unconfirmed marked:

- **Depth map:** 640×480 (or 640×360), registered to the video; 30 frames per second through Apple's camera API ([WWDC 2018, session 503](https://nonstrict.eu/wwdcindex/wwdc2018/503/)). **Inside ARKit face tracking, depth arrives at 15 Hz** while the face runs at 60 Hz ([Apple tech talk 601](https://developer.apple.com/videos/play/tech-talks/601/), 2017; newer phones **unverified**).
- **Closest usable distance:** no depth below about 140–150 mm (5.5–5.9 in) on an iPhone X; noisier up to about 300 mm (11.8 in) ([Breitbarth et al. 2019](https://doi.org/10.1117/12.2530544)). Newer models **unverified**.
- **Holes:** missing readings are 0, not a distance (dark or shiny surfaces, hair, parallax shadows).
- **Heat and battery:** iOS reports a depth-module temperature factor; Apple's advice is to lower the depth rate. Our own processing cost is **unmeasured**.
- **Devices:** iOS 26 runs on iPhone 11 and later and the iPhone SE (2nd and 3rd generation); SE models have no TrueDepth, so they stay on gap bridging.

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

A throwaway branch (`spike/truedepth-logging`) with one EAS development build, never merged and deleted after the analysis, so it leaves nothing behind. It needs Sunny's OK because it uses one of the 15 builds a month (open question 5). It logs, per ARKit frame, to a CSV on the phone that the tester exports with the share sheet (nothing is uploaded and no images are saved): face tracking, anchor distance and full pose, depth readings in the face region and in a fixed central window, valid-pixel fractions, camera intrinsics, and system pressure, thermal, and battery state. Testers: Sunny, Jesse, and one more on a different iPhone.

The protocol, in [Appendix C](0002-appendix-c-spike-and-validation.md): a range sweep; **close-and-still versus close-and-moving**, to tell a distance limit from a motion or head-tilt loss; slow, normal, and fast push-ups filmed from the side; conditions (under the face or the chest, glasses, hair or cap, sunlight, dark room, hands near the phone); and five minutes continuous.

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
- The per-frame pose answers the chin-tuck question (see Head pose log), and shows whether 10 Hz buckets hide the moment of loss.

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

1. **Phase 1, over the air (JavaScript, a migration, and a config row):** gap bridging and raw-sample depth (proposal sections 1–3), and the **anchor-based scoring scale** (section 5, the core), decided in open question 7. No build. It ships whatever the spike finds, and gap bridging stays the fallback layer afterward.
2. **Phase 2, the spike (one development build, throwaway):** measures options B and C, runs the close-and-still versus moving comparison, and logs the full pose every frame to test the chin-tuck theory. It can run alongside phase 1.
3. **Phase 3, one build (Sunny is OK with a build; it starts only when he says so):** carries
   - the pose log (native stamps frame time and sends x, y, z directly) and its upload;
   - the Replay screen, with the SceneKit 3D view;
   - the frame-throttle and timestamp fix (proposal section 4);
   - the TrueDepth hybrid (option C), only if the spike passes.

   Version bump from the auto-bump in #88, then the data model changes.
4. **Shortcut, if Sunny wants data sooner (open question 8):** the pose values already reach JavaScript, so recording and uploading them could ship over the air with phase 1, and the Side and Top replay views could follow over the air. The build then adds only the native pieces (3D view, 60 Hz timing, depth).

## Head pose log

Today the trace stores one number per 100 ms: the anchor's distance from the camera. The native module already works out more for every frame, and it already reaches JavaScript with each sample: the offset from the camera axis (`offsetX`, `offsetY`, meters) and the head's `pitch`, `yaw`, and `roll` (degrees, `modules/pushup-sensors/ios/FaceSession.swift`). Nothing records them. Together with the distance, they are the anchor's full 3D position and rotation relative to the phone, which is what both the replay and the chin-tuck test need.

### What is recorded

Per trace bucket (same 100 ms buckets and the same time axis as `set_traces`, so index *i* in each array is the same moment):

| Field | Meaning | Rounding |
| --- | --- | --- |
| `x_m` | Anchor offset toward the screen's right edge, from the camera axis | 1 mm |
| `y_m` | Anchor offset toward the screen's top edge | 1 mm |
| `z_m` | Anchor distance along the camera axis (how high above the phone) | 1 mm |
| `pitch_deg`, `yaw_deg`, `roll_deg` | Head rotation relative to looking straight at the camera | 0.1° |

- Untracked buckets are null in every array, exactly like the distance trace. The set's `distance_m` stays the single distance the detector and scoring use; position and rotation add context and are never scored.
- A bucket is the mean of that bucket's tracked samples, like the distance. A fast tilt during a bucket is smoothed. The spike logs every frame, so we can see whether 10 Hz hides the moment of loss, before deciding to record faster (open question 8).
- In the phase 3 build the native module stamps each sample with the frame time and sends x, y, z directly instead of leaving JavaScript to derive z. Before that, JavaScript can derive z from distance and the offsets (z² = distance² − x² − y²).

### Storage, size, and retention

- **A new table, `set_pose_traces`** (not extra columns on `set_traces`), with one row per set, `set_id` as the primary key referencing `sets` with `on delete cascade`, and six `real[]` arrays. A check requires equal array lengths, and the upload path requires the same length as the set's trace. Separate table, because its access rule is stricter than the trace's (below).
- **Size.** About 24 bytes per point before Postgres compresses large arrays (six 4-byte numbers). The staging sets average 202 points, so a typical set is about 4.8 KB, and the 3,001-point cap is about 72 KB. The distance trace is about 8 bytes per point today. Sent as JSON, each number is a few characters, so a typical upload grows by roughly 8 KB. The exact upload size and the request-size limit of the `submit-set` Edge Function are **unverified** and should be checked before building.
- **Retention.** Same life as the set. Deleting a set (`delete_set`) deletes its pose trace through the cascade, and deleting an account does the same through the profile. Challenge sets cannot be deleted by their owner (existing rule), so their pose traces stay with the set. No separate expiry unless Sunny wants one (open question 8).
- **Backfill.** None. Old sets have no pose trace, and the replay handles that (below).

### Privacy and access

- **Numbers only.** Position and angles of one point on the head. No camera images, no video, no face mesh vertices, no expressions or blend shapes. This matches the camera permission text ("no images are stored or uploaded"), though that text should add a line about head movement (open question 11).
- **Own sets only.** Row-level security allows `select` only where the set belongs to the signed-in user. This is stricter than the distance trace, whose read policy lets challenge participants see each other's traces. Anyone else's pose trace is never readable, including opponents', and there is no insert policy: rows are written only inside `submit_set`.
- **The RFC does not change who can see a set's score or distance trace.**

### Upload

Through the existing set upload, with no new endpoint. `submit_set` (solo, and through the `submit-set` Edge Function for challenge sets) reads an optional `poseTrace` object next to `trace`, and inserts one `set_pose_traces` row when it is present and the right length. Older apps omit it, and sets without it stay valid. `submit_set` has been redefined in several migrations, so the change is made on top of its latest definition.

### Using it: testing the chin-tuck theory

The theory: when someone tucks their chin near the bottom of a rep, the face turns away from the camera, so ARKit loses it, and what looks like a distance limit may partly be a head angle. The traces today have no angle, so it cannot be tested.

With the pose log (and the spike's per-frame version), compare each loss against tracked frames at the same distance:

- pitch, yaw, roll, and offset in the last few tracked samples before each loss, against tracked samples of the same distance and phase (descent, bottom, ascent) that did not lose the face;
- whether loss distance changes with head angle (does the face drop at 7 in when the head is level but earlier when tucked?);
- the close-and-still versus close-and-moving comparison already in the spike.

If angle explains the loss, guidance such as "keep your head level" or a different signal might help. If it does not, the 7 in limit is a range limit and the TrueDepth question stands. Either answer is useful. No threshold is assumed here; the analysis reports the difference and Sunny decides what it means.

## Set replay

A new Replay component plays a finished set back so the person sees their own push-up path, at the pace they did it. It reads recorded data and decides nothing.

### The experience, step by step

1. **Set details** gets a **Replay** card after Depth: a small picture of the whole set's head path, one line of text ("Watch this set again at the pace you did it."), and a **Play replay** button.
2. **Replay screen.** A **Side / Top / 3D** segmented control (native control) switches how the path is drawn. The path card shows the head as a white dot. Behind it, a fading trail shows the last few seconds, and a dot marks the bottom of each rep so far, colored by grade (Full green, Good white, too shallow gray), as on the live chart. The Top, Good, Full, and Limit lines come from the same scale scoring uses.
3. **It plays in real time.** Pressing play starts a clock at 1×, the recorded pace, shown as **Real time**. Between the 10 Hz points the dot moves in a straight line, so motion looks continuous. A 0.7-second fast rep takes 0.7 seconds to replay. Pause stops the clock. Dragging the scrubber jumps anywhere, and playback continues from there if it was playing. Skip back and forward 5 seconds. A speed menu offers 0.25×, 0.5×, and 1×. The set never autoplays.
4. **The scrubber shows the set.** A colored tick for each rep's bottom (green, white, gray). Tapping a tick jumps to just before that rep. Times show elapsed and remaining.
5. **Live readout under the path.** The current rep number and grade chip, and **Distance**, **Depth**, and **Head tilt** for the current moment. All of them are taken from the database's numbers for that moment; the phone does not grade.
6. **Gaps.** When the face was not seen, the trail is dashed, the dot is a hollow dashed ring, and the card says **Face not seen**. Reps the detector counted through a gap (phase 1) show this honestly: the head passes through the gap, and the grade is the database's.
7. **At the end** the replay stops on the last frame, and the play button becomes replay-from-start.
8. **Back** returns to Set details. Nothing is saved or changed by watching.

**Older sets** (no pose trace) still replay in the **Side** view from the distance alone: the head moves up and down, with no lean and no tilt. Top, 3D, and Head tilt are hidden for them.

**Accessibility.** The play button, skip buttons, and speed menu have VoiceOver labels. The scrubber is adjustable, and speaks "0:36 of 0:41, rep 8 of 11, Full." A text summary of the set is on the screen above, so the replay is never the only way to get the information. With Reduce Motion on, the trail does not fade or glow, and nothing animates until the person presses play (the replay is always user-started).

### Mockup

![MOCKUP: Set details with a new Replay card; Replay playing in the Side view; Replay paused in the 3D view](assets/0002-replay-overview.png)

*MOCKUP, following the Rep Royale style guide (Direction A, Monochrome Precision: black background, `#111113` cards, signal green for Full, white for Good, graphite for too shallow, system font standing in as Inter). The data is illustrative, shaped like Sunny's 11-rep set, and is not real results. The grades, depth percentages, and head tilt shown are made up, and the Full / Good lines use the anchor scale from proposal section 5 with thresholds still to be chosen.* Individual frames: [Set details](assets/0002-01-set-details.png), [Replay, Side, playing](assets/0002-02-replay-side.png), [Replay, 3D, paused](assets/0002-03-replay-3d.png).

### Where the logic lives

The device sends signals. The database decides. The front end renders.

- **Phone, during the set:** records and uploads the trace and the pose trace. It does not compute grades for the replay.
- **Database:** a read-only RPC, `get_set_replay(set_id)` (security invoker, so the pose trace's own-sets-only rule applies), returns everything the screen draws, in columns so it stays small:
  - the scale: the set's calibrated top, the anchor bottom, and the Good, Full, and count lines, from `detector_configs` and `calibrated_top_m`;
  - per point: time, x, y, z, pitch, yaw, roll, tracked or not, the rep it belongs to and the phase (descent, bottom, ascent, top), and the depth ratio from the same `depth_ratio()` function scoring uses;
  - per rep: start, bottom, and end times, quality, depth ratio, whether depth was inferred, and whether the rep was ruled implausible, all from `rep_metrics`.
- **Front end:** draws the points, interpolates between them for smooth playback, runs the clock, and shows the numbers it was given. It never recomputes a grade or a depth. If scoring changes later, replays of past sets show whatever the database now says for them.

### What draws it

- **Side and Top** are 2D and use `react-native-svg`, which the app already has. No new dependency.
- **3D** is the one view that adds native code. Recommended: an Apple-native SceneKit view in `modules/pushup-sensors`, next to the existing face mesh view, which already uses SceneKit. Orbit and zoom come built in (`allowsCameraControl`), and the path and phone plate are simple geometry, so it is less code than writing touch handling for a hand-made 3D projection. It needs a new build, which fits the phase 3 build. Fallback if Sunny prefers no native code: a fixed isometric 3D drawn in SVG, as in the mockup, without orbit (open question 10).
- The playback clock and the interpolation are JavaScript, so the Side and Top views and the Replay card could also ship over the air once the data exists.

## Rollout and migration

- **Phase 1 is OTA-safe.** The detector, trace, chart, and payload changes are JavaScript only. The native fingerprint does not change, so production (`runtimeVersion` policy `appVersion`) and dev builds can receive it as an update.
- The migration lands on staging when the work merges to `dev`, and on production when the release merges to `main`. Ship the migration in the same release as, or before, the app update. `submit_set` reads reps by named fields and ignores unknown keys, so an app that sends `depthInferred` before the column exists does not fail; the flag would just be lost.
- Older app versions keep detector version 2 and send neither field, and their reps score exactly as today.
- **The anchor scale (phase 1)** is a new `detector_configs` row used by new sets. Old sets keep the row they were scored under, and the app version that sends a detector version picks the row, so nothing is re-graded.
- **Pose log and replay (phase 3, or phase 1 for the data under the shortcut):** the migration adds the table and extends `submit_set` and adds `get_set_replay`. It must be live before an app sends `poseTrace`, or the field is ignored. Older app versions never send it.
- **Phase 2 (the TrueDepth spike)** is one development build from a throwaway branch. It is never merged and never reaches TestFlight.
- **Phase 3 (pose log, replay with the 3D view, the sample-rate fix, and the TrueDepth hybrid if the spike passes) needs a new build** and a version bump, which the auto-bump from #88 opens. No build starts until Sunny agrees, after the spike results.
- Devices without TrueDepth (iPhone SE) and older app versions keep phase 1 behavior.

## Alternatives

- **Lower `minCountRatio`.** It would count Jesse's reps, but also every real shallow rep for everyone, and it runs into the 20% top zone. Rejected.
- **Predict through the gap (Kalman or extrapolation) and count when the prediction crosses the line.** More complex, and a 500 ms prediction during a direction change is guesswork. The gap rule above uses only what we saw before and after.
- **Lean on the proximity sensor.** It fired on one rep across these sets, and it turns the screen off while near.
- **Native sample-rate fix first.** It may help, but it needs a build, and nothing yet shows the rate is the cause. Measure first (phase 1), then decide. It now rides with the phase 3 build.
- **A different tracker (Vision on a raw camera feed).** This is option D above: a rewrite that drops ARKit. Kept only as a fallback if ARKit's depth rate is too slow.
- **Raw nearest-object depth (option B) on its own.** Simple, but likely to follow hands, arms, or hair. The spike measures it alongside C.
- **react-native-vision-camera V5 depth output.** It runs its own camera session, so it cannot share ARKit's, and it adds dependencies. Our own module is less code.
- **Record a video of the set instead of numbers.** It would show the real push-up, but it stores camera images, which the app promises not to, and it is far larger. Rejected.
- **Put pose columns on `set_traces`.** Simpler, but the trace's read policy lets challenge opponents read it, so the head path would be visible to them. A separate table keeps it private.
- **Compute the replay on the phone from the stored trace and its own thresholds.** It would drift from the database's grades whenever scoring changes. The RPC keeps one source of truth.
- **A hand-built 3D projection in JavaScript.** More touch-handling code than SceneKit's built-in orbit, and not Apple-native.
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
5. **May we run the TrueDepth spike on one development build, and who runs it?** It is a throwaway branch that logs depth, face distance, and the full head pose every frame to a file on the phone, and is never merged. It uses one of the 15 builds this month.
   - Options: yes now, alongside phase 1; after phase 1 ships; no. Testers: Sunny and Jesse; or Sunny, Jesse, and one tester with a different iPhone
   - Recommended: yes, now, with Sunny, Jesse, and one more tester on a different iPhone model (models noted in the test notes, not recorded by the app). It does not block phase 1, and it answers both the depth question and the chin-tuck question.
6. **If the spike passes, which approach should phase 3 build for the distance signal?**
   - Options: C, hybrid (face mesh calibrates, depth follows the face region); B, nearest object in raw depth; D, AVFoundation depth with a Vision face box (drops ARKit)
   - Recommended: C. It keeps ARKit, the mesh view, and today's units, and it locks onto the face instead of whatever is nearest. D only if the depth rate is the problem.
7. **Scoring is based on the face anchor distance (confirmed). What anchor bottom and thresholds should the scale use?** Today's scale runs from the top to a 0.08 m (3.1 in) floor the phone never reaches. Moving the bottom to about 7 in (17.8 cm) alone would grade 92% of staging reps Full, so the thresholds need to move with it.
   - Options: re-base now with phase 1, bottom about 7 in (17.8 cm), with thresholds re-chosen from the staging data; wait for the spike, then set bottom and thresholds once for the signal that ships; keep 0.08 m
   - Recommended: wait for the spike, then set the bottom and thresholds together as one new `detector_configs` row so past sets keep their grades. If waiting feels too long, doing it now with phase 1 is safe for the same reason, as long as the thresholds are re-chosen with the bottom.
8. **When should head pose start being recorded, and how long is it kept?** Position and angles reach JavaScript today and are only thrown away. Recording is a migration plus JavaScript, so it can ship over the air before the build. Stored at 10 Hz (same buckets as the distance trace), about 5 KB for a typical set.
   - Options: start with phase 1, over the air; start with the phase 3 build; record faster than 10 Hz. Retention: for the life of the set; or expire after a set number of days
   - Recommended: start with phase 1 so sets recorded from then on already have a replay when the build arrives, and the chin-tuck question gets production data. Keep it for the life of the set, deleted with it. Decide on a faster rate after the spike's per-frame data shows whether 10 Hz hides the moment of loss.
9. **Who can see a set's head path and replay?** Position and angles are more personal than a distance trace.
   - Options: only the person who did the set; also friends; also challenge opponents
   - Recommended: only the person who did the set, enforced by row-level security. Widen later only if wanted.
10. **How should the Replay draw the 3D view?**
   - Options: Side and Top in SVG now, plus an Apple-native SceneKit 3D view with orbit in the phase 3 build; Side and Top only; all three in SVG (fixed isometric, no orbit, no native code)
   - Recommended: Side and Top in SVG, plus the SceneKit 3D view with the build. SceneKit gives orbit and zoom for free, and the app's face mesh already uses it. Side is the default view, because a push-up is mostly up and down.
11. **Do the camera permission text and the privacy policy need a line about head movement?** The text now says the app measures how far your face is from the phone and that no images are stored or uploaded.
   - Options: keep the text; add one plain sentence that head position and angle numbers are saved with your set
   - Recommended: add one plain sentence, since we would now save more than distance, and check the privacy policy and the App Store privacy answers for consistency. Still no images or face shape.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-28 | Write the RFC from issue #82 (Jesse's report). Status: Draft. | Saturday RFC review |
| 2026-11-28 | Add tracking-range evidence from staging traces and a TrueDepth plan (options, face-mesh calibration, spike, phases), at Sunny's request. A new build is acceptable for this. | Sunny |
| 2026-11-28 | Add a production case study of Sunny's 11-rep experiment (slow nose-touch reps, then fast reps). Read-only; nothing copied off production. | Sunny |
| 2026-11-28 | Expand scope, at Sunny's request: log the anchor's 3D position and rotation with the trace, and add a real-time Replay component (play, pause, scrub) with a MOCKUP. The anchor-based scoring scale stays the core. A build is OK for this. Phases: scoring and gap bridging over the air first, a spike, then one build with the pose log and replay. | Sunny |
| 2026-11-28 | Scoring is based on the face anchor distance, not skin distance or the 0.08 m floor. Frame the scale from calibrated top to a reachable anchor bottom near ~7 in. Bottom and thresholds still to be chosen (question 7). | Sunny |
| 2026-11-28 | Note that trace distances are to the face anchor, not the skin, after Sunny saw the mesh track close during calibration. Add a close-and-still vs close-and-moving comparison to the spike. | Sunny |
| 2026-11-28 | Add a production case study of Brett's 25-rep set (live chart looked like straight down-slopes). Read-only; the photo was not opened here. | Sunny |
