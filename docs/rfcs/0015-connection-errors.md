---
rfc: 15
title: "Show a clear message when the app cannot connect"
status: Draft
author: "Grok Bot"
created: 2026-12-05
updated: 2026-12-05
issues: [177]
owner: "Jack Roseman"
---

# RFC 0015: Show a clear message when the app cannot connect

## In plain words

When the app can't reach the server, it will say so in plain words and give you a **Try again** button. Today it sometimes shows a raw technical error, spins forever, or sends you back to the sign-in screen with no reason.

There are two messages. If your phone has no connection, you see "Can't connect. Check your connection and try again." If the server is slow or failing, you see "Couldn't load this. Try again in a moment." Sign-in works the same way, and it shows "Signing in…" while it waits.

If the app already has numbers from the server, it keeps showing them with the time they were last updated. It never makes up numbers on the phone. The app also tries again by itself, more slowly each time, and stops once it gets through.

Counting push-ups never needs the internet, and saving sets keeps working through the outbox from RFC 0013.

## Summary

Every screen that talks to the server gets the same three outcomes: loading, the server's answer, or a clear failure state with **Try again**. The phone labels each failure from the HTTP result alone: no connection, or a server problem (an error status, a database timeout, or no answer within 15 seconds). It never shows raw server text. Screens that already have a server answer keep it and say when it was last updated. Reads retry on their own with backoff. Writes never retry on their own; their alerts offer **Try again**, and `create_challenge` takes a request key so that a retry can't create a second challenge.

The phone changes ship as an over-the-air update. The only database change is the `create_challenge` request key.

## Problem and evidence

Jack, trying to sign in to Pushup Dev ([#177](https://github.com/jackroseman/pushup-counter/issues/177)):

> Trying to load dev. Not sure if my connection is bad but it won't let me sign in. I think it is a connectivity issue. We should consider how the app looks when the network requests are not working nominally. For a ux perspective it would be good to tell the user the connection is and or something

It was not only his connection. On December 2, 2026, staging had a burst of server failures between 10:35 PM and 10:37 PM ET (America/New_York), recorded on #177:

- In the 10:35 PM minute, the API returned 258 responses with status 504 and 67 with status 500, mostly from `my_challenges`, `my_open_challenges`, and `my_friends`.
- Postgres canceled 89 statements with a statement timeout, including `my_challenges`, `my_open_challenges`, and `my_progress_v2`.
- Sign in with Apple token requests returned 504 twice (10:36:32 PM and 10:37:17 PM ET). One sign-in succeeded at 10:36:47 PM ET.

Server capacity is the subject of #169. This RFC covers what a person sees when a request fails for any reason.

### What the app does today

Source files are at commit `7929fc9` (`origin/dev`). The frames below are real renders of that commit in `tools/preview`, with the server made to fail on purpose. See [assets/0015/src/README.md](assets/0015/src/README.md).

- **No request ever times out.** `createBackendClient` in `src/backend/supabase.ts` passes no timeout to `supabase-js`, so a request that never answers leaves a spinner up for good.
- **Raw server text reaches the screen.** `signInWithApple()` in `src/backend/auth.ts` returns `error.message`, and `WelcomeRoute` shows it. The `rpc()` wrapper in `src/battles/api.ts` drops the HTTP status, and `friendlyError()` in `src/battles/model.ts` falls back to the server's own message for anything it does not recognize. A 504 or a statement timeout shows up as text such as "canceling statement due to statement timeout".
- **Sign-in shows no progress.** `WelcomeRoute` tracks `signingIn` but never passes it to `WelcomeScreen`. After the Apple sheet closes, nothing on screen changes until the token exchange ends.
- **A failed account load looks like being signed out.** When `fetchProfile()` fails after sign-in, `IdentityProvider` sets `profileError` and leaves the profile unknown. The onboarding gate then shows Welcome with "Sign in to continue." and no message. Compete shows "Couldn't load your account" with the raw error and no way to retry.
- **Each screen fails differently.** Today and You show "Couldn't load this" with **Try again**, or "Couldn't refresh." above old numbers. League shows "Couldn't refresh." Challenges, Friends, and Friend show a line of error text. Challenge details show "Couldn't load this challenge" with **Try again**. The You chart shows "Couldn't load this. Try again." (PR #170). Action alerts use their own copy, and most have no **Try again**.
- **Nothing retries on its own.** Screens reload when you return to them or bring the app back, and Challenges has pull to refresh. Only the set outbox (RFC 0013) retries with backoff.

| Sign-in after a 504 | Challenges after a statement timeout | Challenges with no answer, after 30 s | Signed in, account load failed |
| --- | --- | --- | --- |
| ![CURRENT: Welcome screen with the raw text "An invalid response was received from the upstream server" in red above Sign in with Apple](assets/0015/current-signin-error.png) | ![CURRENT: Compete, Challenges segment, showing the raw text "canceling statement due to statement timeout"](assets/0015/current-challenges-error.png) | ![CURRENT: Compete, Challenges segment, with only a spinner](assets/0015/current-challenges-hung.png) | ![CURRENT: Welcome screen that says "Sign in to continue." for a person who is already signed in](assets/0015/current-account-failed.png) |

On an iPhone with no connection, the sign-in line reads "Network request failed". The web preview shows "Failed to fetch" for the same failure.

## Goals and non-goals

**Goals**

- Every network-backed screen and action shows one of three things: loading, the server's answer, or a plain failure message with **Try again**.
- The copy says whether the problem is the connection or the server, in generic words. No screen shows raw server or network text.
- No request waits forever. A request with no answer within 15 seconds counts as a failure.
- Sign-in shows progress, and a failure tells the person what to do next.
- Reads recover on their own when the connection or server comes back, without flooding a struggling server.
- A **Try again** on a write can't create a duplicate.
- Backend is king. Screens show only server answers, never numbers built on the phone.

**Non-goals**

- Making the server faster or raising free-tier limits. That is #169.
- Changing how sets are queued and uploaded. The outbox and the Settings **Sets backed up** row from RFC 0013 (#171) stay as they are.
- An offline mode that computes totals, streaks, or standings on the phone.
- A native network listener. That needs a new native build. See Alternatives.
- Background checks that already fail quietly by design: the update check (RFC 0012, #130), app settings defaults, notification preferences, and push token registration.

## User experience

All frames are MOCKUPs rendered from the real screens at `7929fc9`. Only the copy and states this RFC proposes are changed (`render.patch` in [assets/0015/src](assets/0015/src)). The native alert is drawn over the real render, because the web preview can't show iOS alerts.

### The two messages

| What happened | Phone's label | Title | Message |
| --- | --- | --- | --- |
| No HTTP answer at all: no signal, airplane mode, DNS failure, dropped connection | `offline` | Can't connect | Check your connection and try again. |
| Error status 500 to 599, or 429; Postgres `57014`; no answer within 15 seconds; an answer the app can't read | `server` | Couldn't load this | Try again in a moment. |
| Session expired | `auth` | Handled by the existing session refresh. No new message. | |
| The server refused the request on purpose, such as "That challenge is full." | `refused` | The existing `friendlyError()` copy. Unknown refusals show "Something went wrong." | |

The copy doesn't say why the server failed. The phone can't tell "no signal" from "the server is down" without a native network listener. So "Can't connect" means only that no answer came back.

### Sign-in

1. The person taps **Sign in with Apple** and finishes the Apple sheet.
2. While the app exchanges Apple's token with the server, the button dims and a spinner shows **Signing in…** above it. The button can't be tapped twice.
3. On success, onboarding continues as today.
4. On failure, the spinner goes away. A red line above the button shows one of the two messages. Tapping the button starts over with the Apple sheet.
5. If the person cancels the Apple sheet, nothing is shown, as today.
6. After sign-in, if the app can't load the account, Welcome no longer asks the person to sign in again. It shows the account message and a **Try again** button in place of the Apple button. The app also retries on its own (see Retry).

| Signing in | No connection | Server failed | Account didn't load |
| --- | --- | --- | --- |
| ![MOCKUP: Welcome with a spinner and "Signing in…" above a dimmed Sign in with Apple button](assets/0015/mockup-signin-busy.png) | ![MOCKUP: Welcome with the red line "Can't connect. Check your connection and try again."](assets/0015/mockup-signin-offline.png) | ![MOCKUP: Welcome with the red line "Couldn't sign in. Try again in a moment."](assets/0015/mockup-signin-server.png) | ![MOCKUP: Welcome with the red line "Couldn't load your account. Try again in a moment." and a Try again button](assets/0015/mockup-account-failed.png) |

What changed from today: the spinner and **Signing in…** line, the dimmed button, the message copy, and the **Try again** button on the account frame. The account frame also shows the first-run tagline in place of "Sign in to continue.", because the person is already signed in.

### Today, You, and Compete

Each screen is in one of four states.

1. **Loading, no answer yet.** The spinner, as today. After 15 seconds with no answer, the request fails.
2. **Failed, no answer yet.** A full-screen state with the title, the message, and **Try again**. The same component and layout already appear on Today and You.
3. **Showing the server's answer.** As today.
4. **Showing an earlier server answer after a refresh failed.** The numbers stay. The small line at the top changes from "Couldn't refresh." to "Can't connect · Updated 4:12 PM" or "Couldn't refresh · Updated 4:12 PM". The time is when the server sent those numbers. Pulling down to refresh retries. Today already shows numbers saved from the server's last answer. This state only labels them.

A set finished while offline is not added to Today's total on the phone. Its count shows on the set summary from live counting, as today. Today's total includes it once the server answers. The outbox keeps the set until the server has it, and the **Sets backed up** row in Settings shows that it is waiting.

| Today, last answer kept | Today, no connection | Today, server failed | Challenges, server failed |
| --- | --- | --- | --- |
| ![MOCKUP: Today with its numbers and the line "Can't connect · Updated 4:12 PM" under the date](assets/0015/mockup-today-stale.png) | ![MOCKUP: Today with an info icon, "Can't connect", "Check your connection and try again.", and Try again](assets/0015/mockup-today-offline.png) | ![MOCKUP: Today with an info icon, "Couldn't load this", "Try again in a moment.", and Try again](assets/0015/mockup-today-server.png) | ![MOCKUP: Compete Challenges with an info icon, "Couldn't load this", "Try again in a moment.", and Try again](assets/0015/mockup-challenges-server.png) |

What changed from today: the status line text, the message under each title, the "Can't connect" title, and the Challenges full-screen state that replaces the raw error text.

The same states apply to every other network-backed screen:

| Screen | Full-screen state when nothing loaded | Status line when an earlier answer is kept |
| --- | --- | --- |
| Today, You | Yes (exists; copy changes) | Yes (exists; copy changes) |
| Compete, League | Yes (new) | Yes (exists; copy changes) |
| Compete, Challenges | Yes (new, replaces error text) | Yes, if a list loaded earlier in this session |
| Friends, Friend | Yes (new, replaces error text) | Yes, if loaded earlier in this session |
| Challenge details | Yes (exists; copy changes) | Yes, if loaded earlier in this session |
| All sets, the You chart, invite sheets | Yes (exists; copy changes) | No |
| Settings | No new state. **Sets backed up** stays as RFC 0013 designed it. | No |

The set summary's badge comes from the server. If it can't load, the summary shows no badge, as today. A set in progress never shows a network message.

### Actions

Buttons that change something on the server, such as **Accept**, **Send challenge**, **Save** on a goal, **Add friend**, **Block**, **Report**, and **Delete account**, keep their spinners. On failure they show a native alert. The alert keeps each action's existing title, such as "Couldn't save your goal". The message is one of the two messages, and the alert has **Cancel** and **Try again** buttons. **Try again** sends the same request again. The app never retries a write without a tap.

![MOCKUP: Compete Challenges list with a native alert: "Couldn't accept the challenge", "Check your connection and try again.", Cancel, Try again](assets/0015/mockup-action-failed.png)

What changed from today: the message text and the **Try again** button. The alert is drawn over the real screen.

## Proposal

### One place that labels failures

`classifyFailure()` in `src/outbox/transport.ts` already labels outbox failures as `auth`, `network`, or `server` from the HTTP status. It moves to `src/backend/failure.ts`. The outbox and every screen use it, and it gains two rules:

- A 4xx answer from PostgREST that carries a business error (a code such as `P0001`, `22xxx`, or `23xxx`) is `refused`. The screen shows `friendlyError()` copy for it.
- The app's own timeout is `server`, and so are Postgres `57014`, 429, and 5xx statuses.

The outbox already treats `network` and `server` the same way, so its behavior does not change. Its `network` label is renamed `offline` to match the copy table.

`friendlyError()` stops returning raw text. Its last line returns "Something went wrong." for any message it does not recognize. The checks for "network" and "fetch" move into `classifyFailure()`.

The `rpc()` wrapper in `src/battles/api.ts` and the direct `supabase.rpc()` callers return `{ ok: false, failure: 'offline' | 'server' | 'auth' | 'refused', message }`. `message` is kept for refusals and logs only. Screens never show it.

### A timeout on every request

`createBackendClient()` already accepts a `fetch` option. It gets a wrapper that aborts any request with no response after `REQUEST_TIMEOUT_MS` (15,000). That covers PostgREST calls, Edge Functions, and the Sign in with Apple token exchange. The outbox gains nothing new. A timed-out upload is a `server` failure, and the outbox already retries those with backoff. Uploads are idempotent by `client_set_id`.

We have no latency numbers from real phones yet. #169's stress tests can tune the 15-second value, which lives in one constant.

### One load state for screens

A shared hook, `useServerData(key, fetcher)`, replaces the per-screen loading and error code. Its state is:

```ts
type Failure = 'offline' | 'server';

type LoadState<T> =
	| { kind: 'loading' }
	| { kind: 'failed'; failure: Failure }
	| { kind: 'ready'; data: T; updatedAt: number }
	| { kind: 'stale'; data: T; updatedAt: number; failure: Failure };
```

`ready` and `stale` hold only what the server sent and when the server sent it. The hook never merges anything else into `data`. A `stale` state never crosses accounts. The key includes the user id, as the progress cache does today. `auth` failures go to the existing session refresh, and the hook waits in `loading` or keeps `stale`. `refused` on a read is shown as `failed` with `server` copy, because a read that the server refuses is a bug.

Today and You keep their saved copy of the last `my_progress_v2` answer, `progress.v2`, and League keeps its saved board. Both gain the time the server answered, so `stale` can say "Updated 4:12 PM". Screens that have no saved copy today don't get one. They start in `loading` on a cold launch.

```mermaid
stateDiagram-v2
    [*] --> Loading: screen opens, no saved answer
    [*] --> Stale: screen opens with a saved server answer
    Loading --> Ready: server answered
    Loading --> Failed: no answer, error status, or 15 s timeout
    Failed --> Loading: Try again, pull to refresh, backoff timer, focus, foreground, or another request got through
    Ready --> Refreshing: focus, foreground, pull to refresh, or data changed
    Refreshing --> Ready: server answered
    Refreshing --> Stale: refresh failed, keep the last answer
    Stale --> Refreshing: same triggers as Failed
    Ready --> [*]: account changes
    Stale --> [*]: account changes
```

`Refreshing` shows the same pixels as `Ready` or `Stale`. A pull to refresh shows the system spinner.

### Retry

Reads retry on their own. Writes never do.

- **Triggers that already exist stay:** screen focus, the app coming to the foreground, and the outbox's "server data changed" event.
- **Manual:** **Try again** and pull to refresh. Pull to refresh uses the native `RefreshControl`, which Challenges already uses. Today, You, League, Friends, and Friend get it too.
- **Backoff timer:** while a screen is visible, the app is active, and the screen is `failed` or `stale`, it retries after 5, 15, 30, and 60 seconds, then every 60 seconds. Each wait varies by up to 20 percent, so phones that failed together don't retry together. Only one request runs per screen at a time.
- **Connection is back:** any request that succeeds, including an outbox upload, emits one `reachable` event. A failed request does not, so a struggling server doesn't set off more retries. Every visible screen in `failed` or `stale` retries at once and resets its backoff. While the app is open and sets are waiting after a try found no connection, the outbox already checks every 15 seconds, so this needs no new polling.
- **Account load:** `IdentityProvider` uses the same backoff and `reachable` event for `fetchProfile()`, and exposes `retryProfile()` for the **Try again** button.

### Writes and duplicates

Most write RPCs are safe to send twice. `submit_sets` and `delete_set` are idempotent by `client_set_id`. `report_user` ignores a repeat of an open report. `send_friend_request` returns the existing request or friendship. `enroll_goal` updates the goal it already started today. `create_challenge` is not safe: each call inserts a new row in `challenges`. A request that times out after the server committed would make **Try again** create a second challenge.

`NewChallengeSheet` creates a `clientRequestId` (a UUID) when the sheet opens and sends it with every **Send** and **Try again**. The server returns the challenge it already made for that key.

### Sign-in

- `signInWithApple()` returns `{ ok: false, failure }` and no message text. `WelcomeRoute` maps the failure to copy.
- `WelcomeScreen` gets a `busy` prop for the spinner, the **Signing in…** line, and the dimmed button. It also gets an `onRetry` prop for the account-load state.
- A failed token exchange starts over at the Apple sheet, so each try uses a fresh Apple token. The `apple-token` call after sign-in stays fire-and-forget.

### What stays on the phone

Failure labels, copy, timeouts, and retry timing are about the transport, not about the product's rules. The phone can see them and the server can't, so they live in TypeScript. Product decisions, such as totals, records, standings, whose turn it is, and what a challenge needs, stay in the database. Screens still only format server answers.

## Data model and RPC/view changes

One change, to `create_challenge`:

- `challenges.client_request_id uuid null`, with a unique index on `(created_by, client_request_id) where client_request_id is not null`.
- `create_challenge(p jsonb)` reads an optional `p.clientRequestId`. If the caller already has a challenge with that key, it returns `{ challengeId, inviteToken }` for that challenge and changes nothing. Otherwise it inserts as today and stores the key. The function signature does not change.

No views change. No other RPCs change.

## Testing

Database (`supabase/tests/cases.mjs`):

- `create_challenge` with the same `clientRequestId` twice returns the same `challengeId` and the same `inviteToken`, and leaves one challenge, one set of participants, and one invite link.
- The same key from two different users creates two challenges.
- A call without `clientRequestId` creates a new challenge every time, as old builds expect.

Phone (Jest):

- `classifyFailure()` labels each case in a table: a thrown fetch error is `offline`; an abort from the timeout, 500, 502, 503, 504, 429, and `57014` are `server`; 401, `PGRST301`, and `PGRST303` are `auth`; `P0001` with a 400 status is `refused`.
- `friendlyError()` never returns its input for unknown messages.
- The `useServerData` reducer: a failure after an answer keeps the answer and its `updatedAt`. A failure with no answer is `failed`. A changed user id drops `stale` data. Backoff delays follow 5, 15, 30, and 60 seconds within the jitter range. A `reachable` event retries only visible `failed` and `stale` screens.
- The timeout wrapper aborts at 15 seconds and passes through a response that arrives sooner.

Preview (`tools/preview`):

- Fix the mock backend so it answers `my_progress_v2`. Today, You, and the summary badge currently render as failed in the preview, because the mock still answers the old `my_progress`.
- Add a `connection` flow that makes the server fail with no answer, a 504, a `57014` error, and a request that never finishes. It checks the copy and the **Try again** recovery on sign-in, Today, You, League, Challenges, and a challenge. The flow fails if any raw server text appears.

Device: test the preview OTA in Pushup Dev with airplane mode on and off. Check sign-in, a cold launch, a return from the background, and a set finished offline.

## Rollout and migration

- The phone changes are JavaScript only. They ship as an OTA update and need no native build, so the native fingerprint does not change.
- The migration adds a nullable column and a partial unique index and replaces `create_challenge` with the same signature. It lands on staging when the implementation merges to `dev`, and on production with the release.
- Safety fact: old builds never send `clientRequestId`, so they keep today's behavior exactly. The only caller of `create_challenge` in the app is `NewChallengeSheet`.
- Leftover risk: if the new app ships before the migration, the old function ignores the key and duplicates stay possible. Ship the migration first, which the release order already does.
- Retries add load during an outage. Backoff with jitter and one request per screen bound it. Each visible failed screen makes about one request a minute after the first two minutes.

## Alternatives

- **Do nothing.** People keep seeing raw errors, endless spinners, and a sign-in screen that looks like they were signed out.
- **An app-wide offline banner.** Apple's own apps mostly show offline state in each screen, not in a global bar. Without a native network listener, the app only learns it is offline after a request fails, so a banner would say the same thing as the screen, later. A native listener such as `@react-native-community/netinfo` would need a new native build.
- **One message for every failure.** Simpler, but it tells people to check their connection when the server is down, as it was on December 2.
- **Blank the screen when a refresh fails.** This hides real server numbers the person could still use. The kept numbers are labeled with their time.
- **Compute fallback numbers on the phone from local sets.** This breaks "backend is king" and is out of scope.
- **Retry writes on their own.** A write the person didn't confirm could land minutes later, after they gave up. Only set uploads do this, through the outbox.
- **Warn about duplicates instead of preventing them.** "This may not have gone through" puts the work on the person. A request key on `create_challenge` is one small change.
- **Remove instead of add.** The change removes the per-screen error strings, `REFRESH_FAILED`, and the raw-message fallback in `friendlyError()`. The new hook replaces about a dozen hand-written loading and error branches.

## Open questions

1. **Keep showing the last server answer when a refresh fails?** Today already does this with "Couldn't refresh." These numbers come from the server, not the phone, but they can be minutes or days old.
   - Options: keep them, labeled "Updated 4:12 PM"; replace them with the failure screen
   - Recommended: keep them with the time. They are the server's numbers, and an empty screen helps no one.
2. **Should reads retry on their own?**
   - Options: yes, with backoff and jitter while the screen is visible; only on Try again, pull to refresh, focus, and foreground
   - Recommended: yes. It fixes a short outage like December 2 without a tap, and the backoff keeps the load small.
3. **Add the request key to `create_challenge` in this RFC?**
   - Options: yes, in this RFC's implementation; leave it out and warn "This may not have gone through" on a timeout
   - Recommended: yes. It's the only write we found that duplicates on retry, and the fix is one column and one check.
4. **How long before a request counts as failed?**
   - Options: 10 seconds; 15 seconds; 20 seconds
   - Recommended: 15 seconds as a starting point, tuned with #169's stress tests.
5. **App-wide offline banner?**
   - Options: per-screen states only; per-screen states plus a banner, which needs a native build
   - Recommended: per-screen states only, so the change ships over the air.
6. **Two messages or one?**
   - Options: "Can't connect" for no connection and "Couldn't load this" for server problems; one "Can't connect" message for both
   - Recommended: two. During the December 2 failures, people's connections were fine.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-12-05 | Draft opened. | Grok Bot |
