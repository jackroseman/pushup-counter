-- RFC 0012: require a store update when the app is below the minimum version (issue #130).
-- One setting, the minimum version, and one RPC that takes the phone's version and answers
-- whether an update is required. The phone only displays the answer.
--
-- The minimum changes only in a migration like this one, in the same change that would break
-- older versions. It starts at 1.0.0, so shipping this blocks nobody. Additive: no existing
-- table, view or function changes.

create table public.app_minimum_version (
  id boolean primary key default true check (id),
  minimum_version text not null check (minimum_version ~ '^\d+\.\d+\.\d+$'),
  updated_at timestamptz not null default now()
);

insert into public.app_minimum_version (minimum_version) values ('1.0.0');

-- RLS on and no policies: nobody reads or writes the table through the API.
alter table public.app_minimum_version enable row level security;
revoke all on table public.app_minimum_version from public, anon, authenticated;

-- "1.3.10" becomes {1,3,10}. Anything that is not three plain numbers (null, empty, a suffix,
-- extra parts, more than nine digits in a part) gives null, so the caller can fail open.
create or replace function private.parse_app_version(p_version text)
returns integer[] language sql immutable set search_path = '' as $$
  select case
    when p_version ~ '^\d{1,9}\.\d{1,9}\.\d{1,9}$' then string_to_array(p_version, '.')::integer[]
  end;
$$;
revoke all on function private.parse_app_version(text) from public, anon, authenticated;

-- True only when the version parses and is below the minimum, compared part by part as numbers
-- (1.3.10 is newer than 1.3.9). Missing or malformed versions return false. It is callable before
-- sign-in because the alert must work for a signed-out person on an old build.
create or replace function public.app_update_required(p_app_version text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    private.parse_app_version(p_app_version)
      < (select private.parse_app_version(minimum_version) from public.app_minimum_version where id),
    false);
$$;
revoke all on function public.app_update_required(text) from public, anon, authenticated;
grant execute on function public.app_update_required(text) to anon, authenticated;
