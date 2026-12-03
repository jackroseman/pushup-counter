---
rfc: 14
title: "Admin dashboard for platform metrics"
status: Accepted
author: "Rep Royale assistant"
created: 2026-12-02
updated: 2026-12-03
issues: [96]
owner: "Jack Roseman"
---

# RFC 0014: Admin dashboard for platform metrics

## In plain words

Jack gets a private admin site with two versions, like the app. A staging dashboard updates when work merges to `dev`, and talks only to the staging database. A production dashboard updates when a release merges to `main`, and talks only to the production database. Both work well on an iPhone in Safari, and on a desktop. Each page shows a clear STAGING or PRODUCTION badge so you always know which one you are on. The production dashboard is at `https://admin.reproyale.app`. The staging dashboard is at `https://admin-staging.reproyale.app`. The public site (privacy, support, and invites) is at `https://reproyale.app`. Jack bought `reproyale.app` at 9:16 AM ET on 3 December 2026 and attached it to the existing Vercel project. Until those subdomains and the apex are fully pointed, the current hosts remain `https://reproyale.vercel.app/admin` and `https://reproyale-git-dev-jackrosemans-projects-691b3798.vercel.app/admin`.

The site shows how the platform is doing: how many people use the app, how many are active each day, how many sets and reps they log, how friend challenges are going, whether sets are reaching the server (including how many are still waiting or failed), and how close the free services are to their limits, including services whose APIs need a secret key. Those keys stay on the server. The page never sees them.

Nobody else can open it. You sign in with Apple. The database checks that the account is on a short admin list before it hands over any number. Admin data lives in its own database schema, with its own permission tier, separate from the app. A normal signed-in app user cannot call or read those functions. The page only displays what the backend has already calculated.

Creating community-wide challenges is not part of this work. That will be designed with the challenges work in [#92](https://github.com/jackroseman/pushup-counter/issues/92) and [#93](https://github.com/jackroseman/pushup-counter/issues/93).

## Summary

Add a single-page React app at `/admin`, built from a new `web/admin/` folder inside the existing `web/` Vercel project, with two deployments on the Hobby plan:

- The staging dashboard deploys from `dev` and uses the staging Supabase project.
- The production dashboard deploys from `main` and uses the production Supabase project.

Each deployment signs in with Sign in with Apple through that project's Supabase Auth, and calls admin-only backend functions. Those functions and views live in a dedicated `admin` Postgres schema and are a separate permission tier from the app. The app's `anon` and `authenticated` roles have no access to that schema. Only a signed-in user who is on `private.admins` can use it, and the database enforces that on every call. The page holds only the public (anon) Supabase key.

The layout is mobile-first. Jack will use this in iPhone Safari as much as on a desktop.

Vercel's own password and login protection can't do this job. On the Hobby plan, password protection isn't available, and the protections that are available cover the whole domain. They would also lock out the public invite page and the `apple-app-site-association` file that universal links need.

## Problem and evidence

Today the only way to see how the platform is doing is to run SQL against production by hand. [#96](https://github.com/jackroseman/pushup-counter/issues/96) records it: answering "how many users do I have" took a manual query (9 users on Nov 28, 2026). Jack's request, verbatim:

> Can you create an FR for an admin dashboard that shows things like daily active users and metrics across the platform based on the prod data. The app would live in the same repo but deployed to vercel. Ideally not open to the internet and only accessible to me

Comments on #96 add more scope:

- How many users have notifications on versus off, counted in the database and never by showing tokens.
- A reports queue for [RFC 0010](https://github.com/jackroseman/pushup-counter/blob/dev/docs/rfcs/0010-report-and-block-users.md), with Dismiss, Reset name and Remove. This ships as its own pull request after RFC 0010.
- Set sync health from [RFC 0013](https://github.com/jackroseman/pushup-counter/blob/dev/docs/rfcs/0013-reliable-set-sync.md) ([#171](https://github.com/jackroseman/pushup-counter/issues/171)), including success rate, waiting sets, and failed sets.
- Usage against free-tier limits, which [#169](https://github.com/jackroseman/pushup-counter/issues/169) needs for launch, including services whose APIs need a secret key.

Jack's later instructions, all in this RFC:

- The dashboard lives at `/admin`, and only he can open it.
- It must look really good on mobile too.
- There should be a dev and a prod version, like the app.
- It should have CI/CD that runs when the admin app is updated.
- Admin functions should be clearly identified as such, and are totally separate from app functions, with different permissions.
- Sign-in is Sign in with Apple, not email and password.
- The first admin is added by Jack in the Supabase dashboard, staging first.
- Usage panels that need a secret API key are in scope, as long as the secret stays on the server.
- The production dashboard is at `admin.reproyale.app`, the staging dashboard is at `admin-staging.reproyale.app`, and the public site is at `reproyale.app`. Until those subdomains and the apex are fully pointed, the current hosts remain `https://reproyale.vercel.app/admin` and the existing `dev` branch alias.
- Community challenge authoring is out of scope and will be designed with the challenges work.

## Goals and non-goals

**Goals**

- Two deployments of one page at `/admin`, reachable only by Jack: staging from `dev` at `https://admin-staging.reproyale.app`, production from `main` at `https://admin.reproyale.app`. The public site is at `https://reproyale.app`.
- A mobile-first layout that works on iPhone Safari (375pt and up) and on a desktop, in the Rep Royale dark style.
- Sign in with Apple, gated by `private.admins`.
- Core metrics: users, sign-ups, daily/weekly/monthly active users, sets, reps, friend challenges, retention, notifications on or off. A user is active on a day if they logged at least one set that day.
- Set sync health from RFC 0013, including first-try success rate, sets still waiting, and sets the server turned down.
- Free-tier usage, including services whose APIs need a secret. The secret stays on the server, the page only displays numbers, and all logic stays in the backend.
- The reports queue from RFC 0010, in its own pull request after that RFC, using that RFC's reviewer functions.
- All business logic in the backend (database functions and, where a secret is required, an Edge Function). The page formats and lays out.
- Admin RPCs and views live in the `admin` schema, clearly named, with a permission tier separate from the app.
- The code lives in `web/admin/`, passes CI, and deploys with the existing Vercel project on the Hobby plan.

**Non-goals**

- No multi-page admin framework, no URL router, no UI kit, no chart library.
- No secret key in the browser, in the admin JavaScript bundle, or in Vercel project environment variables. Only the public (anon) Supabase key goes to Vercel.
- No Vercel Pro, and no Vercel Password Protection.
- No editing of users or of private friend challenges.
- No historical snapshots in the first version (see Alternatives).
- No change to the iPhone app in this work, except that the `admin` role inherits `authenticated` so Jack's app account keeps working if that same Apple ID is also an admin (see Permission tier). No native build and no OTA.

## Out of scope

Community challenge authoring is paused and out of scope for this RFC. It will be designed with the challenges work, which will decide how challenges are made. That includes drafts, publishing to staging, promoting to production, sync conflicts, edits after people have joined, and brand-sponsored rewards.

- [#92](https://github.com/jackroseman/pushup-counter/issues/92) Community challenges anyone can opt into
- [#93](https://github.com/jackroseman/pushup-counter/issues/93) Brand-sponsored rewards

This dashboard still shows metrics about today's friend challenges (created, completed, acceptance rate). It does not include a Challenges tab or an editor. A later RFC for #92 can add one.

## User experience

The dashboard is used on iPhone Safari as much as on a desktop. The layout is mobile-first: a single column of section cards on phones (a section may use a two-column tile grid for compact numbers), and a multi-column grid on desktop. A sticky top bar holds the brand, a STAGING or PRODUCTION badge, and Sign out. Charts stay readable at 375pt width. Every control is at least 44pt tall. The page honors safe-area insets. Dark mode matches the Rep Royale style guide.

Mockups are labeled MOCKUP (the amber bar at the top is the label, not part of the product) and use placeholder numbers. They follow the look of the live web pages (`web/lib/render.js`) and the app tokens (`src/ui/tokens.ts`) at commit `c985088`: black background, `#111113` cards with a 10% white border and 16 px radius, 28 px bold titles, the app icon, pill buttons, and green for good states. The Sign in with Apple button matches the existing white pill-and-mark treatment on the live invite page in `web/lib/render.js`. The reference below is a render of the live support page, traced from `web/lib/render.js` and `web/public/support/index.html`. Admin frames add only what this RFC proposes: the sign-in screen, the sticky bar, the environment badge, metric cards, bars, a table, and usage panels. No admin screen exists today.

**Today (REAL render of `/support` at `c985088`, for style reference)**

![Live support page](assets/0014/current-legal-page.png)

**Sign-in on a phone (MOCKUP), staging dashboard**

![Sign-in on a phone](assets/0014/mockup-signin-phone.png)

**Metrics on a phone (MOCKUP, placeholder values), staging dashboard**

Includes set sync health (first-try success rate, waiting, and failed) and free-tier usage for services whose APIs need a secret.

![Metrics on a phone](assets/0014/mockup-metrics-phone.png)

**Metrics on a desktop (MOCKUP, placeholder values), production dashboard**

![Metrics on a desktop](assets/0014/mockup-metrics-desktop.png)

What changed from today: a new sign-in screen, a new dashboard with a STAGING or PRODUCTION badge, mobile and desktop layouts, and usage panels. Fonts, colors, card style and button style are reused from the live pages.

Step by step:

1. Jack opens the staging dashboard or the production dashboard at `/admin`. The top of the sign-in screen already shows STAGING or PRODUCTION. If he has no session he sees Sign in with Apple.
2. After sign-in the page asks the backend for each section. Each section shows a spinner while it loads, then its numbers.
3. One control sets the range: 7, 30 or 90 days. Sign out stays in the sticky bar.
4. The page is one scroll, in this order: Overview, Daily active users, Set sync health, Retention, Challenges, Notifications, Free-tier usage, and Reports.

States:

- **Sign-in cancelled or failed:** "Couldn't sign in. Try again."
- **Signed in, not an admin:** "No access" and a Sign out button. The page never shows any numbers, and the database refused them anyway.
- **A section fails to load:** that section shows "Couldn't load this. Try again." and the rest still work. This is the same copy the app uses.
- **No data yet:** "No data yet" in that section. Numbers never show a phone-local or made-up placeholder.
- **Session expires:** back to the sign-in screen.
- **Environment badge:** a "STAGING" (amber) or "PRODUCTION" pill in the sticky bar, and on the sign-in screen, so Jack can tell which database he is looking at. Pull-request preview deployments of the web app also read staging and show STAGING.

## Proposal

### Where it lives

A new folder, `web/admin/`, with its own `package.json`: Vite, React, TypeScript, `@supabase/supabase-js`. There is no URL router: the page is one component tree.

- It builds into `web/public/admin/`. That folder is generated and git-ignored, the same way the build already regenerates `public/*.html`.
- `web/vercel.json` gets a rewrite so `/admin` serves `admin/index.html`, plus response headers for `/admin`: `X-Robots-Tag: noindex`, `Cache-Control: no-store` and a Content-Security-Policy that allows scripts only from the site itself and network calls only to the Supabase project for that deployment.
- The Vercel `installCommand` and `buildCommand` also install and build `web/admin/`. The existing `ignoreCommand` already watches everything under `web/`.
- Each deployment reads `SUPABASE_URL` and `SUPABASE_ANON_KEY` for its own environment. They are public values, so putting them in the browser bundle is what Supabase intends. No secret key is added to Vercel.

The invite page, legal pages and `apple-app-site-association` stay public and untouched.

### Two deployments, like the app

The admin site follows the same dev/prod split as the iPhone app and as today's web project.

| Dashboard | Git branch | Supabase project | Environment badge | Host |
| --- | --- | --- | --- | --- |
| Staging | `dev` | staging | STAGING (amber) | `https://admin-staging.reproyale.app` |
| Production | `main` | production | PRODUCTION | `https://admin.reproyale.app` |

Jack bought `reproyale.app` at 9:16 AM ET on 3 December 2026 and attached it to the existing Hobby project `reproyale`. The public site (privacy, support, and invites) is at `https://reproyale.app`. The production dashboard is `https://admin.reproyale.app`. The staging dashboard is `https://admin-staging.reproyale.app`.

Until those subdomains and the apex are fully pointed, the current hosts remain `https://reproyale.vercel.app/admin` for production and `https://reproyale-git-dev-jackrosemans-projects-691b3798.vercel.app/admin` for staging. This RFC does not attach those subdomains, change redirects, or change DNS. Pull request previews keep their ordinary preview URLs and still read staging. Preview and branch hosts may first ask for a Vercel login if Deployment Protection is on. That is separate from Sign in with Apple.

Both deployments hold only the anon key for their own project. The page itself never talks to both databases.

### CI and CD

Jack asked for CI/CD that runs when the admin app is updated. This follows the repo's existing patterns, including the guard that pull-request code never gets deploy secrets.

**On pull requests** that touch `web/admin/**`, the admin build output, the admin Playwright fixtures, `web/scripts/check.js`, or the workflow file itself, a path-filtered workflow (`.github/workflows/admin.yml`) runs:

1. Lint
2. TypeScript type-check with strict mode
3. Unit tests for formatting helpers and for each page state (signed out, not an admin, loading, error, empty, loaded) with the backend calls mocked
4. A production build into a temporary folder
5. A scan of that build that fails if it contains `service_role`, any other secret-key marker, or a Supabase key that is not the anon/publishable one
6. Playwright screenshots of the mocked Metrics and sign-in views at 390x844 and 1280x800, so a mobile or desktop layout regression fails the check

This workflow does not receive `EXPO_TOKEN`, `SUPABASE_ACCESS_TOKEN`, `RESEND_API_KEY`, Vercel tokens, or any other deploy or usage secret. The same rule as `eas-ship.yml` and `supabase-deploy.yml`: pull-request code never gets those secrets.

The job that reports the status has a stable name, `admin-check`. When a pull request does not touch those paths, `admin-check` still runs and exits 0 with "no admin changes", so it can be a required check without blocking app-only pull requests. Do not rename it without updating branch protection. Do not rename the existing required `checks` job either.

`npm --prefix web run check` (already run by the required `checks` job, and by the Vercel build) is also extended to install `web/admin/` and run the lint, type-check, unit tests, build, and bundle scan, so a shared `web/` change still covers the admin app. The Playwright screenshots stay in the path-filtered `admin-check` so app-only PRs do not pay for a browser install.

**On merge to `dev`**, Vercel's existing Git integration deploys the staging dashboard (Preview env vars, staging Supabase). **On merge to `main`**, it deploys the production dashboard (Production env vars, production Supabase). We do not add a GitHub Action that runs `vercel deploy` with a Vercel token, because that token would have to stay off pull requests, and Vercel already ships everything under `web/` on those branches.

Changes under `web/` still do not ship an OTA or an iPhone build, because CI's `should-ship` ignores `web/**`.

**Database and Edge Functions.** Admin RPCs, views, and the usage Edge Function live under `supabase/`. They go through the existing [Supabase deploy](../../.github/workflows/supabase-deploy.yml) workflow: a push to `dev` applies them to staging, a push to `main` applies them to production. That workflow never runs on pull requests. Real database tests live in `supabase/tests` and run in the required `checks` job as `npm run test:db` (PGlite, no hosted secrets). A CI guard in that suite fails if any function in the `admin` schema lacks the admin gate, if any function in that schema lacks a real test, or if `anon` or `authenticated` has any grant on the schema, its functions, or its views.

### Access design

Options, weighed against the requirement "only Jack can open it":

| Option | Works for `/admin` only? | Sign-in | Cost and fit |
| --- | --- | --- | --- |
| **D. Sign in with Apple on the web, gated by `private.admins` (chosen)** | Yes. Protection is in the data, not the URL | Apple ID | Free. Reuses the same sign-in the app already uses. No password to store. Needs a Services ID and return URLs per environment |
| A. Supabase Auth email and password | Yes | Email and password | Not chosen. Jack asked for Sign in with Apple |
| B. Vercel Password Protection | No. Covers the whole project or deployment | Shared password | Not available on Hobby. Would lock out the public invite page and `apple-app-site-association` |
| C. Vercel Authentication ("All Deployments") | No. Whole domain | A Vercel login | Free, but locks out invite links and universal links for everyone else |
| E. Home-made shared password in a Vercel function or env var | Yes | Shared password | A shared secret on Vercel and hand-rolled session code. Rejected |
| F. Firewall rule restricting `/admin` by IP | Yes | None | Home IPs change, and it hides the page without protecting the data. Optional extra layer only |

**Chosen: D.** How it works:

- The email provider stays off. There is no email-and-password admin user.
- Jack signs in with Apple on the web. Supabase Auth on that environment verifies the Apple sign-in and creates or resumes a session.
- After sign-in, a Custom Access Token hook looks up `private.admins`. If the user is on the list, the hook sets the JWT `role` claim to `admin`. If not, the role stays `authenticated`.
- The page then calls `admin` schema functions with that session. The database still checks `private.is_admin()` on every function.
- A user who is signed in but not an admin sees "No access". The API roles used by the app cannot call the functions anyway.
- There is no separate authenticator app code. Sign in with Apple already uses the Apple ID's own two-factor authentication.

**Apple web sign-in setup** (no secrets, key IDs, or file paths in this RFC or in the repo):

- A Services ID in the Apple Developer account, with Sign in with Apple enabled for the web.
- The Apple Services ID website domains (hosts only):
  - `reproyale.app`
  - `admin.reproyale.app`
  - `admin-staging.reproyale.app`
  - Until the new hosts are fully pointed, also `reproyale.vercel.app` and `reproyale-git-dev-jackrosemans-projects-691b3798.vercel.app`
- The Apple Services ID return URLs. Apple sends the user back to Supabase Auth, not to the dashboard page, so these stay the Auth callback URLs for each project:
  - Production: `https://qjvmkqajlvpzfyynbetn.supabase.co/auth/v1/callback`
  - Staging: `https://qkfdkeoijboazztnliob.supabase.co/auth/v1/callback`
- Each project's Supabase Auth redirect allowlist also needs the dashboard origins:
  - Production: `https://admin.reproyale.app`, and until it is fully pointed, `https://reproyale.vercel.app/admin`
  - Staging: `https://admin-staging.reproyale.app`, and until it is fully pointed, `https://reproyale-git-dev-jackrosemans-projects-691b3798.vercel.app/admin`
- The Apple provider turned on in Supabase Auth on staging and on production, using the Services ID and the Apple private key. That key is stored only in the Supabase Auth settings for each project. It never goes in the repo, in the browser bundle, or in Vercel.

Pull-request preview URLs change often, so they are not added as Apple return URLs. Previews can still be reviewed as static mockups and with mocked sign-in in CI. Jack tests a real sign-in on the stable staging host.

**The sign-up-blocking hook is dropped.** The earlier draft proposed a "before user created" Auth hook to block email sign-ups that were not already on the admin list. That hook is not needed: the email provider stays off, so there is no open email sign-up to block. The hook is also project-wide. If it rejected unknown Apple sign-ins, it would block new app users, who also sign in with Apple on the same Auth project. An unknown Apple ID that signs in on `/admin` may still create an Auth user, then sees "No access", and the database denies every admin call.

**The first admin.** Jack adds the first admin in the Supabase dashboard, staging first, then production when the release lands. He puts the Auth user id on `private.admins`. If he uses the same Apple ID he already uses in the app, that Auth user already exists and he only has to add the row.

### Permission tier

Admin functions are totally separate from app functions and have a different permission tier.

All admin RPCs and views live in a dedicated `admin` Postgres schema, not in `public`. The page calls them as `supabase.schema('admin').rpc('overview', ...)`. Names inside the schema do not repeat the `admin_` prefix: `admin.overview`, `admin.daily`, `admin.sync_health`. That is clearer than `public.admin_overview`, and it lets us revoke the app's roles from a whole schema at once.

We considered putting `admin_*` functions in `public` instead, to avoid exposing a custom schema through PostgREST. That is a real constraint: PostgREST only serves schemas listed in Exposed schemas, so staging and production each need a one-time Dashboard change (Data API settings), and local development needs `admin` added to `[api] schemas` in `supabase/config.toml`. We still choose the `admin` schema, because Jack's rule is a separate permission tier with the app's `anon` and `authenticated` roles revoked. Functions in `public` would have to grant `EXECUTE` to `authenticated` for the dashboard to call them, which would give every signed-in app user the right to invoke them (even if the body then raised an error). A separate schema plus a separate JWT role avoids that.

Do not copy [Supabase's custom-schema grant snippet](https://supabase.com/docs/guides/api/using-custom-schemas), which grants `USAGE` and `ALL` to `anon` and `authenticated`. That would undo this tier.

How the tier is enforced:

- A Postgres role `admin` (`NOLOGIN`) that inherits `authenticated`, granted to `authenticator` so PostgREST can `SET ROLE admin` when the JWT says so. The inheritance runs one way. `admin` has everything a signed-in user has, and `authenticated` gets nothing in the `admin` schema.
- `GRANT USAGE` on schema `admin`, and `GRANT EXECUTE` on its functions, only to the `admin` role. The usage Edge Function runs as the caller's role, or checks `private.is_admin()` itself, and never exposes its secrets.
- `REVOKE ALL` on schema `admin`, and on every function and view in it, from `public`, `anon`, and `authenticated`. Default privileges in the schema keep it that way.
- `private.admins` is the allowlist. The Custom Access Token hook issues `role=admin` only for users on that list.
- Every function in `admin` still begins with a `private.is_admin()` check and raises `insufficient_privilege` otherwise. This is the second gate. It covers a leftover token after someone is removed from the list, a hook bug, and a direct SQL call.
- The page calls functions, not views. Views in `admin` may exist for use inside those functions, but they are not granted to any API role.

If Jack uses the same Apple ID in the iPhone app and on the dashboard, that user's JWT becomes `role=admin` after the hook runs. The app reads tables through row-level security policies written for `authenticated`, calls app RPCs, and uses private helper functions inside those policies. Granting only the RPCs and views to a separate `admin` role would leave his app account unable to read its own data. So `admin` inherits `authenticated` (added in implementation, replacing the earlier `NOINHERIT` plan with additive grants). His app account keeps working with no per-function grants to keep in sync, and the schema grants still flow one way: `anon` and `authenticated` get nothing in `admin`.

The staging project and the production project each have their own Auth and their own `private.admins` row.

### Metrics

All days are New York days by default (`America/New_York`, Jack's zone). A user is **active** on a day if they logged at least one set that day. The app does not record app opens by day, so a user who opened the app but did not log a set is not counted. `devices.last_seen_at` only keeps the latest time, not a history.

| Section | What it shows | Source |
| --- | --- | --- |
| Overview | Total users, new users (week), active today / this week / this month, sets and reps (total and today) | `admin.overview` from `profiles`, `sets`, `reps` |
| Daily active users | Active users per day for the range, as bars | `admin.daily` from `sets` |
| Set sync health | Share of sets accepted on the first try, sets the server turned down (and how many nobody has dismissed yet), rejections per reason, upload time (median and slowest), sets that arrived over an hour late, average attempts per set, by app version. Sets still waiting on a phone are not shown: the server cannot see a set that has not arrived | `admin.sync_health` from `sync_health_daily`, `set_rejections` (RFC 0013, now on `dev`) |
| Retention | Day 1, Day 7, Day 30: of the people who signed up that day, how many logged a set exactly that many days later. Shows the counts ("3 of 9") next to the percent, because the groups are tiny | `admin.retention` from `profiles`, `sets` |
| Challenges | Created per day, completed, acceptance rate (accepted invites out of sent invites), average participants | `admin.challenges` from `battles`, `battle_participants` |
| Notifications | Users with push on (at least one active token) and off. Counts only, never tokens | `admin.notifications` from `push_tokens`, `devices` |
| Free-tier usage | Database size, connections, and cron failures from the database; Supabase, Expo, Resend, and Vercel usage from a server-side Edge Function | `admin.usage` and the `admin-usage` Edge Function |
| Reports | Open reports with Dismiss, Reset name, Remove | `admin.reports` and `admin.resolve_report` wrapping `private.report_queue` and `private.resolve_report` (own PR after RFC 0010) |

RFC 0013 has merged to `dev`, so the sync-health section can ship in the first admin implementation against current `dev`. The reports section ships as its own pull request after RFC 0010. The page shows only the sections that exist.

### Free-tier usage and #169

[#169](https://github.com/jackroseman/pushup-counter/issues/169) lists limits for Supabase, Expo, Resend, Vercel and GitHub Actions. Some can be read from the database alone (database size, connections, cron failures) and come from `admin.usage`. The rest need an API key with account-level access:

- Supabase egress, monthly active users and Edge Function invocations come from the Supabase Management API.
- Expo build counts and monthly active users on updates come from Expo's API.
- Resend sends come from Resend's API.
- Vercel usage comes from Vercel's API.

Those keys stay server-side only. A Supabase Edge Function, `admin-usage`, holds them, checks that the caller is an admin, talks to the APIs, and returns ready-made numbers. The page displays those numbers and never receives a key. The function does not calculate product metrics; it only formats what each vendor API already reports, plus the database-only figures from `admin.usage` if it is convenient to return them in one payload.

The keys are stored as Edge Function secrets on the staging project and on the production project, not in Vercel, not in the repo, and not in the admin bundle. This RFC lists only the secret names:

- `SUPABASE_MANAGEMENT_TOKEN`
- `EXPO_TOKEN`
- `RESEND_API_KEY`
- `VERCEL_TOKEN`

A Vercel serverless function could also hold these keys, but it would put them in the Vercel project, which breaks the rule that only anon keys go to Vercel. The Edge Function keeps that rule intact. Pull-request CI never receives these secrets.

The function refuses a caller who is not an admin, and its response never includes the secret values, tokens, or raw vendor payloads that would leak a key.

## Data model and RPC/view changes

This RFC adds one migration, plus the `admin-usage` Edge Function. The metric math lives in these functions, and the page does no calculation.

- Table `private.admins(user_id uuid primary key references auth.users on delete cascade)`. No grants to any API role.
- `private.is_admin() returns boolean`.
- Schema `admin`. Role `admin`, granted to `authenticator`. No `USAGE` or `EXECUTE` for `anon` or `authenticated`.
- Functions in `admin`, `security definer`, `set search_path = ''`, each beginning with the `private.is_admin()` check, granted to the `admin` role only:
  - `admin.overview(p_days int default 30)`
  - `admin.daily(p_days int default 30)`: active users, sets, reps and new users per day
  - `admin.retention()`
  - `admin.challenges(p_days int default 30)`
  - `admin.notifications()`
  - `admin.sync_health(p_days int default 30)`
  - `admin.usage()`
  - `admin.reports()` and `admin.resolve_report(p_report bigint, p_action text, p_note text default null)`, which wrap RFC 0010's `private.report_queue` and `private.resolve_report` (own PR after RFC 0010)
- `p_days` is clamped in the database to 1 to 365.
- A Custom Access Token hook that sets the JWT role to `admin` only when `private.is_admin()` is true.
- `admin` inherits `authenticated`, so an admin who also uses the iPhone app is not locked out of app tables, RPCs or views. No grant on an existing app object changes.
- Edge Function `admin-usage`, admin-gated, holding only the named secrets above.

Existing apps are unaffected, other than that inheritance. Old builds never call the new functions. Metrics are computed live from the base tables. At today's size that is cheap. If it gets slow, add snapshots later (Alternatives).

## Testing

Database tests (in `supabase/tests`) assert decisions:

- `anon` has no `USAGE` on schema `admin` and no `EXECUTE` on any function in it.
- A signed-in app user (`authenticated`, not in `private.admins`) is denied by every admin function and cannot select any admin view. The failure is a permission error (or `not authorized` from the `is_admin` gate if a test calls the function as a definer bypass). The test must not accept empty data as "denied."
- An admin user (JWT role `admin`, row in `private.admins`) gets data.
- Removing a user from `private.admins` revokes access on the next function call, even if a leftover token still says `role=admin`.
- A user with JWT role `admin` can still read app tables through row-level security and call existing app RPCs.
- A set at 11:59 PM and one at 12:01 AM New York time land on different days, across the daylight saving change.
- Active-user windows count a user once per day however many sets they log, and do not count deleted users. Activity is "logged at least one set that day."
- Retention counts only users who signed up that day, and reports the group size.
- Users with only disabled push tokens count as notifications off. No function returns a token.
- The access-token hook issues `role=admin` only for users on the list.
- `p_days` outside 1 to 365 is clamped.
- `admin-usage` refuses a non-admin, returns figures without any secret value, and is tested with the vendor APIs mocked.
- A CI guard lists every function in schema `admin` and fails if its body does not call `private.is_admin()`, if it has no matching test in `supabase/tests`, or if `anon` or `authenticated` has any grant on the schema, function, or view.

Web tests (run by `npm --prefix web run check` and by `admin-check`): each page state renders the right text with mocked calls, including Sign in with Apple, cancelled sign-in, and "No access"; the bundle scan fails on a planted `service_role` string and on a planted usage-secret name used as a value; the page makes no calculations (a test feeds numbers and asserts they are shown as given); Playwright captures 390x844 and 1280x800 and fails on a layout regression in the mocked Metrics and sign-in views.

Manual check on the staging dashboard: sign in with an admin Apple ID, sign in with a non-admin Apple ID, visit `/admin` signed out, confirm the STAGING badge, and confirm `/i/<code>` and `/.well-known/apple-app-site-association` still return the same as before. Repeat sign-in on the production dashboard after the first production deploy, and confirm the PRODUCTION badge and that the page reads production data only.

## Rollout and migration

- No iPhone build and no OTA. The only app-facing change is the `admin` role inheriting `authenticated`, which does not change the native fingerprint.
- The migration and the Edge Function land on staging when the work merges to `dev` and on production when the release merges to `main`. The migration only adds objects.
- One-time API setting, on staging first and then production: add `admin` to Exposed schemas in the Data API settings. Without this, `supabase.schema('admin')` fails with PGRST106. Local development gets the same list in `supabase/config.toml`. This setting does not grant permissions. Grants still come only from the migration.
- One-time Apple setup, on staging first and then production: add the Services ID website domains and return URLs listed above, add the dashboard origins to each project's Auth redirect allowlist, and turn on the Apple provider in Supabase Auth. The Apple private key stays in Supabase Auth settings only. The apex `reproyale.app` is already attached to the Vercel project. This RFC does not attach `admin.reproyale.app` or `admin-staging.reproyale.app`, and does not change redirects or DNS. Until those subdomains and the apex are fully pointed, use the current `vercel.app` hosts listed above.
- The staging dashboard deploys when the work merges to `dev`. The production dashboard deploys when the release merges to `main`.
- One-time admin setup, by Jack: add his Auth user id to `private.admins` on staging first, then on production. Prod data is not touched by any other step.
- One-time secret setup, with Jack's OK because it writes hosted secrets: set the four named Edge Function secrets on staging, then on production. Values never go in the repo or in chat.
- Run `blast-radius` on the migration at implementation time. The expected safety fact is that the migration only adds a private table, an `admin` schema, an `admin` role, and new functions, and does not change any grant on an existing app object.
- The reports queue ships later, in its own pull request after RFC 0010.

## Alternatives

- **Vercel protections (B, C):** cannot protect only `/admin`, and would break invite links and universal links. Rejected. Jack is not moving off Hobby for this.
- **Email and password (A):** not chosen. Jack asked for Sign in with Apple.
- **A Vercel serverless function holding usage API keys:** would work, and the keys would not go to the browser, but it would put those secrets in the Vercel project. Rejected in favor of a Supabase Edge Function, which keeps the rule that only anon keys go to Vercel.
- **A Vercel serverless function with a service-role key for metrics:** rejected. Metrics come from admin-gated database functions called with Jack's session.
- **Daily snapshot table:** keeps history and is fast at scale, but needs a scheduled job and storage, and the base tables already hold the history. Add it only if live queries get slow.
- **A multi-page admin app or an admin framework:** Jack asked for one simple page.
- **Subtract instead of add:** keep running SQL by hand. That is today's problem.
- **`public.admin_*` functions, granted to `authenticated`, with only an `is_admin()` body check:** rejected. That would leave the app's `authenticated` role able to invoke admin functions. Jack wants those roles revoked from admin objects.
- **Copying Supabase's "grant ALL to anon and authenticated" snippet for the custom schema:** rejected. It would collapse the permission tier.
- **A "before user created" hook that blocks unknown Apple sign-ins:** rejected. It is project-wide and would block new app users.
- **A GitHub Action that deploys with a Vercel token:** unnecessary, and that token must never be available to pull-request workflows. Vercel's Git integration already deploys `web/` from `dev` and `main`.
- **Community challenge authoring in this RFC:** deferred. Jack paused it and will design how challenges are made in the challenges work (#92, #93).
- **A separate authenticator app code (TOTP) after Sign in with Apple:** not chosen. The Apple ID's own 2FA is enough.

## Open questions

None. All questions are answered. The decisions are in the Decision log. The production dashboard is `https://admin.reproyale.app`, the staging dashboard is `https://admin-staging.reproyale.app`, and the public site is `https://reproyale.app`. Until those subdomains and the apex are fully pointed, the current hosts remain `https://reproyale.vercel.app/admin` and `https://reproyale-git-dev-jackrosemans-projects-691b3798.vercel.app/admin`.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-12-02 | Dashboard lives at `/admin`, only Jack can access it | Jack |
| 2026-12-02 | Single-page React app, kept simple, inside the existing `web/` app and its CI | Jack |
| 2026-12-02 | Stay on Vercel's Hobby plan. No Pro, and no Vercel Password Protection | Jack |
| 2026-12-02 | The dashboard must look really good on mobile, and is used on iPhone Safari as much as on desktop | Jack |
| 2026-12-02 | Two deployments, like the app: staging from `dev` (staging Supabase), production from `main` (prod Supabase) | Jack |
| 2026-12-02 | CI/CD runs when the admin app is updated: checks on the pull request, staging deploy from `dev`, production deploy from `main` | Jack |
| 2026-12-02 | Admin functions are clearly identified, live in an `admin` schema, and are a separate permission tier from the app. The app's `anon` and `authenticated` roles have no access | Jack |
| 2026-12-03 | Sign-in is Sign in with Apple, not email and password | Jack |
| 2026-12-03 | Jack adds the first admin in the Supabase dashboard, staging first | Jack |
| 2026-12-03 | An active user is someone who logged at least one set that day | Jack |
| 2026-12-03 | Usage panels that need a secret API key are in scope. The secret stays on the server, never in the browser | Jack |
| 2026-12-03 | The reports queue ships as its own pull request after RFC 0010 | Jack |
| 2026-12-03 | The staging and production dashboards use custom subdomains | Jack |
| 2026-12-03 | Community challenge authoring (#92, #93), including drafts, promote, sync conflicts, live edits, and sponsored rewards, is out of scope and will be designed with the challenges work | Jack |
| 2026-12-03 | No separate authenticator app code. Sign in with Apple already uses the Apple ID's own 2FA | Jack |
| 2026-12-03 | Production dashboard at `admin.<domain>`, staging dashboard at `admin-staging.<domain>`, once a custom domain is bought. Nothing is registered or attached until Jack says to | Jack |
| 2026-12-03 | Until then, production is `https://reproyale.vercel.app/admin` (the current privacy-policy site) and staging is the free `dev` branch alias `https://reproyale-git-dev-jackrosemans-projects-691b3798.vercel.app/admin`. Subdomains of `vercel.app` are not available on this project | Jack |
| 2026-12-03 | Jack bought `reproyale.app` at 9:16 AM ET and attached it to the Vercel project `reproyale`. Production dashboard is `https://admin.reproyale.app`, staging is `https://admin-staging.reproyale.app`, and the public site is `https://reproyale.app`. Until those subdomains and the apex are fully pointed, the current vercel.app hosts remain | Jack |
| 2026-12-03 | Accepted (PR #174 merged). | Jack |
| 2026-12-03 | Implementation part 1: the locked-down `admin` schema, allowlist, gate, token hook and `admin.overview`. Deviation: the `admin` role inherits `authenticated` instead of being `NOINHERIT` with additive grants. Without it an admin's own app account loses table access, because row-level security policies and helper functions are granted to `authenticated`. The `admin` schema is still granted to the `admin` role only. | Grok Bot |
| 2026-12-03 | Implementation part 2: `admin.daily`, `retention`, `challenges`, `notifications` and `sync_health`. Deviation: sync health does not show "sets still waiting in the outbox", because the server cannot see a set that has not arrived. It shows refused sets nobody has dismissed and sets that arrived over an hour late instead. A set counts as first try when it arrived on the phone's first attempt, out of builds that report attempts. Retention only counts a cohort once the later day is over. | Grok Bot |
| 2026-12-03 | Implementation part 5: Sign in with Apple and live metrics on `/admin`. Deviation: `vercel.json` headers are static, so the CSP `connect-src` names both Supabase projects. The build pins which one a deployment uses (production builds read production, all others read staging) and fails on a mismatch. Free-tier usage stays "Not connected yet" until part 3 | implementation |
