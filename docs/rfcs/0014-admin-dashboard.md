---
rfc: 14
title: "Admin dashboard for platform metrics"
status: In review
author: "Rep Royale assistant"
created: 2026-12-02
updated: 2026-12-02
issues: [96]
owner: "Jack Roseman"
---

# RFC 0014: Admin dashboard for platform metrics

## In plain words

Jack gets a private admin site with two versions, like the app. A staging dashboard updates when work merges to `dev`, and talks only to the staging database. A production dashboard updates when a release merges to `main`, and talks only to the production database. Both work well on an iPhone in Safari, and on a desktop. Each page shows a clear STAGING or PRODUCTION badge so you always know which one you are on.

The site shows how the platform is doing: how many people use the app, how many are active each day, how many sets and reps they log, how challenges are going, whether sets are reaching the server (including how many are still waiting or failed), and how close the free services are to their limits. Later, after community challenges are designed, the staging dashboard is also where Jack writes those challenges, tries them on staging, and then promotes them to production.

Nobody else can open it. You sign in with an email and password that only Jack has. Admin data lives in its own database schema, with its own permission tier, separate from the app. A normal signed-in app user cannot call or read those functions. The page only displays what the database calculates, and it never holds a secret key.

## Summary

Add a single-page React app at `/admin`, built from a new `web/admin/` folder inside the existing `web/` Vercel project, with two deployments on the Hobby plan:

- The staging dashboard deploys from `dev`, uses the staging Supabase project, and is where Jack previews metrics and authors community challenges.
- The production dashboard deploys from `main`, uses the production Supabase project, and is where Jack watches live metrics and live community challenges.

Each deployment signs in with that project's Supabase Auth and calls admin-only database functions. Those functions and views live in a dedicated `admin` Postgres schema and are a separate permission tier from the app. The app's `anon` and `authenticated` roles have no access to that schema. Only an authenticated user who is on `private.admins` can use it, and the database enforces that on every call. The page holds only the public (anon) Supabase key. No secret key goes to Vercel.

A later Challenges tab on the same page is where Jack writes community challenges ([#92](https://github.com/jackroseman/pushup-counter/issues/92)), publishes them on staging, and then promotes them to production. That work waits for #92's own RFC, which does not exist yet. Metrics ship first.

The layout is mobile-first. Jack will use this in iPhone Safari as much as on a desktop.

Vercel's own password and login protection can't do this job. On the Hobby plan, password protection isn't available, and the protections that are available cover the whole domain. They would also lock out the public invite page and the `apple-app-site-association` file that universal links need.

## Problem and evidence

Today the only way to see how the platform is doing is to run SQL against production by hand. [#96](https://github.com/jackroseman/pushup-counter/issues/96) records it: answering "how many users do I have" took a manual query (9 users on Nov 28, 2026). Jack's request, verbatim:

> Can you create an FR for an admin dashboard that shows things like daily active users and metrics across the platform based on the prod data. The app would live in the same repo but deployed to vercel. Ideally not open to the internet and only accessible to me

Comments on #96 add more scope:

- How many users have notifications on versus off, counted in the database and never by showing tokens.
- A reports queue for [RFC 0010](0010-report-and-block-users.md) ([#153](https://github.com/jackroseman/pushup-counter/pull/153)), with Dismiss, Reset name and Remove.
- Set sync health from [RFC 0013](0013-reliable-set-sync.md) ([#171](https://github.com/jackroseman/pushup-counter/issues/171)), including success rate, waiting sets, and failed sets.
- Usage against free-tier limits, which [#169](https://github.com/jackroseman/pushup-counter/issues/169) needs for launch.

Jack's later instructions, all in this RFC:

- The dashboard lives at `/admin`, is password protected, and only he can open it.
- It must look really good on mobile too.
- There should be a dev and a prod version, like the app.
- It should have CI/CD that runs when the admin app is updated.
- Admin functions should be clearly identified as such, and are totally separate from app functions, with different permissions.

On the RFC PR, Jack also asked for this page to be where community challenges are created and then taken live, first on staging and then in production:

> I also think the admin app is the place to create cross app challenges and go live with them to staging and then production. Find the cross app challenges GitHub issue.

That issue is [#92](https://github.com/jackroseman/pushup-counter/issues/92) ("Community challenges anyone can opt into"). [#93](https://github.com/jackroseman/pushup-counter/issues/93) (brand-sponsored rewards) builds on it. Neither has an RFC yet; both are still labeled `rfc-needed`.

## Goals and non-goals

**Goals**

- Two deployments of one page at `/admin`, reachable only by Jack: staging from `dev`, production from `main`.
- A mobile-first layout that works on iPhone Safari (375pt and up) and on a desktop, in the Rep Royale dark style.
- Core metrics: users, sign-ups, daily/weekly/monthly active users, sets, reps, challenges, retention, notifications on or off.
- Set sync health from RFC 0013, including first-try success rate, sets still waiting, and sets the server turned down.
- Free-tier usage panels that the database can answer on its own.
- The reports queue from RFC 0010, using that RFC's reviewer functions.
- All business logic in database functions. The page formats and lays out.
- Admin RPCs and views live in the `admin` schema, clearly named, with a permission tier separate from the app.
- The code lives in `web/admin/`, passes CI, and deploys with the existing Vercel project on the Hobby plan.
- After #92's RFC is accepted, the staging dashboard can create and edit community challenges, publish them to staging, and promote them to production, without a secret key on Vercel.

**Non-goals**

- No multi-page admin framework, no URL router, no UI kit, no chart library. A tab switcher is client state on the same page.
- No secret key on Vercel, and no Vercel serverless function that reads prod data.
- No Vercel Pro, and no Vercel Password Protection.
- No editing of users or of private friend challenges. Community-challenge authoring is a later phase, after #92's RFC.
- This RFC does not invent the community-challenge data model, scoring, opt-in rules, or brand rewards. Those belong in #92's RFC, and brand rewards in #93's.
- No historical snapshots in the first version (see Alternatives).
- No usage numbers for services whose only API needs a secret (see question 5).
- No change to the iPhone app in the metrics phase, so no native build and no OTA then. Community challenges will need an app change; that is for #92.

## User experience

The dashboard is used on iPhone Safari as much as on a desktop. The layout is mobile-first: a single column of section cards on phones (a section may use a two-column tile grid for compact numbers), and a multi-column grid on desktop. A sticky top bar holds the brand, a STAGING or PRODUCTION badge, Sign out, and a Metrics / Challenges tab switcher. Charts stay readable at 375pt width. Every control is at least 44pt tall. The page honors safe-area insets. Dark mode matches the Rep Royale style guide.

Mockups are labeled MOCKUP (the amber bar at the top is the label, not part of the product) and use placeholder numbers. They follow the look of the live web pages (`web/lib/render.js`) and the app tokens (`src/ui/tokens.ts`) at commit `c985088`: black background, `#111113` cards with a 10% white border and 16 px radius, 28 px bold titles, the app icon, pill buttons, and green for good states. The reference below is a render of the live support page, traced from `web/lib/render.js` and `web/public/support/index.html`. Admin frames add only what this RFC proposes: the sign-in form, the sticky bar and tabs, the environment badge, metric cards, bars, a table, and a later community-challenge editor. No admin screen exists today.

**Today (REAL render of `/support` at `c985088`, for style reference)**

![Live support page](assets/0014/current-legal-page.png)

**Sign-in on a phone (MOCKUP), staging dashboard**

![Sign-in on a phone](assets/0014/mockup-signin-phone.png)

**Metrics on a phone (MOCKUP, placeholder values), staging dashboard**

Includes set sync health: first-try success rate, waiting, and failed.

![Metrics on a phone](assets/0014/mockup-metrics-phone.png)

**Challenge authoring on a phone (MOCKUP, later phase, placeholder copy), staging dashboard**

Traced from the same `web/lib/render.js` styles at `c985088`. The list, fields and dates are invented so the layout can be reviewed; they are not real challenges. The caption on the frame says so. The fields themselves are examples until #92's RFC names the real ones.

![Challenges on a phone](assets/0014/mockup-challenges-phone.png)

**Metrics on a desktop (MOCKUP, placeholder values), production dashboard**

![Metrics on a desktop](assets/0014/mockup-metrics-desktop.png)

What changed from today: a new sign-in form, a new dashboard with a sticky Metrics / Challenges switcher, a STAGING or PRODUCTION badge, mobile and desktop layouts, and a later community-challenge editor with draft, staging and production steps. Fonts, colors, card style and button style are reused from the live pages.

Step by step:

1. Jack opens the staging dashboard or the production dashboard at `/admin`. The top of the sign-in screen already shows STAGING or PRODUCTION. If he has no session he sees the sign-in form (email, password, Sign in).
2. After sign-in the Metrics tab asks the database for each section. Each section shows a spinner while it loads, then its numbers.
3. One control sets the range: 7, 30 or 90 days. There is also a Refresh (the range control and Sign out are in the sticky bar).
4. The Metrics tab is one scroll, in this order: Overview, Daily active users, Set sync health, Retention, Challenges, Notifications, Free-tier usage, and Reports.
5. To write a community challenge, Jack uses the Challenges tab on the **staging dashboard** (it talks only to the staging database). He saves a draft, opens it on staging, and, when it looks right, presses Promote to production. A confirm step names the title and the dates before anything is written to production. He can also unpublish a challenge that is live only on staging.
6. To follow a challenge after it is in production, or to unpublish it there, he uses the Challenges tab on the **production dashboard**. That deployment talks only to the production database. The page never talks to both databases at once.

States:

- **Wrong password:** "Email or password is incorrect."
- **Signed in, not an admin:** "No access" and a Sign out button. The page never shows any numbers, and the database refused them anyway.
- **A section fails to load:** that section shows "Couldn't load this. Try again." and the rest still work. This is the same copy the app uses.
- **No data yet:** "No data yet" in that section. Numbers never show a phone-local or made-up placeholder.
- **Session expires:** back to the sign-in form.
- **Environment badge:** a "STAGING" (amber) or "PRODUCTION" pill in the sticky bar, and on the sign-in screen, so Jack can tell which database he is looking at. Pull-request preview deployments of the web app also read staging and show STAGING.
- **Community challenges, empty:** "No community challenges yet." and a New challenge button.
- **Community challenges, missing schema:** if #92 has not landed on this database, the tab says so and offers no form.
- **Promote confirm:** Promote "Most push-ups in January" (January 1 to 31) to production? with Promote and Cancel.
- **Promote blocked:** if the production copy would change a challenge that already has people in it, the database refuses and the page shows that reason. It does not invent a merge.
- **Wrong environment:** the production dashboard can list and unpublish production challenges, but it does not offer "Open on staging". Creating and first publishing happen on the staging dashboard.

## Proposal

### Where it lives

A new folder, `web/admin/`, with its own `package.json`: Vite, React, TypeScript, `@supabase/supabase-js`. There is no URL router: the page is one component tree with a Metrics tab and a Challenges tab.

- It builds into `web/public/admin/`. That folder is generated and git-ignored, the same way the build already regenerates `public/*.html`.
- `web/vercel.json` gets a rewrite so `/admin` serves `admin/index.html`, plus response headers for `/admin`: `X-Robots-Tag: noindex`, `Cache-Control: no-store` and a Content-Security-Policy that allows scripts only from the site itself and network calls only to the Supabase project for that deployment.
- The Vercel `installCommand` and `buildCommand` also install and build `web/admin/`. The existing `ignoreCommand` already watches everything under `web/`.
- Each deployment reads `SUPABASE_URL` and `SUPABASE_ANON_KEY` for its own environment (see the next section). They are public values, so putting them in the browser bundle is what Supabase intends. No secret key is added.

The invite page, legal pages and `apple-app-site-association` stay public and untouched.

### Two deployments, like the app

The admin site follows the same dev/prod split as the iPhone app and as today's web project.

| Dashboard | Git branch | Supabase project | Environment badge | What Jack uses it for |
| --- | --- | --- | --- | --- |
| Staging | `dev` | staging | STAGING (amber) | Metrics against staging data, and later challenge drafts and first publish |
| Production | `main` | production | PRODUCTION | Live metrics, and later live challenges and unpublish |

Recommended hosting, on the existing Hobby project, with no new paid plan:

- Production environment (the `main` branch) already points at production Supabase. After this work, `https://reproyale.vercel.app/admin` is the production dashboard.
- Preview environment already points at staging Supabase. Merges to `dev` update a durable branch URL (Vercel provides one for the `dev` branch). That URL's `/admin` is the staging dashboard.
- Pull request previews also read staging, which is what we want when testing an admin change.

Both deployments hold only the anon key for their own project. Question 7 asks whether you want a shorter URL (a second Hobby project, or a custom domain) instead of the `dev` branch URL.

The page itself never talks to both databases. Promoting a challenge to production is a GitHub Action, not a browser call (see Community-challenge authoring).

### CI and CD

Jack asked for CI/CD that runs when the admin app is updated. This follows the repo's existing patterns, including the guard that pull-request code never gets deploy secrets.

**On pull requests** that touch `web/admin/**`, the admin build output, the admin Playwright fixtures, `web/scripts/check.js`, or the workflow file itself, a path-filtered workflow (`.github/workflows/admin.yml`) runs:

1. Lint
2. TypeScript type-check with strict mode
3. Unit tests for formatting helpers and for each page state (signed out, not an admin, loading, error, empty, loaded) with the database calls mocked
4. A production build into a temporary folder
5. A scan of that build that fails if it contains `service_role`, any other secret-key marker, or a Supabase key that is not the anon/publishable one
6. Playwright screenshots of the mocked Metrics and sign-in views at 390x844 and 1280x800, so a mobile or desktop layout regression fails the check

This workflow does not receive `EXPO_TOKEN`, `SUPABASE_ACCESS_TOKEN`, Vercel tokens, or any other deploy secret. The same rule as `eas-ship.yml` and `supabase-deploy.yml`: pull-request code never gets those secrets.

The job that reports the status has a stable name, `admin-check`. When a pull request does not touch those paths, `admin-check` still runs and exits 0 with "no admin changes", so it can be a required check without blocking app-only pull requests. Do not rename it without updating branch protection. Do not rename the existing required `checks` job either.

`npm --prefix web run check` (already run by the required `checks` job, and by the Vercel build) is also extended to install `web/admin/` and run the lint, type-check, unit tests, build, and bundle scan, so a shared `web/` change still covers the admin app. The Playwright screenshots stay in the path-filtered `admin-check` so app-only PRs do not pay for a browser install.

**On merge to `dev`**, Vercel's existing Git integration deploys the staging dashboard (Preview env vars, staging Supabase). **On merge to `main`**, it deploys the production dashboard (Production env vars, production Supabase). We do not add a GitHub Action that runs `vercel deploy` with a Vercel token, because that token would have to stay off pull requests, and Vercel already ships everything under `web/` on those branches.

Changes under `web/` still do not ship an OTA or an iPhone build, because CI's `should-ship` ignores `web/**`.

**Database side.** Admin RPCs and views are ordinary migrations under `supabase/migrations/**`. They go through the existing [Supabase deploy](../../.github/workflows/supabase-deploy.yml) workflow: a push to `dev` applies them to staging, a push to `main` applies them to production. That workflow never runs on pull requests. Real database tests live in `supabase/tests` and run in the required `checks` job as `npm run test:db` (PGlite, no hosted secrets). A CI guard in that suite fails if any function in the `admin` schema lacks the admin gate, if any function in that schema lacks a real test, or if `anon` or `authenticated` has any grant on the schema, its functions, or its views.

### Access design

Options, weighed against the requirement "password protected, only Jack":

| Option | Works for `/admin` only? | Password? | Cost and fit |
| --- | --- | --- | --- |
| **A. Supabase Auth email + password, admin allowlist checked in the database (recommended)** | Yes. Protection is in the data, not the URL | Yes | Free. No secret on Vercel. The database refuses non-admins, so a leaked page or bundle shows nothing |
| B. Vercel Password Protection | No. Covers the whole project or deployment | Yes | Not available on Hobby. Pro is $20 a month per protected project. Locks out the public invite page and `apple-app-site-association` |
| C. Vercel Authentication ("All Deployments") | No. Whole domain | No, a Vercel login | Free, but locks out invite links and universal links for everyone else. "Standard Protection" leaves production open |
| D. Sign in with Apple on the web, same account Jack uses in the app | Yes | No password, Apple sign-in | Needs an Apple Services ID and web redirect setup. Would mix the app account with the admin permission tier. Rejected as the first method (see Permission tier) |
| E. Home-made shared password in a Vercel function or env var | Yes | Yes | A shared secret on Vercel and hand-rolled session code. Rejected |
| F. Firewall rule restricting `/admin` by IP | Yes | No | Home IPs change, and it hides the page without protecting the data. Optional extra layer only |

Vercel facts are from [Vercel's Deployment Protection docs](https://vercel.com/docs/deployment-protection), checked Dec 2, 2026. The project stays on Hobby.

**Recommended: A.** How it works:

- The email provider is on only to support Jack's admin user. A "before user created" Auth hook rejects any email sign-up whose address is not already on `private.admins`.
- After sign-in, a Custom Access Token hook looks up `private.admins`. If the user is on the list, the hook sets the JWT `role` claim to `admin`. If not, the role stays `authenticated`.
- The page then calls `admin` schema functions with that session. The database still checks `private.is_admin()` on every function.
- A user who is signed in but not an admin sees "No access". The API roles used by the app cannot call the functions anyway.

### Permission tier

Admin functions are totally separate from app functions and have a different permission tier.

All admin RPCs and views live in a dedicated `admin` Postgres schema, not in `public`. The page calls them as `supabase.schema('admin').rpc('overview', ...)`. Names inside the schema do not repeat the `admin_` prefix: `admin.overview`, `admin.daily`, `admin.sync_health`. That is clearer than `public.admin_overview`, and it lets us revoke the app's roles from a whole schema at once.

We considered putting `admin_*` functions in `public` instead, to avoid exposing a custom schema through PostgREST. That is a real constraint: PostgREST only serves schemas listed in Exposed schemas, so staging and production each need a one-time Dashboard change (Data API settings), and local development needs `admin` added to `[api] schemas` in `supabase/config.toml`. We still choose the `admin` schema, because Jack's rule is a separate permission tier with the app's `anon` and `authenticated` roles revoked. Functions in `public` would have to grant `EXECUTE` to `authenticated` for the dashboard to call them, which would give every signed-in app user the right to invoke them (even if the body then raised an error). A separate schema plus a separate JWT role avoids that.

Do not copy [Supabase's custom-schema grant snippet](https://supabase.com/docs/guides/api/using-custom-schemas), which grants `USAGE` and `ALL` to `anon` and `authenticated`. That would undo this tier.

How the tier is enforced:

- A Postgres role `admin` (`NOLOGIN`, `NOINHERIT`), granted to `authenticator` so PostgREST can `SET ROLE admin` when the JWT says so.
- `GRANT USAGE` on schema `admin`, and `GRANT EXECUTE` on its functions, only to the `admin` role. `service_role` may also receive `EXECUTE` so the Promote Action can call `admin.upsert_community_challenge` with a server credential. No other API role can.
- `REVOKE ALL` on schema `admin`, and on every function and view in it, from `public`, `anon`, and `authenticated`. Default privileges in the schema keep it that way.
- `private.admins` is the allowlist. The Custom Access Token hook issues `role=admin` only for users on that list.
- Every function in `admin` still begins with a `private.is_admin()` check and raises `insufficient_privilege` otherwise. This is the second gate. It covers a leftover token after someone is removed from the list, a hook bug, and a direct SQL call.
- The page calls functions, not views. Views in `admin` may exist for use inside those functions, but they are not granted to any API role.
- The admin Auth user is the email-and-password dashboard account, not the Apple account Jack uses in the iPhone app. Do not put an app user on `private.admins`. If you did, that user's app JWT would become `role=admin`, and the app's RPCs (granted only to `authenticated`) would start failing for them.

The staging project and the production project each have their own Auth and their own `private.admins` row. The same email can be created in both, but they are two users.

### Community-challenge authoring (later, after #92)

This section is an intent, not a data model. #92's RFC will name the fields, scoring, opt-in rules, and how a community challenge appears in the iPhone app. This RFC only decides where Jack authors them and how they move from staging to production.

Jack writes and first publishes on the staging dashboard, which talks only to staging. When a challenge looks right, he presses Promote to production. A confirm step shows the title and the dates. A GitHub Action, not the browser and not Vercel, reads the challenge **definition** from staging and upserts that definition into production by calling `admin.upsert_community_challenge` on production. People, sets, and results are not copied. After it is live, Jack follows it (and can unpublish it) on the production dashboard.

Promotion is one direction, staging to production. It is not the existing "Sync staging from production" job, which copies the other way and empties staging tables. The two jobs must stay separate. The sync script will need a rule, the same way it already keeps staging-only detector configs: a staging-only draft must survive a sync (question 9).

```mermaid
sequenceDiagram
    autonumber
    participant S as Staging dashboard
    participant SD as Staging database
    participant A as Promote Action
    participant PD as Production database
    participant P as Production dashboard

    S->>SD: Save draft / publish on staging (admin function, Jack's session)
    SD-->>S: Stored
    S->>S: Jack confirms Promote to production
    Note over S,A: The browser does not call production.<br/>A GitHub Action holds the production access, not Vercel.
    A->>SD: Read this challenge's definition only
    A->>PD: admin.upsert_community_challenge(...) on production
    PD-->>A: Accepted or refused (already has participants, conflict, ...)
    P->>PD: List live production challenges
    PD-->>P: Definitions and counts, no secret key in the page
```

Once #92 exists, the `admin` schema also gets:

- `admin.list_community_challenges()` and `admin.get_community_challenge(id)`
- `admin.upsert_community_challenge(...)` for create and edit of the definition. The staging copy is the one Jack edits. The production copy of this function is what the Promote Action calls; it refuses a change that would rewrite a live challenge with participants, unless #92 later defines a safe edit (question 8).
- `admin.set_community_challenge_status(id, status)` for draft, live, and unpublished, on the current project only.

Community challenges get a stable public id (and a content hash or updated-at), decided in #92.

The sync script is updated as part of the #92 implementation: it keeps a staging-only draft or staging-live row when production does not yet have that id; it keeps a staging row that production has, if the staging row is newer and still a draft (question 9); and it never copies participants or results from staging to production.

Promote never uses that sync script.

`private.admins` on staging is already at risk in a sync if it is emptied, because the staging admin user is not a copied Apple user. The #92 work (and the first admin migration) should keep `private.admins`, and any staging-only admin Auth user, the way the test bot is kept today.

The Promote Action uses a production credential that never goes to the browser or to Vercel (the existing `SUPABASE_ACCESS_TOKEN` pattern, or a production-only secret in a GitHub environment that can write only through that upsert function). The Action sends the challenge definition as arguments to the function; it does not run arbitrary SQL against production. Logs print the public id and a success or error, never row bodies, because the repo is public. This Action runs on `workflow_dispatch` or as a push-only job, never on a pull request.

### Metrics

All days are New York days by default (`America/New_York`, Jack's zone). A user is **active** on a day if they logged at least one set that day. The app does not record app opens by day, so a user who opened the app but did not log a set is not counted. `devices.last_seen_at` only keeps the latest time, not a history (question 4).

| Section | What it shows | Source |
| --- | --- | --- |
| Overview | Total users, new users (week), active today / this week / this month, sets and reps (total and today) | `admin.overview` from `profiles`, `sets`, `reps` |
| Daily active users | Active users per day for the range, as bars | `admin.daily` from `sets` |
| Set sync health | Share of sets accepted on the first try, sets still waiting in the outbox, sets the server turned down, rejections per reason, upload time (median and slowest), average attempts per set, by app version | `admin.sync_health` from `sync_health_daily`, `set_rejections` (RFC 0013, now on `dev`) |
| Retention | Day 1, Day 7, Day 30: of the people who signed up that day, how many logged a set exactly that many days later. Shows the counts ("3 of 9") next to the percent, because the groups are tiny | `admin.retention` from `profiles`, `sets` |
| Challenges | Created per day, completed, acceptance rate (accepted invites out of sent invites), average participants | `admin.challenges` from `battles`, `battle_participants` |
| Notifications | Users with push on (at least one active token) and off. Counts only, never tokens | `admin.notifications` from `push_tokens`, `devices` |
| Free-tier usage | Database size against 500 MB, open connections against `max_connections`, cron job failures in the last 24 hours | `admin.usage` from `pg_database_size`, `pg_stat_activity`, `cron.job_run_details` |
| Reports | Open reports with Dismiss, Reset name, Remove | `admin.reports` and `admin.resolve_report` wrapping `private.report_queue` and `private.resolve_report` (RFC 0010) |

RFC 0013 has merged to `dev`, so the sync-health section can ship in the first admin implementation against current `dev`. The reports section is still blocked by RFC 0010 landing in this tree if it is not already present. Each lands as its own pull request as soon as its source exists, and the page shows only the sections that exist.

### Free-tier usage and #169

[#169](https://github.com/jackroseman/pushup-counter/issues/169) lists limits for Supabase, Expo, Resend, Vercel and GitHub Actions. Some can be read from the database alone (database size, connections, cron failures) and ship in the first version. The rest need an API key with account-level access:

- Supabase egress, monthly active users and Edge Function invocations come from the Supabase Management API.
- Expo build counts and monthly active users on updates come from Expo's API.
- Resend sends come from Resend's API.
- Vercel usage comes from Vercel's API.

None of these keys can go on Vercel. The proposal leaves those panels out of version 1 and shows a line per service, "Check in the service dashboard", with a link. Question 5 asks whether to feed them in later through a scheduled job that runs outside Vercel and writes plain numbers into a database table the dashboard reads.

## Data model and RPC/view changes

This RFC adds one migration. The metric math lives in these functions, and the page does no calculation.

- Table `private.admins(user_id uuid primary key references auth.users on delete cascade)`. No grants to any API role.
- `private.is_admin() returns boolean`.
- Schema `admin`. Role `admin`, granted to `authenticator`. No `USAGE` or `EXECUTE` for `anon` or `authenticated`.
- Functions in `admin`, `security definer`, `set search_path = ''`, each beginning with the `private.is_admin()` check, granted to the `admin` role only (and `service_role` where the Promote Action needs it):
  - `admin.overview(p_days int default 30)`
  - `admin.daily(p_days int default 30)`: active users, sets, reps and new users per day
  - `admin.retention()`
  - `admin.challenges(p_days int default 30)`
  - `admin.notifications()`
  - `admin.sync_health(p_days int default 30)`
  - `admin.usage()`
  - `admin.reports()` and `admin.resolve_report(p_report bigint, p_action text, p_note text default null)`, which wrap RFC 0010's `private.report_queue` and `private.resolve_report` (after RFC 0010, if not already present)
- `p_days` is clamped in the database to 1 to 365.
- A "before user created" Auth hook function that rejects email sign-ups for addresses that are not on the admin list.
- A Custom Access Token hook that sets the JWT role to `admin` only when `private.is_admin()` is true.

Community-challenge tables and functions are not specified here. They come from #92's RFC. This RFC only requires that those objects live in the `admin` schema, include a stable public id, an admin-gated upsert and status change, and a sync rule that does not throw away staging drafts.

Existing apps are unaffected: nothing existing changes, and old builds never call these functions. Metrics are computed live from the base tables. At today's size that is cheap. If it gets slow, add snapshots later (Alternatives).

## Testing

Database tests (in `supabase/tests`) assert decisions:

- `anon` has no `USAGE` on schema `admin` and no `EXECUTE` on any function in it.
- A signed-in app user (`authenticated`, not in `private.admins`) is denied by every admin function and cannot select any admin view. The failure is a permission error (or `not authorized` from the `is_admin` gate if a test calls the function as a definer bypass). The test must not accept empty data as "denied."
- An admin user (JWT role `admin`, row in `private.admins`) gets data.
- Removing a user from `private.admins` revokes access on the next function call, even if a leftover token still says `role=admin`.
- A set at 11:59 PM and one at 12:01 AM New York time land on different days, across the daylight saving change.
- Active-user windows count a user once per day however many sets they log, and do not count deleted users.
- Retention counts only users who signed up that day, and reports the group size.
- Users with only disabled push tokens count as notifications off. No function returns a token.
- Email sign-up is rejected by the hook for an address not on the list.
- The access-token hook issues `role=admin` only for users on the list.
- `p_days` outside 1 to 365 is clamped.
- A CI guard lists every function in schema `admin` and fails if its body does not call `private.is_admin()`, if it has no matching test in `supabase/tests`, or if `anon` or `authenticated` has any grant on the schema, function, or view.

Web tests (run by `npm --prefix web run check` and by `admin-check`): each page state renders the right text with mocked calls; the bundle scan fails on a planted `service_role` string; the page makes no calculations (a test feeds numbers and asserts they are shown as given); Playwright captures 390x844 and 1280x800 and fails on a layout regression in the mocked Metrics and sign-in views.

Manual check on the staging dashboard, and on a pull-request preview against staging: sign in as the admin, sign in as a non-admin account, visit `/admin` signed out, confirm the STAGING badge, and confirm `/i/<code>` and `/.well-known/apple-app-site-association` still return the same as before. Repeat sign-in on the production dashboard after the first production deploy, and confirm the PRODUCTION badge and that the page reads production data only.

When authoring lands, database tests also assert: a non-admin cannot upsert or promote; a normal app user is denied; promote writes the definition only and leaves participants and sets untouched; a promote onto a live production challenge with participants is refused (or follows #92's safe-edit rule); a staging sync keeps a staging-only draft; unpublished and live statuses are the only ways a challenge appears or disappears in the app.

## Rollout and migration

- No iPhone build and no OTA. The app code is untouched, so the native fingerprint does not change.
- The migration lands on staging when the work merges to `dev` and on production when the release merges to `main`. It only adds objects.
- One-time API setting, on staging first and then production: add `admin` to Exposed schemas in the Data API settings. Without this, `supabase.schema('admin')` fails with PGRST106. Local development gets the same list in `supabase/config.toml`. This setting does not grant permissions. Grants still come only from the migration.
- The staging dashboard deploys when the work merges to `dev`. The production dashboard deploys when the release merges to `main`. Pull requests get a preview that reads staging.
- One-time setup, by Jack or with his explicit OK because it writes to prod: turn on the Auth email provider, create Jack's admin user, add his user id to `private.admins`, and enable the two Auth hooks, on staging and then production (question 2). Prod data is not touched by any other step.
- Run `blast-radius` on the migration at implementation time. The expected safety fact is that the migration only adds a private table, an `admin` schema, an `admin` role, and new functions, and replaces no existing view or function.
- Community-challenge authoring rolls out later, in the #92 implementation: its migration, the admin functions above, the update to `sync-from-prod.mjs` so drafts survive a sync, and the Promote Action. Until then the Challenges tab is hidden or shows that it is not on this database yet.

## Alternatives

- **Vercel protections (B, C):** cannot protect only `/admin`, and would break invite links and universal links. Rejected. Jack is not moving off Hobby for this.
- **A Vercel serverless function with a service-role key:** simplest to build, but breaks the rule that only anon keys go to Vercel. Rejected.
- **Daily snapshot table:** keeps history and is fast at scale, but needs a scheduled job and storage, and the base tables already hold the history. Add it only if live queries get slow.
- **A multi-page admin app or an admin framework:** Jack asked for one simple page.
- **Subtract instead of add:** keep running SQL by hand. That is today's problem.
- **Apple sign-in on the web (D), using Jack's app account:** rejected as the first method, because admin permission is a separate tier and must not change the JWT role of an app user.
- **`public.admin_*` functions, granted to `authenticated`, with only an `is_admin()` body check:** rejected. That would leave the app's `authenticated` role able to invoke admin functions. Jack wants those roles revoked from admin objects.
- **Copying Supabase's "grant ALL to anon and authenticated" snippet for the custom schema:** rejected. It would collapse the permission tier.
- **A second Vercel project for the staging dashboard:** works on Hobby and can give a shorter URL. Not required, because the existing project already has Preview (staging) and Production (prod). See question 7.
- **A GitHub Action that deploys with a Vercel token:** unnecessary, and that token must never be available to pull-request workflows. Vercel's Git integration already deploys `web/` from `dev` and `main`.
- **Designing the community-challenge model in this RFC:** rejected. #92 still needs its own RFC for scoring, opt-in and the app experience. This RFC only places the authoring UI and the publish path.
- **Promoting by writing production from the browser or from Vercel:** rejected, because it needs a secret on Vercel or a second project's key in the page.
- **Using the existing staging sync to publish a challenge:** rejected. That job copies production into staging and empties staging tables.

## Open questions

1. **Sign-in method?** The dashboard needs a login that only Jack has.
   - Options: email and password (A); Sign in with Apple on the web (D); both
   - Recommended: email and password now, because it is the "password protected" login you asked for, needs no Apple setup, and keeps the admin account separate from your app account. Add Apple later only as a second method on the same admin user, not by putting your app user on `private.admins`.
2. **How is the first admin created?** It writes to the production database and Auth, so it needs your OK. Email sign-ups would otherwise be open to anyone.
   - Options: you create the user in the Supabase dashboard and I give you one SQL line to add its id to the admin list, on staging first; or I do it with your approval
   - Recommended: you do it in the Supabase dashboard, and the hook blocks every other email sign-up. I will check the hook also applies to dashboard-created users before relying on it, and fall back to turning the email provider on only while you create the user if it does not. Repeat on production when the release lands.
3. **Require a second step (authenticator app code) at sign-in?**
   - Options: password only; password plus authenticator code
   - Recommended: password plus authenticator code. The page holds production metrics and, later, account removal.
4. **What counts as an active user?** The app does not log app opens by day.
   - Options: logged at least one set that day (no app change); also count app opens (needs a small log table and an app change)
   - Recommended: logged a set, now. It measures people who use the product, and it needs no app release.
5. **Free-tier panels that need a secret API key (Supabase usage, Expo, Resend, Vercel).** None may go on Vercel.
   - Options: skip them and link to each dashboard; a scheduled job outside Vercel writes numbers into a database table the page reads; give the page a restricted read-only key
   - Recommended: skip them in version 1. Decide with #169 whether to add the scheduled job, which keeps every key off Vercel. Do not use the third option.
6. **Include the reports queue (Dismiss, Reset name, Remove) in the first version?** It acts on real accounts.
   - Options: include it once RFC 0010 ships; leave it out and keep using database functions
   - Recommended: include it as a separate pull request after RFC 0010, with a confirm step before Remove.
7. **What URL should the staging dashboard use?** Production can stay at `https://reproyale.vercel.app/admin`.
   - Options: the durable Vercel URL for the `dev` branch, on the existing project (Preview already points at staging); a second Hobby project with a shorter URL such as `reproyale-dev.vercel.app/admin`; a custom domain or subdomain if you have one
   - Recommended: the existing project and the `dev` branch URL, because the public site already lives there and no new project is required. A second project or a custom domain is only if you want a shorter address.
8. **Once a community challenge is live in production and people have joined, can Jack still edit it from `/admin`?**
   - Options: no edits after the first person joins, only unpublish; allow edits to title and description only; allow any edit, including dates and scoring
   - Recommended: no edits to rules or dates once someone has joined, and a confirm step for title or description. Changing the window or the goal after people are in would change a contest they already joined. #92 can tighten this.
9. **If a staging draft shares an id with a production challenge, and you then run Sync staging from production, which row should staging keep?**
   - Options: always take production's row; keep the staging draft if it is newer; refuse the sync until Jack chooses
   - Recommended: keep the staging draft if it is newer, and print that fact in the sync log as an id only. A sync should not throw away authoring work. Production is unchanged either way.
10. **Should brand-sponsored rewards (#93) appear in this editor in the same phase as #92, or later?**
    - Options: same phase, even as optional fields; later, after #93 has its own RFC
    - Recommended: later. #93 still needs its own RFC, and the first community challenges can run without a brand reward.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-12-02 | Dashboard lives at `/admin`, is password protected, only Jack can access it | Jack |
| 2026-12-02 | Single-page React app, kept simple, inside the existing `web/` app and its CI | Jack |
| 2026-12-02 | `/admin` is also where community challenges are created and taken live, staging then production | Jack |
| 2026-12-02 | Stay on Vercel's Hobby plan. No Pro, and no Vercel Password Protection | Jack |
| 2026-12-02 | The dashboard must look really good on mobile, and is used on iPhone Safari as much as on desktop | Jack |
| 2026-12-02 | Two deployments, like the app: staging from `dev` (staging Supabase), production from `main` (prod Supabase) | Jack |
| 2026-12-02 | CI/CD runs when the admin app is updated: checks on the pull request, staging deploy from `dev`, production deploy from `main` | Jack |
| 2026-12-02 | Admin functions are clearly identified, live in an `admin` schema, and are a separate permission tier from the app. The app's `anon` and `authenticated` roles have no access | Jack |
