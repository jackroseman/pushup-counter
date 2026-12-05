# RFC 0012 mockup source

Frames in `docs/rfcs/assets/0012/` were rendered from the real Today screen in
`tools/preview` at commit `436e2ec` (`rfc/0012-update-prompt`, which includes
current `dev`). `current-today.png` is untouched. The `mockup-update-required`
frame draws the native alert with `overlay.js` over that same render. The
TestFlight and App Store frames are simple destination MOCKUPs, not screenshots
of Apple's apps. The preview uses synthetic fixtures; no real accounts or data.

The preview mock on this commit still answers `my_progress`, but the app now
calls `my_progress_v2`. `capture.js` supplies that RPC from the same fixtures
so the Today screen can load. That adapter is only for these frames. It is not
an app change.

```bash
# from a worktree with node_modules, Chrome installed
npm --prefix tools/preview run build
PREVIEW_CHROME=/usr/bin/google-chrome node docs/rfcs/assets/0012/src/capture.js
```
