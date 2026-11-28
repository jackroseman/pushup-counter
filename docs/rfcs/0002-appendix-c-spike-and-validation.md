# RFC 0002, Appendix C: spike protocol and phase 1 validation

Part of [RFC 0002](0002-fast-pace-face-tracking.md).

## Spike protocol (phase 2)

**What:** a throwaway branch (`spike/truedepth-logging`) with one EAS development build. It is never merged and is deleted after the analysis, so it leaves nothing behind. It needs Sunny's OK, because it uses one of the 15 builds a month.

**What it logs**, per ARKit frame, to a CSV on the phone that the tester exports with the share sheet (nothing is uploaded, no images saved):

- frame time; face tracked; anchor distance; nearest mesh vertex distance;
- the anchor's full pose every frame, not bucketed: x, y, z relative to the camera, and pitch, yaw, roll, plus the face mesh's own angle to the camera (for the chin-tuck test);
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


## How to validate phase 1 against fast-set traces

1. **Replay tool.** Add a small script under `tools/` that reads `set_traces` and `reps` from **staging** (read-only, anonymous key plus a signed-in test user, or a read-only role) and replays each trace through the old and new detector. It reports, per set: reps counted then, reps counted now, inferred reps, and dips with a gap and no rep. Replaying 10 Hz bucket means is an approximation of the live 30 Hz stream, so it is a screen, not proof.
2. **Fixtures.** Check in anonymized copies of a few traces (no user or set ids): Jesse's three sets, plus one clean fast set each from Sunny and Aaron as "must not change" controls. Jest replays them.
3. **Acceptance on the replay:**
   - Jesse's three early-loss dips at 13.6 s (`72e6ab3d`), 3.9 s (`6cdd7f95`), and 12.0 s (`667c9bea`) count.
   - Aaron's and Lizzy's sets count exactly what they counted before. Across all 47 sets, every new rep sits on a dip with a tracking gap.
   - No new rep where the face was lost at the top or at the end of a set.
4. **On a phone.** After phase 1 is on a dev build or TestFlight, Jesse (and Sunny) each do a fast set and count it by hand or from a video. Compare that with the app's count and with the stored `face_sample_hz` and inferred-rep count on staging or production (read-only).

