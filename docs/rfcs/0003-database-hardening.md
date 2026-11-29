---
rfc: 3
title: "Database hardening from Supabase advisor findings"
status: Draft
author: "Grok Bot"
created: 2026-11-29
updated: 2026-11-29
issues: [102]
owner: "Sunny (Jack Roseman)"
---

# RFC 0003: Database hardening from Supabase advisor findings

## Summary

Pin `search_path` on the five functions that still leave it unset, add the missing index on `goal_enrollments(program_id)`, enforce Sign in with Apple as the only sign-in method, and add CI checks so new advisor warnings in our schemas cannot land unnoticed. The intentional exceptions (security-definer RPCs, anonymous invite previews, tables with RLS and no policies, and unused indexes) stay, documented in an allowlist. Leftover execute grants on `private` helpers will be revoked after we confirm the Data API exposes only `public`.

This came out of a database health check on Nov 29, 2026, logged as [#102](https://github.com/jackroseman/pushup-counter/issues/102). It does not change how push-ups are counted, and it does not change any screen in the app. One question remains: how tightly to lock down `ensure_detector_config`, the function that records a set's counting settings.

## Problem and evidence

Sunny asked for an issue and an RFC after a Supabase advisor run on production (`qjvmkqajlvpzfyynbetn`) and staging (`qkfdkeoijboazztnliob`):

> Create a GitHub issue for this and also an RFC

The health advisor was clean on both projects. The security warnings and the unindexed foreign key were the same on both. Unused-index lists differed (9 on production, 7 on staging) because they depend on traffic.

The findings, re-checked against the live catalogs and the function bodies on Nov 29, 2026:

**Worth fixing**

1. **Five functions have a mutable `search_path`:** `public.tg_sets_fill_time_zone`, `private.time_in_quiet`, `private.notification_is_quiet`, `private.standing_score`, and `private.person_label`. ([linter](https://supabase.com/docs/guides/database/database-linter?lint=0011_function_search_path_mutable)). They are ordinary helpers, not `SECURITY DEFINER`. `anon` and `authenticated` cannot execute the first four. `person_label` still has Postgres's default `EXECUTE` grant to `PUBLIC`. Most neighboring functions already pin `search_path`. Leaving it unset means a caller who can change `search_path` could, in principle, redirect unqualified names. These five should match the rest of the schema.

2. **`goal_enrollments_program_id_fkey` has no covering index.** ([linter](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys)). The table already indexes `id` and `user_id`. `program_id` (column 3) is a foreign key to `programs(id)` with no index, so deletes or joins on a program can fall back to a scan.

3. **Email/password is still available in Auth**, even though the app signs in only with Sign in with Apple (`signInWithIdToken` in `src/backend/auth.ts`). Every production identity (13) uses the `apple` provider. There is no email/password path in the app. Leaked-password protection is also off on both projects. ([docs](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)). These are dashboard settings, not a SQL migration.

**By design, after reading the bodies and grants**

- **19 `SECURITY DEFINER` RPCs** are executable by `authenticated`. That is how business logic stays in the database. Eighteen of them identify the caller with `auth.uid()` or `private.me()` (`private.me()` raises `not signed in` when `auth.uid()` is null). The exception is `ensure_detector_config`, below.

- **`invite_preview(p_token)` and `friend_invite_preview(p_code)`** are executable by `anon` so an invite link can show a preview before sign-in. Challenge tokens are 32 hex characters from a UUID. Friend codes are 8 characters from a 31-character alphabet (about 8.5×10¹¹ codes). A friend preview returns status, the inviter's username, and display name; the inviter's user id is included only when the caller is signed in. A challenge preview returns challenge metadata, the creator's username and display name, and usernames, display names, and scores for people who have attempted. A blocked caller gets `invalid` on a friend link. A bad token returns `not_found` or `invalid` without extra fields. This is the amount of data the invite pages need, not a dump of the underlying rows.

- **RLS is on with no policies** on `private.friend_invite_redemptions`, `private.notification_outbox`, `private.server_config`, and `public.friend_invite_links`. Table privileges are revoked from `anon` and `authenticated`. The app reaches `friend_invite_links` only through the invite functions. The three `private` tables are not granted to the app roles, so a direct read is denied even before a policy would apply.

- **Unused indexes** are expected at this traffic level. The production and staging lists overlap but are not the same, so they are a poor basis for dropping indexes. They will be allowlisted.

**Additional finding from the body review**

- **`ensure_detector_config` does not check `auth.uid()`.** This is the counting-settings function: when a set is uploaded, the phone sends the thresholds it used (the 7-inch bottom line, the Full / Good / count ratios, and related timing values). The function finds or creates a matching row in `detector_configs` and returns its id, which is stored on the set. It is `SECURITY DEFINER` and executable by `authenticated`. Any signed-in user can insert a new config row (idempotent upsert; existing rows are not changed). This is not a data leak, but it is the one public security-definer RPC that does not identify the caller, and it will accept any combination of numbers, not only a published version. Confirmed on production and on staging after the RFC 0002 migration.

- **Private-schema execute grants, not confirmed as an API gap.** Several `private` helpers are executable by `authenticated`, and a few also by `anon`, including `private.queue_set_submitted` (security definer; it queues notifications from a set id and does not check the caller). `authenticated` has `USAGE` on schema `private`. The Data API's exposed-schema list could not be read from SQL. If `private` is not exposed (Supabase's default is `public` only), these grants are not reachable over the API. Implementation will confirm the exposure, then revoke leftover grants where `SECURITY INVOKER` callers do not need them.

## Goals and non-goals

**Goals**

- Pin `search_path` on the five functions that still leave it unset, without changing their behavior.
- Add a covering index for `goal_enrollments(program_id)`.
- Enforce Sign in with Apple as the only sign-in method, by disabling the email/password provider in Auth on staging and production as part of implementation (not in this RFC PR).
- Lock down `ensure_detector_config` as decided in question 2.
- Add both a local CI catalog check and a hosted staging advisor check, with a committed allowlist for the intentional exceptions, including unused indexes.
- Confirm that the Data API exposes only `public`, then revoke leftover `EXECUTE` grants on `private` helpers, including `queue_set_submitted`.
- Keep business logic in the database. Document, do not quietly remove, the by-design exceptions.

**Non-goals**

- Changing how reps are counted, scored, or shown.
- Changing invite preview payloads, invite token or code formats, or who may call the invite preview functions.
- Converting security-definer RPCs to `SECURITY INVOKER`.
- Dropping unused indexes.
- Changing Auth dashboard settings in this RFC PR.
- A new native build, an OTA, or any change to production or staging in this RFC PR. Implementation comes after the RFC is accepted, in a later PR, and only then do migrations go through the usual `dev` → staging and `main` → production path, and only then are Auth settings changed.

## User experience

No screens change. Counts, challenges, friends, and invite pages work the same way.

Sign in with Apple stays the way people sign in. After implementation, email/password will be disabled in Auth, so a password sign-in could not be used even if someone called the Auth API directly. That change is not made in this RFC PR.

## Proposal

One later implementation PR, after this RFC is accepted, does the following.

### 1. One migration

- Recreate the five functions with `SET search_path` pinned the same way neighboring functions in those files already do (`public` or `''`), leaving their bodies unchanged.
- `CREATE INDEX` on `public.goal_enrollments (program_id)`.
- After confirming the Data API does not expose `private`, revoke `EXECUTE` on private helpers from `anon` and `authenticated` where a `SECURITY INVOKER` caller does not need it. `queue_set_submitted` will not stay callable by those roles.
- The `ensure_detector_config` change from question 2, once that question is answered, goes in the same migration.

### 2. Sign in with Apple only

As part of implementation, not in this RFC PR, disable the email/password provider in Supabase Auth on staging first, then on production, so Sign in with Apple is the only method. This is a dashboard (or Auth API) setting, not a SQL migration, and it must be set on each project separately. Do not change either project's Auth settings until this RFC is accepted and implementation starts. The hosted advisor check will watch that email/password does not get turned back on.

### 3. CI check and allowlist

Add a committed allowlist, for example `supabase/advisor-allowlist.md` or a small JSON file, that lists the intentional exceptions:

- The 19 authenticated security-definer RPCs: `block_user`, `cancel_challenge`, `delete_my_account`, `enroll_goal`, `ensure_detector_config`, `friend_invite_preview`, `invite_preview`, `my_friend_invite`, `my_league`, `my_recap_ranks`, `redeem_friend_invite`, `redeem_invite`, `register_push_token`, `remove_friend`, `reset_friend_invite`, `respond_friend_request`, `search_users`, `send_friend_request`, `unblock_user`.
- The two anonymous invite previews: `invite_preview(p_token)`, `friend_invite_preview(p_code)`.
- The four tables with RLS and no policies: `private.friend_invite_redemptions`, `private.notification_outbox`, `private.server_config`, `public.friend_invite_links`.
- Unused-index findings, which are informational and traffic-dependent. These stay; they are allowlisted, not dropped.

Two checks, because some advisors only exist on a hosted project:

- **On every PR, in `npm run test:db`.** After migrations apply in PGlite, assert that every function in `public` and `private` has `search_path` set, and that every foreign key in those schemas has a covering index. A new unpinned function or unindexed foreign key fails CI. This needs no hosted secrets and runs in the existing `checks` job.
- **On staging, after a migration deploy (or on a schedule).** Run the Supabase advisors (or `supabase db lint` against the linked staging project) and fail on a new `WARN` in our schemas, or a new Auth warning, that is not on the allowlist. That is how we notice a new security-definer grant, or email/password being turned back on. Production is not written to; a production advisor read can be added later the same way, as a report, not a deploy step.

Adding a new intentional exception means updating the allowlist in the same PR and explaining why.

## Data model and RPC/view changes

The scoring views, counting RPCs, and invite preview payloads do not change.

The migration:

- Pins `search_path` on five existing functions. Their arguments, return types, and bodies stay the same.
- Adds `goal_enrollments(program_id)` as an index. No column changes.
- Tightens `EXECUTE` grants on private helpers after the Data API exposure is confirmed.
- Changes `ensure_detector_config` only as decided in question 2.

No new tables, views, or RPCs. Business logic stays in the database. Auth provider settings are not a migration.

## Testing

Follow the testing philosophy in [docs/developer-guide.md](../developer-guide.md#testing-philosophy): assert decisions, not that a function was touched.

- Existing `test:db` cases still pass, including the `tg_sets_fill_time_zone` path on set upload and the invite preview cases already in the suite.
- A new catalog assertion, run after migrations in `test:db`: every `public` and `private` function has `search_path` set, and every foreign key in those schemas has a covering index. That is the decision the lint is meant to protect.
- A signed-out or `anon` role cannot `SELECT` from `friend_invite_links` or the three `private` tables (RLS plus revoked grants). If those denials are not already asserted, add them.
- `authenticated` cannot execute `queue_set_submitted`, and existing public RPCs that depend on private helpers still work.
- Tests for `ensure_detector_config` follow the answer to question 2: a call without `auth.uid()` fails, and whatever rule is chosen for accepted configs is asserted (a published version is accepted; a made-up config is rejected, or the client can no longer insert rows if the server owns them).
- The hosted advisor check is tested with a fixture allowlist so a warning that is not listed fails, and a listed warning does not.

No new client tests, because no client behavior changes, aside from any `ensure_detector_config` payload rule that question 2 may add, which would be covered by the database tests and existing set-upload cases.

## Rollout and migration

- The RFC PR itself is docs only. It does not apply migrations, change Auth, start a build, or merge itself.
- The later implementation PR goes into `dev`. CI applies its migration to staging. Production gets it when a release merges to `main`.
- Disabling email/password in Auth is done by hand on staging first, then on production, and only after this RFC is accepted, as part of implementation. This RFC PR does not change those settings.
- No EAS or native build. The native fingerprint does not change. The change is backwards compatible with the app already installed, which already uses Sign in with Apple only.
- The catalog lint in `test:db` starts failing on new unpinned functions or unindexed foreign keys as soon as the implementation PR lands. The hosted advisor check starts after it is wired to staging credentials, and uses the allowlist so today's intentional warnings do not fail the first run.

## Alternatives

- **Do nothing.** The warnings stay. The five unpinned functions and the missing index are small, but they are exactly the leftovers the rest of the schema already fixed, and nothing would catch the next one.
- **Fix the functions and the index only, with no CI check.** The current list would be clean until the next migration forgot a `search_path` or an index. Rejected: both checks will be added.
- **Convert security-definer RPCs to `SECURITY INVOKER`.** That would fight the project's rule that opinions live in the database. The RPCs should stay, documented on the allowlist, and keep checking the caller.
- **Drop unused indexes now.** The production and staging lists disagree, and traffic is still low. Rejected: leave them and allowlist the unused-index lint.
- **Leave email/password enabled and only turn on leaked-password protection.** Rejected: Sign in with Apple is the only sign-in method, so the email/password provider will be disabled as part of implementation.

## Open questions

2. **How should `ensure_detector_config` be locked down?** This is the counting-settings function. When you finish a set, the phone sends the thresholds it used to judge each push-up (the 7-inch bottom line, and the Full, Good, and count-or-not ratios). The function finds or creates a matching row in `detector_configs` and returns its id, which is stored on the set so later scoring can see which rules were in force. Today any signed-in session can call it, and it will insert a new row for any combination of numbers, not only a published version. Existing rows cannot be edited or deleted through this function.
   - Options: require sign-in only, and still accept any config values; require sign-in and only accept configs that match a published version; require sign-in and have the server own the config rows (the client no longer inserts; `submit_set` or a migration-owned catalog supplies the id).
   - Recommended: require sign-in, and only accept configs that match a published version (or have the server own the config rows). That stops a signed-in client from inventing thresholds, while still letting a set record which published rules it used.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-29 | Draft opened from the Nov 29 advisor run and issue #102. | Grok Bot |
| 2026-11-29 | Q1: Enforce Sign in with Apple only. Disable the email/password provider in Auth on staging and production as part of implementation. Do not change Auth settings in this RFC PR. (Sunny: "Okay yea let’s enforce Sign in with Apple. It’s the only method for signing in.") | Sunny |
| 2026-11-29 | Q3: Leave unused indexes and allowlist the unused-index lint. (Sunny: "Leave them.") | Sunny |
| 2026-11-29 | Q4: Add both CI checks: local `test:db` catalog assertions on every PR, and a hosted staging advisor run that fails on new WARNs not on the allowlist. (Sunny: "Yes let’s add those checks.") | Sunny |
| 2026-11-29 | Q5: Confirm that the Data API exposes only `public`, then revoke leftover `EXECUTE` grants on `private` helpers that invoker functions do not need, including `queue_set_submitted`. (Sunny: "Yes let’s confirm our public vs private API then removing extra access.") | Sunny |
