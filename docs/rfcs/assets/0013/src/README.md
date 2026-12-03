# RFC 0013 mockup source

Frames in `docs/rfcs/assets/0013/` were rendered from the real Settings screen in `tools/preview` at commit `30df18f` (`origin/dev`). `current-settings.png` is untouched. The `mockup-*` frames change only the value text of the existing "Sets backed up" row (`SettingsScreen.tsx`, value from `backupValue()` in `src/progress/settingsView.ts`) and draw the native alert with `overlay.js`. The preview uses synthetic fixtures; no real accounts or data.

```bash
# from a worktree with node_modules linked, Chrome installed
npm --prefix tools/preview run build
PREVIEW_CHROME=/usr/bin/google-chrome node docs/rfcs/assets/0013/src/capture.js
```
