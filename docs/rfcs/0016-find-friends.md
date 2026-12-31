---
rfc: 16
title: "Find friends by name, and make search easier to notice"
status: Draft
author: "Grok Bot"
created: 2026-12-05
updated: 2026-12-05
issues: [90]
owner: "Jack Roseman"
---

# RFC 0016: Find friends by name, and make search easier to notice

## In plain words

Today you can only find someone if you type the start of their username. If your brother is `@pushyboy`, typing "Dean" finds nothing. With this change, typing the start of someone's name also finds them, so "Dean" or "Ros" finds Dean Roseman. The search box says what it searches, "Search by name or username". The Friends screen with no friends tells you that you can search. If a search goes wrong, you see "Couldn't search. Try again." instead of a wrong "No one found". If no one matches, an "Invite with a link" row is right there. Nothing about who can see your name changes, but your name now helps people find you, and the Profile screen says so.

## Summary

Search on the Friends screen matches only a username prefix. People do not notice it, and when they do, they cannot find friends whose usernames differ from their names. This RFC changes `search_users` so the database also matches the start of any word in the display name, ranks the results, and ignores case, accents, and a leading `@`. On the phone, the search field names what it searches, the Friends empty state points to it, and search gets real loading, error, and no-results states. Contacts matching and suggested people stay out of scope and are listed as questions.

## Problem and evidence

From [#90](https://github.com/jackroseman/pushup-counter/issues/90), relayed by Jack:

> Brett said he didn't know he could search for other users on the app but i told him. Even then he suggested it's tough. My brother dean is "@pushyboy" which is hard to search.

What the code does today, at commit `7929fc9`:

- **Only usernames are searched.** `search_users(p_query)` in `supabase/migrations/20261101150000_battles_phase3.sql` filters `p.username like q || '%'`. Display names come back in results but are never matched. "dean" cannot find `@pushyboy`.
- **The client rewrites the query into a username.** `FriendsScreen.tsx` sends `normalizeUsername(query)`, which lowercases the text and turns spaces into underscores. "Dean Ros" is sent as `dean_ros`.
- **Search is easy to miss.** Friends opens from an unlabeled people icon in the Compete header (`CompeteRoute.tsx`). The field says "Search" when you have friends, and "Search by username" only when you have none. The Today card "Better with friends" has an **Invite** button that opens the Friends screen, not an invite.
- **Errors look like empty results.** The screen sets `results` to `r.ok ? r.data : []`, so a failed request shows "No one found". There is no loading state while a search runs.
- **Display names are often real names.** Profile setup pre-fills the display name with the name Sign in with Apple shares, when it shares one (`ProfileSetupScreen.tsx`). Display names are optional, so some people have none.

This RFC does not confirm what Dean's display name is, because that needs a read of production data. Name search helps him only if his display name contains "Dean".

## Goals and non-goals

**Goals**

- Someone who knows a friend's name, but not their username, can find them by typing the start of the first or last name.
- A person who opens Friends can tell that search exists and what it matches.
- Search never shows "No one found" when the request failed.
- The database decides what matches and in what order. The phone only sends the text and lays out the rows.
- A search that finds no one offers the invite link.

**Non-goals**

- Matching phone contacts or email addresses (see question 5).
- Suggested people, such as friends of friends (see question 8).
- Changing who can read profiles. `profiles_read` already lets every signed-in user read every username and display name. RFC 0010 noted the same and left it out of scope.
- Incoming friend requests on Today. That is [RFC 0009](https://github.com/jackroseman/pushup-counter/pull/146), and it does not change search.
- The report and block menu on search results, which RFC 0010 already shipped. Name matches get the same menu.

## User experience

All frames are rendered from the real `FriendsScreen.tsx` in `tools/preview` at commit `7929fc9`, with synthetic people. Frames labeled MOCKUP apply [`mockup-ui.patch`](assets/0016/src/mockup-ui.patch). How to reproduce them is in [assets/0016/src/README.md](assets/0016/src/README.md).

### 1. Getting to search

You reach Friends from the people icon in the Compete header, or from the Today card when you have no league yet. The Compete header stays as it is (question 6).

![CURRENT: Compete, with the unlabeled people icon and plus button in the header.](assets/0016/current-compete.png)

The Today card "Better with friends" keeps its text. Its button changes from **Invite** to **Find friends**, and it opens Friends with the search field focused. Today does not load in the web preview at this commit, so this change has no frame. The keyboard-up behavior already exists: an accepted invite opens `Friends` with `search: true`.

### 2. The Friends screen

The field always says "Search by name or username". Nothing else on the screen changes.

| CURRENT | MOCKUP |
| --- | --- |
| ![CURRENT: Friends with a field that says Search, Requests with Tara, and Friends · 4.](assets/0016/current-friends.png) | ![MOCKUP: The same screen, with the field saying Search by name or username.](assets/0016/mockup-friends.png) |

What changed from today: the placeholder text.

The field stays where it is. Question 2 asks whether to move it into the navigation bar as the iOS search bar. The content below the field is the same either way.

### 3. Searching by name

Typing "dean" today finds no one, because Dean's username is `pushyboy`. With this RFC, Dean is found by his name. The row shows his name and `@pushyboy`, as rows do today, so you can check that you have the right person.

| CURRENT | MOCKUP |
| --- | --- |
| ![CURRENT: Search for dean shows No one found.](assets/0016/current-search-dean.png) | ![MOCKUP: Search for dean shows Dean, @pushyboy, with an Add button.](assets/0016/mockup-search-dean.png) |

What changed from today: the database returns the name match. The row layout, the **Add** button, and the tap menu from RFC 0010 are unchanged.

Search starts after two characters, as it does today, and waits 300 ms after the last keystroke.

### 4. Searching, no results, and errors

While a search runs, a spinner shows below the field instead of old results. If the request fails, one row says "Couldn't search. Try again.", and tapping it runs the search again. If the database finds no one, "No one found" is followed by an "Invite with a link" row.

| Searching | No one found | Error |
| --- | --- | --- |
| ![MOCKUP: A spinner under the field while dean is searched.](assets/0016/mockup-searching.png) | ![MOCKUP: Search for zz shows No one found and an Invite with a link row.](assets/0016/mockup-no-results.png) | ![MOCKUP: Search for dean shows Couldn't search. Try again.](assets/0016/mockup-search-error.png) |

What changed from today: today there is no spinner, a failure shows "No one found", and the no-results case has no invite row. The error copy matches the chart's "Couldn't load this. Try again." from PR #170, and it follows whatever app-wide pattern [#177](https://github.com/jackroseman/pushup-counter/issues/177) settles on.

### 5. Friends with no friends yet

The empty state tells you that you can search.

| CURRENT | MOCKUP |
| --- | --- |
| ![CURRENT: No friends yet. Send a link to the people you work out with.](assets/0016/current-empty.png) | ![MOCKUP: No friends yet. Search by name or username, or send a link to the people you work out with.](assets/0016/mockup-empty.png) |

What changed from today: the placeholder and the empty-state message.

### 6. Profile

Under the Display name field in Profile, a footnote reads "People can find you by your name or username." (question 9). You does not load in the web preview at this commit, so this change has no frame. The footnote uses the same `Text variant="footnote"` style as the username status line above it.

## Proposal

1. **Search matches names.** `search_users` returns a person when the query matches the start of their username, the start of their display name, or the start of any word in their display name. "dean", "ros", and "dean ros" all find "Dean Roseman". A match in the middle of a word does not count, so "ean" finds no one.
2. **The database cleans up the query.** It trims spaces, ignores case and a leading `@`, and treats an underscore as a space when it matches names. It also ignores accents if question 4 is accepted. The phone sends the text as typed and stops calling `normalizeUsername` for search.
3. **The database ranks the results**, in this order:
   1. An exact username.
   2. A username that starts with the query.
   3. A display name that starts with the query.
   4. A word inside the display name that starts with the query.

   Within each group, shorter usernames come first, then alphabetical order. The limit stays at 20 results.
4. **The existing rules stay.** You never see yourself. People who blocked you never appear. Queries shorter than two characters return nothing.
5. **The screen shows server states only.** These are searching, results, no one found, and couldn't search. It never keeps old results on screen for a new query, and it never shows "No one found" for a failure.
6. **Discoverability copy.** This covers the placeholder, the empty-state message, the Today button, and the Profile footnote, as shown above.

## Data model and RPC/view changes

No tables or columns change. One migration replaces `public.search_users(text)` with the same signature and the same return columns: `user_id`, `username`, `display_name`, and `relation`. It stays `security definer` with `search_path = ''`, as the advisor allowlist expects.

If question 4 is accepted, the migration also runs `create extension if not exists unaccent with schema extensions`, and calls it as `extensions.unaccent`.

The draft below is the prototype that the testing notes ran against:

```sql
create or replace function public.search_users(p_query text)
returns table (user_id uuid, username text, display_name text, relation text)
language sql stable security definer set search_path = '' as $$
  with me as (select (select auth.uid()) as id),
  t as (select regexp_replace(lower(extensions.unaccent(trim(coalesce(p_query, '')))), '^@+|\s+', '', 'g') as compact,
               regexp_replace(lower(extensions.unaccent(trim(coalesce(p_query, '')))), '^@+', '') as spaced),
  q as (select replace(replace(replace(compact, '\', '\\'), '%', '\%'), '_', '\_') as u,
               replace(replace(replace(regexp_replace(replace(spaced, '_', ' '), '\s+', ' ', 'g'), '\', '\\'), '%', '\%'), '_', '\_') as n,
               compact
          from t),
  hits as (
    select p.id, p.username::text as username, p.display_name, f.status, f.requested_by,
           case when p.username::text = q.compact then 0
                when p.username::text like q.u || '%' then 1
                when lower(extensions.unaccent(coalesce(p.display_name, ''))) like q.n || '%' then 2
                when lower(extensions.unaccent(coalesce(p.display_name, ''))) like '% ' || q.n || '%' then 3
           end as tier
      from public.profiles p cross join me cross join q
      left join public.friendships f
        on f.user_low = least(me.id, p.id) and f.user_high = greatest(me.id, p.id)
     where me.id is not null and char_length(q.compact) >= 2
       and p.id <> me.id
       and not (f.status is not distinct from 'blocked' and f.requested_by <> me.id))
  select h.id, h.username, h.display_name,
         case when h.status is null then 'none'
              when h.status = 'accepted' then 'friend'
              when h.status = 'blocked' then 'blocked'
              when h.requested_by = (select id from me) then 'outgoing'
              else 'incoming' end
    from hits h
   where h.tier is not null
   order by h.tier, char_length(h.username), h.username
   limit 20;
$$;
```

The query scans `profiles`. No index is proposed now. A `pg_trgm` GIN index on the folded display name can serve the word match when the user count calls for it. That decision belongs to the launch-scale work in [#169](https://github.com/jackroseman/pushup-counter/issues/169).

Privacy: name search does not expose any field that a signed-in user cannot already read, and results already show display names. It does make someone findable by a real name. A person who does not want that can clear their display name, since it is optional. Question 1 asks whether to add a setting instead.

## Testing

Database cases in `supabase/tests/cases.mjs`, replacing and extending today's `p3: my_friends + search_users` step. Each one asserts a decision the database makes:

- A display name word finds the person: "dean", "ros", and "dean ros" each return `@pushyboy` for "Dean Roseman".
- A username prefix still works, including with a leading `@` and in capitals.
- A match in the middle of a word does not count: "ean" and "oy" return nothing.
- Ranking: for "dean", the user `dean` comes before `deanna_k`, and both come before `@pushyboy`, whose match is only on the name.
- A person who blocked you is hidden on a name match too, and you never see yourself.
- `%` and `_` in the query are taken as plain text, and `dean_ros`, which an old build sends, still finds "Dean Roseman".
- Fewer than two characters, and `null`, return nothing.
- If question 4 is accepted, "JOSÉ" finds `jose`, and "jose" finds "José Ortiz".

`supabase/tests/db.test.mjs` loads PGlite's `unaccent` contrib next to `citext`.

On the phone, one unit test covers the search-state mapping. A failed RPC gives the error state and never an empty list, and a new query clears the old results.

Prototype run for this RFC: the draft above was applied in PGlite on top of every migration at `7929fc9`. It returned the results listed above. The full `db.test.mjs` suite gave the same results with and without the draft migration. Two `pa: celebration` cases fail on `dev` today in both runs. They are unrelated to search.

## Rollout and migration

- The migration lands on staging when the implementation merges to `dev`, and on production with the release to `main`.
- **Old builds keep working, and they improve without an update.** The signature and return columns do not change, so `create or replace` succeeds, and every caller parses the same rows. The callers are `api.searchUsers` in `FriendsScreen.tsx` and the preview mock. Old builds send `normalizeUsername` text, such as `dean` or `dean_ros`. Those queries match names because the database treats `_` as a space. The prototype run above proved this.
- The phone changes are JavaScript only and ship as an OTA update. They cover the copy, the states, and the Today button. If question 2 moves the field into the navigation bar, it uses `headerSearchBarOptions` from `@react-navigation/native-stack`. That control is already compiled into the app through `react-native-screens`, and no package is added, so the native fingerprint does not change. It should still be checked on a device in a Pushup Dev preview update before merge. No EAS build is needed.
- Nothing is backfilled.

## Alternatives

- **Do nothing and push invite links.** Links work well when you are already talking to the person. They do not help when you want to add someone who is already on the app. Brett's trouble was search itself.
- **Typo-tolerant matching with `pg_trgm` similarity.** This would find "pushiboy". With two-character queries, it also returns loosely related strangers, and the ranking gets harder to explain. Word-start matching fixes the reported case. Question 3 keeps this option open.
- **Contacts matching.** Profiles have no phone numbers. Sign in with Apple often hides the real email. Matching would mean collecting phone numbers, adding a contacts permission and a native module, which needs a new build, and updating the privacy policy. Question 5 asks about it.
- **A separate Add friends sheet** with search, the invite link, and the QR code together. That adds a screen. The Friends screen already has search and the invite row at the top and bottom of the same list.
- **Something to remove.** The client's username rewrite (`normalizeUsername` in search) is removed, because the database now cleans the query. No feature is removed.

## Open questions

1. **Should search match display names for everyone?** Display names are already readable by every signed-in user and appear in results. Matching them makes real names searchable.
   - Options: a) yes, for everyone; b) yes, with a "Let people find me by name" switch in Settings; c) no, usernames only.
   - Recommended: a. It fixes the Dean case without new settings. People who want to stay unfindable by name can leave the display name blank, and the Profile footnote in question 9 tells them.
2. **Keep the current field, or move it into the navigation bar as the iOS search bar?**
   - Options: a) the iOS search bar (`headerSearchBarOptions`); b) keep the current field.
   - Recommended: a. It is the Apple control people recognize, and it fits the preference for native controls. It needs a device check in a Pushup Dev preview update.
3. **Add typo tolerance?**
   - Options: a) no, word-start matching only; b) yes, with `pg_trgm` similarity as a lower-ranked group.
   - Recommended: a, for now. It fixes the reported case and keeps results predictable. Add b later if people report misspellings.
4. **Ignore accents, so "jose" finds "José"?**
   - Options: a) yes, with the `unaccent` extension; b) no.
   - Recommended: a. Supabase and PGlite both ship the extension, and the cost is one line in the migration and the test setup.
5. **Match phone contacts?**
   - Options: a) no; b) yes, in a separate RFC.
   - Recommended: a. The app stores no phone numbers. Adding them is a privacy change and needs a new build.
6. **Change the unlabeled people icon in the Compete header?**
   - Options: a) keep it; b) use a person-with-plus icon labeled "Add friends"; c) add a text button.
   - Recommended: a. The Today button and the empty-state message point people to search. Revisit this if testers still miss it.
7. **Rename the Today card button to Find friends and open search?** The button says **Invite** but opens Friends.
   - Options: a) Find friends, with search focused; b) keep Invite and open the invite link screen; c) leave it.
   - Recommended: a. The button then says what it does, and it leads straight to search.
8. **Show suggested people, such as friends of friends?**
   - Options: a) not now; b) open a follow-up issue labeled `rfc-needed`.
   - Recommended: a. It is a bigger privacy question. Open b only if Jack wants it on the backlog.
9. **Add the Profile footnote "People can find you by your name or username."?**
   - Options: a) yes; b) no.
   - Recommended: a. It tells people how they can be found, in plain words.

## Decision log

| Date | Decision | By |
| --- | --- | --- |
| 2026-12-05 | Draft opened from #90. | Grok Bot |
