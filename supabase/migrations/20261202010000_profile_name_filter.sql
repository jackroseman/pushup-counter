-- Stronger username and display-name filter (RFC 0005 / #104).
-- The decision lives in the database so every write path is covered. The client
-- already maps check_violation (23514) to "That name is not allowed."
--
-- Existing rows are left as they are. The trigger only checks a name when that
-- column is inserted or changed, so a timezone (or other) update still works
-- on a grandfathered row. The trigger is a normal ORIGIN trigger, so
-- session_replication_role = replica (staging sync) can still load production
-- rows that would not pass today.
--
-- Terms are a short curated set of clearly objectionable English words and
-- reserved product or role names, not a vendored dump. Matching uses tokens
-- and a compacted form after case folding, accent stripping, basic leetspeak,
-- and common homoglyphs. Short words that appear inside ordinary names
-- (ass, dick, cock, sex, …) are token/exact only, so names like Scunthorpe
-- and Hitchcock stay allowed. Longer terms also match as substrings, with a
-- small allow list for known false positives (therapist, shiitake, …).

create table private.profile_name_terms (
  term     text primary key check (term ~ '^[a-z0-9]+$'),
  token    boolean not null default false,
  contains boolean not null default false,
  reserved boolean not null default false,
  allowed  boolean not null default false,
  check (token or contains or reserved or allowed),
  check (not allowed or not (token or contains or reserved))
);

alter table private.profile_name_terms enable row level security;
revoke all on private.profile_name_terms from public, anon, authenticated;

insert into private.profile_name_terms (term, token, contains) values
  ('fuck',     true, true),
  ('shit',     true, true),
  ('cunt',     true, true),
  ('bitch',    true, true),
  ('whore',    true, true),
  ('slut',     true, true),
  ('pussy',    true, true),
  ('twat',     true, false),
  ('faggot',   true, true),
  ('nigger',   true, true),
  ('nigga',    true, true),
  ('retard',   true, true),
  ('dildo',    true, true),
  ('blowjob',  true, true),
  ('asshole',  true, true),
  ('nazi',     true, true),
  ('rapist',   true, true),
  ('fuk',      true, true),
  ('fvck',     true, true),
  ('fck',      true, true),
  ('phuck',    true, true),
  ('ass',      true, false),
  ('dick',     true, false),
  ('cock',     true, false),
  ('sex',      true, false),
  ('cum',      true, false),
  ('anal',     true, false),
  ('tit',      true, false),
  ('tits',     true, false),
  ('porn',     true, false),
  ('piss',     true, false),
  ('fag',      true, false),
  ('boob',     true, false),
  ('boobs',    true, false),
  ('jizz',     true, false),
  ('wank',     true, false),
  ('wanker',   true, false),
  ('prick',    true, false),
  ('bastard',  true, false),
  ('dyke',     true, false),
  ('jap',      true, false),
  ('spic',     true, false),
  ('kike',     true, false);

insert into private.profile_name_terms (term, reserved, token, contains) values
  ('admin',            true,  true,  false),
  ('administrator',    true,  true,  false),
  ('administrators',   true,  true,  false),
  ('admins',           true,  true,  false),
  ('moderator',        true,  true,  false),
  ('moderators',       true,  true,  false),
  ('official',         true,  true,  false),
  ('staff',            true,  false, false),
  ('support',          true,  false, false),
  ('help',             true,  false, false),
  ('contact',          true,  false, false),
  ('security',         true,  false, false),
  ('safety',           true,  false, false),
  ('system',           true,  false, false),
  ('root',             true,  false, false),
  ('owner',            true,  false, false),
  ('founder',          true,  false, false),
  ('null',             true,  false, false),
  ('undefined',        true,  false, false),
  ('apple',            true,  false, false),
  ('appstore',         true,  false, false),
  ('itunes',           true,  false, false),
  ('icloud',           true,  false, false),
  ('reproyale',        true,  false, true),
  ('repreyale',        true,  false, true),
  ('pushupcounter',    true,  false, true),
  ('pushupbattles',    true,  false, true);

insert into private.profile_name_terms (term, allowed) values
  ('scunthorpe', true),
  ('penistone', true),
  ('therapist', true),
  ('therapists', true),
  ('physiotherapy', true),
  ('physiotherapist', true),
  ('shiitake', true),
  ('shitake', true);

-- Fold case, accents, and common lookalikes. Digits stay digits so reserved
-- names with a numeric suffix (admin1) still match. Separators are kept so
-- callers can compact or split into tokens. Leetspeak on digits is applied
-- in profile_name_allowed (adm1n -> admin) without breaking those suffixes.
create or replace function private.profile_name_normalized(p_name text)
returns text
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  s text;
begin
  s := lower(normalize(p_name, nfd));
  s := regexp_replace(s, '[\u0300-\u036f]', '', 'g');
  s := replace(s, 'ß', 'ss');
  s := translate(
    s,
    '０１２３４５６７８９ａｂｃｄｅｆｇｈｉｊｋｌｍｎｏｐｑｒｓｔｕｖｗｘｙｚаеорсухіѕԁԛԝһјїαεοτυχικρημνβσ@$+|!ɡøþ',
    '0123456789abcdefghijklmnopqrstuvwxyzaeopcyxisdqwhjiaeotyxiknpmvbsastiigot'
  );
  return s;
end;
$$;

create or replace function private.profile_name_allowed(p_name text)
returns boolean
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  mapped     text;
  leeted     text;
  compacted  text;
  leet_key   text;
  tokens     text[];
  leet_toks  text[];
begin
  if p_name is null or btrim(p_name) = '' then
    return true;
  end if;

  mapped := private.profile_name_normalized(p_name);
  leeted := translate(mapped, '4035178', 'aoesitb');
  compacted := regexp_replace(mapped, '[^a-z0-9]', '', 'g');
  leet_key := regexp_replace(leeted, '[^a-z0-9]', '', 'g');
  if compacted = '' and leet_key = '' then
    return true;
  end if;

  if exists (
    select 1 from private.profile_name_terms t
     where t.allowed and t.term in (compacted, leet_key)
  ) then
    return true;
  end if;

  tokens := regexp_split_to_array(btrim(regexp_replace(mapped, '[^a-z0-9]+', ' ', 'g')), ' ');
  leet_toks := regexp_split_to_array(btrim(regexp_replace(leeted, '[^a-z0-9]+', ' ', 'g')), ' ');

  -- Exact compacted match (either form) against any blocked term.
  if exists (
    select 1 from private.profile_name_terms t
     where not t.allowed
       and t.term in (compacted, leet_key)
  ) then
    return false;
  end if;

  -- Token match for words marked token or contains, not reserved-only
  -- (so "I support Jack" stays allowed, while "The Admin" is blocked).
  if exists (
    select 1 from private.profile_name_terms t
     where not t.allowed
       and (t.token or t.contains)
       and (t.term = any (tokens) or t.term = any (leet_toks))
  ) then
    return false;
  end if;

  if exists (
    select 1 from private.profile_name_terms t
     where t.contains
       and (position(t.term in compacted) > 0 or position(t.term in leet_key) > 0)
  ) then
    return false;
  end if;

  -- Reserved name plus trailing digits, checked on the digit-preserving form.
  if exists (
    select 1 from private.profile_name_terms t
     where t.reserved
       and compacted ~ ('^' || t.term || '[0-9]+$')
  ) then
    return false;
  end if;

  return true;
end;
$$;

create or replace function private.tg_profiles_name_filter()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.username is distinct from old.username then
    if not private.profile_name_allowed(new.username::text) then
      raise exception 'That name is not allowed.' using errcode = '23514';
    end if;
  end if;
  if tg_op = 'INSERT' or new.display_name is distinct from old.display_name then
    if not private.profile_name_allowed(new.display_name) then
      raise exception 'That name is not allowed.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_name_filter
  before insert or update on public.profiles
  for each row execute function private.tg_profiles_name_filter();

revoke all on function
  private.profile_name_normalized(text),
  private.profile_name_allowed(text),
  private.tg_profiles_name_filter()
  from public, anon, authenticated;
