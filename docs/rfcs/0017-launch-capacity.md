---
rfc: 17
title: "Backend capacity, load testing, and paid plans before the App Store launch"
status: Draft
author: "Grok Bot"
created: 2026-12-12
updated: 2026-12-12
issues: [169]
owner: "Jack Roseman"
---

# RFC 0017: Backend capacity, load testing, and paid plans before the App Store launch

## In plain words

Today Rep Royale runs on free plans that were picked for a handful of testers. Before strangers can download it, we want proof that the backend holds up, a way to undo a bad mistake with the data, and a warning before any free limit runs out. This RFC proposes a load test on staging, backups for production, daily limit checks on the admin page, and a short list of things Jack may choose to pay for. Nothing changes in the app itself.

## Summary

[#169](https://github.com/jackroseman/pushup-counter/issues/169) asks for the backend to be ready for public traffic before the App Store submission. The revised launch checklist in [RFC 0005 (PR #199)](https://github.com/jackroseman/pushup-counter/pull/199) lists it as step 3, and that step blocks sending the app to Apple. This RFC proposes four pieces of work: a repeatable load test against staging, a backup and restore plan for production, limit alerts built on the admin dashboard from [RFC 0014](https://github.com/jackroseman/pushup-counter/blob/dev/docs/rfcs/0014-admin-dashboard.md), and a plan decision for each paid service. Jack makes every spending decision. The open questions list them.

## Problem and evidence

Jack asked for this in his own words on [#169](https://github.com/jackroseman/pushup-counter/issues/169):

> I want to also log and issue related to go live which is application scalability and stress testing. Also we are using several free services and want to make sure our infrastructure is set up to scale

What we know today:

- **Nothing has been load-tested.** The repo has no load-test script or workflow on `dev` at `d2479bd`.
- **Staging already timed out with a few testers.** On December 2, 2026, between 10:35 PM and 10:38 PM ET, staging returned 258 responses with status 504 and 67 with status 500 in one minute. Postgres canceled 89 statements on statement timeout, including `my_challenges`, `my_open_challenges`, and `my_progress_v2`. Two Sign in with Apple token requests timed out. The full record is on [#177](https://github.com/jackroseman/pushup-counter/issues/177). Staging runs on the same Free plan as production.
- **Scores are computed when they are read.** `private.standings_total` sums `private.counted_reps` for every set of every participant inside the challenge window, and `counted_reps` counts rows in `rep_metrics` for each set. The cost of a challenge read grows with participants, sets, and reps. Migration `20261125140000_challenge_standings_scope.sql` already fixed one statement timeout of this kind.
- **Production has no daily backup.** The Supabase Free plan has no daily backups and no point-in-time recovery. A bad migration or a wrong delete cannot be undone today.
- **Several free limits are close to launch-sized traffic.** #169 records each limit, checked on December 2, 2026. The ones that matter most:

| Service | Plan today | Limit that can stop or degrade the app | Usage on 2026-12-02 |
| --- | --- | --- | --- |
| Supabase production | Free | 500 MB database, 5 GB egress, shared CPU with 500 MB RAM, 60 direct connections, no backups, pauses after 1 week of inactivity | 32 MB, 15 users, 24 of 60 connections open |
| Supabase staging | Free | Same as production. Counts toward the 2 active free projects per organization | Not measured |
| Expo and EAS | Free | Over-the-air updates for 1,000 monthly active users. 15 iOS builds a month | Updates: unknown. iOS builds: 4 of 15 on that day |
| Resend | Free | 100 emails a day. A send over the quota fails and is not retried | Unknown |
| Vercel | Hobby | Hobby is for non-commercial use. 1,000,000 function calls and 100 GB transfer a month | Unknown |

The free limits and prices above come from #169 and were true on December 2, 2026. Recheck each vendor page before any purchase.

## Goals and non-goals

**Goals**

- Prove, with a repeatable test, how much traffic the backend handles before it slows down or fails, and fix or accept each failure before submission.
- Make a bad migration or delete recoverable in production, and try one restore before launch.
- Warn Jack before any free limit runs out, using numbers the database or a server-side function already has.
- Record a plan decision for every service: stay on Free, or pay, and at what point.

**Non-goals**

- No change to the iPhone app, its screens, or its copy. What people see when a request fails is [RFC 0015](https://github.com/jackroseman/pushup-counter/pull/196).
- No load test against production, ever.
- No new monitoring vendor. The admin dashboard is the place to look.
- No change to how sets sync. That is [RFC 0013](https://github.com/jackroseman/pushup-counter/blob/dev/docs/rfcs/0013-reliable-set-sync.md), already built.
- No user-count target is set here without Jack. Open question 1 asks for one.

## User experience

People who use the app see no change. The experience in this RFC is Jack's, as the person who runs the service.

1. **Before submission.** Jack reads one launch-readiness note, linked from #169. It lists each service, its plan, its limit, current usage, the load-test result, and the date of the last restore test. Each row is green, or it names the decision Jack still has to make.
2. **On the admin page.** The **Free-tier usage** section that RFC 0014 already reserves shows each limit as a bar with the current number and the limit. It reads "Not connected yet" today. This RFC fills it in. A bar turns amber at 70% of a limit and red at 90%.
3. **When a limit gets close.** Jack gets one alert per limit per day when a bar crosses 70%, through the channel he picks in open question 6. The alert names the service, the limit, the current number, and a link to the admin page. No alert is sent while every limit is under 70%.
4. **When a check cannot run.** If a vendor API fails or a key is missing, the bar shows "Couldn't check" with the time of the last good reading. A failed check is not shown as zero usage.

## Proposal

### 1. Load test on staging

- Add a k6 script under `tools/load/` and a manual workflow `load-test.yml` (`workflow_dispatch` only, like `sync-staging.yml`). The workflow runs only from `dev` or `main` and refuses to run unless the target project's name contains `staging`, the same guard `supabase/staging/sync-from-prod.mjs` uses. The repo holds no hosts, keys, or tokens. They come from the existing `staging` environment secrets.
- **Test users.** The script signs in as synthetic staging users that the workflow creates before the run and deletes after it. Each one gets a recognizable username prefix, so a failed cleanup is easy to find. Real Sign in with Apple tokens cannot be minted in a test, so the test covers the token refresh and the app's own requests, not Apple's servers. Open question 4 covers this.
- **Data shape.** Before the run, the workflow seeds staging with synthetic sets, reps, friendships, and challenges at a multiple of today's production row counts, so query plans match a launched app. The multiple follows the audience in open question 1.
- **Scenarios.** Each scenario is one request mix that the app sends today:
  - Open the app: `app_update_required`, `my_progress_v2`, `my_rep_totals`, `my_league`, `my_open_challenges`.
  - Finish a set: `submit_sets` for a solo set, and the `submit-set` Edge Function for a challenge set.
  - Open Compete: `my_challenges`, `my_friends`, `search_users`.
  - Open an invite link: the `/i/<code>` page on the staging Vercel deployment, which calls `friend_invite_preview`.
  - Background work running during each scenario: the `notify-drain`, `finalize-challenges`, `apple-token-drain`, and `report-alert-drain` cron jobs, at their real schedules.
- **Pass or fail.** Each scenario has thresholds on p95 latency and error rate. The run fails when one is broken. Proposed starting thresholds: p95 under 1 second for reads, p95 under 2 seconds for `submit_sets` and `submit-set`, and under 1% errors. RFC 0015 proposes a 15-second client timeout, so a p95 near 15 seconds would show as failures in the app. Open question 7 asks Jack to confirm the thresholds.
- **Ramp.** The run ramps virtual users up to the peak from open question 1, holds it, then ramps to twice that peak to find where the backend breaks.
- **Results.** The workflow log prints only aggregate numbers: requests, p50, p95, p99, error rate per endpoint, peak connections, and the cron job durations. No user data and no hosts. A results summary goes into the launch-readiness note.

Staging and production are both on Free today. If production moves to a paid compute size, staging results become a lower bound for production. The note says which plan each run used.

### 2. Query plans

During the seeded run, capture `EXPLAIN (ANALYZE, BUFFERS)` for each RPC in the scenarios under row-level security. Every sequential scan on `sets`, `rep_metrics`, `challenge_participants`, or `friendships` gets an index migration or a written reason. The 10 unused indexes the Supabase advisors report stay until the seeded run. After it, an index that no plan uses is dropped in one migration, and the decision is recorded here.

### 3. Backups and restore

- Production gets daily backups. On Supabase that means the Pro plan (open question 2). Pro also removes the inactivity pause for production.
- A restore is tried once before submission: restore the latest production backup into a scratch project, run the CI test suite's read checks against it, and delete the scratch project. The date and the result go into the launch-readiness note.
- Staging stays on Free. It is rebuilt from production by `sync-staging.yml`, so it needs no backup of its own.
- If Jack stays on Free, the fallback is a scheduled logical dump. It would hold real user data, so it cannot be a GitHub Actions artifact on this public repo. Open question 2 lists this as an option, with the storage question it raises.

### 4. Limit checks and alerts

- RFC 0014 part 3 is the `admin.usage()` function and the `admin-usage` Edge Function, which are not built yet. This RFC fills them in: database size, connections in use against `max_connections`, egress, Edge Function calls, Expo update monthly active users and builds this UTC month, Resend emails today and this month, and Vercel function calls and transfer.
- The limits live in a settings table, not in code, so a plan change only needs a new row. Each reading is stored once a day with its time, so the page can show "Couldn't check" with the last good reading.
- A daily cron job compares each latest reading with its limit. At 70% or more it queues one alert for that limit and day. The decision of whether to alert lives in the database.
- Pause check: a daily check confirms that production and staging both answered in the last 24 hours. Production on Pro does not pause, but the check stays for staging.

### 5. Plan decisions

The proposal for each service. Every row with a cost is an open question for Jack.

| Service | Proposal | Why |
| --- | --- | --- |
| Supabase production | Move to Pro before submission | Daily backups, no pause, and room to raise compute without moving data. Open question 2 |
| Supabase staging | Stay on Free | Rebuilt from production on demand |
| Expo and EAS | Stay on Free. Move to Starter when update users reach 70% of 1,000 | The alert gives warning. Builds are already tracked by hand before every build |
| Resend | Stay on Free | Moderation report alerts only. The 70% alert covers a spike |
| Vercel | Open question 5 | Hobby terms cover non-commercial use. RFC 0014 records Jack's choice to stay on Hobby, made for the admin page |
| GitHub Actions | Stay on Free | Standard runners on a public repo are free. The load test uses a standard runner |

### Order of work before submission

1. Jack answers the open questions.
2. Build the seeding, the load test, and the workflow. Run it on staging.
3. Fix or accept each failure. Add index migrations from the query plans.
4. Apply the plan changes Jack approved.
5. Run the restore test.
6. Build the usage panels and alerts.
7. Write the launch-readiness note and link it from #169 and #104.

## Data model and RPC/view changes

All new objects are admin-only or private. No function or view that the installed app calls changes, except for any index this work adds.

- `private.usage_limits`: one row per service and metric, with the limit, the plan it belongs to, and the amber and red thresholds.
- `private.usage_readings`: one row per service, metric, and day, with the value, the time it was read, and an error text when the read failed.
- `admin.usage()`: returns each metric with its latest good reading, its limit, its percentage, its state (ok, amber, red, or couldn't check), and the time of the last good reading. It is gated to admins like the rest of the `admin` schema from RFC 0014.
- `admin-usage` Edge Function: reads the vendor APIs that need a key and writes `private.usage_readings`. The keys stay in Supabase function secrets. It never returns a key.
- A daily cron job runs the alert check. Each alert is one row per limit and day, so a retry cannot send twice.
- New indexes from the query plans, each in its own migration with the plan that justified it in the migration comment.

## Testing

Tests assert the decisions the database makes:

- At 69% of a limit, no alert is queued. At 70%, one alert is queued. A second run on the same day queues nothing more.
- A failed reading shows "couldn't check" with the last good reading and its time. It never reports zero usage.
- `anon` and `authenticated` cannot call `admin.usage()` or read `private.usage_limits` or `private.usage_readings`.
- Changing a limit row changes the percentage and the state with no code change.
- The load-test workflow refuses a target project whose name does not contain `staging`. A script test covers the guard.
- The cleanup step deletes every synthetic user it created, and a failed run still runs the cleanup.

The load test itself is not a CI test. It is a manual workflow with thresholds, and its result goes into the launch-readiness note.

## Rollout and migration

- Migrations land on staging when this work merges to `dev`, and on production when the release merges to `main`.
- No native build and no over-the-air update. The app does not change, so the native fingerprint does not change.
- Blast radius: the new tables and functions are new names in `private` and `admin`. No existing function, view, or policy that the app calls is altered. Index migrations change plans, not results. The leftover risk is an index build locking a large table. Today's tables are small (32 MB on December 2), so a plain `create index` is fine now. Use `create index concurrently` once a table is large.
- The load test writes synthetic data to staging. The next `sync-staging.yml` run replaces staging with production data, which removes anything the cleanup missed.
- The Supabase plan change is made by Jack in the Supabase dashboard. It is not a migration.

## Alternatives

- **Stay on Free everywhere and launch.** No cost. It leaves production with no backup and a database that already timed out on staging with a few testers. Rejected as the default, but it is a valid answer to open question 2.
- **Fold this into RFC 0005.** Rejected on 2026-12-06. This work makes spending decisions and needs its own review.
- **Add a monitoring vendor such as Datadog or Sentry.** Rejected. It adds a new data recipient to the privacy label and policy, and RFC 0014 already reserves the usage panels. This RFC removes the need for a second place to look rather than adding one.
- **Load-test production in a quiet hour.** Rejected. It risks real users' data and push notifications.
- **Store scores instead of computing them on read.** The query plans may show this is needed for challenges with many players. It is a larger change to challenge logic and would get its own RFC. RFC 0018 raises it for community challenges.

## Open questions

1. **What audience do we plan for?** The load test needs a peak to aim at, and no target exists in the repo.
   - Options: a) 100 people in the first week and 1,000 in the first month; b) 1,000 in the first week; c) a number Jack names
   - Recommended: a, tested to twice that peak. The test then also shows the breaking point.
2. **Move production Supabase to Pro before submission?** Pro started at $25 a month on December 2, 2026, per #169.
   - Options: a) Pro for production, staging stays Free; b) stay on Free and run a scheduled logical dump to private storage that Jack owns; c) stay on Free with no backup
   - Recommended: a. It gives daily backups and no pause, and it keeps the data in one place.
3. **Is a degraded launch day acceptable?**
   - Options: a) short slowdowns are acceptable, but no lost sets and no outage longer than a few minutes; b) the app must stay fast through any spike
   - Recommended: a. RFC 0013's outbox already keeps sets on the phone until the server takes them. Option b needs paid compute sized for an unknown spike.
4. **Load-test Sign in with Apple?**
   - Options: a) no, test token refresh and the app's own requests only; b) yes, with a test-only sign-in path on staging
   - Recommended: a. Apple tokens cannot be minted in a test, and a test-only sign-in path is code that must not ship.
5. **Vercel Hobby or Pro for a public app?** Hobby is for non-commercial use. The app is free and earns nothing today. RFC 0014 records Jack's choice to stay on Hobby.
   - Options: a) stay on Hobby while the app is free and earns nothing, and revisit before any income; b) move to Pro before launch
   - Recommended: a. It matches the earlier decision. The alerts cover the usage limits.
6. **Where do limit alerts go?**
   - Options: a) email to Jack through Resend, which already sends report alerts; b) the admin page only, checked by hand; c) both
   - Recommended: c. The email is the push, and the page is the detail. One email per limit per day stays well inside Resend's 100 a day.
7. **Are the pass thresholds right?**
   - Options: a) p95 under 1 second for reads, under 2 seconds for set submits, under 1% errors; b) Jack names others
   - Recommended: a, as a starting point. Change them after the first run if the numbers show they are too strict or too loose.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-12-02 | Stay on Vercel's Hobby plan for the admin dashboard (from RFC 0014) | Jack |
| 2026-12-06 | #169 keeps its own RFC and is a required step that blocks the App Store submission (from RFC 0005 revision, PR #199) | Grok Bot |
| 2026-12-12 | Draft opened | Grok Bot |
