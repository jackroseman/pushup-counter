# RFC 0002, Appendix A: trace evidence

Part of [RFC 0002](0002-fast-pace-face-tracking.md). Read-only analyses of stored face-distance traces (staging, 47 sets with traces, `data_version` 2, six testers; and one production set by Sunny). Distances are to ARKit's face anchor, in inches with centimeters in parentheses. Testers are masked T1–T6.

## Where face tracking holds and drops

A second read-only pass over the same 47 staging sets measured the face distance at the edges of every tracking gap. Every distance in these traces, and in the case study below, is what ARKit reports today: from the camera to the face anchor, whose origin Apple places "centered behind the face" ([ARFaceAnchor](https://developer.apple.com/documentation/arkit/arfaceanchor)). The skin, including the nose, forehead, and the face mesh drawn on the screen, is closer to the lens than these numbers. During calibration, Sunny could see the mesh still tracking quite close to the phone, which matches that: the mesh sits on the skin, while the stored distances are to a point behind the face. A loss is a gap of more than 150 ms between tracked trace buckets. That gives 808 losses (the earlier count of 811 used a slightly different gap rule). Testers are masked as T1–T6. T5 is the reporter of #82.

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

## Case study: Sunny's 11-rep experiment (production, 2026-11-28)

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

- **Even with the nose on the phone, the recorded distance still stops at about 7 in (17–18 cm).** Reps 1–5 are the first traces we can attach to a known true bottom (skin on the lens). The last tracked *anchor* distances, 6.8–7.5 in (17.2–19.1 cm), match the floor in the 47 staging sets. That 7 in figure is not the distance to the skin. The face mesh, which sits on the skin, was still tracking quite close to the phone during calibration, so the mesh can remain visible after the anchor number has gotten small. The last several inches of a full-depth rep may therefore be a lag in the reported anchor, a loss caused by motion or head tilt, or a real sensing limit. The traces alone cannot tell those apart.
- **The proximity sensor did not help, even on a nose touch.** It did not fire on any of the five slow reps. That matches the staging finding (it fired on one counted rep across 47 sets). The earpiece sensor may not be covered when the nose hits the screen, or monitoring may not have been on (`proximity_available` is unset). Either way, we cannot count on it to mark Full or to fill in a lost bottom.
- **On a slow descent, the face is found again while still low.** Reacquire on reps 1–5 is 8.5–10.9 in (21.6–27.6 cm), not back at the top. The long 1.7–2.5 s gaps are the hold at the bottom, plus the start of a slow ascent. Once the face is back, the rest of the way up is tracked.
- **On a fast descent, the face is only found again at the top.** Reacquire on reps 6–11 is 17.4–19.5 in (44.2–49.5 cm), at or above the 18.5 in (46.9 cm) top, after a 500–700 ms gap. That is the usual skip on the way up.
- **The fast reps all counted because the face was lost late, not early.** Last tracked distances, 6.9–9.1 in (17.5–23.1 cm), are well past the 13.9 in (35.2 cm) count line, so the detector already had a deep enough sample. This is the common pattern from the staging sets, not Jesse's early-loss misses (those drop at 10 in / 25 cm or farther, before the count line). Sunny's fast pace here (about 0.63–0.70 s per rep, except the first at 0.95 s) is as fast as, or faster than, Jesse's, and still counted. Pace alone is not the problem; *where* tracking drops is.
- **Full vs Good lines up with how close tracking got, not with whether the nose touched.** The five slow reps graded Full because their last tracked samples, and their recorded bottoms, sat at or past the 7.7 in (19.7 cm) Full line. The six fast reps graded Good (61–66%) because their recorded bottoms were 8.3–9.1 in (21.1–23.1 cm), just short of Full. Some 10 Hz buckets on the fast reps were actually closer than that (rep 7's last bucket is 6.9 in / 17.5 cm, which would be Full), but the detector's smoothed bottom stayed shallower. Whether those fast reps also went all the way to the phone is unknown; the true bottom is not in the trace. This is the "Full is hard to get" effect on today's scale: at this top height, a Full grade needs the face to stay tracked to within about 1 in (2–3 cm) of the tracking floor, and a fast ascent can lose the face before that sample is settled. On the proposed scale (7.0 in bottom, Full 0.90, Good 0.70; see the main RFC, section 5) the five slow reps stay Full (ratios 0.95–1.01) and the six fast reps stay Good (0.82–0.89), the same mix as today, on an honest scale.

Limits: one person, one phone, one set; 10 Hz bucket means, with some gap buckets omitted (the usual trace shape); nose-on-phone is Sunny's report, not a measured distance; `proximity_available` is unset.

## Anchor scale across testers

Staging reps with a recorded bottom, on the proposed scale in the main RFC (section 5): shared anchor bottom 7.0 in (17.8 cm), Full 0.90, Good 0.70, count 0.40, top zone 0.25. Using today's Full 0.70 / Good 0.45 on this bottom would grade 92% of these 845 reps Full, which is why the thresholds were raised.

| Tester | Sets | Reps | Calibrated top (median; range) | Closest rep bottom | Median top-to-bottom range | Today Full / Good / Shallow | Proposed Full / Good / Shallow |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | 9 | 150 | 16.3 in (41.4 cm); 12.4–19.8 in | 6.9 in (17.5 cm) | 9.3 in (23.6 cm) | 22 / 111 / 17 | 34 / 101 / 15 |
| T2 | 3 | 10 | 17.9 in (45.5 cm); 17.5–20.6 in | 7.1 in (18.0 cm) | 10.9 in (27.7 cm) | 7 / 3 / 0 | 8 / 2 / 0 |
| T3 | 10 | 202 | 22.0 in (55.9 cm); 19.7–23.3 in | 6.8 in (17.3 cm) | 15.0 in (38.1 cm) | 97 / 97 / 8 | 75 / 98 / 29 |
| T4 | 6 | 101 | 21.7 in (55.1 cm); 21.4–23.4 in | 6.9 in (17.5 cm) | 14.7 in (37.3 cm) | 87 / 14 / 0 | 67 / 33 / 1 |
| T5 (#82) | 3 | 32 | 22.4 in (56.9 cm); 22.0–22.7 in | 8.4 in (21.3 cm) | 15.4 in (39.1 cm) | 2 / 25 / 5 | 1 / 13 / 18 |
| T6 | 16 | 350 | 19.5 in (49.5 cm); 11.4–20.4 in | 7.0 in (17.8 cm) | 12.5 in (31.8 cm) | 145 / 203 / 2 | 221 / 128 / 1 |
| All | 47 | 845 | 11.4–23.4 in (29.0–59.4 cm) | 6.8 in (17.3 cm) | — | 360 / 453 / 32 (43 / 54 / 4%) | 406 / 375 / 64 (48 / 44 / 8%) |

T1 (short top) gets more Full than today; T4 (long top) gets fewer automatic Fulls. T5 (Jesse) has many more Shallow grades because his recorded bottoms are early losses, not deep bottoms; gap-bridged missed reps can still count as Good. Ratio percentiles on the proposed scale: 10th 0.74, 25th 0.85, median 0.90, 75th 0.93, 90th 0.95. Six reps sit just over 1.0 (at most 1.01) and count as Full. None of the 845 already-counted reps fall below the 0.40 count line.

## Case study: Brett's 25-rep set (production, 2026-11-28)

Sunny sent a photo of his brother Brett doing push-ups, taken around 10:25–10:30 AM Eastern (America/New_York) on 28 November 2026. The live depth chart in the photo was described as mostly downsloping straight lines instead of a sine wave, and as only seeming to catch the top position, with the count at 11. This is a read-only look at Brett's production sets from that window. Nothing was copied off production. (The photo file itself is private to the owner and was not opened here; the description above is from Sunny.)

Brett (username `brett`) recorded two sets on app **1.3.0**, a few minutes after Sunny's 11-rep experiment. The first, at 10:26:41 AM Eastern (set `862dc49e`), lasted about 9 seconds, counted 5 reps (4 Full, 1 Good), and looks like a short first try. The second, at 10:28:11–10:28:45 AM Eastern (set `e1cbb1aa`), lasted 33.5 seconds and counted **25 reps**, all plausible, with no proximity touches. Rep 11 completed at 15.4 s, which matches a photo taken when the screen showed 11.

Calibrated top: 21.0 in (53.3 cm). With today's 0.08 m (3.1 in) floor, Full sits at 8.5 in (21.6 cm), Good at 13.3 in (33.7 cm), and the count line at 15.6 in (39.7 cm). Closest tracked bucket: 7.0 in (17.8 cm), the same ~7 in floor as everyone else. Grades today: 15 Full, 10 Good, 0 Shallow. On the proposed scale (7.0 in bottom, Full 0.90, Good 0.70) the 25-rep set is still 15 Full / 10 Good, because at his 21.0 in top the Full line sits at 8.4 in (21.3 cm), almost the same as today's 8.5 in (21.6 cm). The short 5-rep set becomes 3 Full / 1 Good / 1 Shallow (rep 4, recorded bottom 13.1 in). Face lost at the bottom on 20 of 25 reps (1–19 and 25). The face was unseen for 11.9 s of the 33.5 s set (35% of the time), almost all of that on the way up.

**Reps 1–19 and 25** (the pattern in the photo). Last tracked distance before each loss is 7.0–8.8 in (17.8–22.4 cm), at or near the tracking floor and the Full line. These are late losses, like Sunny's fast reps, not Jesse's early ones. The gap is typically 600–800 ms (a few are 300 ms). The face almost always comes back at the top: 22.7–24.5 in (57.7–62.2 cm), at or above the 21.0 in (53.3 cm) top. A few returns are mid-ascent (reps 5, 13, 14, 17, and 25 at 10.6–14.8 in / 26.9–37.6 cm). Rep cycle is about 0.8–1.1 s (descents 0.43–0.70 s). Every one of these reps still counted, because the last tracked sample was already past the 15.6 in (39.7 cm) count line.

**Reps 20–24 are different.** In the same set, the last five but one kept the face through the bottom and the way up: no gap, `face_lost_at_bottom` is false, and they graded Full except rep 24 (Good, 65%). So Brett can be tracked through a whole rep. Whatever caused the losses on 1–19 eased for a few reps (head angle, phone placement, or pace) and then returned on rep 25.

### Why the live chart looked like straight down-slopes

This is not the chart connecting points across a gap. `linePath` in `src/components/charts.tsx` already **breaks** the line when a sample is `null`. The live buffer stores `null` when the face is not tracked (`useSession.ts`). The native module sends only the first "lost" sample of a gap, then nothing until the face is back, so the next point after the break is the reacquire, usually at the top.

What the 12-second live window therefore shows, during reps 1–19, is only the descent: a line from the top (about 21 in) down to the last tracked point (about 7–9 in), ending in or just above the Full band, then a blank gap, then the next stroke starting at the top again. The ascent is almost never drawn, because it was not seen. A fast descent of 0.5–0.7 s, with a 3-sample median, looks like a fairly straight down-slope rather than a sine wave. The green "head" dot stays on the last tracked point (down in the Full band) until tracking returns, then a new point appears at the top. That is the "skip" Jesse noticed, and it is why a photo taken around rep 11 would show downslopes and tops, not full waves.

This RFC does not change how those gaps are drawn.

| Reps | Last tracked before loss (range) | Typical gap | Reacquire | Notes |
| --- | --- | --- | --- | --- |
| 1–19 | 7.0–8.8 in (17.8–22.4 cm) | 600–800 ms | usually 22.7–24.5 in (57.7–62.2 cm), at the top | Pattern in the photo |
| 20–24 | — (no loss) | — | — | Face held through the bottom |
| 25 | 7.7 in (19.6 cm) | 300 ms | 10.6 in (26.9 cm) | Loss returns |

Limits: app 1.3.0, not 1.3.1; one person, one phone, two sets; 10 Hz bucket means; `proximity_available` is unset; the photo was not opened here; phone placement and head angle are not in the stored data.

## Rep speed and where the face is found again

Read-only pass over the same 47 staging sets (845 reps), testing Sunny's observation that slow reps stay tracked on the way up. Summary and implications are in the [main RFC](0002-fast-pace-face-tracking.md#rep-speed-and-where-the-face-is-found-again).

**Method.**

- A rep's window runs from its start to its completion time.
- A **bottom gap** is the longest run of untracked 100 ms buckets inside that window whose last reading before it is under 12 in (30.5 cm). 729 of 845 reps (86.3%) have one, and this agrees with the app's own `faceLostAtBottom` flag on 821 of 845 reps.
- **Rep speed** is the peak downward speed over any 200 ms of tracked readings before the closest point. 782 reps have enough tracked readings to measure it.
- **Found again while still rising** means the first readings after the gap were still moving away from the phone faster than 5 in/s. Of the gap reps, 42% were found again while rising, 31% at the top (within ±5 in/s), and 27% only once the next rep had started down.
- Spearman correlation is used throughout. "Within each person" ranks each tester's reps separately before pooling.

**Per tester** (reps with a bottom gap and a measurable speed):

| Tester | Reps | Lost the face at the bottom | Median height found again | Speed vs height found again | Slow → fast third, median height found again |
| --- | --- | --- | --- | --- | --- |
| T1 | 150 | 86% | 15.0 in (38.1 cm) | ρ = 0.62 (n = 91) | 12.6 → 14.5 → 21.4 in |
| T2 | 10 | 100% | 9.2 in (23.4 cm) | too few reps | — |
| T3 | 202 | 65% | 23.5 in (59.7 cm) | ρ = 0.07, no relation (n = 129) | 23.5 → 23.5 → 23.4 in |
| T4 | 101 | 90% | 21.2 in (53.8 cm) | ρ = 0.34 (n = 91) | 20.1 → 21.3 → 21.2 in |
| T5 (#82) | 32 | 66% | 24.5 in (62.2 cm) | too few reps (n = 16) | — |
| T6 | 350 | 99% | 17.2 in (43.7 cm) | ρ = 0.50 (n = 346) | 14.1 → 17.5 → 18.2 in |

Speed thirds here are each tester's own. T3 mostly gets the face back at the top whatever the speed; T2's reps are the slowest in the data and get it back lowest, but there are only 10.

**Gap length by speed third:** median 400, 500, and 500 ms (means 547, 534, and 502 ms; middle half 400–600 ms in each). The gap length doesn't track speed (ρ = 0.01, p = 0.75).

![Gap length by speed third](assets/0002/4_gap_duration_by_speed.png)

**Caveats.**

- The traces are 100 ms bucket means, so heights and gap lengths are rounded to that resolution.
- Nothing is recorded during a gap. How close the face got, and how fast it moved on the way up, are unknown, and downward speed stands in for upward speed.
- Six reps were found again above 30 in (76 cm), up to 64 in. These are bad readings; they are kept in the statistics (the correlation is the same without them) and left off the scatter chart.
- Whether the late recovery comes from motion blur or from a fixed recovery time in ARKit is unverified; the data fits both.
- Six testers on unknown phones; staging is a copy of production up to 2026-11-27.
