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

The first phase is JavaScript plus a migration, so it can ship over the air. A native change to the ARKit sample rate is a possible second phase. It would need a new build, and only if the measurements from phase 1 show it is needed.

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

## Goals and non-goals

**Goals**

- A rep where the face was clearly descending, tracking dropped, and the face came back at the top counts, at any pace the detector already allows.
- No new reps from losing the face at the top, from covering the camera, or from long pauses.
- The database knows which reps were counted through a gap and decides how they score in challenges. The phone does not decide scoring.
- Traces record gaps fully and the real sample rate, so we can check fast sets from data instead of guessing.
- The live chart shows a short gap as part of the rep, not a broken line.

**Non-goals**

- Replacing ARKit face tracking or adding a second camera pipeline.
- Changing the depth thresholds (`minCountRatio`, `topZoneRatio`, `fullRatio`, `goodRatio`) or the minimum rep interval. In these traces the tops between reps always come back into the top zone, and the 400 ms debounce never blocks a real rep at these paces.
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

### 4. Sample rate (phase 2, only if the data needs it)

If `faceSampleHz` in phase 1 shows rates well below 30 Hz, or shows that fast sets still miss reps, the native module changes:

- Throttle on frame count, or with a small tolerance on `frame.timestamp`, so a 60 fps feed reliably gives the requested rate. Then consider asking for every frame (60 Hz).
- Stamp each sample with the ARKit frame time converted to wall-clock, not the time the event was sent, so timing is not affected by bridge delays.

This changes the native fingerprint and needs a new build. It is not part of phase 1, and no build starts without Sunny's OK (open question 4).

### Where the logic lives

Rep counting has to happen live on the phone, so the detector stays in `src/core`. The database stays the judge of anything shared: it stores the raw facts (`depth_inferred`, `face_sample_hz`, the trace) and decides quality and plausibility in `rep_metrics`, as it already does for tracked depth.

## Data model and RPC/view changes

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

## How to validate against fast-set traces

1. **Replay tool.** Add a small script under `tools/` that reads `set_traces` and `reps` from **staging** (read-only, anonymous key plus a signed-in test user, or a read-only role) and replays each trace through the old and new detector. It reports, per set: reps counted then, reps counted now, inferred reps, and dips with a gap and no rep. Replaying 10 Hz bucket means is an approximation of the live 30 Hz stream, so it is a screen, not proof.
2. **Fixtures.** Check in anonymized copies of a few traces (no user or set ids): Jesse's three sets, plus one clean fast set each from Sunny and Aaron as "must not change" controls. Jest replays them.
3. **Acceptance on the replay:**
   - Jesse's three early-loss dips at 13.6 s (`72e6ab3d`), 3.9 s (`6cdd7f95`), and 12.0 s (`667c9bea`) count.
   - Aaron's and Lizzy's sets count exactly what they counted before. Across all 47 sets, every new rep sits on a dip with a tracking gap.
   - No new rep where the face was lost at the top or at the end of a set.
4. **On a phone.** After phase 1 is on a dev build or TestFlight, Jesse (and Sunny) each do a fast set and count it by hand or from a video. Compare that with the app's count and with the stored `face_sample_hz` and inferred-rep count on staging or production (read-only).

## Testing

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

## Rollout and migration

- **Phase 1 is OTA-safe.** The detector, trace, chart, and payload changes are JavaScript only. The native fingerprint does not change, so production (`runtimeVersion` policy `appVersion`) and dev builds can receive it as an update.
- The migration lands on staging when the work merges to `dev`, and on production when the release merges to `main`. Ship the migration in the same release as, or before, the app update. `submit_set` reads reps by named fields and ignores unknown keys, so an app that sends `depthInferred` before the column exists does not fail; the flag would just be lost.
- Older app versions keep detector version 2 and send neither field, and their reps score exactly as today.
- **Phase 2 (native sample rate) needs a new build** and a version bump. Do not start one until Sunny agrees, after looking at the phase 1 `face_sample_hz` data.

## Alternatives

- **Lower `minCountRatio`.** It would count Jesse's reps, but also every real shallow rep for everyone, and it runs into the 20% top zone. Rejected.
- **Predict through the gap (Kalman or extrapolation) and count when the prediction crosses the line.** More complex, and a 500 ms prediction during a direction change is guesswork. The gap rule above uses only what we saw before and after.
- **Lean on the proximity sensor.** It fired on one rep across these sets, and it turns the screen off while near.
- **Native sample-rate fix first.** It may help, but it needs a build, and nothing yet shows the rate is the cause. Measure first (phase 1), then decide.
- **A different tracker (Vision landmarks on a raw camera feed).** A native rewrite with its own range limits. Out of proportion to the problem.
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
4. **If phase 1 data shows a low sample rate, may we do the native fix (phase 2) with a new build?**
   - Options: yes, if the data shows it; not now
   - Recommended: decide after phase 1, with the `face_sample_hz` numbers in hand (this RFC does not start a build)

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-28 | Write the RFC from issue #82 (Jesse's report). Status: Draft. | Saturday RFC review |
