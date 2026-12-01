# RFC 0009 mockup source

Frames in `docs/rfcs/assets/0009/` were rendered from the real React Native screens in `tools/preview` at commit `084f168`, with a read-only snapshot of Jack's staging data.

The snapshot was queried from staging (`qkfdkeoijboazztnliob`) as user `jack` on 2026-12-01 at 7:53 AM America/New_York. No rows were written. The files here contain no emails, tokens, or credentials.

- `open-challenges.json`, `league.json`, `progress.json`, `friends.json` are the staging RPC and friendship results.
- `mockup-today-no-requests.png` is the current Today render with a MOCKUP label. The phone pixels are identical to `current-today.png`.
- `incoming.json` is proposed. Staging had no pending requests for `jack` at query time. The three people are real staging profiles who were not his friends: Melissa Trout (`mellyt`), Meghan Roseman (`megs`), and Sam Epstein (`samepstein_cousin`), newest first.
- `long-name.json` lengthens Meghan's display name to show title ellipsis. It is an edge case, not a staging profile.

## Reproduce

From the worktree root, with the preview built:

```bash
# Temporary, not committed: set tools/preview/mock/fixtures.js `ME` to
# 18e745f6-6a8d-4ef6-9c10-ce8e9ff13e6a and the preview profile username
# to jack, display name Jack Roseman, so the league card marks him as me.

# Current frames (no incoming requests). Also writes mockup-today-no-requests.png
# from the same Today shot, with a MOCKUP label:
npm --prefix tools/preview run build
PREVIEW_CHROME=/usr/bin/google-chrome MODE=current node docs/rfcs/assets/0009/src/capture.js

# Proposed frames need the local Today and Friends patch, also not committed
# in the RFC PR:
git apply docs/rfcs/assets/0009/src/mockup-today.patch
npm --prefix tools/preview run build
PREVIEW_CHROME=/usr/bin/google-chrome MODE=mockup node docs/rfcs/assets/0009/src/capture.js
git checkout -- src/screens/TodayScreen.tsx src/navigation/routes/TodayRoute.tsx src/screens/compete/FriendsScreen.tsx
```

Revert the fixtures identity change after capturing.
