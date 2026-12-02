-- #107: revoke the Sign in with Apple token when an account is deleted.
--
-- At sign-in the app sends Apple's one-time authorization code to the apple-token Edge
-- Function. The function trades it with Apple for a refresh token and stores it here with
-- save_apple_token. Only the server can read or write these tables.
--
-- Deleting the auth user (delete_my_account, or a delete from the dashboard) cascades to
-- private.apple_tokens. A trigger copies the token into private.apple_token_revocations
-- in the same transaction, so the account delete never waits on Apple and never fails
-- because of it. The apple-token function drains that queue: it leases rows, calls
-- Apple's /auth/revoke, and settles them (revoked rows are deleted; failed rows retry
-- with a backoff and are dropped after 20 tries or 30 days).
--
-- delete_my_account itself does not change, so app builds that already shipped revoke too
-- once a token exists for the user.

create table if not exists private.apple_tokens (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  client_id     text not null check (client_id <> ''),
  refresh_token text not null check (refresh_token <> ''),
  updated_at    timestamptz not null default now()
);
alter table private.apple_tokens enable row level security;
revoke all on private.apple_tokens from public, anon, authenticated;

-- No user_id: the account is already gone when a row lands here.
create table if not exists private.apple_token_revocations (
  id            bigint generated always as identity primary key,
  client_id     text not null,
  refresh_token text not null,
  queued_at     timestamptz not null default now(),
  attempts      integer not null default 0,
  leased_until  timestamptz
);
alter table private.apple_token_revocations enable row level security;
revoke all on private.apple_token_revocations from public, anon, authenticated;

create or replace function private.tg_apple_token_deleted()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into private.apple_token_revocations (client_id, refresh_token)
  values (old.client_id, old.refresh_token);
  return old;
end $$;
revoke all on function private.tg_apple_token_deleted() from public, anon, authenticated;

drop trigger if exists apple_token_deleted on private.apple_tokens;
create trigger apple_token_deleted after delete on private.apple_tokens
  for each row execute function private.tg_apple_token_deleted();

-- One token per user. A later sign-in replaces it (the older one is not revoked: revoking
-- would end the person's Sign in with Apple session for the app).
create or replace function public.save_apple_token(p_user uuid, p_client_id text, p_refresh_token text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null or coalesce(p_client_id, '') = '' or coalesce(p_refresh_token, '') = '' then
    raise exception 'invalid apple token';
  end if;
  insert into private.apple_tokens (user_id, client_id, refresh_token)
  values (p_user, p_client_id, p_refresh_token)
  on conflict (user_id) do update
    set client_id = excluded.client_id, refresh_token = excluded.refresh_token, updated_at = now();
end $$;
revoke execute on function public.save_apple_token(uuid, text, text) from public, anon, authenticated;
grant execute on function public.save_apple_token(uuid, text, text) to service_role;

-- Hand out queued revocations for 10 minutes. Gives up on rows that kept failing.
create or replace function public.lease_apple_revocations(p_limit integer default 50)
returns table(id bigint, client_id text, refresh_token text)
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.apple_token_revocations r
   where r.attempts >= 20 or r.queued_at < now() - interval '30 days';
  return query
    with picked as (
      select r.id from private.apple_token_revocations r
       where r.leased_until is null or r.leased_until <= now()
       order by r.id
       limit least(greatest(coalesce(p_limit, 50), 1), 200)
       for update skip locked
    )
    update private.apple_token_revocations r
       set leased_until = now() + interval '10 minutes', attempts = r.attempts + 1
      from picked
     where r.id = picked.id
    returning r.id, r.client_id, r.refresh_token;
end $$;
revoke execute on function public.lease_apple_revocations(integer) from public, anon, authenticated;
grant execute on function public.lease_apple_revocations(integer) to service_role;

-- Revoked rows are deleted. Failed rows wait attempts hours (capped at a day) before retrying.
create or replace function public.settle_apple_revocations(p_revoked bigint[], p_failed bigint[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from private.apple_token_revocations r where r.id = any (coalesce(p_revoked, '{}'));
  update private.apple_token_revocations r
     set leased_until = now() + make_interval(hours => least(r.attempts, 24))
   where r.id = any (coalesce(p_failed, '{}'));
end $$;
revoke execute on function public.settle_apple_revocations(bigint[], bigint[]) from public, anon, authenticated;
grant execute on function public.settle_apple_revocations(bigint[], bigint[]) to service_role;

-- The apple-token function registers its own URL so the cron safety net can wake it.
create or replace function public.register_apple_token_url(p_url text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_url is null or p_url !~ '^https://[^\s]+$' then raise exception 'invalid url'; end if;
  insert into private.server_config (key, value) values ('apple_token_url', p_url)
  on conflict (key) do update set value = excluded.value, updated_at = now()
    where private.server_config.value is distinct from excluded.value;
end $$;
revoke execute on function public.register_apple_token_url(text) from public, anon, authenticated;
grant execute on function public.register_apple_token_url(text) to service_role;

create or replace function private.has_due_apple_revocations()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.apple_token_revocations r
                  where r.leased_until is null or r.leased_until <= now());
$$;
revoke all on function private.has_due_apple_revocations() from public, anon, authenticated;
