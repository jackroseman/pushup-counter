# RFC 0016 mockup source

Frames in `docs/rfcs/assets/0016/` were rendered from the real React Native screens in `tools/preview` at commit `7929fc9` (`origin/dev`). The preview uses the synthetic people in `tools/preview/mock/fixtures.js`. Dean (`@pushyboy`) is added as a search result for the name-search frames. No real accounts, staging data, emails, or tokens are used.

- `current-*` frames are today's screens, unpatched. `current-search-dean.png` answers `search_users` with no rows, which is what today's username-only search returns for "dean" when Dean's username is `pushyboy`.
- `mockup-*` frames apply `mockup-ui.patch` to `src/screens/compete/FriendsScreen.tsx`. The patch changes the placeholder, the empty-state message, and adds the searching, error, and no-results rows. `mockup-searching.png` leaves the `search_users` request pending. `mockup-search-error.png` answers it with a server error.
- Today and You do not load in the web preview at this commit, because the preview mock backend has no `my_progress_v2` or `my_rep_totals`. The Today card and Profile changes are therefore described in the RFC without frames.

## Reproduce

```bash
# from a worktree with node_modules linked, Chrome installed
npm --prefix tools/preview run build
MODE=current PREVIEW_CHROME=/usr/bin/google-chrome node docs/rfcs/assets/0016/src/capture.js

git apply docs/rfcs/assets/0016/src/mockup-ui.patch
npm --prefix tools/preview run build
MODE=mockup PREVIEW_CHROME=/usr/bin/google-chrome node docs/rfcs/assets/0016/src/capture.js
git checkout -- src   # drop the local edit
```
