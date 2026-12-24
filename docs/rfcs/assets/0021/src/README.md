# RFC 0021 mockup source

Frames in `docs/rfcs/assets/0021/` were rendered from the real React Native screens in
`tools/preview` at commit `d2479bd` (`origin/dev`). The preview mock still answers
`my_progress`; the app now calls `my_progress_v2`. `capture.js` supplies that RPC from
the same fixtures so Today and the set flow can load. That adapter is only for these
frames. It is not an app change.

- `current-*` frames are today's screens, unpatched: How it works, lay the phone flat,
  center your face, Ready, counting, summary, and Settings. Source files:
  `src/screens/onboarding/HowItWorksScreen.tsx`, `src/screens/SessionScreen.tsx`,
  `src/session/FaceCentering.tsx`, `src/components/level.tsx`,
  `src/screens/SummaryScreen.tsx`, `src/screens/SettingsScreen.tsx`.
- `mockup-*` frames are proposed. They are HTML drawn to the same tokens in
  `src/ui/tokens.ts` and the same session chrome as `SessionScreen.tsx`. The preview
  cannot run Vision pose, so the camera card uses `camera-preview.jpg`. Framing,
  Ready, missing-wrists, and dim-light frames draw the pose overlay on that still,
  with joint dots placed on the athlete's head, shoulders, elbows, and wrists.
  Setup frames use `setup-illustration.jpg`. Both files live next to this README.
- The preview uses synthetic fixtures (Sunny, Brett, Jack). No real accounts or data.

## Reproduce

```bash
# from a worktree with node_modules, Chrome, and Pillow installed
npm --prefix tools/preview run build
PREVIEW_CHROME=/usr/bin/google-chrome node docs/rfcs/assets/0021/src/capture.js
```
