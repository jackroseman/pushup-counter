---
rfc: 1
title: "Profile pictures"
status: Draft
author: "Grok Bot"
created: 2026-11-27
updated: 2026-12-01
issues: [79]
owner: "Jack Roseman"
---

# RFC 0001: Profile pictures

## In plain words

People can add a profile photo from You, or from Settings under Profile. Friends, challenges, and standings then show that photo instead of only a name and an initial. If there is no photo, or it cannot be shown, the existing initials stay. This needs a new app build, which will not start until Jack agrees to one.

## Summary

Let people add a profile photo, so friends, challenges, and standings show a face instead of only a name. The existing initials avatar stays as the fallback when there is no photo, the photo fails to load, or the viewer is not allowed to see it.

The back end owns the photo URL and who may see it. The client only picks, crops, uploads, and displays what the views and RPCs return. This needs a new native build. The app does not currently include `expo-image-picker` or `expo-image-manipulator`, and adding them changes the native fingerprint. Do not start that build until Jack has agreed to one.

Photos live in Supabase Storage as two pre-sized JPEGs per photo, behind the CDN, at immutable URLs that phones cache on disk. The database builds those URLs from a configurable base URL, so the storage provider can change later without an app release. See [Storage provider, cost, and image delivery](#storage-provider-cost-and-image-delivery) for the cost comparison and scale estimates.

## Problem and evidence

Profiles already have a name, a handle, and an unused `profiles.avatar_url` column. Every place a person appears today uses the `Avatar` component, which draws a single initial on a graphite circle, or a white circle for "you". There is no way to add a photo, no Supabase Storage bucket, and no image-picker dependency.

[Issue #79](https://github.com/jackroseman/pushup-counter/issues/79) logs feedback from Aaron, a beta tester, who asked Jack whether he could add a profile picture. As the issue puts it: profiles have no photo today, so friends, challenges, and standings show only names and handles. A face makes it quicker to see who you are up against.

## Goals and non-goals

**Goals**

- A person can add, change, and remove a profile photo from **You** and from **Settings**, then **Profile**.
- Every current avatar in the app can show that photo, and falls back to the existing initials monogram otherwise.
- Photo URLs and visibility come from the database, and from an Edge Function where needed. The client does not invent URLs or decide who can see a photo.
- Storage, size and format limits, cache-busting, and deleted-account cleanup are defined up front.
- Existing installs without a new native binary keep working. They keep showing initials, and they cannot offer the picker.

**Non-goals**

- Requiring a photo, or adding a photo step to the first **Pick a username** screen.
- Custom or animated avatars, emoji or color-only avatars as the main solution, or GIFs.
- Showing a person's photo on a lock-screen or system push notification. That would need iOS Communication Notifications, which is another native change.
- A full moderation dashboard. The beta needs a report-and-act path. An admin UI can wait.
- Copying production photos into staging as part of the existing Postgres sync.
- Android-specific work beyond what Expo already provides. The shipping client is iPhone.

## User experience

New UI follows the style guide in [docs/rebrand/](../rebrand/). This RFC describes the experience in words and does not include mockups.

### Fallback (no photo)

Keep the current `Avatar` treatment:

- A circle with the first letter of the display name, or of the username if there is no display name, or `?` if both are missing. The leading `@` is ignored, matching `initialOf` today.
- Other people: graphite fill, label-colored initial.
- You: white fill, black initial.
- The same sizes already used on each screen (about 28–30 pt in stacks and rows, 36 pt in lists, 52–56 pt on You and podiums, 72–76 pt on friend and challenge headers).

A missing URL, a forbidden URL, or a failed image load uses this fallback. The name next to the avatar does not change.

### Where a photo appears

Once a photo is set, and the viewer is allowed to see it, the same `Avatar` circle shows the cropped photo instead of the initial, in every place the monogram appears today:

- **You**, on your own header.
- Friends lists (**Compete** and the list on **You**).
- A friend's page.
- League standings (podium, rows, and the "you" row) and the overlapping stack on the **Today** league card.
- Open challenge rows (**Today** and **Compete**), the new-challenge friend picker, and challenge detail and result headers.
- Friend invite sheets in the app, including "Add this person?", "already friends", your own invite link, and the signed-out and pick-username invite states.
- The small "invited you" chip on username setup, when someone arrived from a link.

**Settings**, then **Profile**, stays a text row (`@username`). The photo is edited on the Profile screen itself, and also by tapping your avatar on **You**. Signed-out prompts that use a `?` avatar stay as they are.

Push notifications keep using names only. There is no in-app notification inbox today.

Whether the public web invite page (`/i/<code>` on Vercel) shows the photo, or keeps the initials it already draws, is an open question below. That page already shows the inviter's display name and handle to anyone with the link, including Messages link previews.

### Adding a photo

The photo is optional. The first **Pick a username** screen stays as it is, so onboarding does not gain a permission prompt.

From **You**, tapping your avatar opens the photo actions. From **Settings**, then **Profile**, a **Photo** control sits above the username and display name: the current circle (photo or initials), and the same actions.

The actions, in a standard iOS action sheet:

- **Choose from library.** Always available once the person has a username.
- **Take photo.** Only if we decide to allow the camera (open question). The current camera permission string says the TrueDepth camera is used to score push-up depth and that no images are stored or uploaded. That sentence would be wrong if we also take profile photos, so **Take photo** is not in the first version unless we update the string.
- **Remove photo.** Only when a photo is already set.
- **Cancel.**

Choosing from the library uses the system picker, limited to still images, with the system square crop. After the crop, the app shows the circle as it will appear, and a **Save** and **Cancel** pair. **Save** uploads and then shows the new photo. **Cancel** leaves the previous photo, or initials, in place.

If Photos permission is denied, the app says the photo library can be turned on in iOS Settings, and does not crash or show a blank picker. If the upload fails, the previous avatar stays and a short error appears: "Couldn't update your photo. Try again."

Copy is plain and generic: "Photo", "Choose from library", "Remove photo", "Save", "Cancel". A one-line caption under the control: "Friends and people you compete with can see your photo." Adjust this line if the invite-page question below changes who can see it.

### Changing and removing

Choosing a new photo replaces the old one as soon as **Save** succeeds. There is no history of earlier photos.

Remove asks "Remove photo?" with **Remove** and **Cancel**. Confirming clears the photo everywhere, immediately, and the initials return. There is no undo beyond adding a photo again.

### Privacy, as the user feels it

You always see your own photo. Accepted friends see it. People in a challenge with you, including a pending invite you can already see in the app, see it. Someone who only finds you by username search, and is not a friend and not in a challenge with you, still sees initials. Someone you have blocked, or who has blocked you, never sees it.

Removing the photo, or deleting the account, takes the photo down for everyone.

## Proposal

Ship this as one product change, in two technical layers that can land in order. First, the database, storage, and RPCs, which are safe to deploy to staging without a new app binary. Then the client, once a new native build is approved.

1. Keep the unused `profiles.avatar_url` column, but treat it as an **internal object path**, not an arbitrary URL the client may write. A helper builds the display URL for a given viewer, or returns null. Person-shaped payloads from RPCs gain an `avatarUrl` field that is either a usable URL or omitted or null.
2. Add a Supabase Storage bucket `avatars`. The client never constructs bucket URLs by user id. After a successful upload, only a privileged function writes the path onto the profile and deletes the previous object.
3. Extend `Avatar`, and also `AvatarStack`, `LeaderRow`, and `Podium`, to take an optional `imageUrl`. When it is present, draw the image in the circle. Otherwise keep today's monogram, including the inverted "you" treatment. On error, fall back to the monogram.
4. Wire that URL through from the RPC payloads listed below, including the web invite page if we decide it should show photos.
5. Add pick, crop, save, and remove on **You** and on the Profile screen, using `expo-image-picker` and `expo-image-manipulator`.

## Data model and RPC/view changes

The back end has the opinions. The front end implements the back end.

### What already exists

`profiles` already has `avatar_url text`, created in `20261031191027_battles_initial.sql`. Nothing in the app or in any RPC reads or writes it. The client loads and saves only `id, username, display_name, time_zone`.

Row-level security today:

- `profiles_read`: any signed-in user can select **every** profile row (`using (true)`).
- `profiles_insert` / `profiles_update`: only your own row.

If we stored a fetchable URL in `avatar_url` and left `profiles_read` as it is, any signed-in user could read every photo URL by querying the table, even when the RPCs hid it. That has to change.

`delete_my_account()` deletes the auth user. Profile rows cascade, but Storage objects do not.

There is no Storage bucket in the repo today.

### Column and write path

- Keep `profiles.avatar_url`, but store an object prefix of the form `{user_id}/{photo_id}`, where `photo_id` is a new UUID on every change. The two renditions live at `{prefix}/sm.jpg` and `{prefix}/lg.jpg` in the `avatars` bucket. A check constraint, or a trigger that rejects other values, enforces this pattern or null. The stored value never includes a host, so the base URL can change in one place.
- Revoke direct client updates of `avatar_url`. A trigger rejects changes to that column unless they come from the set or clear function, for example by checking `pg_trigger_depth()` or a `private` setting reserved for those functions. `saveProfile` in the client continues to write only username, display name, and time zone.
- `private.avatar_url(p_owner uuid, p_viewer uuid)`, and a matching large-size helper, or one helper returning both, returns the display URL if `p_viewer` may see `p_owner`'s photo, otherwise null. Allowed viewers: the owner, an accepted friend, or a participant in a shared challenge the viewer can already see (the same membership already used by challenge RPCs). Blocked pairs are denied. Anon viewers are denied unless we explicitly allow them for invite previews (open question).
- Person objects returned to the client include `avatarUrl` (the small rendition) and `avatarLargeUrl` (the large one) from that helper, both built from a base URL kept in a private settings row. The client only displays them, choosing the small or large one by the size it is drawing.

### Storage bucket

Create bucket `avatars`:

- File listing is off.
- Objects are not publicly listable. Preferred: public object reads by exact path, so the URL the RPC returns can be used directly by `Image` and by a web page, and can be cached. The path contains a UUID, so knowing a user id is not enough to guess it. The database still decides which URLs are handed out.
- Storage RLS: a signed-in user may upload and delete only under their own `{user_id}/` prefix, and only through the upload function's path. They may not overwrite another user's prefix.
- Stored formats: two JPEGs per photo, `sm` 192×192 and `lg` 512×512. Inputs may be JPEG, PNG, or HEIC. The phone converts, crops, and resizes them. Reject anything else, including animated GIFs. Cap the raw pick at 10 MB before processing.
- An Edge Function (for example `set-avatar`) receives both renditions, checks the type by magic bytes (not the extension), checks exact pixel sizes from the JPEG header, enforces byte caps, strips metadata, writes the new objects with `Cache-Control: public, max-age=31536000, immutable`, updates `profiles.avatar_url`, and deletes the previous objects. It does not trust the client to have resized correctly. Whether it also decodes and re-encodes is open question 7. A matching RPC `clear_avatar()` clears the column and deletes the objects.
- `prepare_avatar_upload` is not required if the Edge Function takes the file directly. If we instead use a direct Storage upload, a privileged RPC should issue the exact path, and only then accept `set_avatar(p_path)` after the object exists. The Edge Function is preferred so limits and re-encoding are in one place.

### RPCs and views that must return `avatarUrl`

Add `avatarUrl` (nullable) beside `displayName` wherever a person is returned to the app or the invite page. The latest definitions to extend:

- `my_friends`, currently `security invoker`. Because `profiles` reads will no longer be world-readable, this function, or a definer helper it calls, must use the helper above so friends' URLs are visible to the caller.
- `search_users`. Return `avatarUrl` only for accepted friends, and perhaps pending requests the caller can already see. Strangers stay as initials.
- `my_league`, `my_open_challenges`, `my_challenges` or challenge detail, `friend_challenge_record`, `friend_battle_record`, and the person, score, and standing objects inside them.
- `friend_invite_preview` (granted to `anon` for the Vercel landing page) and the in-app invite payloads. Include `avatarUrl` only if we decide the public page may show the photo. Otherwise the app can still show it when the viewer is signed in and allowed, and the anon preview omits it.
- Notification outbox payloads may include `avatarUrl` for a future in-app surface, but system pushes will not display it in this work.

`profiles_read` becomes "own row only." Functions that today join `profiles` as `security invoker` and need another person's photo must go through the definer helper. Functions that only need the caller's profile can stay as they are.

Do not return `avatarUrl` from a raw `select * from profiles` to the client for anyone else.

### Cache-busting

Each new photo gets a new object id in the path, so the URL changes and clients and CDNs do not keep the old image. After a change or removal, RPCs return the new URL or null. The previous object is deleted in the same operation. Details, including client caching, are in [How the app downloads and caches photos](#how-the-app-downloads-and-caches-photos).

### Account deletion and staging

Extend `delete_my_account()`, or a trigger on `profiles` delete, to delete every object under `avatars/{user_id}/`. A leftover file after a deleted account is a bug.

The production-to-staging Postgres sync copies `profiles` and does not copy Storage. Because the stored value is a path, not a production absolute URL, staging will not point at production files. Missing objects must fall back to initials. Do not add a production bucket copy to the sync in this work, and never copy `push_tokens`.

### Moderation, for a small friends-only beta

Photos are user-generated content. [App Store Guideline 1.2](https://developer.apple.com/app-store/review/guidelines/#user-generated-content) already applies to usernames and challenges. Block already exists (`block_user`). There is no general "report this person" flow. `set_flags` is only for battle sets.

This work should add a narrow report path: **Report photo** on a friend's page, and anywhere we already offer block, if that is a single menu. It writes a row (a `profile_flags` table, or a generalization of `set_flags`) and notifies Jack. Jack can clear the photo with the service role. A dedicated admin UI is out of scope.

If the public invite page shows photos, report-and-act is no longer optional.

The privacy policy and App Privacy nutrition label will need a pass for photos, with Jack's explicit OK before any legal text changes.

## Storage provider, cost, and image delivery

Added 2026-11-28 in response to Jack's review question: "Can supabase support this? Consider cost vs other object storage. Extrapolate to a lot more users? Our architecture needs to make sure it can handle downloading data from blob storage."

### Short answer

Yes. Supabase Storage can hold and serve profile photos for this app at every size modeled below. It keeps photo visibility, paths, and account cleanup in the same project as the rules that decide who may see a photo. Photo delivery is not the expensive part at any modeled size, as long as we follow two rules: never resize on the fly per request, and give every photo an immutable URL so phones and the CDN can cache it forever. The recommendation is Supabase Storage now, with URLs built in the database from a configurable base URL, so moving to another provider later does not need an app release.

### What the project runs on today

- Both Supabase projects (`pushup-battles-prod` and `pushup-battles-staging`, us-east-1) are in an organization on the **Free** plan (checked 2026-11-28 with the Supabase organization API).
- Neither project has a Storage bucket yet. The staging copy of production data has 8 profiles, none with `avatar_url` set (read-only query on staging, 2026-11-28).
- The app does not include `expo-image` today. It draws avatars with React Native views only.

What the Free plan means for photos, from [supabase.com/pricing](https://supabase.com/pricing):

- 1 GB file storage, 5 GB cached egress and 5 GB uncached egress per month. Egress is shared with database and API traffic ([Bandwidth & Storage Egress](https://supabase.com/docs/guides/storage/serving/bandwidth)).
- Basic CDN, not Smart CDN. Image Transformations are not available.
- Max upload size 50 MB (far above our cap).

The Pro plan is $25/month per organization, with $10/month of compute credit that covers one Micro instance. Each additional project adds its own compute. Supabase's own example: Pro with two Micro projects is $35/month. Pro includes 100 GB storage (then $0.0213/GB), 250 GB cached egress (then $0.03/GB), 250 GB egress (then $0.09/GB), Smart CDN, and Image Transformations at 100 origin images included, then $5 per 1,000 origin images.

### Scale assumptions

These numbers are **assumptions** for planning, not measurements. Replace them with real numbers from the Supabase usage page once photos exist.

| Assumption | Value |
| --- | --- |
| Users who set a photo | 60% |
| Stored renditions per photo | two JPEGs: `sm` 192×192 (about 15 KB) for rows, stacks, and lists; `lg` 512×512 (about 60 KB) for headers, podiums, and You |
| Daily active users | 40% of users |
| Avatar views per active user per day | 50 `sm` + 5 `lg` |
| Photo changes | one new photo per photo-holder per month (high, on purpose) |
| Worst case | every avatar view is a network download (no client cache) |
| Expected case | 10% of views reach the network; the rest come from the phone's disk cache because URLs never change |

Derived monthly volume:

| Users | Stored photos | Storage | Downloads, worst case | Egress, worst case | Downloads, expected | Egress, expected | Uploads (objects written) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1,000 | 600 | 0.05 GB | 0.66 M | 12.6 GB | 0.07 M | 1.3 GB | 1,200 |
| 10,000 | 6,000 | 0.45 GB | 6.6 M | 126 GB | 0.66 M | 12.6 GB | 12,000 |
| 100,000 | 60,000 | 4.5 GB | 66 M | 1,260 GB | 6.6 M | 126 GB | 120,000 |

### Cost comparison

Monthly cost **added by photos**, at list prices fetched on 2026-11-28 (US East where prices vary by region). Base plan fees are listed separately because the database would need them at that scale anyway. Taxes are excluded.

| Option | 1,000 users | 10,000 users | 100,000 users | Notes |
| --- | --- | --- | --- | --- |
| **Supabase Storage, Free plan** | Fits in the expected case (1.3 GB of 5 GB cached egress); the worst case does not fit | Does not fit (12.6–126 GB egress) | Does not fit (storage and egress) | Limits are shared with database traffic. |
| **Supabase Storage, Pro plan** (pre-sized renditions) | $0 | $0 | $0 expected; $30.30 worst case ((1,260 − 250 GB) × $0.03) | Storage stays under the 100 GB included. Plan base: $25/month plus compute. |
| Supabase Pro, **if** we used on-the-fly Image Transformations | +$2.50 | +$29.50 | +$299.50 | $5 per 1,000 origin images over 100. This is why the proposal makes renditions at upload time instead. |
| **Cloudflare R2** | $0 | $0 | $0 expected; $20.16 worst case (56 M Class B reads over the free 10 M × $0.36/M) | Egress is free. Storage and writes stay inside the free tier (10 GB-month, 1 M Class A). Production use needs a custom domain on Cloudflare; the `r2.dev` URL is for non-production use only. A second vendor and a second set of credentials. |
| **AWS S3 + CloudFront** (flat-rate plans) | $0 (Free plan: 1 M requests, 100 GB) | $0 expected; $15 worst case (Pro plan: 10 M requests) | $15 expected; $200 worst case (Business plan: 125 M requests) | Flat monthly price per distribution, no overage. S3 writes at $0.005 per 1,000 PUTs (≤ $0.60). A second vendor and IAM setup. |
| **Vercel Blob** (Pro, iad1 rates) | about $0.07 expected; $0.64 worst case | about $0.70 expected; $6.37 worst case | about $7.00 expected; $175.70 worst case ($63 transfer + $112 for 56 M CDN requests over 10 M) | $0.05/GB Blob Data Transfer, $2 per 1 M CDN requests over the 10 M included on Pro, $0.023/GB storage, $5 per 1 M uploads. Excludes the Vercel Pro plan itself. Hobby caps at 10 GB transfer and blocks access when exceeded. |

Cache-miss read charges (Supabase uncached egress, Vercel simple operations and origin transfer) are left out. With immutable URLs a photo misses the CDN about once per edge location per change, which is small next to the numbers above.

Sources:

- Supabase: [pricing](https://supabase.com/pricing), [Image Transformations](https://supabase.com/docs/guides/storage/serving/image-transformations), [Smart CDN](https://supabase.com/docs/guides/storage/cdn/smart-cdn), [Edge Function limits](https://supabase.com/docs/guides/functions/limits)
- Cloudflare R2: [pricing](https://developers.cloudflare.com/r2/pricing/), [public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/)
- AWS: [S3 pricing](https://aws.amazon.com/s3/pricing/) (S3 Standard $0.023/GB-month for the first 50 TB and $0.005 per 1,000 PUTs in us-east-1, from the AWS Price List API, published 2026-11-27), [CloudFront pricing](https://aws.amazon.com/cloudfront/pricing/)
- Vercel: [Blob usage and pricing](https://vercel.com/docs/vercel-blob/usage-and-pricing), [iad1 regional pricing](https://vercel.com/docs/pricing/regional-pricing/iad1)

**Takeaway.** Under these assumptions, photo delivery costs little on any of these providers until roughly 100,000 users, and even then the expected case is $0–$15/month on everything except Vercel's per-request fee. The real limit is the Supabase **Free** plan: its 5 GB of cached egress, shared with the database, runs out at about 1,000 users in the worst case and before 10,000 users in the expected case. Choosing a provider matters less than (a) caching well on the phone, (b) never paying per-request transforms, and (c) being able to move later without an app release.

### How the app downloads and caches photos

The download path never touches Postgres or an Edge Function:

1. An RPC returns person objects with `avatarUrl` (the `sm` rendition) and `avatarLargeUrl` (the `lg` rendition), or neither. The database builds both from the stored object prefix and a base URL stored in a private settings row, so the client never builds a URL.
2. The app passes the URL to `expo-image`, which downloads it from the CDN and keeps it in memory and on disk.
3. The CDN serves it from the edge. Storage is hit once per edge location per photo.

Rules that keep this cheap and fast:

- **Pre-sized renditions.** Lists, stacks, and rows (28–36 pt) use `sm`. Headers, podiums, and You (52–76 pt) use `lg`. Choosing which of the two returned URLs to draw at a given size is layout, so it stays in the client. A 192 px image covers 56 pt at 3× and a 512 px image covers 76 pt at 3×.
- **Immutable URLs, long cache headers.** Each new photo is a new UUID path (`{user_id}/{photo_id}/sm.jpg` and `lg.jpg`). Objects are uploaded with `Cache-Control: public, max-age=31536000, immutable`. On iOS, the `expo-image` disk cache ignores `Cache-Control` anyway ([Expo Image docs](https://docs.expo.dev/versions/latest/sdk/image/)), so a changed URL is the only reliable way to show a new photo, and it is exactly what this design does.
- **Cache-busting by path, not by query string.** Changing a photo writes new objects and deletes the old ones in the same operation. The RPCs then return the new URLs, so no phone keeps showing the old face. Removing a photo makes the RPCs return null, so the app draws initials even if the old bytes are still in its disk cache.
- **Client caching.** `expo-image` with `cachePolicy="memory-disk"`, and a `recyclingKey` (the person's id) in list rows so recycled cells never flash the wrong face. After `my_friends` loads, the app may `Image.prefetch` the friends' `sm` URLs so Compete and standings open with faces already loaded. The initials monogram is the placeholder while loading and the fallback on error, so there is never a blank circle.
- **Public object URLs, not signed URLs.** Supabase's Smart CDN docs say each signed URL is its own cache key, so a fresh signature per request never hits the cache, and an expired signature breaks a long list. A public object with an unguessable UUID path caches well and is still only handed out by the RPCs that apply the visibility rules. The trade-off: someone who already has a URL can keep loading it until the photo is changed or removed, which deletes the object. On Pro's Smart CDN, deletes clear the CDN within about 60 seconds. We have not confirmed how fast a deleted object leaves the Free plan's Basic CDN. The implementation should test this on staging before we rely on it.
- **Upload path.** The phone crops and makes both renditions with `expo-image-manipulator`, then sends them (about 75 KB together) to the `set-avatar` Edge Function. The function checks the bytes are JPEG (magic bytes), checks the exact pixel size from the JPEG header, enforces byte caps (for example 40 KB for `sm` and 150 KB for `lg`), strips EXIF and other metadata segments without decoding the image, writes both objects with the service role, updates the profile, and deletes the previous photo. Decoding and re-encoding inside the function is avoided because Edge Functions allow 2 s of CPU and do not support `sharp` or `libvips` ([limits](https://supabase.com/docs/guides/functions/limits)). See open question 7.

### Moving providers later

The database stores only the object prefix (`{user_id}/{photo_id}`), and the base URL lives in one private settings row. To move to R2, S3, or another store: copy the objects, point the Edge Function's writes at the new store, and change the base URL. The RPCs then return new URLs and phones download each photo once more. No app release is needed.

Revisit the provider choice when photo egress is a meaningful share of the plan's included egress on the Supabase usage page, or before a wider public launch.

## Testing

Follow the Testing philosophy in [docs/developer-guide.md](../developer-guide.md#testing-philosophy): test the decisions, not the plumbing. New public functions and views need a behavioral test or they fail the coverage check.

Database and RPC tests should assert:

- Only the owner can set or clear their photo. A peer's `clear_avatar` or set call is denied.
- The client, or a table update as the user, cannot set `avatar_url` to an arbitrary URL.
- `avatarUrl` is returned to the owner and to an accepted friend.
- `search_users` omits `avatarUrl` for a stranger, and includes it for a friend.
- A shared-challenge participant can see it. A signed-in user with no relation cannot, including via a direct `select` on `profiles`.
- A blocked user does not see it, including through `friend_invite_preview`.
- After `clear_avatar`, RPCs return null and the app-facing payload has no usable URL.
- After `delete_my_account`, the profile is gone and the cleanup path has been asked to remove the prefix (see the Storage note below).
- `friend_invite_preview` matches the decision on public invite pages (URL present or absent for anon).
- Returned URLs are built from the stored prefix and the base URL setting. Changing the setting changes every returned URL, and no payload contains a host taken from the client.

PGlite covers SQL, RLS, and RPCs. It does not run Supabase Storage. Storage policies and the Edge Function checks (wrong type, wrong pixel size, over the byte cap, metadata stripped, old objects deleted, `Cache-Control` header present) should be tested against staging, with a small script or a manual checklist on the Edge Function, and that gap should be named in the implementation PR rather than faked in PGlite.

Client tests and `tools/preview` fixtures should cover: monogram fallback (no URL, broken URL), a photo on **You**, friends, a challenge row, and a league row, and the Profile photo actions in the preview tool. Add a short preview flow for the photo sheet so we are not designing it only from memory.

## Rollout and migration

- Migrations and the Edge Function land on staging when the implementation merges to `dev`, and on production when the release merges to `main`. Existing rows have `avatar_url` null, so everyone keeps initials until they add a photo. Old app versions ignore the new `avatarUrl` field and keep drawing monograms. That is backwards compatible.
- **A new native build is required.** `expo-image-picker` and `expo-image-manipulator` are not in the project. They are native modules, and they need a Photo Library usage string (`NSPhotoLibraryUsageDescription`: "Rep Royale uses your photo library so you can choose a profile picture."). That changes the native fingerprint. The dev client uses `runtimeVersion` policy `fingerprint`, so an existing Pushup Dev install will not receive this as an OTA. Production uses `appVersion` (currently 1.3.1 on `dev`), so a store or TestFlight binary also needs a version bump. The release workflow bumps the patch version automatically when a native change hits a version that already has a store build. `expo-image` (for disk-cached photo loading) is also a new native module in the same build. Do not start any EAS build until Jack has agreed to one. Conserve the monthly build budget.
- The camera usage string stays accurate unless we deliberately add **Take photo** and rewrite it.
- Backend-only work can go to staging first and be tested with a script or a temporary client. The picker UI should not ship in an OTA to binaries that lack the native modules.
- After a photo-capable binary is on TestFlight or dev, try it against staging before production.
- Storage buckets are per project. Create the `avatars` bucket on staging first, then production with the release. Neither project has a bucket today.
- Check egress on the Supabase usage page after launch, against the Free plan limits (open question 6).

## Alternatives

- **Do nothing.** Initials stay. Aaron's request is unanswered. This is the baseline if we reject the RFC.
- **Sign in with Apple's photo.** Not available. Sign in with Apple does not give a third-party app the person's Apple ID photo. We already request only the full name, and only on the first sign-in, to prefill the display name.
- **Gravatar or another public email avatar.** Sign in with Apple may not give us a stable email. Gravatar is public rather than friends-scoped, and it is not a photo the person chose in the app.
- **Emoji, color, or generated avatars only.** Cheaper and needs no Storage or native picker, but it is not a profile picture. The initials monogram already covers a no-photo mark. These could be a later extra, not a substitute.
- **Let the client write any URL into `avatar_url`.** Rejected. It would allow tracking pixels, oversized images, and content we do not control, and it puts the opinion on the client.
- **Cloudflare R2, AWS S3 + CloudFront, or Vercel Blob instead of Supabase Storage.** Compared in [Cost comparison](#cost-comparison). R2 has free egress and is the cheapest at very large scale, but each option adds a second vendor, credentials, and upload code outside the project that owns the visibility rules. Because URLs are built from a base URL setting, we can move later without an app release.
- **Supabase Image Transformations (resize on request).** Pro plan only, and $5 per 1,000 origin images beyond 100 a month (about $300/month at 100,000 users under the assumptions above). Two fixed renditions made at upload cost nothing extra.
- **Private bucket and short-lived signed URLs for every list.** Stricter, but every friends list and league row would break when a signature expired, unless the client refreshed constantly. A public-by-exact-path object with an unguessable name, plus tight RLS and RPC visibility, is the better fit for this beta.

## Open questions

1. **Library only, or also Take photo?** The proposal is library only, so the existing TrueDepth camera permission string stays true. Adding **Take photo** means rewriting `NSCameraUsageDescription`, which today says no images are stored or uploaded.
   - Options: library only, or also Take photo
   - Recommended: library only
2. **Does the public invite landing page show the photo?** Anyone with the link already sees the person's name. Showing the photo matches that, but it also puts the image on an unauthenticated page and in Messages link previews. The alternative is initials on the web page, and the photo only inside the signed-in app.
   - Options: yes (show the photo on the public page and in Messages previews), or no (initials on the web page, photo only inside the signed-in app)
   - Recommended: no, so the image stays off the unauthenticated page
3. **Report photo in v1?** For a small friends-only beta, block plus Jack clearing a photo might be enough if photos stay inside the app. If question 2 is "yes," or if we want Guideline 1.2 covered cleanly, v1 should include Report photo and a way for Jack to act.
   - Options: yes (Report photo and a way for Jack to act), or no (block plus Jack clearing a photo)
   - Recommended: no if question 2 is no, yes if question 2 is yes, or if we want Guideline 1.2 covered cleanly anyway
4. **When implementation starts, may we use an EAS build?** The feature cannot ship to existing dev or production binaries by OTA. This RFC does not start a build. It needs an explicit yes later.
   - Options: yes, when implementation starts, or not yet
   - Recommended: yes, when implementation starts (this RFC does not start a build)
5. **Which storage provider?** Supabase Storage keeps photos in the same project as the visibility rules, account deletion, and RLS. Cloudflare R2 has free egress and is cheapest at very large scale, but needs a Cloudflare custom domain and a second set of credentials. S3 + CloudFront and Vercel Blob work too, with the costs in the comparison table.
   - Options: Supabase Storage, Cloudflare R2, AWS S3 + CloudFront, or Vercel Blob
   - Recommended: Supabase Storage, with URLs built from a base URL setting so we can move later without an app release
6. **Stay on the Supabase Free plan when photos ship?** The organization is on Free today: 1 GB storage, 5 GB cached egress shared with database traffic, Basic CDN. Under the assumptions above that fits today's beta, but runs out at about 1,000 users in the worst case. Pro is $25/month plus compute (Supabase's example for two Micro projects is $35/month) and adds Smart CDN and 250 GB cached egress.
   - Options: stay on Free and upgrade when the usage page shows egress nearing the limit, or upgrade to Pro when photos ship
   - Recommended: stay on Free for the beta, and upgrade before a wider launch or when egress nears the limit
7. **Who makes the two sizes?** Edge Functions allow 2 s of CPU and cannot use `sharp` or `libvips`, so decoding and re-encoding on the server may be slow or fail. Supabase Image Transformations would do it on request, but need Pro and charge per origin image.
   - Options: the phone makes both sizes and the Edge Function validates them (type, exact pixel size, byte cap) and strips metadata, or the Edge Function decodes and re-encodes, or Supabase Image Transformations on request
   - Recommended: the phone makes both sizes and the Edge Function validates them

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-11-27 | Write the RFC from issue #79 (Aaron's request). Status: Draft. | Jack asked for the RFC |
| 2026-11-28 | Jack asked whether Supabase can support this, how cost compares with other object storage, how it extrapolates to many more users, and how the app downloads from blob storage. Added the storage, cost, and delivery section with a Supabase Storage recommendation; added open questions 5–7. | Jack's PR comment |
| 2026-12-01 | Rewrote the RFC for clarity and structure. No design, numbers, or scope changed. | Clarity rewrite |
