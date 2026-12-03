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

Jack gets one private web page, at `/admin` on the existing Rep Royale site, that shows how the platform is doing: how many people use the app, how many are active each day, how many sets and reps they log, how challenges are going, whether sets are reaching the server, and how close the free services are to their limits. Later, after community challenges are designed, the same page is also where Jack writes those challenges, tries them on staging, and then makes them live in production. Nobody else can open it. You sign in with an email and password that only Jack has, and the database checks that the account is on a short admin list before it hands over any number or lets a challenge change. The page only displays what the database calculates, and it never holds a secret key.

## Summary

Add a single-page React app at `/admin`, built from a new `web/admin/` folder inside the existing `web/` Vercel project. It signs in with Supabase Auth and calls admin-only database functions that return ready-made metrics. The database decides who is an admin and does all the math. The page holds only the public (anon) Supabase key. No secret key goes to Vercel.

A later section of the same page is also where Jack writes community challenges ([#92](https://github.com/jackroseman/pushup-counter/issues/92)), tries them live on staging, and then promotes them to production. That work waits for #92's own RFC, which does not exist yet. Metrics ship first.

Vercel's own password and login protection can't do this job. On the Hobby plan, password protection isn't available, and the protections that are available cover the whole domain. They would also lock out the public invite page and the `apple-app-site-association` file that universal links need.

## Problem and evidence

Today the only way to see how the platform is doing is to run SQL against production by hand. [#96](https://github.com/jackroseman/pushup-counter/issues/96) records it: answering "how many users do I have" took a manual query (9 users on Nov 28, 2026). Jack's request, verbatim:

> Can you create an FR for an admin dashboard that shows things like daily active users and metrics across the platform based on the prod data. The app would live in the same repo but deployed to vercel. Ideally not open to the internet and only accessible to me

Comments on #96 add more scope:

- How many users have notifications on versus off, counted in the database and never by showing tokens.
- A reports queue for [RFC 0010](0010-report-and-block-users.md) ([#153](https://github.com/jackroseman/pushup-counter/pull/153)), with Dismiss, Reset name and Remove.
- Set sync health from [RFC 0013](0013-reliable-set-sync.md) ([#171](https://github.com/jackroseman/pushup-counter/issues/171)).
- Usage against free-tier limits, which [#169](https://github.com/jackroseman/pushup-counter/issues/169) needs for launch.

Jack's later instruction: the dashboard lives at `/admin`, is password protected, and only he can open it.

On the RFC PR, Jack also asked for this page to be where community challenges are created and then taken live, first on staging and then in production:

> I also think the admin app is the place to create cross app challenges and go live with them to staging and then production. Find the cross app challenges GitHub issue.

That issue is [#92](https://github.com/jackroseman/pushup-counter/issues/92) ("Community challenges anyone can opt into"). [#93](https://github.com/jackroseman/pushup-counter/issues/93) (brand-sponsored rewards) builds on it. Neither has an RFC yet; both are still labeled `rfc-needed`.

## Goals and non-goals

**Goals**

- One page at `/admin`, reachable only by Jack.
- Core metrics: users, sign-ups, daily/weekly/monthly active users, sets, reps, challenges, retention, notifications on or off.
- Set sync health from RFC 0013.
- Free-tier usage panels that the database can answer on its own.
- The reports queue from RFC 0010, using that RFC's reviewer functions.
- All business logic in database functions. The page formats and lays out.
- The code lives in `web/`, passes `npm --prefix web run check` in CI, and deploys with the existing Vercel project.
- After #92's RFC is accepted, the same page can create and edit community challenges, publish them to staging, and promote them to production, without a secret key on Vercel.

**Non-goals**

- No multi-page admin framework, no router, no UI kit, no chart library.
- No secret key on Vercel, and no Vercel serverless function that reads prod data.
- No editing of users or of private friend challenges. Community-challenge authoring is a later phase, after #92's RFC.
- This RFC does not invent the community-challenge data model, scoring, opt-in rules, or brand rewards. Those belong in #92's RFC, and brand rewards in #93's.
- No historical snapshots in the first version (see Alternatives).
- No usage numbers for services whose only API needs a secret (see question 5).
- No change to the iPhone app in the metrics phase, so no native build and no OTA then. Community challenges will need an app change; that is for #92.

## User experience

Mockups are labeled MOCKUP and use placeholder numbers. They follow the look of the live web pages (`web/lib/render.js`), at commit `c985088`: black background, `#111113` cards with a 10% white border and 16 px radius, 28 px bold titles, the app icon, pill buttons, and green for good states. The reference below is a render of the live support page, traced from `web/lib/render.js` and `web/public/support/index.html`. Admin frames add only what this RFC proposes: the sign-in form, metric cards, bars, a table, and a later community-challenge editor. No admin screen exists today.

**Today (REAL render of `/support` at `c985088`, for style reference)**

![Live support page](https://raw.githubusercontent.com/jackroseman/pushup-counter/607ea87480df19746cef7a6d5402fddedae94f54/docs/rfcs/assets/0014/current-legal-page.png)

**Sign-in (MOCKUP)**

![Sign-in](https://raw.githubusercontent.com/jackroseman/pushup-counter/607ea87480df19746cef7a6d5402fddedae94f54/docs/rfcs/assets/0014/mockup-signin.png)

**Dashboard (MOCKUP, placeholder values)**

![Dashboard](https://raw.githubusercontent.com/jackroseman/pushup-counter/607ea87480df19746cef7a6d5402fddedae94f54/docs/rfcs/assets/0014/mockup-dashboard.png)

**Community challenges (MOCKUP, later phase, placeholder copy)**

Traced from the same `web/lib/render.js` styles at `c985088`. The list, fields and dates are invented so the layout can be reviewed; they are not real challenges. The caption on the frame says so. The fields themselves are examples until #92's RFC names the real ones.

![Community challenges](https://raw.githubusercontent.com/jackroseman/pushup-counter/e7f09ee51831ac6bc3314f327e88c74b772a3bdf/docs/rfcs/assets/0014/mockup-community.png)

What changed from today: new sign-in form, new dashboard sections, and a later community-challenge editor with draft, staging and production steps. Fonts, colors, card style and button style are reused from the live pages.

Step by step:

1. Jack opens `/admin`. If he has no session he sees the sign-in form (email, password, Sign in).
2. After sign-in the page asks the database for each section. Each section shows a spinner while it loads, then its numbers.
3. One control sets the range: 7, 30 or 90 days. There is also a Refresh and a Sign out.
4. The page is one scroll, in this order: Overview, Daily active users, Retention, Challenges, Notifications, Set sync health, Free-tier usage, Reports, and, after #92, Community challenges.
5. To write a community challenge, Jack works in that last section on the **staging** deployment of `/admin` (it talks only to the staging database). He saves a draft, opens it on staging, and, when it looks right, presses Promote to production. A confirm step names the title and the dates before anything is written to production. He can also unpublish a challenge that is live only on staging.
6. To follow a challenge after it is in production, or to unpublish it there, he uses the **production** deployment of `/admin`. That deployment talks only to the production database. The page never talks to both databases at once.

States:

- **Wrong password:** "Email or password is incorrect."
- **Signed in, not an admin:** "No access" and a Sign out button. The page never shows any numbers, and the database refused them anyway.
- **A section fails to load:** that section shows "Couldn't load this. Try again." and the rest still work. This is the same copy the app uses.
- **No data yet:** "No data yet" in that section. Numbers never show a phone-local or made-up placeholder.
- **Session expires:** back to the sign-in form.
- **Environment badge:** a "Production" or "Staging" pill, so Jack can tell which database he is looking at. Preview deployments of a pull request read staging.
- **Community challenges, empty:** "No community challenges yet." and a New challenge button.
- **Community challenges, missing schema:** if #92 has not landed on this database, the section says so and offers no form.
- **Promote confirm:** "Promote “Most push-ups in January” (Jan 1–31) to production?" with Promote and Cancel.
- **Promote blocked:** if the production copy would change a challenge that already has people in it, the database refuses and the page shows that reason. It does not invent a merge.
- **Wrong environment:** the production page can list and unpublish production challenges, but it does not offer "Open on staging". Creating and first publishing happen on staging.

## Proposal

### Where it lives

A new folder, `web/admin/`, with its own `package.json`: Vite, React, TypeScript, `@supabase/supabase-js`. There is no router: the page is one component tree with section components.

- It builds into `web/public/admin/`. That folder is generated and git-ignored, the same way the build already regenerates `public/*.html`.
- `web/vercel.json` gets a rewrite so `/admin` serves `admin/index.html`, plus response headers for `/admin`: `X-Robots-Tag: noindex`, `Cache-Control: no-store` and a Content-Security-Policy that allows scripts only from the site itself and network calls only to the Supabase project.
- The Vercel `installCommand` and `buildCommand` also install and build `web/admin/`. The existing `ignoreCommand` already watches everything under `web/`.
- The build reads the existing `SUPABASE_URL` and `SUPABASE_ANON_KEY` variables (Preview is staging, Production is prod). They are public values, so putting them in the browser bundle is what Supabase intends. No new variable is needed.

The invite page, legal pages and `apple-app-site-association` stay public and untouched.

### CI

`npm --prefix web run check` is what CI runs ([`ci.yml`](../../.github/workflows/ci.yml), "Web invite page check") and what Vercel runs as part of its build. This RFC extends `web/scripts/check.js`, and the CI step installs `web/admin/` too. The extended check does five things:

1. TypeScript type-check of `web/admin/` with strict mode.
2. ESLint on `web/admin/` (the same rules as the app where they apply).
3. Unit tests for formatting helpers and for each page state (signed out, not an admin, loading, error, empty, loaded) with the database calls mocked.
4. A production build into a temporary folder.
5. A scan of that build that fails if it contains `service_role`, any other secret-key marker, or a Supabase key that is not the anon/publishable one.

Changes under `web/` still do not ship an OTA or build, because CI's `should-ship` ignores `web/**`.

### Access design

Options, weighed against the requirement "password protected, only Jack":

| Option | Works for `/admin` only? | Password? | Cost and fit |
| --- | --- | --- | --- |
| **A. Supabase Auth email + password, admin allowlist checked in the database (recommended)** | Yes. Protection is in the data, not the URL | Yes | Free. No secret on Vercel. The database refuses non-admins, so a leaked page or bundle shows nothing |
| B. Vercel Password Protection | No. Covers the whole project or deployment | Yes | Not available on Hobby. Pro is $20 a month per protected project. Locks out the public invite page and `apple-app-site-association` |
| C. Vercel Authentication ("All Deployments") | No. Whole domain | No, a Vercel login | Free, but locks out invite links and universal links for everyone else. "Standard Protection" leaves production open |
| D. Sign in with Apple on the web, same account Jack uses in the app | Yes | No password, Apple sign-in | Needs an Apple Services ID and web redirect setup. Reuses his existing user id. Good as a later add-on |
| E. Home-made shared password in a Vercel function or env var | Yes | Yes | A shared secret on Vercel and hand-rolled session code. Rejected |
| F. Firewall rule restricting `/admin` by IP | Yes | No | Home IPs change, and it hides the page without protecting the data. Optional extra layer only |

Vercel facts are from [Vercel's Deployment Protection docs](https://vercel.com/docs/deployment-protection), checked Dec 2, 2026. The repo suggests the project is on Hobby; Jack should confirm the plan in the dashboard.

**Recommended: A.** How it works:

- Jack has one Supabase Auth user (email and password) for the dashboard. It is separate from his Apple-based app account and has no profile row.
- A private table `private.admins(user_id uuid primary key)` lists admin users. It is not exposed through the Data API. Nothing in the app can add to it. A row is added by hand, once, on each environment (question 2).
- A function `private.is_admin()` returns true when `auth.uid()` is in that table (and, if question 3 is yes, when the session passed two-step sign-in).
- Every admin function starts with that check and raises `not authorized` otherwise. They are granted to `authenticated` and revoked from `anon` and `public`.
- The dashboard functions are `security definer`, so they read the base tables with the database owner's rights. The browser never needs more than the anon key plus Jack's session.
- Email sign-up must not become a way for strangers to create accounts. The app is Apple-only today. A "before user created" Auth hook (a Postgres function) rejects email sign-ups unless the address is on the admin list. See question 2 for how Jack's first user is created.

```mermaid
sequenceDiagram
    autonumber
    participant J as Jack's browser (/admin)
    participant A as Supabase Auth
    participant D as Admin functions (database)
    participant T as private.admins

    J->>A: Sign in (email, password) with the anon key
    A-->>J: Session (token for Jack's user)
    J->>D: admin_overview(range) with the session token
    D->>T: Is auth.uid() on the list?
    alt on the list
        T-->>D: yes
        D-->>J: Metrics, already calculated
    else not on the list, or no session
        T-->>D: no
        D-->>J: Error: not authorized (no data)
    end
    Note over J,D: The browser never holds a service-role key.<br/>The page formats what it receives.
```

### Community challenges (later phase)

[#92](https://github.com/jackroseman/pushup-counter/issues/92) is the issue for challenges anyone in the app can opt into, such as "Most pushups in January" or "100 pushups per day for 100 days". [#93](https://github.com/jackroseman/pushup-counter/issues/93) adds brand-sponsored rewards on top of that. Both still need their own RFC. This RFC does not invent their tables, scoring, or copy.

The authoring UI in `/admin` depends on #92's RFC. Until that RFC exists, this section only records what the admin page will need from it:

- Who can join (anyone signed in, or a narrower rule).
- How a challenge is scored (most reps in a window, a daily goal, or something else) and how ties are broken.
- The fields Jack must fill in (title, description, start, end, and whatever else the rules need).
- A stable public id that is the same in staging and in production, so a promote updates the right row.
- Draft versus live, as a status the database owns, plus whether a live challenge can still be edited.
- What the iPhone app shows, including empty and ended states.
- Whether brand rewards from #93 are a field on the same challenge or a later add-on.
- How a staging sync should treat these rows (see below). The #92 RFC should say this in its rollout section, because the sync script has to name the new tables.

**Phasing.** Version 1 of `/admin` ships the metrics, then the reports queue, then sync health, as already planned. Community-challenge authoring is a later pull request, after #92's RFC is accepted and its migration has landed. Brand rewards wait for #93. The editor mockup is here so the later UI has an agreed place to land.

**Where Jack works.** Each deployment of the web app talks to one Supabase project: preview and the staging host talk to staging, production talks to production. The browser never holds keys for both, and there is no Vercel function that bridges them.

Recommended flow:

1. Open `/admin` on the staging host. Create or edit the challenge as a draft. The staging database stores it through admin-only functions, the same way metrics are read.
2. Publish it on staging. People on a dev build that talks to staging can join and try it.
3. When it looks right, press Promote to production. A confirm step names the title and the dates.
4. Promotion is a GitHub Action that Jack starts from the Actions tab (or that an admin function on staging enqueues, with Jack still confirming in Actions). It reads the one challenge from staging, then calls an admin function on production that upserts that challenge only: the definition, not participants, sets or results. Production is never emptied. Staging is not written to.
5. After that, the production `/admin` page shows the challenge as live in production. Unpublishing in production is a separate, confirmed action on that page, and it only changes production.

This direction matters because today's **Sync staging from production** workflow copies the other way. It empties named staging tables and refills them from production. If community-challenge drafts lived in a table that script truncates, a sync would delete work that was not yet in production. The recommended protection is the same pattern already used for staging-only `detector_configs` and for tables that exist only in staging:

- Community challenges get a stable public id (and a content hash or updated-at), decided in #92.
- The sync script is updated as part of the #92 implementation: it keeps a staging-only draft or staging-live row when production does not yet have that id; it keeps a staging row that production has, if the staging row is newer and still a draft (question 9); and it never copies participants or results from staging to production.
- Promote never uses that sync script. The two jobs are opposite directions and must stay separate.
- `private.admins` on staging is already at risk in a sync if it is emptied, because the staging admin user is not a copied Apple user. The #92 work (and the first admin migration) should keep `private.admins`, and any staging-only admin Auth user, the way the test bot is kept today.

```mermaid
sequenceDiagram
    autonumber
    participant S as Staging /admin
    participant SD as Staging database
    participant A as Promote Action
    participant PD as Production database
    participant P as Production /admin

    S->>SD: Save draft / publish on staging (admin function, Jack's session)
    SD-->>S: Stored
    S->>S: Jack confirms Promote to production
    Note over S,A: The browser does not call production.<br/>A GitHub Action holds the production access, not Vercel.
    A->>SD: Read this challenge's definition only
    A->>PD: admin_upsert_community_challenge(...) on production
    PD-->>A: Accepted or refused (already has participants, conflict, ...)
    P->>PD: List live production challenges
    PD-->>P: Definitions and counts, no secret key in the page
```

Rejected options, and why:

- **A Vercel function on the production deployment that reads staging, or the reverse.** It would need a secret key or a second project's credentials on Vercel. The standing rule is that only anon keys go there.
- **One admin session that writes to both projects from the browser.** The web app is built with one `SUPABASE_URL` per deployment, and the production anon key must not ship in the staging bundle.
- **Reusing Sync staging from production to publish.** That job copies the wrong way and empties staging. It must not grow a production-write path.
- **Hand-written SQL in the production dashboard to paste a row.** Easy to get wrong, and it bypasses the admin functions and their tests.

**What the admin functions must do, once #92 exists.** Names can change to match that RFC. All are `security definer`, start with `private.is_admin()`, and are granted only to `authenticated`:

- `admin_list_community_challenges()` and `admin_get_community_challenge(id)`
- `admin_upsert_community_challenge(...)` for create and edit of the definition. The staging copy is the one Jack edits. The production copy of this function is what the Promote Action calls; it refuses a change that would rewrite a live challenge with participants, unless #92 later defines a safe edit (question 8).
- `admin_set_community_challenge_status(id, status)` for draft, live, and unpublished, on the current project only.

The Promote Action uses a production credential that never goes to the browser or to Vercel (the existing `SUPABASE_ACCESS_TOKEN` pattern, or a production-only secret in a GitHub environment that can write only through that upsert function). The Action sends the challenge definition as arguments to the function; it does not run arbitrary SQL against production. Logs print the public id and a success or error, never row bodies, because the repo is public.

### Metrics

All days are New York days by default (`America/New_York`, Jack's zone). A user is **active** on a day if they logged at least one set that day. The app does not record app opens by day, so a user who opened the app but did not log a set is not counted. `devices.last_seen_at` only keeps the latest time, not a history (question 3).

| Section | What it shows | Source |
| --- | --- | --- |
| Overview | Total users, new users (week), active today / this week / this month, sets and reps (total and today) | `profiles`, `sets`, `reps` |
| Daily active users | Active users per day for the range, as bars | `sets` |
| Retention | Day 1, Day 7, Day 30: of the people who signed up that day, how many logged a set exactly that many days later. Shows the counts ("3 of 9") next to the percent, because the groups are tiny | `profiles`, `sets` |
| Challenges | Created per day, completed, acceptance rate (accepted invites out of sent invites), average participants | `battles`, `battle_participants` |
| Notifications | Users with push on (at least one active token) and off. Counts only, never tokens | `push_tokens`, `devices` |
| Set sync health | Share of sets accepted on the first try, rejections per day with the reason, upload time (median and slowest), average attempts per set, by app version | `sync_health_daily`, `set_rejections` (RFC 0013) |
| Free-tier usage | Database size against 500 MB, open connections against `max_connections`, cron job failures in the last 24 hours | `pg_database_size`, `pg_stat_activity`, `cron.job_run_details` |
| Reports | Open reports with Dismiss, Reset name, Remove | `private.report_queue` and `private.resolve_report` (RFC 0010) |

The sync-health section is blocked by RFC 0013 shipping (`sync_health_daily` and `set_rejections` do not exist until then), and the reports section is blocked by RFC 0010. Each lands as its own pull request as soon as its source exists, and the page shows only the sections that exist.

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
- Functions in `public`, `security definer`, `set search_path = ''`, each beginning with the admin check, granted to `authenticated` only:
  - `admin_overview(p_days int default 30)`
  - `admin_daily(p_days int default 30)`: active users, sets, reps and new users per day
  - `admin_retention()`
  - `admin_challenges(p_days int default 30)`
  - `admin_notifications()`
  - `admin_sync_health(p_days int default 30)` (after RFC 0013)
  - `admin_usage()`
  - `admin_reports()` and `admin_resolve_report(p_report bigint, p_action text, p_note text default null)`, which wrap RFC 0010's `private.report_queue` and `private.resolve_report` (after RFC 0010)
- `p_days` is clamped in the database to 1 to 365.
- A "before user created" Auth hook function that rejects email sign-ups for addresses that are not on the admin list.

Community-challenge tables and functions are not specified here. They come from #92's RFC. This RFC only requires that those objects include a stable public id, an admin-gated upsert and status change, and a sync rule that does not throw away staging drafts.

Existing apps are unaffected: nothing existing changes, and old builds never call these functions. Metrics are computed live from the base tables. At today's size that is cheap. If it gets slow, add snapshots later (Alternatives).

## Testing

Database tests (in `supabase/tests`) assert decisions:

- `anon` and a signed-in non-admin both get `not authorized` from every admin function, including `admin_resolve_report`. An admin gets data.
- Removing a user from `private.admins` revokes access on the next call.
- A set at 11:59 PM and one at 12:01 AM New York time land on different days, across the daylight saving change.
- Active-user windows count a user once per day however many sets they log, and do not count deleted users.
- Retention counts only users who signed up that day, and reports the group size.
- Users with only disabled push tokens count as notifications off. No function returns a token.
- Email sign-up is rejected by the hook for an address not on the list.
- `p_days` outside 1 to 365 is clamped.

Web tests (run by `npm --prefix web run check`): each page state renders the right text with mocked calls; the bundle scan fails on a planted `service_role` string; the page makes no calculations (a test feeds numbers and asserts they are shown as given).

Manual check on a preview deployment against staging: sign in as the admin, sign in as a non-admin account, visit `/admin` signed out, and confirm `/i/<code>` and `/.well-known/apple-app-site-association` still return the same as before.

When authoring lands, database tests also assert: a non-admin cannot upsert or promote; promote writes the definition only and leaves participants and sets untouched; a promote onto a live production challenge with participants is refused (or follows #92's safe-edit rule); a staging sync keeps a staging-only draft; unpublished and live statuses are the only ways a challenge appears or disappears in the app.

## Rollout and migration

- No iPhone build and no OTA. The app code is untouched, so the native fingerprint does not change.
- The migration lands on staging when the work merges to `dev` and on production when the release merges to `main`. It only adds objects.
- The web app deploys through the existing Vercel project. Pull requests get a preview that reads staging. Production serves `/admin` after the `main` release.
- One-time setup, by Jack or with his explicit OK because it writes to prod: turn on the Auth email provider, create Jack's admin user, and add his user id to `private.admins` on staging and then production (question 2). Prod data is not touched by any other step.
- Run `blast-radius` on the migration at implementation time. The expected safety fact is that the migration only adds a private table and new functions, and replaces no existing view or function.
- Community-challenge authoring rolls out later, in the #92 implementation: its migration, the admin functions above, the update to `sync-from-prod.mjs` so drafts survive a sync, and the Promote Action. Until then the Community challenges section is hidden or shows that it is not on this database yet.

## Alternatives

- **Vercel protections (B, C):** cannot protect only `/admin`, and would break invite links and universal links. Rejected.
- **A Vercel serverless function with a service-role key:** simplest to build, but breaks the rule that only anon keys go to Vercel. Rejected.
- **Daily snapshot table:** keeps history and is fast at scale, but needs a scheduled job and storage, and the base tables already hold the history. Add it only if live queries get slow.
- **A multi-page admin app or an admin framework:** Jack asked for one simple page.
- **Subtract instead of add:** keep running SQL by hand. That is today's problem.
- **Apple sign-in on the web (D):** a good second login method later. It needs Apple setup that email and password does not.
- **Designing the community-challenge model in this RFC:** rejected. #92 still needs its own RFC for scoring, opt-in and the app experience. This RFC only places the authoring UI and the publish path.
- **Promoting by writing production from the browser or from Vercel:** rejected, because it needs a secret on Vercel or a second project's key in the page.
- **Using the existing staging sync to publish a challenge:** rejected. That job copies production into staging and empties staging tables.

## Open questions

1. **Sign-in method?** The dashboard needs a login that only Jack has.
   - Options: email and password (A); Sign in with Apple on the web (D); both
   - Recommended: email and password now, because it is the "password protected" login you asked for and needs no Apple setup. Add Apple later if you want one fewer password.
2. **How is the first admin created?** It writes to the production database and Auth, so it needs your OK. Email sign-ups would otherwise be open to anyone.
   - Options: you create the user in the Supabase dashboard and I give you one SQL line to add its id to the admin list, on staging first; or I do it with your approval
   - Recommended: you do it in the Supabase dashboard, and the hook blocks every other email sign-up. I will check the hook also applies to dashboard-created users before relying on it, and fall back to turning the email provider on only while you create the user if it does not.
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
7. **Which Vercel plan is the project on?** The repo suggests Hobby. This design does not depend on the answer, but it decides whether the Vercel options were ever available.
   - Options: Hobby; Pro
   - Recommended: no change to the design either way. Tell me the plan so the RFC records it.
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
| 2026-12-02 | Single-page React app, kept simple, inside the existing `web/` app and its CI check | Jack |
| 2026-12-02 | `/admin` is also where community challenges are created and taken live, staging then production | Jack |
