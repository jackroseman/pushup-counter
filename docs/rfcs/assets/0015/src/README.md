# RFC 0015 mockup source

Every frame in `docs/rfcs/assets/0015/` was rendered from the real app screens in `tools/preview`, built from commit `7929fc9` (`origin/dev`). Playwright routes make the preview's fake Supabase project fail in one of four ways: no answer (offline), a 504, a 500 with Postgres code `57014` (statement timeout), or a request that never finishes. The preview uses synthetic fixtures; no real accounts, servers, or data are involved.

- `current-*` frames are the app as it is at `7929fc9`.
- `mockup-*` frames are the same screens with `render.patch` applied. The patch changes only copy and states that the RFC proposes. It reads the failure kind from a test switch so one build can render both messages; the real change classifies the failure instead.
- `mockup-action-failed.png` draws the native iOS alert with `overlay.js`, because React Native's `Alert` does not render in the web preview.
- The preview's mock backend still answers the old `my_progress` RPC, so `capture.js` supplies a `my_progress_v2` answer built from the same fixture sets.

```bash
# From a worktree of 7929fc9 with node_modules linked and Chrome installed:
npm --prefix tools/preview run build
MODE=current node docs/rfcs/assets/0015/src/capture.js
git apply docs/rfcs/assets/0015/src/render.patch
npm --prefix tools/preview run build
MODE=mockup node docs/rfcs/assets/0015/src/capture.js
git apply -R docs/rfcs/assets/0015/src/render.patch
```
