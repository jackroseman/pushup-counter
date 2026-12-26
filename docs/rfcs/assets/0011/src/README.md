# RFC 0011 mockup source

Frames in `docs/rfcs/assets/0011/` were rendered from the real React Native screens in `tools/preview` at commit `4e893cd` (`dev`, after PR #153). The preview app uses the synthetic people in `tools/preview/mock/fixtures.js` (Sunny, Brett and others). No real accounts, staging data, emails, or tokens are used.

- `current-*` frames are today's screens, unpatched.
- `mockup-*` frames are proposed. `mockup-ui.patch` is a local, uncommitted edit that adds a Trophies section to You and to a friend's profile, a new trophy card to the set results, and a Trophies screen in place of All sets. The trophy names, counts and dates in it are invented for the mockup, not fixture data. The patch also changes the You screen's Next milestone card to read Next trophy, with the proposed 2,500 and 50 targets.
- The set results frames use the preview's `empty` account and a 52-rep set, so the new trophy is the 50 push-ups trophy. The You, Trophies and friend frames use the default account.
- `pair-*.png` put a current frame next to its mockup. `flow-overview.png` strings four mockups together. Both come from `overview.py`.

## Reproduce

```bash
# from a worktree with node_modules linked, Chrome installed
npm --prefix tools/preview run build
MODE=current PREVIEW_CHROME=/usr/bin/google-chrome node docs/rfcs/assets/0011/src/capture.js

git apply docs/rfcs/assets/0011/src/mockup-ui.patch
npm --prefix tools/preview run build
MODE=mockup PREVIEW_CHROME=/usr/bin/google-chrome node docs/rfcs/assets/0011/src/capture.js

git checkout -- src && rm src/ui/mockTrophies.tsx   # drop the local edits
python3 docs/rfcs/assets/0011/src/overview.py        # run from the src folder
```
