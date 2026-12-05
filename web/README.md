# web/: invite page and apple-app-site-association

Serves the public site (default origin and contact email live in `config.js`):

- `/i/<code>`: the friend invite page (server-rendered by `api/invite.js`, so Messages link
  previews show the inviter's name). On iPhone it shows three numbered steps (get TestFlight,
  join the beta, open the invite link again), an **Open Rep Royale** button
  (`pushupcounter://i/<code>`) and the `@username` fallback. Elsewhere it shows a QR code.
- `/.well-known/apple-app-site-association` and `/apple-app-site-association`: universal
  links for `/i/*`, for both the production and the dev app ids. Served as JSON, no redirect.
- `/`: a small home page (`public/index.html`, generated).
- `/privacy`: the privacy policy (`public/privacy/index.html`, generated).
- `/support`: the support page (`public/support/index.html`, generated).

Not part of the app bundle or the EAS fingerprint. CI's `should-ship` ignores `web/**`, so a
web-only merge never publishes an OTA or starts a build.

## Config

All links live in `config.js` (site origin, contact email, TestFlight join link, TestFlight
app, App Store link once live, team and bundle ids). When `APP_STORE_URL` is set, the page
switches to the App Store variant. The committed origin and contact email must match
`src/config/site.json` in the app; `npm --prefix web run check` verifies that.

Vercel environment variables (Project → Settings → Environment Variables):

| Name | Preview | Production |
| --- | --- | --- |
| `SUPABASE_URL` | staging URL | production URL |
| `SUPABASE_ANON_KEY` | staging anon key | production anon key |
| `SITE_URL` | optional origin override (`https://…`, no trailing slash) | same, for a custom domain |
| `CONTACT_EMAIL` | optional contact-email override | same |

`SITE_URL` and `CONTACT_EMAIL` override the defaults in `config.js` at build and render
time. The Vercel build rerenders `public/*.html` from those values, then runs the checks.
Without the Supabase variables the invite page still works; it just leaves out the
inviter's name. Only the `friend_invite_preview` RPC is called (granted to `anon`).

## Commands

```sh
npm --prefix web ci
npm --prefix web run check    # AASA, HTML variants, links; CI and the Vercel build run this
npm --prefix web run render   # regenerate public/index.html after changing lib/render.js
npm --prefix tools/preview run capture:web   # screenshots into tools/preview/out/captures/web-invite/
```

## Vercel project

Root Directory `web`, framework "Other". `vercel.json` sets the build (render, the admin app build, then `node scripts/check.js`),
the `/i/:code` rewrite, the AASA headers and an `ignoreCommand` that skips deploys when
nothing under `web/` changed. Pull requests get preview deployments; `main` deploys to
production.

## Admin dashboard (`/admin`)

`web/admin/` is a React + Vite single-page app (RFC 0014). `npm --prefix web/admin run build` writes it to
the git-ignored `web/public/admin/`, and the Vercel build runs that for you. `vercel.json` adds the `/admin`
rewrite and the noindex, no-store and Content-Security-Policy headers; `scripts/check-admin.js` fails if they
drift or if the built bundle carries a secret marker. The page shows STAGING unless Vercel says the deploy is
production.

```sh
npm --prefix web/admin ci
npm --prefix web/admin run dev      # local dev server at /admin/
npm --prefix web/admin run check    # lint, types, unit tests, build, bundle scan
# Playwright mocks the network, so it needs a build that has a backend to mock:
SUPABASE_URL=<staging project url> SUPABASE_ANON_KEY=placeholder npm --prefix web/admin run build
npx --prefix web/admin playwright install chromium   # once
npm --prefix web/admin run e2e      # layout tests; screenshots land in web/admin/test-results/screenshots
```

The `admin-check` job (`.github/workflows/admin.yml`) runs all of this on pull requests that touch the admin
app, with no secrets, and uploads the 390x844 and 1280x800 screenshots as an artifact.
