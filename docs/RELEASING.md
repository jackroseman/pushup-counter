# Releasing Rep Royale

How a merged change reaches a phone, what uses EAS builds (15 a month on the free plan),
and the exact steps for a release. CONTRIBUTING.md covers branches, PRs and CI.

## What happens after a merge

| merge into | GitHub Action          | ships to                                          |
|------------|------------------------|---------------------------------------------------|
| `dev`      | `eas-ship.yml`         | Pushup Dev (profile/channel/EAS env `development`) |
| `main`     | `eas-ship.yml`         | Rep Royale on TestFlight (profile/channel/EAS env `production`) |
| `dev`/`main`, only if `supabase/` changed | `supabase-deploy.yml` | staging / prod Supabase |

On `dev`, `eas-ship.yml` is started by the `ship` job in `ci.yml` after a merge, and
only after the `checks` job has passed for that exact merge commit (it is no longer
triggered by push alone, so a red CI run cannot reach a phone). Until the next
`dev` → `main` release, `main` still uses the previous ship-on-push workflow. After
that release, merges to `main` wait for `checks` the same way.

When it does run, it calls `scripts/eas-ship.sh` on a GitHub runner (no EAS queue):

1. Fingerprint the project with `eas fingerprint:generate` (same hash EAS builds record).
2. **A build of that profile has this fingerprint** (finished, queued or building, any
   age): **JS-only change**. Publish an OTA update (`eas update --channel <profile>`), with
   the merge commit subject as the message. Takes a few minutes, no build.
3. **No build has this fingerprint: native change.**
   * `development`: the dev runtime version *is* the fingerprint, so it starts
     `.eas/workflows/build-dev.yml` (1 build). Install the new Pushup Dev build when it is done.
   * `production`: the runtime version is `expo.version`. If that version already has a store
     build, the job **fails** and publishes nothing: an OTA would reach that build without
     its native code. That is a safety net; the release PR should already have bumped the
     patch (below). If the version is new, it starts `.eas/workflows/build-production.yml`
     (1 build + upload to TestFlight).
   * A build workflow that is already running is not started twice.
   * Then, in the same run, it publishes an OTA update of this commit for the new runtime
     (no rollout percentage). No installed app has that runtime yet, so nobody receives it
     early; the new build shows it in its Updates tab from the start, which keeps
     `eas update:republish` and rollbacks working for that build. The build embeds the same
     JS and is newer than this update, so installs do not download it again. If this publish
     fails the job is red; re-run **EAS ship**: it finds the queued build and publishes.

Markdown, `docs/`, `supabase/`, `__tests__/`, `.github/` and `tools/` changes do not
start `eas-ship.yml` at all. A newer merge that will ship cancels a running ship (it ships
the newer passing commit instead), so duplicate runs never need cancelling by hand. A
docs-only merge, or a merge whose `checks` job failed, does not start a ship and does
not cancel one that is already running. A ship also skips if its commit is no longer
the branch tip, so a superseded run cannot publish stale code.

The EAS workflows in `.eas/workflows/` have **no push trigger**. They only run when
`eas-ship.sh` starts them or when you run them by hand.

## Runtime versions (which builds an OTA reaches)

| variant      | `runtimeVersion` | why |
|--------------|------------------|-----|
| production   | `appVersion` (`expo.version` in `app.json`) | Readable versions for the store. A native change needs a version bump; the release PR does this automatically, and `eas-ship.sh` enforces it with the fingerprint. |
| development  | `fingerprint` (set in `app.config.ts`) | Dev builds are rebuilt for native changes without a version bump; an old dev build never gets an update it cannot run. |

## Release recipe (`dev` -> `main`)

1. On `dev`, check the change on Pushup Dev.
2. `scripts/release.sh`: opens (or reuses) the PR `dev` -> `main`, lists the commits, and
   brings the PR up to date with `main` if it is BEHIND. It never merges.
   After the release PR is opened, updated, or edited, two small workflows run:
   * `.github/workflows/release-pr-closes.yml` writes `Closes #N` onto the
     release PR body. It collects every `Closes` / `Fixes` / `Resolves` and,
     on implementation PRs, every `Refs` from the included PRs, plus the
     `issues:` lists in RFC files this release implements. A commit subject
     like `(#99)` is not treated as a pull request unless that number is
     actually a PR. The workflow does not run on every push, so it does not
     spend CI minutes on ordinary commits. GitHub only auto-closes issues from
     PRs merged into `main` (the default branch), and it does not reliably
     chain those keywords through a merge commit, so the release PR has to
     list them itself. Issues labeled `on-dev` are waiting for this release
     and should match that `Closes` list. Open issues mean the work is not
     in production yet. To refresh the list later, edit the PR body, or run
     `.github/scripts/release-closes.sh --apply <pr>`. After the release
     merges, `.github/scripts/release-closes.sh --verify <pr>` checks that
     each listed issue actually closed. If you open the release PR by hand,
     include the `Closes #N` lines, or edit the body to trigger the workflow.
   * `.github/workflows/release-pr-version.yml` fingerprints the PR head the
     way a production ship would. If that fingerprint already has a production
     store build, nothing happens (JS-only; it will ship as an OTA). If it is a
     native change and the current `expo.version` already has a store build, it
     opens a PR into `dev` that bumps the patch (`app.json`, `package.json`,
     and the package-lock root version, e.g. 1.3.1 -> 1.3.2), waits for the
     required `checks` job, squash-merges it, and starts CI on the new `dev`
     tip so this release PR's required check runs. A version that does not yet
     have a store build is left alone, so it cannot double-bump. Development
     builds are not started. You do not bump the version by hand.
3. Wait for `checks` (and for the version bump to land, if one was needed), then
   merge it (**merge commit**, not squash). On this release PR, the required
   `checks` job includes a production migrations dry run (`supabase db push
   --dry-run`, never `--include-all`, nothing is applied), using the repo
   secret `SUPABASE_ACCESS_TOKEN` and the repo variable `PROD_PROJECT_REF`.
   It cannot use the `production` GitHub environment, which only allows the
   `main` branch. After merge, a separate `prod-migrations-dry-run` job runs
   on `main` in that environment and must pass before ship. Issues listed in
   `Closes #N` close automatically when this merge lands on `main`.
4. Watch **Actions -> CI** (the merge commit's `checks`, then `ship` if the change is
   shippable) and **Actions -> EAS ship** on GitHub. If `checks` is red, nothing is
   published and no build is started. If production does not yet have the four
   `APPLE_*` Edge Function secrets for `apple-token`, set them on production with
   Jack's OK (see [below](#sign-in-with-apple-secrets-on-production)). Staging
   already has them. Until they are set, account deletion still works, but Apple
   is not told to drop Sign in with Apple access.
   * OTA: TestFlight installs get it on the next launch and run it on the launch after.
   * Build: follow the link to the EAS workflow. Testers get it in TestFlight once Apple has
     processed it (about 10-30 min; the first build of a version for external testers needs
     Beta App Review). Groups and "What to Test" are set in App Store Connect -> TestFlight.
   * Upload failed: `eas submit -p ios --id <build id>` retries without a new build.
5. Optional: `git tag vX.Y.Z origin/main && git push origin vX.Y.Z`.

## By hand

```bash
scripts/eas-ship.sh development --dry-run           # what a merge to dev would do
node --test scripts/tests/eas-ship-cases.mjs         # eas-ship.sh decisions against a fake eas (CI runs it)
node --test scripts/tests/release-version-bump-cases.mjs  # when a release PR should bump the patch (CI runs it)
scripts/eas-ship.sh production --rollout 10         # publish to 10% of production (from main)
eas workflow:run .eas/workflows/build-dev.yml --ref dev           # new dev client (1 build)
eas workflow:run .eas/workflows/build-production.yml --ref main   # new store build + upload (1 build)
```

GitHub: **Actions -> EAS ship -> Run workflow** on `dev` or `main` re-ships that branch
(inputs: rollout percentage, dry run). Use it to retry a failed ship.

Internal (dev) builds expire after 14 days. An expired build still counts as "has this
fingerprint", so OTAs keep publishing; when you need to install it again, run
`build-dev.yml` by hand.

## Build budget

Builds happen only for a native change or a manual run: at most one dev build and one
store build per native change. Check usage at expo.dev -> account -> Usage.

## Rolling back

See CONTRIBUTING.md section 9 (`eas update:republish`, revert PRs).

## Secrets this needs

* `EXPO_TOKEN` (GitHub repo secret): Expo access token for `jackroseman33s-team`, used by
  `eas-ship.yml` and by the release-PR version bump workflow (to fingerprint the
  production profile and list store builds). Without it, ship warns and ships nothing,
  and the auto version bump cannot run.
* EAS credentials (App Store Connect API key) for the upload, stored on EAS. Never commit a `.p8`.
* Sign in with Apple revocation secrets for the `apple-token` Edge Function: staging
  already has them; production is set at release (next section).
* Report email secrets for the `report-alert` Edge Function (`RESEND_API_KEY`,
  `REPORT_ALERT_EMAIL`): set per project, after the Resend account exists (see
  [Report email alerts](#report-email-alerts)).

## Sign in with Apple secrets on production

The `apple-token` function reads four Edge Function secrets. Staging already has
them. Set them on production **only at release, and only with Jack's OK**, using
`supabase secrets set` from an env file (never committed) so the private key is
never printed or pasted into chat.

* `APPLE_TEAM_ID` — not a secret
* `APPLE_SIWA_KEY_ID` — not a secret
* `APPLE_CLIENT_ID` — the `.dev` bundle id on staging, `com.jackroseman.pushupcounter`
  on production; not a secret
* `APPLE_SIWA_PRIVATE_KEY` — the Sign in with Apple `.p8` contents; the only secret
  of the four

```bash
# After Jack has said yes. Write a mode-600 env file (never commit it) and:
supabase secrets set --env-file <that file> --yes
```

The key owner should keep a private backup, because Apple allows only one
download. Never commit the key, print it, or put it in chat.

Until these four are set, `apple-token` on production stores nothing and leaves
the revocation queue alone.

## Report email alerts

When someone reports a person (#104), the `report-alert` Edge Function emails the
reviewer through [Resend](https://resend.com). It reads two required secrets and one
optional one. Set them per project with `supabase secrets set` from a mode-600 env file
(never committed, never printed, never put in chat):

* `RESEND_API_KEY` — a Resend API key with sending access. The only real secret.
* `REPORT_ALERT_EMAIL` — the address that gets the alerts. Not in the repo or the app.
* `REPORT_ALERT_FROM` — the sender, `Rep Royale <alerts@SITE-DOMAIN>`, where `SITE-DOMAIN` is the host in `src/config/site.json`. It is optional in the
  code, but set it on every project that has the other two. Without it the function uses
  Resend's test sender (`onboarding@resend.dev`), which can only deliver to the address the
  Resend account was created with, so alerts to the contact address would be refused.
  The site domain must be added in Resend and show **Verified** first, with the
  DNS records Resend lists (DKIM, and SPF and MX on a `send` subdomain) added in Vercel DNS.
  Those records do not touch the root MX records that forward the contact address through ImprovMX. A
  `_dmarc` TXT record (`p=none`, reports to the contact address) is in place too.

Set `RESEND_API_KEY` and `REPORT_ALERT_EMAIL` on a project only once the sending domain is
verified and `REPORT_ALERT_FROM` is set in the same step. A refused send counts as a failed
try, and after 20 tries a report's email is no longer attempted (the report stays in the
queue). To check delivery after setting them, file a report on staging and look for the email
at the contact address (`contactEmail` in `src/config/site.json`).

Resend's free plan allows 100 emails a day and 3,000 a month. Until both required
secrets are set, `report-alert` sends nothing and leaves reports in the queue; they are
emailed once the secrets exist. Check the queue any time with
`select * from private.report_queue;`. Reviewers resolve a report with
`select private.resolve_report(<id>, 'dismiss' | 'reset_name' | 'remove', '<note>');`
run as the database owner.

## Expiry and renewals

Things that stop working on a date, and what stops. Put the dates in a calendar or a
reminder routine; nothing in the repo sends a warning.

| What | When it lapses | What breaks | What to do |
|------|----------------|-------------|------------|
| The site domain (`siteUrl` in `src/config/site.json`, registered through Vercel) | Dec 3, 2027, 9:16 AM Eastern. Auto-renew is on | Site, privacy and support pages, invite links, `help@` forwarding, admin dashboard hosts | Keep the card on the Vercel account valid. Check in Nov 2027 |
| Apple web client secret (Supabase Auth, Apple provider, Services ID `com.jackroseman.pushupcounter.web`) | At most 6 months after it is generated, separately for staging and production | Admin dashboard sign-in only. The iPhone app signs in natively and does not use it | Generate a new one and paste it into that project's Auth settings. Set a reminder when each one is created, about 5 months out. Staging's runs out about Jun 1, 2027. Production's date starts when it is set at release |
| Apple Developer Program membership | Yearly. Paid Oct 2026, so about Oct 2027 | App Store listing and TestFlight stop, and new builds cannot be signed | Renew in App Store Connect before the date Apple shows under Membership |
| TestFlight builds | 90 days after each upload | Testers lose that build | Ship a newer build before then. The public App Store release replaces this |
| Internal (dev) builds | 14 days after the build | The Pushup Dev app stops opening | Run `build-dev.yml` when you need a new one (see above) |
| Sign in with Apple key (used by `apple-token`) | Does not expire. It can be revoked | Account deletion stops telling Apple to drop access | Keep a private backup. Apple allows one download |
| App Store Connect API key (used by EAS submit) | Does not expire. It can be revoked | Uploads to TestFlight fail | See CONTRIBUTING.md section 8 to rotate |
| `SUPABASE_ACCESS_TOKEN` (GitHub secret) | Depends on the expiry chosen when the token was made. Not recorded | Staging and production deploys fail and open a `deploy-failed` issue | Check supabase.com/dashboard/account/tokens and note the expiry here |
| `EXPO_TOKEN` (GitHub secret) | Depends on how the token was made. Not recorded | Ships and the release version bump stop | Check expo.dev access tokens and note the expiry here |
| `RESEND_API_KEY` | Does not expire. It can be revoked | Report emails stop. Reports stay in the queue | Create a new key in Resend and set it again as an Edge Function secret |
| Resend sending domain | Stays verified while its DNS records stay in place | Report emails are refused | Do not delete the Resend records in Vercel DNS |
