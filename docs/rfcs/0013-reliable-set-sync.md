---
rfc: 13
title: "Reliable set sync: an outbox with guaranteed eventual consistency"
status: Implemented
author: "Grok Bot"
created: 2026-12-02
updated: 2026-12-02
issues: [171]
owner: "Jack Roseman"
---

# RFC 0013: Reliable set sync: an outbox with guaranteed eventual consistency

## In plain words

Every set you finish goes into an outbox on your phone, like an email outbox. It stays there until the server confirms it has the set. If you are offline, the app is closed, or your sign-in has expired, the set waits and goes out later, trying again and again, a little slower each time. It is never thrown away because it failed too many times.

If the server refuses a set, it records why, and the app tells you in plain words. Today a refused set is quietly dropped and you never find out. A set only counts toward your totals once the server has it, and the server alone decides what counts.

Sets already stuck on a phone from before this change are not rescued. When the new outbox ships, the app clears the old local history. Few people are affected.

## How it works

```mermaid
sequenceDiagram
    participant U as You
    participant O as Phone outbox
    participant S as Server (submit_sets)
    participant R as set_rejections
    U->>O: Finish a set (saved to outbox first)
    O->>S: Send set (client_set_id, queued_at, attempts)
    alt Network down or session expired
        S--xO: No answer
        Note over O: Entry stays. Wait with backoff,<br/>or pause until sign-in refreshes
        O->>S: Retry later (same client_set_id)
    end
    S->>S: Validate, then upsert by (user, client_set_id)
    alt Accepted or already had it
        S-->>O: accepted / duplicate
        O->>O: Remove entry
    else Refused
        S->>R: Store reason (too_long, no_reps, ...)
        S-->>O: rejected + reason
        O->>O: Remove entry
        O->>R: Read my_set_rejections()
        O-->>U: Settings row: "1 failed" + reason
    end
```

```mermaid
stateDiagram-v2
    [*] --> Queued: set finished
    Queued --> Sending: wake-up or timer
    Sending --> Waiting: network error, timeout, 5xx, expired session
    Waiting --> Sending: backoff elapsed, or network back / token refreshed / manual tap
    Sending --> Accepted: server stored it
    Sending --> Duplicate: server already had it
    Sending --> Deleted: user deleted this set
    Sending --> Rejected: server refused, reason stored
    Accepted --> [*]: removed from outbox
    Duplicate --> [*]: removed from outbox
    Deleted --> [*]: removed from outbox
    Rejected --> Shown: removed from outbox, reason shown in Settings
    Shown --> [*]: user dismisses
```

## Summary

The phone saves a set, then uploads it in a separate step with no durable queue behind it for solo sets, no backoff, and no memory of why a set failed. This RFC adds one durable on-device outbox for every set (solo and challenge), one idempotent server call that answers per set (`submit_sets`), and a server table of rejections with reasons that the app shows. The server owns all validation. The phone queues, sends, and removes an entry only when the server acknowledges it. It also adds the timing and rejection data needed to measure upload health.

It is JavaScript plus a migration. It needs no new native build.

## Problem and evidence

Jack asked ([#171](https://github.com/jackroseman/pushup-counter/issues/171)): "Have we ever missed syncing sets? Is that process robust?" and then: "We need a reliable system for syncs. Like an email outbox. It guarantees eventual consistency."

His You page showed Lifetime 737 while production holds 627 reps for his account, about 110 reps that exist only on his phone. Which sets those are, and why they never uploaded, is still being traced on the You page fix. The audit below shows how a set can go missing without anyone noticing, and that we cannot tell today whether it has happened to others.

### How uploads work today

Source files are at commit `30df18f` (`origin/dev`).

| Step | What happens | Source |
| --- | --- | --- |
| Save | The set is written to `pushupcounter.history.v1` in AsyncStorage, capped at 200 sets (`MAX_HISTORY`). A failed save is swallowed: `historyStore.add(record).catch(() => {})`. | `storage/history.ts`, `session/useSession.ts` |
| Trigger | Solo upload runs when history changes, at sign-in, and when the app returns to the foreground (at most once per interval). There is no timer. If nothing triggers it, nothing retries. It waits until the account has a profile. | `backend/IdentityProvider.tsx` |
| Send | `syncSets` sends eligible sets oldest first with `submit_set`, which is idempotent on `(user, client_set_id)`. It stops at the first transient error. | `backend/sync.ts` |
| Skip, silently | The phone never sends a set with no reps, bad times, or longer than 2 hours (`skipReason`). They are not marked rejected and nothing is shown. | `backend/sync.ts` |
| Rejected | An error with SQLSTATE class 22 or 23 puts the id in `rejected`. It is never retried and not shown to the user, except as a count that Settings does not display (it shows backed up vs eligible). | `backend/sync.ts` |
| Challenge sets | They use a second queue (`battleUploads.v1`) through the `submit-set` Edge Function. A set that fails 20 times, or fails permanently, moves to a `failed` list that keeps the last 20 and is not shown in Settings. | `battles/uploadQueue.ts` |
| Auth expiry | An expired session returns a non-22/23 error, which counts as transient. The sync stops and waits for the next trigger. | `backend/sync.ts` |
| App killed | Solo: safe, because history is the queue and the next launch resends what the sync state does not list as uploaded. Challenge: safe, the queue is on disk. | both |
| Logging | None. There is no telemetry, no server record of a rejected insert, and no table for failures. | repo-wide search |

### What the server shows

Read-only queries on production, 2026-12-02 (America/New_York). Aggregates only.

- 205 sets from 14 of 15 profiles: 197 solo, 8 challenge. 5 tombstones, all for one account. 15 devices.
- Median gap between `ended_at` and `received_at` is under a second. Three sets arrived late: 1.8 days, 25 days, and 1 hour 10 minutes after they ended. Late uploads work; the backlog does get flushed.
- In a 24-hour log window, `submit_set` was called 24 times, all with status 200. No rejected call was visible, but the logs only keep a short window and record no reason.
- The server cannot say which sets a phone has that it lacks. It only knows what it received. No table records a failed or skipped upload.

So we can say that uploads usually work and that late ones recover. We cannot say that none were lost, and we cannot say for any other tester.

### Ways a set can go missing today

1. A rejected or skipped set is dropped without a word (rows above).
2. A challenge set is dropped after 20 failed tries, with no message.
3. A failed local save is ignored, so the set exists nowhere.
4. The 200-set cap trims the oldest local sets, which matters only if they never uploaded.
5. A solo upload that finds no trigger (the app stays open and offline, then goes online with no foreground event) waits.

## Goals and non-goals

**Goals**

- A set the user finishes is never lost to a retry limit, an expired sign-in, or a closed app. It stays queued until the server answers.
- The server decides every outcome. Each upload gets a per-set answer: accepted, already had it, deleted, or rejected with a reason.
- A rejection is stored on the server with its reason and shown to the user. Nothing is dropped silently.
- Uploads retry with backoff across app launches and sign-in refreshes.
- We can measure upload health on the server: rejections by reason and app version, and how long sets waited.
- One outbox for solo and challenge sets.

**Non-goals**

- Rescuing sets already stuck on phones. Jack decided this affects few people. The new build clears the old local history (see [Rollout](#rollout-and-migration)).
- A server-to-phone "which sets do you lack" reconciliation. The outbox removes the need: an entry leaves only on acknowledgment.
- Changing how totals, streaks or charts are computed. The progress RFC owns that. Screens still never show numbers from the phone's copy.
- Offline numbers. A set counts after the server has it.
- Changing the challenge claim rules.

## User experience

Today Settings > Account has a **Sets backed up** row. Its value comes from `backupValue()`: "All", "3 of 5", "Not yet", "Backing up". Tapping it runs a sync. This RFC keeps that row and changes only what its value says and what a tap shows. No new screens.

**Frames.** `CURRENT` is the real Settings screen from `tools/preview` at commit `30df18f`, files `SettingsScreen.tsx` and `src/progress/settingsView.ts`. The `MOCKUP` frames change only the row's value text, or draw the native alert over the same render. See [assets/0013/src/README.md](assets/0013/src/README.md). They use synthetic fixtures.

| CURRENT | MOCKUP: sets waiting |
| --- | --- |
| ![CURRENT: Settings with the Sets backed up row](assets/0013/current-settings.png) | ![MOCKUP: the row reads 2 waiting](assets/0013/mockup-settings-waiting.png) |

| MOCKUP: a set failed | MOCKUP: tap the row to see why |
| --- | --- |
| ![MOCKUP: the row reads 1 failed in amber](assets/0013/mockup-settings-attention.png) | ![MOCKUP: alert explaining why the set could not be saved](assets/0013/mockup-failed-set.png) |

What changed from today: the row value says **2 waiting** while the outbox holds sets, and an amber **1 failed** when the server refused a set. Tapping the row when a set failed opens an alert with the date, the rep count and the server's reason, with **Contact support** and **Close**. The reason text comes from the server, so the app has no wording of its own for rules. The alert's **Close** dismisses the notice (the server keeps the record). Today the row says "All", "Not yet", "3 of 5" or "Backing up", and tapping it only syncs.

States:

| State | Row value | Tap |
| --- | --- | --- |
| Outbox empty, nothing failed | All | Syncs now (unchanged) |
| Sending | Backing up | Nothing |
| Waiting (offline, session refreshing, or backing off) | N waiting | Tries now and resets the wait |
| A set was refused | N failed (amber) | Shows the reasons |
| No sets yet | No sets yet | Nothing |

Empty and error states: with no network, the row says **N waiting** and nothing else interrupts the user. After a set finishes, the summary screen is unchanged. We do not add a banner on Today, because a waiting set is normal and resolves itself.

## Proposal

### The outbox on the phone

One AsyncStorage entry, `outbox.v1`, holds a list of entries. It replaces `sync.v1`'s `uploaded` and `rejected` lists, the solo `syncSets` loop, and `battleUploads.v1`.

```ts
type OutboxEntry = {
  clientSetId: string;            // SessionRecord.id; the idempotency key
  challengeId?: string;           // set for challenge attempts
  payload: SetPayload;            // what toSetPayload builds today
  queuedAt: number;               // ms since epoch, sent to the server
  attempts: number;               // sent to the server
  nextAttemptAt: number;          // ms since epoch
};
```

Rules:

1. **Enqueue is the save.** Finishing a set writes the outbox entry before the summary screen shows. If that write fails the app tells the user the set was not saved; it is no longer swallowed.
2. **An entry leaves only when the server answers definitively** (accepted, already had it, deleted, rejected). A network error, a timeout, a 5xx, a 401 or an expired session never removes it. There is no maximum number of attempts.
3. **Backoff per entry, not per queue.** After a transient failure the delay grows 5 s, 30 s, 2 min, 10 min, 1 h, then stays at 6 h, each with random jitter of up to 20%. One stuck entry does not block the ones behind it.
4. **Wake-ups.** The outbox runs after enqueue, at app start, on foreground, on sign-in and on every Supabase `TOKEN_REFRESHED` event, on the network coming back, and from **Sets backed up** taps. Wake-ups other than the timer reset `nextAttemptAt`, so a returning network does not wait out a long delay.
5. **Auth expiry does not burn attempts.** A 401 or a JWT-expired error pauses the outbox until the session refreshes. This avoids the refresh race fixed in #165 turning into lost attempts.
6. **Crash safety.** Sends are idempotent, so the worst case of a kill between "server accepted" and "entry removed" is a duplicate send, which the server answers "already had it" and the phone then removes the entry.
7. **One writer.** A mutex serializes all reads and writes of `outbox.v1`.
8. The phone does not validate. The client-side `skipReason` (no reps, bad times, 2 hours) goes away. The phone sends everything and the server decides.

### The server answers per set

`submit_sets(p jsonb)` takes up to 20 entries and returns one result per `clientSetId`, in a single response, and it does not raise on a bad set, so one bad set cannot roll back the others (the current `submit_set` raises, which rolls back its own call and leaves nothing to record).

| status | Meaning | Phone does |
| --- | --- | --- |
| `accepted` | Stored | Remove entry |
| `duplicate` | Already stored (same user and `client_set_id`) | Remove entry |
| `deleted` | The user deleted this set (tombstone) | Remove entry |
| `rejected` | Refused, with `reason_code` and `message` | Remove entry; show the reason from the server |

Transport or database failure of the whole call returns an error, and the phone keeps everything.

Reason codes are decided in the database: `no_reps`, `bad_times`, `too_long` (over 2 hours), `bad_value`, `challenge_closed`, `not_in_challenge`, `not_recent_enough`, `already_in_challenge`, `other`. The `message` text is also written on the server so wording changes need no app update.

Challenge attempts go through the same call. The server applies the claim checks that today live in `submit_set` and the `submit-set` Edge Function (see Open question 4 on whether the Edge Function stays).

### Rejections are stored and shown

New table `public.set_rejections`, primary key `(user_id, client_set_id)`. A repeat rejection of the same set updates the row instead of adding one. Columns include `reason_code`, `message`, `started_at`, `ended_at`, `rep_count`, `challenge_id`, `device_id`, `app_version`, `update_id`, `created_at`, `dismissed_at`. A set that is later accepted (for example after a fix on the server) deletes its rejection.

The app reads `my_set_rejections()` and shows the count and reasons. `dismiss_set_rejection(client_set_id)` sets `dismissed_at`. The phone does not keep rejection state of its own, so a reinstall shows the same list.

### Measuring upload health

- `sets` gains `queued_at` and `upload_attempts` from the payload. `received_at - queued_at` is how long a set waited, and `upload_attempts` shows how hard it was to deliver.
- A view, `sync_health_daily`, readable by `service_role` only, counts per day and app version: accepted, duplicates, rejected by reason, and wait-time buckets (under 1 minute, 1 hour, 1 day, longer).
- A rejection spike alert follows the existing report-alert pattern (Open question 3).

This feeds the admin dashboard idea in #96 and the launch checks in #169.

## Data model and RPC/view changes

All new, additive:

- Function `submit_sets(p jsonb) returns jsonb`: `security definer`, runs as the signed-in user, loops entries, wraps each in a subtransaction so one failure cannot undo another, reuses the existing insert and claim logic, writes `set_rejections` on refusal. Validation rules move here (no reps, bad times, 2-hour limit, out-of-range sensor values nulled instead of rejected, as `toSetPayload` does today).
- Table `public.set_rejections` with RLS: a user may `select` their own rows; no direct insert, update or delete.
- Functions `my_set_rejections()` and `dismiss_set_rejection(text)`.
- Columns `sets.queued_at timestamptz`, `sets.upload_attempts smallint`, both nullable (old builds send neither).
- View `sync_health_daily`.
- `submit_set` and the `submit-set` Edge Function stay as they are for installed builds.

The client holds no rule. If a limit changes, it changes in one migration.

## Testing

Behavior tests, with a fake clock, an in-memory key-value store and a fake backend (the pattern in `__tests__/`):

Outbox (TypeScript):

- **Survives a restart.** Enqueue, build a new outbox from the same store, and the entry is still there and sends.
- **Kill between accept and remove.** The backend accepts, the process "dies" before removal. After restart the resend gets `duplicate` and the entry is removed.
- **Never drops on transient failure.** A backend that fails 100 times in a row (network error, 5xx, timeout) leaves the entry queued with `nextAttemptAt` growing to the cap, then delivers when it recovers.
- **Backoff schedule.** Delays follow 5 s, 30 s, 2 min, 10 min, 1 h, 6 h within the jitter bounds.
- **Auth expiry.** A 401 pauses sending without raising `attempts`, and a refresh event resumes it.
- **No head-of-line blocking.** A failing entry does not delay the next one.
- **Definitive answers remove the entry**, and `rejected` does not retry.
- **Enqueue failure surfaces.** A failing storage write returns an error to the caller.
- **Wake-up resets the delay** (network back, manual tap).

Database (`supabase/tests/db.test.mjs`):

- The same `client_set_id` sent twice yields one set row and a `duplicate`.
- A batch with one bad set (over 2 hours) stores the others, rejects that one with `too_long`, and writes one `set_rejections` row. Sending the bad set again does not add a second row.
- RLS: one user cannot read another's rejections. A user cannot insert one directly.
- A tombstoned id returns `deleted`.
- A closed challenge returns `challenge_closed`, and the set is not stored.
- `queued_at` and `upload_attempts` are stored, and old payloads without them still work.
- `sync_health_daily` is not readable by `authenticated`.

A CI test runs the retry path end to end against the fake backend, so a change to backoff or acknowledgment fails the build.

## Rollout and migration

- The migration is additive and lands on staging when this merges to `dev`, on production with the release. `blast-radius`: nothing existing changes (new function, table, columns, view), and installed builds keep calling `submit_set`. That one fact is the safety argument. Leftover risk: `submit_sets` duplicates insert logic with `submit_set`, so a rule fixed in one must be fixed in the other until old builds retire (the update prompt in RFC 0012 shortens this).
- The client is JavaScript only, so it ships over the air. The native fingerprint does not change and no build is needed.
- **Existing phone-only sets are not recovered** (Jack's decision). On first launch of the outbox build, the client clears the local history key and the old sync state. Sets that never reached the server are lost, including the roughly 110 reps on Jack's phone. Everything already on the server stays. See Open question 1.
- Old builds keep the old behavior until they update.

## Alternatives

- **Keep `submit_set`, add retry only.** Smaller, but it still raises on a bad set, so nothing is stored about the failure, and a batch rolls back on the first error. It fixes the retry, not the silent drop.
- **A server-side "which sets do you lack" reconciliation.** Dropped. The phone would have to send its list for the server to compare, which is logic the outbox makes unnecessary.
- **Background fetch / native task for uploads.** Would send sets while the app is closed, but needs a native change and a build. It could come later; the outbox works without it.
- **Remove the 200-set local cap instead.** Does not help: the cap only affects the old local history, which the progress RFC deletes.
- **Subtract:** the solo sync state (`uploaded`, `rejected`, `reconciled`), `skipReason`, `listUploadedIds`, and the battle queue file can all be deleted once the outbox ships.

## Open questions

1. **Confirm that unsent local sets are discarded.** The first outbox launch clears local history. Any set that never reached the server is gone.
   - Options: discard (your decision); upload once more before clearing
   - Recommended: discard, as you decided. The upload-once-more option reintroduces recovery logic you asked to drop.
2. **How long do we keep rejection records?**
   - Options: 90 days; forever; until dismissed
   - Recommended: 90 days after dismissal, so the table stays small and we keep the evidence we need.
3. **Do you want an alert when rejections spike?**
   - Options: email like reports, if more than 5 rejections in a day; no alert, check the view
   - Recommended: no alert at launch, check `sync_health_daily` while the user base is small. Add one later with #169.
4. **Should challenge attempts leave the `submit-set` Edge Function and use `submit_sets` directly?**
   - Options: yes, one path; no, keep the function and have the outbox call it for challenges
   - Recommended: keep the function for now and call it from the outbox for challenge entries, so the claim rules do not move in this RFC. Merge the paths in a later change.
5. **Should an upload that fails for days warn the user?**
   - Options: only the Settings row; also a one-time notice after 24 hours of waiting
   - Recommended: only the Settings row. A waiting set is not a problem to interrupt people with.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-12-02 | Build a durable outbox with guaranteed eventual consistency; the server decides and the phone queues and sends. | Jack Roseman |
| 2026-12-02 | No reconciliation and no migration of stuck sets. The client clears old local history when the outbox ships. | Jack Roseman |
| 2026-12-02 | Accepted. | Jack Roseman |
| 2026-12-03 | Implemented in PR #176 (https://github.com/jackroseman/pushup-counter/pull/176). Deviations: reason code `no_attempts_left` added; a `clear_set_rejection` helper added; the "No sets yet" row state dropped; zero-rep solo sets are not queued (matching the local list); network return is a 15 s probe while the app is open, because the app has no native network listener; the server stores the rejection `message` text. | Grok Bot |
