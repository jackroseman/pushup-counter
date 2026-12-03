# RFC 0010 mockup source

Frames in `docs/rfcs/assets/0010/` were rendered from the real React Native screens in `tools/preview` at commit `2bf4afd` (`dev`, after PR #106). The preview app uses the synthetic people in `tools/preview/mock/fixtures.js` (Sunny, Brett, Jack, Maya R, Leo, Tara). Rowan is added for the stranger frames. No real accounts, staging data, emails, or tokens are used.

- `current-*` and `after-block-friends` / `after-block-league` are today's screens, unpatched. The after-block frames use fixture data with Brett blocked, which is how today's `block_user` behaves.
- `mockup-*` frames are proposed. Native iOS controls (action sheets and alerts) do not render in the web preview, so `overlay.js` draws them over the real render. Two small local edits (`mockup-ui.patch`) add the Invite menu button and the Settings Support row.
- `mockup-alt-form-sheet.png` is alternative B. `alt-form-sheet.py` swaps the body of `LeagueInfoSheet` for the form so it uses the app's real sheet chrome. The browser draws it full height. On iPhone it is a partial-height sheet.
- `mockup-after-block-challenge.png` is option B for question 8, not the recommendation. It changes the `my_challenges` fixture so Brett's name reads "Blocked player".

## Reproduce

```bash
# from a worktree with node_modules linked, Chrome installed
npm --prefix tools/preview run build
MODE=current PREVIEW_CHROME=/usr/bin/google-chrome node docs/rfcs/assets/0010/src/capture.js

git apply docs/rfcs/assets/0010/src/mockup-ui.patch
npm --prefix tools/preview run build
MODE=mockup PREVIEW_CHROME=/usr/bin/google-chrome node docs/rfcs/assets/0010/src/capture.js

python3 docs/rfcs/assets/0010/src/alt-form-sheet.py
npm --prefix tools/preview run build
PREVIEW_CHROME=/usr/bin/google-chrome node docs/rfcs/assets/0010/src/capture-alt.js

git checkout -- src   # drop the local edits
python3 docs/rfcs/assets/0010/src/overview.py   # run from the src folder
```
