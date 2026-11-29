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

Pin `search_path` on the five functions that still leave it unset, add the missing index on `goal_enrollments(program_id)`, decide what to do about leaked-password protection, and add a CI check so new advisor warnings in our schemas cannot land unnoticed. The intentional exceptions (security-definer RPCs, anonymous invite previews, tables with RLS and no policies) stay, documented in an allowlist.

This came out of a database health check on Nov 29, 2026, logged as [#102](https://github.com/jackroseman/pushup-counter/issues/102). It does not change how push-ups are counted, and it does not change any screen in the app.

## Problem and evidence

Sunny asked for an issue and an RFC after a Supabase advisor run on production (`qjvmkqajlvpzfyynbetn`) and staging (`qkfdkeoijboazztnliob`):

> Create a GitHub issue for this and also an RFC

The health advisor was clean on both projects. The security warnings and the unindexed foreign key were the same on both. Unused-index lists differed (9 on production, 7 on staging) because they depend on traffic.

The findings, re-checked against the live catalogs and the function bodies on Nov 29, 2026:

**Worth fixing**

1. **Five functions have a mutable `search_path`:** `public.tg_sets_fill_time_zone`, `private.time_in_quiet`, `private.notification_is_quiet`, `private.standing_score`, and `private.person_label`. ([linter](https://supabase.com/docs/guides/database/database-linter?lint=0011_function_search_path_mutable)). They are ordinary helpers, not `SECURITY DEFINER`. `anon` and `authenticated` cannot execute the first four. `person_label` still has Postgres's default `EXECUTE` grant to `PUBLIC`. Most neighboring functions already pin `search_path`. Leaving it unset means a caller who can change `search_path` could, in principle, redirect unqualified names. These five should match the rest of the schema.

2. **`goal_enrollments_program_id_fkey` has no covering index.** ([linter](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys)). The table already indexes `id` and `user_id`. `program_id` (column 3) is a foreign key to `programs(id)` with no index, so deletes or joins on a program can fall back to a scan.

3. **Leaked-password protection is off** on both Auth projects. ([docs](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)). The app signs in only with Sign in with Apple (`signInWithIdToken` in `src/backend/auth.ts`). Every production identity (13) uses the `apple` provider. There is no email/password path in the app. The setting still matters if email/password is, or later becomes, enabled in the Auth dashboard. It is a dashboard setting, not a SQL migration.

**By design, after reading the bodies and grants**

- **19 `SECURITY DEFINER` RPCs** are executable by `authenticated`. That is how business logic stays in the database. Eighteen of them identify the caller with `auth.uid()` or `private.me()` (`private.me()` raises `not signed in` when `auth.uid()` is null). The exception is `ensure_detector_config`, below.

- **`invite_preview(p_token)` and `friend_invite_preview(p_code)`** are executable by `anon` so an invite link can show a preview before sign-in. Challenge tokens are 32 hex characters from a UUID. Friend codes are 8 characters from a 31-character alphabet (about 8.5×10¹¹ codes). A friend preview returns status, the inviter's username, and display name; the inviter's user id is included only when the caller is signed in. A challenge preview returns challenge metadata, the creator's username and display name, and usernames, display names, and scores for people who have attempted. A blocked caller gets `invalid` on a friend link. A bad token returns `not_found` or `invalid` without extra fields. This is the amount of data the invite pages need, not a dump of the underlying rows.

- **RLS is on with no policies** on `private.friend_invite_redemptions`, `private.notification_outbox`, `private.server_config`, and `public.friend_invite_links`. Table privileges are revoked from `anon` and `authenticated`. The app reaches `friend_invite_links` only through the invite functions. The three `private` tables are not granted to the app roles, so a direct read is denied even before a policy would apply.

- **Unused indexes** are expected at this traffic level. The production and staging lists overlap but are not the same, so they are a poor basis for dropping indexes.

**Additional finding from the body review**

- **`ensure_detector_config` does not check `auth.uid()`.** It is `SECURITY DEFINER` and executable by `authenticated`. Any signed-in user can insert a new `detector_configs` row (idempotent upsert; existing rows are not changed). This is not a data leak, but it is the one public security-definer RPC that does not identify the caller. Confirmed on production and on staging after the RFC 0002 migration.

- **Private-schema execute grants, not confirmed as an API gap.** Several `private` helpers are executable by `authenticated`, and a few also by `anon`, including `private.queue_set_submitted` (security definer; it queues notifications from a set id and does not check the caller). `authenticated` has `USAGE` on schema `private`. The Data API's exposed-schema list could not be read from SQL. If `private` is not exposed (Supabase's default is `public` only), these grants are not reachable over the API. That should be confirmed, and leftover grants revoked where `SECURITY INVOKER` callers do not need them.

## Goals and non-goals

**Goals**

- Pin `search_path` on the five functions that still leave it unset, without changing their behavior.
- Add a covering index for `goal_enrollments(program_id)`.
- Decide whether to turn on leaked-password protection, and whether email/password should stay disabled in Auth.
- Decide how to treat `ensure_detector_config` and the private-schema execute grants.
- Add a CI check that fails on new advisor warnings in our schemas, with a committed allowlist for the intentional exceptions.
- Keep business logic in the database. Document, do not quietly remove, the by-design exceptions.

**Non-goals**

- Changing how reps are counted, scored, or shown.
- Changing invite preview payloads, invite token or code formats, or who may call the invite preview functions.
- Converting security-definer RPCs to `SECURITY INVOKER`.
- Dropping unused indexes.
- Applying Auth dashboard changes as part of a SQL migration.
- A new native build, an OTA, or any change to production or staging in this RFC PR. Implementation comes after the RFC is accepted, in a later PR, and only then do migrations go through the usual `dev` → staging and `main` → production path.

## User experience

No screens change. Counts, challenges, friends, and invite pages work the same way.

The only user-visible effect would come from the Auth decision: if leaked-password protection is turned on and email/password sign-in is ever enabled, someone trying to use a known-leaked password would be blocked. Sign in with Apple, which is what the app uses today, is unchanged.

## Proposal

One later implementation PR, after this RFC is accepted, does the following.

### 1. One migration

- Recreate the five functions with `SET search_path` pinned the same way neighboring functions in those files already do (`public` or `''`), leaving their bodies unchanged.
- `CREATE INDEX` on `public.goal_enrollments (program_id)`.

If question 2 says to require a signed-in caller on `ensure_detector_config`, that check goes in the same migration: raise `not signed in` when `auth.uid()` is null, still allowing the idempotent upsert of a config row. Broader restrictions (known algorithm versions only, or moving the insert so only `submit_set` can do it) are optional follow-ups if chosen here.

If question 5 says to tighten private-schema grants, the same migration revokes `EXECUTE` on private helpers from `anon` and `authenticated` where a `SECURITY INVOKER` caller does not need it, after confirming the Data API does not expose `private`. `queue_set_submitted` should not stay callable by those roles.

### 2. Leaked-password protection

This is a Supabase Auth dashboard setting, not a migration, and it must be set on staging and on production separately. The implementation notes in the repo will say how, and the hosted advisor check will watch it. Do not change either project's Auth settings until this RFC is accepted and the chosen answer is carried out on purpose.

### 3. CI check and allowlist

Add a committed allowlist, for example `supabase/advisor-allowlist.md` or a small JSON file, that lists the intentional exceptions:

- The 19 authenticated security-definer RPCs: `block_user`, `cancel_challenge`, `delete_my_account`, `enroll_goal`, `ensure_detector_config`, `friend_invite_preview`, `invite_preview`, `my_friend_invite`, `my_league`, `my_recap_ranks`, `redeem_friend_invite`, `redeem_invite`, `register_push_token`, `remove_friend`, `reset_friend_invite`, `respond_friend_request`, `search_users`, `send_friend_request`, `unblock_user`.
- The two anonymous invite previews: `invite_preview(p_token)`, `friend_invite_preview(p_code)`.
- The four tables with RLS and no policies: `private.friend_invite_redemptions`, `private.notification_outbox`, `private.server_config`, `public.friend_invite_links`.
- Unused-index findings, which are informational and traffic-dependent.

Two checks, because some advisors only exist on a hosted project:

- **On every PR, in `npm run test:db`.** After migrations apply in PGlite, assert that every function in `public` and `private` has `search_path` set, and that every foreign key in those schemas has a covering index. A new unpinned function or unindexed foreign key fails CI. This needs no hosted secrets and runs in the existing `checks` job.
- **On staging, after a migration deploy (or on a schedule).** Run the Supabase advisors (or `supabase db lint` against the linked staging project) and fail on a new `WARN` in our schemas, or a new Auth warning, that is not on the allowlist. That is the only way to catch leaked-password protection being off, and to notice a new security-definer grant. Production is not written to; a production advisor read can be added later the same way, as a report, not a deploy step.

Adding a new intentional exception means updating the allowlist in the same PR and explaining why.

## Data model and RPC/view changes

The scoring views, counting RPCs, and invite preview payloads do not change.

The migration only:

- Pins `search_path` on five existing functions. Their arguments, return types, and bodies stay the same.
- Adds `goal_enrollments(program_id)` as an index. No column changes.
- Optionally, if chosen in the questions: a signed-in check on `ensure_detector_config`, and tighter `EXECUTE` grants on private helpers.

No new tables, views, or RPCs. Business logic stays in the database.

## Testing

Follow the testing philosophy in [docs/developer-guide.md](../developer-guide.md#testing-philosophy): assert decisions, not that a function was touched.

- Existing `test:db` cases still pass, including the `tg_sets_fill_time_zone` path on set upload and the invite preview cases already in the suite.
- A new catalog assertion, run after migrations in `test:db`: every `public` and `private` function has `search_path` set, and every foreign key in those schemas has a covering index. That is the decision the lint is meant to protect.
- A signed-out or `anon` role cannot `SELECT` from `friend_invite_links` or the three `private` tables (RLS plus revoked grants). If those denials are not already asserted, add them.
- If `ensure_detector_config` gains a signed-in check: a call without `auth.uid()` fails, and a signed-in call still upserts a config and returns an id.
- If private grants are tightened: `authenticated` cannot execute `queue_set_submitted`, and existing public RPCs that depend on private helpers still work.
- The hosted advisor check, when added, is tested with a fixture allowlist so a warning that is not listed fails, and a listed warning does not.

No new client tests, because no client behavior changes.

## Rollout and migration

- The RFC PR itself is docs only. It does not apply migrations, change Auth, start a build, or merge itself.
- The later implementation PR goes into `dev`. CI applies its migration to staging. Production gets it when a release merges to `main`.
- Leaked-password protection, if turned on, is set by hand on staging first, then on production, and only after this RFC is accepted.
- No EAS or native build. The native fingerprint does not change. The change is backwards compatible with the app already installed.
- The catalog lint in `test:db` starts failing on new unpinned functions or unindexed foreign keys as soon as the implementation PR lands. The hosted advisor check starts after it is wired to staging credentials, and uses the allowlist so today's intentional warnings do not fail the first run.

## Alternatives

- **Do nothing.** The warnings stay. The five unpinned functions and the missing index are small, but they are exactly the leftovers the rest of the schema already fixed, and nothing would catch the next one.
- **Fix the functions and the index only, with no CI check.** The current list would be clean until the next migration forgot a `search_path` or an index.
- **Convert security-definer RPCs to `SECURITY INVOKER`.** That would fight the project's rule that opinions live in the database. The RPCs should stay, documented on the allowlist, and keep checking the caller.
- **Drop unused indexes now.** The production and staging lists disagree, and traffic is still low. Leave them until usage is meaningful on both.

## Open questions

1. **Should leaked-password protection be turned on?** It is off on staging and production today. The app and all 13 production identities use Sign in with Apple only, so this setting does nothing until email/password is used. It is a dashboard change on each project, not a migration.
   - Options: turn it on for both projects; leave it off and document that email/password is unused; turn it on, and also confirm that the email/password provider is disabled in Auth.
   - Recommended: turn it on, and confirm that email/password is disabled in Auth if we do not plan to use it. Turning the protection on is harmless for Apple sign-in and is a backstop if a password path is ever enabled.

2. **Should `ensure_detector_config` require a signed-in caller?** Today any authenticated session can insert a new config row. Existing rows cannot be edited or deleted through this function.
   - Options: leave it as it is; require `auth.uid()` to be present and otherwise leave the upsert alone; stop client inserts and let only `submit_set` (or `service_role`) create configs.
   - Recommended: require `auth.uid()` in the same migration, and leave the upsert as it is. That closes the one security-definer RPC that does not identify the caller, without changing how set upload stores a config. Tightening further can wait unless we see junk rows.

3. **Should unused indexes be dropped?** Production has 9 unused indexes, staging has 7, and the names are not the same.
   - Options: leave them and allowlist the unused-index lint; drop indexes unused on both projects.
   - Recommended: leave them. The lists depend on traffic, and dropping from a linter finding would be premature.

4. **How far should the CI advisor check go?** Some findings (search path, missing indexes) can be asserted in PGlite. Others (leaked-password protection, live security-definer grants) need the hosted project.
   - Options: local `test:db` catalog assertions only; hosted staging advisors only; both.
   - Recommended: both. Pull requests get the local check with no extra secrets. Staging, after a migration deploy, fails on a new `WARN` that is not on the allowlist, including Auth settings.

5. **Should private-schema `EXECUTE` grants be tightened?** Several `private` helpers are executable by `authenticated`, and a few by `anon`, including `queue_set_submitted`. This is only an API gap if schema `private` is exposed in the Data API, which could not be confirmed from SQL.
   - Options: confirm that `private` is not exposed and leave the grants; confirm it is not exposed, and also revoke leftover `EXECUTE` grants that invoker functions do not need, especially on `queue_set_submitted`.
   - Recommended: confirm the Data API exposes only `public`, then revoke leftover grants in the same migration. `queue_set_submitted` should not be callable by `anon` or `authenticated`.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-29 | Draft opened from the Nov 29 advisor run and issue #102. No questions answered yet. | Grok Bot |
