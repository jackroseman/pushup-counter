---
rfc: 21
title: "Count push-ups from upper-body pose, with a sound for each rep"
status: Implemented
author: "Grok Bot"
created: 2026-12-24
updated: 2026-12-24
issues: [208]
owner: "Jack Roseman"
---

# RFC 0021: Count push-ups from upper-body pose, with a sound for each rep

## In plain words

Today the phone lies on the floor under your chest and counts a push-up by watching your face. That fails at the bottom of a rep, because your head slides forward as you go down, and because people do not keep looking straight at the phone. This RFC puts the phone a few feet in front of you. It watches your head, shoulders, elbows, and wrists, and counts the rep from that motion.

The spoken count goes away. Each counted rep plays a short sound, so you can hear the set without looking at the screen. Photos and video stay on the phone. The server still decides which reps count, from the same numbers the phone used.

## Summary

[#208](https://github.com/jackroseman/pushup-counter/issues/208) reports that push-ups are missed when Face ID loses the face at the bottom. Jack decided on 2026-12-24 to replace Face ID counting outright with Apple Vision upper-body pose, to delete the Face ID path, to remove the spoken counter, and to play an audible sound for each counted rep.

The phone runs `AVCaptureSession` and `VNDetectHumanBodyPoseRequest`, keeps only head, shoulders, elbows, and wrists, and counts from the shoulder-to-wrist drop, with elbow angle as a check when the camera is at an angle, and with a head-bob check so nodding does not count. The same rule runs on the server. Shared fixtures in CI keep the two copies honest. The phone uploads normalized pose and rep numbers, never video.

This needs a new native build. It interacts with the App Store launch ([#104](https://github.com/jackroseman/pushup-counter/issues/104), [RFC 0005](0005-app-store-launch.md)) and with the minimum-version gate ([RFC 0012](0012-update-prompt.md)).

## Problem and evidence

[#208](https://github.com/jackroseman/pushup-counter/issues/208): "Multiple users report that push-ups are not being counted reliably." The issue names three causes. They match the live code on `dev` at `d2479bd`.

1. **The head moves forward on the way down.** A push-up pivots around the feet. The body is the radius. At the top the eyes sit over the phone at one forward position. At the bottom the head has moved farther forward, so a phone centered under the eyes at the top can sit behind the face at the bottom, where the front camera's view is narrowest.
2. **People do not look straight down.** `CalibrationGuide` in `src/core/guidance.ts` asks the person to look at the phone (`look-down`, `face-phone`). ARKit `ARFaceAnchor` tracking drops when the head turns or tilts. That is a normal way to do a push-up, and it is a tracking failure for this setup.
3. **Distance is Euclidean, not vertical.** `FaceMetrics.compute` in `modules/pushup-sensors/ios/FaceSession.swift` sets `distance = simd_distance(face, camera)`. `FaceDistanceTracker` in `PushupSensorsModule.swift` uses the same 3D distance. When the face slides sideways or forward, that distance stays large even if the chest has gone down. The detector then sees a shallow or broken rep.

RFC 0002 already recorded that losing the face near the bottom is common, and it kept Face ID. This issue is the remaining setup problem: the phone is in the wrong place for the motion.

Today's set flow, read from `src/session/useSession.ts` and `src/screens/SessionScreen.tsx`:

- The phone must lie flat, screen up (`src/core/tilt.ts`, `LevelView`). Picking it up ends the set.
- Calibration asks the person to put their face over the phone (`FaceCentering`).
- Counting uses face distance at about 30 Hz. The live chart is labeled "Live depth", with "Face centered" or "Can't see your face".
- Each counted rep is spoken (`expo-speech` in `useSession.ts`, `repCallout.ts`). Settings has **Count out loud**. The session speaker button mutes that voice.
- Start is hidden on iPhones without a Face ID camera (`TodayScreen`, `faceTrackingSupported()`).
- The camera purpose string and the privacy page describe TrueDepth face distance. Photos and video are not uploaded.

## Goals and non-goals

**Goals**

- Count push-ups from upper-body pose with the phone propped about 3 to 4 feet away, facing the person or at about 45°.
- Track only head, shoulders, elbows, and wrists, so a small room does not need a head-to-toe view.
- Delete Face ID and ARKit face tracking, including `FaceMeshView`. One counting mode.
- Remove the spoken counter. Play one short sound for each counted rep.
- Keep live counting on the phone and the same counted-rep rule on the server, checked by shared CI fixtures.
- Upload only lightweight normalized pose and rep telemetry. Never upload video or photos.
- Keep Full / Good / Shallow on the pose drop ratio, the live depth chart, the live count rule from RFC 0002, and the outbox from RFC 0013.
- Use the front camera only. Any iPhone on iOS 26 with a camera can start a set.

**Non-goals**

- Keeping Face ID as a fallback or a second mode.
- Full-body pose, including hips, knees, and ankles.
- TrueDepth chest depth, the proximity sensor, or a return to the floor-phone setup.
- Coaching form beyond the existing Full / Good / Shallow grade.
- Uploading camera frames, even for review.
- Changing challenge scoring, leagues, or the daily goal, except where they already read the counted-rep number.
- Starting an EAS build from this RFC. A build still needs Jack's OK.

## User experience

Copy stays plain. Native controls stay native: the system camera permission alert, the existing set bar, and the existing buttons.

1. **How it works.** Step 1 is **Prop your phone up.** About 3 to 4 feet away, facing you or at an angle. Step 2 is **Get into position.** Keep your head, shoulders, and arms in view. Step 3 is **Listen for each rep.** A sound plays when a rep counts, so you never need to look. The setup illustration shows the phone standing in front of the person.
2. **Setup.** After Start, the set screen says **Prop your phone up.** About 3 to 4 feet away. Face the screen, or stand at an angle. The lay-flat level goes away. The phone no longer has to lie on the floor.
3. **Framing and calibration.** The same card used today for the face becomes a camera preview of the upper body. A live pose-estimation skeleton overlay sits on the camera feed: joint dots and connecting segments for the head (nose), left and right shoulders, left and right elbows, and left and right wrists. Confident joints and segments use the active accent, green and white. A missing or low-confidence joint is omitted, or shown faintly, so the wait is visible: wrists cropped out of frame, or dim light. Pills read **Shoulders** and **Wrists**. The title is **Get into the top position.** The line is **Hold still with your arms straight.** The hold-still bar stays. Calibration records the top: shoulder-to-wrist vertical span, elbow angles, and head height.
4. **Ready.** The 3-2-1 countdown stays. The pose overlay stays on the preview. The line becomes **Hold the top position.** **Start over** stays.
5. **Active set.** The large count, the quality pill, the live depth chart, **End set**, and idle auto-end stay. The chart plots the normalized shoulder-to-wrist drop. The chart status is **In frame** while the needed joints are visible. Each counted rep plays the sound and rolls the number, including when the silent switch is on. A Shallow rep does not play the counted-rep sound and does not raise the count, same as today's counted-rep rule. The speaker button mutes the sound. Settings **Count out loud** becomes **Rep sound**.
6. **Missing joints.** If the wrists or shoulders leave the frame, the chart caption says **Can't see your wrists** or **Can't see your shoulders**, with **Step back so your arms are in view.** The overlay keeps the joints that are still tracked and drops the missing ones, so cropped wrists are obvious. Counting pauses for new reps until the joints return. Reps already counted stay.
7. **Dim light.** If pose confidence stays low, framing says **Need more light.** **Turn on a light so the camera can see you.** The overlay goes faint, broken, or missing. The set does not start.
8. **Camera denied.** The existing unavailable screen stays, with camera-permission copy.
9. **Phone moved.** If the propped phone leaves the tilt recorded at setup, the set ends with **Your phone moved.**
10. **End of set.** Summary, set details, and upload work as today. Nothing is spoken at the end.

Start is available on any iPhone on iOS 26 with a camera. Face ID hardware is not required.

**Asset.** How it works and the setup screen ship a generated studio illustration of the phone propped in front of the person. The live set uses the camera preview, with the pose overlay drawn on the tracked joints. Hand-drawn SVG stick figures are not used.

## Mockups

Frames were traced from the live session and setup screens on `dev` at `d2479bdcf9ded4930b68774d2f7778251c2ec1a8`. Current frames are the real preview renders. Mockup frames use the same tokens in `src/ui/tokens.ts`, the same set bar and buttons as `src/screens/SessionScreen.tsx`, and the same card layout as `src/session/FaceCentering.tsx`. The preview cannot run Vision, so the camera card uses a still of the upper body in the top position. Setup frames use a studio illustration of the propped phone. Source and reproduce steps are in [assets/0021/src/README.md](assets/0021/src/README.md).

Today: How it works tells you to put the phone on the floor and look down.

![CURRENT: How it works, with the phone on the floor under the chest.](assets/0021/current-howto.png)

Today: the phone must lie flat, then the face is centered over it.

![CURRENT: Lay your phone flat.](assets/0021/current-lay-flat.png)

![CURRENT: Center your face, with Phone flat and Centered pills.](assets/0021/current-calibrate.png)

![CURRENT: Ready, keep looking down at the phone.](assets/0021/current-ready.png)

![CURRENT: Counting, with the spoken-count speaker button and Face centered.](assets/0021/current-counting.png)

![CURRENT: Settings, Count out loud.](assets/0021/current-settings.png)

Proposed How it works. What changed from today: the phone stands in front of you, the camera looks for your upper body, and each counted rep is a sound.

![MOCKUP: How it works, prop the phone, keep the upper body in view, listen for each rep. Traced from HowItWorksScreen.tsx at d2479bd.](assets/0021/mockup-howto.png)

Proposed setup. What changed from today: lay-flat is gone. The phone is propped 3 to 4 feet away.

![MOCKUP: Prop your phone up. Traced from SessionScreen.tsx and LevelView in level.tsx at d2479bd.](assets/0021/mockup-setup.png)

Proposed framing. What changed from today: the face card becomes an upper-body preview, with a pose overlay on the head, shoulders, elbows, and wrists, and with Shoulders and Wrists pills.

![MOCKUP: Get into the top position, Shoulders and Wrists visible. Traced from FaceCentering.tsx and SessionScreen.tsx at d2479bd.](assets/0021/mockup-framing.png)

Proposed Ready. What changed from today: hold the top position, with the pose overlay still on the preview. Looking down is no longer required.

![MOCKUP: Ready, hold the top position. Traced from SessionScreen.tsx at d2479bd.](assets/0021/mockup-ready.png)

Proposed counting. What changed from today: the speaker button mutes the rep sound, and the chart says In frame.

![MOCKUP: Counting, 17 reps, live depth, In frame. Traced from SessionScreen.tsx at d2479bd.](assets/0021/mockup-counting.png)

Proposed recovery when wrists leave the frame. What changed from today: the warning names the missing joints, and the overlay keeps the head, shoulders, and elbows while the wrists are gone.

![MOCKUP: Can't see your wrists, step back so your arms are in view. Traced from SessionScreen.tsx at d2479bd.](assets/0021/mockup-missing-wrists.png)

Proposed dim-light state. What changed from today: framing asks for light when pose confidence stays low, and the overlay is faint or broken.

![MOCKUP: Need more light. Traced from FaceCentering.tsx at d2479bd.](assets/0021/mockup-dim-light.png)

Proposed Settings. What changed from today: Count out loud becomes Rep sound.

![MOCKUP: Settings, Rep sound. Traced from SettingsScreen.tsx at d2479bd.](assets/0021/mockup-settings.png)

Proposed summary. What changed from today: the summary layout stays. The spoken "Done" line is gone.

![MOCKUP: Set summary after 17 reps. Traced from SummaryScreen.tsx at d2479bd.](assets/0021/mockup-summary.png)

## Proposal

### Technical proposal

**Native module.** Replace the ARKit face tracker in `modules/pushup-sensors` with one `AVCaptureSession` and `VNDetectHumanBodyPoseRequest`. For each frame, read nose (head), left and right shoulder, elbow, and wrist. Drop every other joint. Emit normalized points in 0...1 with Vision confidence, plus a timestamp, at the same order of rate the detector uses today (about 30 Hz). Do not emit images. `FaceSession.swift`, `FaceMeshView.swift`, `ARFaceTrackingConfiguration`, `isFaceTrackingSupported`, and the face-distance events go away. The Android stub can stay unused; the shipped app is iPhone.

The camera is the front camera only. There is no camera switch. The person can see the count and the framing card. Pose uses a regular camera. TrueDepth is not required. Any iPhone on iOS 26 with a camera can count.

**Joints required to count.** A sample is usable when both shoulders and both wrists meet the confidence floor, and the head is present. Elbows are used when their confidence is high enough. If elbows are weak, counting can continue from the shoulder-to-wrist drop alone on a front view. If wrists or shoulders drop out, the sample is a gap, the same way a lost face is a gap today.

**Calibration.** At the top, with arms straight, record the median shoulder-to-wrist vertical span in normalized image height, the median elbow angles, and the median head height. That span is this set's top. It replaces the face-to-camera top distance in meters.

**Pose overlay.** During framing, calibration, and Ready, the preview draws the live pose on the camera feed. `VNDetectHumanBodyPoseRequest` already returns normalized 2D points in 0...1. The native preview, or the JS view that hosts it, projects those points into the preview view's aspect-fill coordinate space. The front camera preview is mirrored, and the overlay uses the same mirror so each dot stays on the joint the person sees. Confident joints draw as crisp dots with connecting segments in the active accent. Missing or low-confidence joints are left off, or drawn faintly, and a segment is drawn only when both of its joints are confident. The overlay is display only. Counting still uses the joint samples, and no image leaves the phone.

**Rep rule, shared by phone and server.**

- Smooth the shoulder-to-wrist vertical span with the same short median window the detector uses today.
- Depth ratio = (top span − current span) / top span. The span shrinks as the chest goes down, because the shoulders drop toward the wrists.
- A rep starts when the ratio leaves the top zone, and it completes when the ratio returns to the top zone after reaching the count line. Debounce stays `minRepIntervalMs`.
- Full / Good / Shallow stay, graded from the pose drop ratio, with thresholds stored on a new `detector_configs` row. Starting values stay close to today's 0.90 / 0.70 / 0.40 / 0.25 until Jack tests on a phone. They are config, not a new product rule.
- The live depth chart stays. It plots the normalized shoulder-to-wrist drop. A missing-joint gap shows as a break in the line.
- When the camera is at an angle, vertical drop is foreshortened. If both elbows are visible, the rep also needs elbow flexion past a configured angle at the bottom, then a return toward the calibrated top angle. If elbows are not visible, the drop rule stands alone.
- Head-bob anti-cheat: a drop in head height without a matching shoulder drop and, when elbows are visible, without elbow flexion, does not count. The head may move with the torso. It may not nod a rep by itself.
- The live count still rises only on a rep that `judgeSet` would count, as decided in RFC 0002.

**Shared CI fixtures.** Check in JSON pose traces: a clean front set, a 45° set, a shallow dip, a head bob with no shoulder drop, wrists leaving the frame, dim-light low confidence, and a bounce faster than the debounce. Jest runs them through the phone judge. `supabase/tests` runs the same fixtures through `submit_set` and `rep_metrics`. A change to one copy without the other fails CI.

**Sound, and removing speech.** Delete `expo-speech` use, `say()`, spoken calibration hints, spoken "Go", spoken lock distance, and spoken "Done. N pushups." Play one short bundled sound when a counted rep lands. Keep `enablePlaybackAudioSession`, and keep the `.playback` category so the sound is heard with the silent switch on, matching today's spoken count. Duck other audio. Do not use `.spokenAudio` once speech is gone. The session speaker button and the Settings switch mute this sound.

**Phone-moved check.** Auto-end the set when gravity leaves the orientation recorded at setup by more than the current trip angle, held for the current trip time. Floor vibration still must not end a set.

**Copy and permission.** Update How it works, Today, session status strings, `NSCameraUsageDescription`, the privacy page, README, and App Store review notes so they describe the camera and upper-body pose, and still say that photos and video are not uploaded.

### Data model and RPC/view changes

The back end stays the judge of what counts. Live counting stays the documented exception, guarded by shared fixtures.

Old Face ID sets keep scoring under their existing `detector_configs` row (algorithm version 4). New sets use a new algorithm version. `submit_set` and `submit_sets` accept both shapes, keyed by the detector version the phone sends.

Additive changes:

- `sets.tracker`: `face_distance` for old rows, `upper_body_pose` for new rows.
- `sets.calibrated_top_span`: normalized top span for pose sets. `calibrated_top_distance` stays for old face sets.
- `sets.pose_sample_hz`: sample rate, same idea as `face_sample_hz`.
- Per rep: `bottom_depth_ratio`, `min_elbow_angle` (nullable), `head_bob` boolean. Face-only fields (`bottom_distance`, `face_lost_at_bottom`, `depth_inferred`) stay on old rows and are unused on new pose rows.
- `set_traces`: pose sets store `[ms, depthRatio | null]` at the existing 10 Hz downsample. A null means the needed joints were missing. Face sets keep meter distances. A `trace_kind` (or the set's `tracker`) tells the scorer which unit it is reading.
- `rep_metrics`: for pose sets, quality comes from `bottom_depth_ratio` and the new config row. New implausible reasons: `head_bob`, `missing_pose_at_bottom` unless the gap rule allows it, `elbows_disagree` when elbows were visible and did not flex. `not_in_trace` checks the pose trace on challenge sets.
- `detector_configs`: one new row for the pose algorithm. CI still checks the bundled phone config against the newest row.

No video, image, or raw camera buffer is stored. RLS stays as it is: a person reads only their own sets.

Installed 1.3.x apps keep uploading face-distance payloads. The server keeps accepting those until `minimum_version` is raised (see Rollout).

## Testing

Behavioral tests, not coverage for its own sake.

**Detector and judge (Jest)**

- A clean front-view rep with shoulder drop and elbow flexion counts once.
- A 45° rep with a smaller vertical drop still counts when elbows flex.
- A shallow dip under the count line does not count.
- Head bob with no shoulder drop does not count.
- Wrists missing through the bottom: no new count until they return; a gap shorter than the max gap can still count if the drop was already underway, matching today's gap rule.
- Two reps closer than the debounce count as one.
- Shared fixtures match the expected quality, reason, and counted flag.

**Database (`supabase/tests`)**

- A pose payload stores `tracker = upper_body_pose`, the top span, and the pose trace. A 1.3.x face payload still stores and scores as today.
- A head-bob rep is implausible and does not count in a challenge.
- A challenge pose rep whose bottom is not in the trace is `not_in_trace`.
- RLS: another user cannot read the pose trace.
- The new config row exists, and old version-4 sets keep version-4 grades.

**App**

- How it works, setup, framing, Ready, counting, missing wrists, dim light, and Settings show the copy in this RFC.
- Framing, calibration, and Ready draw the pose overlay on the camera preview. Confident joints sit on the head, shoulders, elbows, and wrists. Missing wrists drop off the overlay. Dim light leaves the overlay faint or broken.
- The spoken counter does not run. A counted rep plays the sound unless Rep sound is off.
- Start is shown on an iPhone on iOS 26 with a camera, including phones without Face ID.
- The live depth chart plots the normalized shoulder-to-wrist drop.

**On a phone, after a build Jack has approved**

- Front view and 45° view, small room, 3 to 4 feet.
- Count by hand against the app and against the server count after upload.
- Silent switch on: the rep sound still plays.

## Rollout and migration

- Migrations land on staging when this work merges to `dev`, and on production when the release merges to `main`.
- This is a native change. The fingerprint changes: ARKit and the face mesh leave, Vision and the capture session arrive, and the camera purpose string changes. It needs a new EAS build. Do not start that build unless Jack has agreed to one.
- Over-the-air updates cannot ship this to current binaries.
- Installed Face ID apps keep counting the old way and keep uploading face payloads. The server must keep scoring those sets until they are retired.
- Raise `minimum_version` ([RFC 0012](0012-update-prompt.md)) only after the pose build is available to install. Raising it earlier would lock people out of counting.
- [#104](https://github.com/jackroseman/pushup-counter/issues/104) App Store launch includes pose counting in the review build. Listing copy, screenshots, privacy answers, and review notes describe the propped phone, the front camera, and upper-body pose.
- Privacy policy, support page, and camera purpose string change with the app version that ships pose counting.
- Past Face ID sets keep their stored grades. They are not re-scored onto the pose scale.

## Alternatives

- **Do nothing.** Face ID keeps missing reps at the bottom for the reasons in #208.
- **Keep Face ID and add pose as a second mode.** Jack decided against two modes. Two calibrations, two payloads, and two failure states would stay in the app.
- **Stay on Face ID and switch from Euclidean distance to vertical distance.** That can help a sideways slide, but the face still leaves the TrueDepth cone at the bottom, and people still look away. It does not fix the setup.
- **Raw TrueDepth chest depth, phone still on the floor.** RFC 0002 already cut TrueDepth. A saggy shirt changes the depth map. Infrared can fail on some fabrics and in sunlight. The phone still sits where the chest and the face occlude the sensor.
- **Full-body pose, head to toe.** Stronger anti-cheat, and it fails in a small room when the feet or hips leave the frame. Jack asked for upper body only.
- **Proximity sensor.** RFC 0002 removed it. A near reading counted reps with no descent.
- **Keep the spoken count and add a sound.** Jack asked to remove the spoken counter.

## Open questions

None. Jack answered all eight questions on 2026-12-24. See the decision log.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-12-24 | Write this RFC from #208. Status: Draft. | Saturday RFC review |
| 2026-12-24 | Replace Face ID outright with Apple Vision upper-body pose (head, shoulders, elbows, wrists). Delete Face ID and ARKit face tracking. Do not keep two modes. Phone propped about 3 to 4 feet away, front or 45°. | Jack |
| 2026-12-24 | Remove the spoken voice counter. Play an audible sound for each counted rep. | Jack |
| 2026-12-24 | Live counting stays duplicated on phone and server, kept honest with shared CI fixtures. Upload normalized pose and rep telemetry only, never video. | Jack |
| 2026-12-24 | Mockups use a studio setup illustration and a camera still. Stick-figure drawings are out. The shipped How it works and setup screens use a generated studio asset. | Jack |
| 2026-12-24 | Question 1: front camera only. No camera switch. | Jack |
| 2026-12-24 | Question 2: keep the live depth chart, plotting the normalized shoulder-to-wrist drop. | Jack |
| 2026-12-24 | Question 3: auto-end the set if the propped phone leaves its setup tilt. | Jack |
| 2026-12-24 | Question 4: play the rep sound even when the silent switch is on. | Jack |
| 2026-12-24 | Question 5: any iPhone on iOS 26 with a camera can count. Drop the Face ID device requirement. | Jack |
| 2026-12-24 | Question 6: keep Full / Good / Shallow on the pose drop ratio. | Jack |
| 2026-12-24 | Question 7: raise `minimum_version` only after the pose build is available to install. | Jack |
| 2026-12-24 | Question 8: include pose counting in the App Store review build for #104. | Jack |
| 2026-12-24 | Status: In review. All eight open questions are answered. | Jack |
| 2026-12-24 | During framing, calibration, and Ready, the camera preview shows a live pose-estimation skeleton overlay of the tracked upper-body joints. | Jack |
| 2026-12-24 | Status: Implemented. Upper-body pose counting, the pose overlay, the rep sound, and the shared pose fixtures landed in [#210](https://github.com/jackroseman/pushup-counter/pull/210). | Grok Bot |
