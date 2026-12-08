-- Profiles get a unique username (Google-style suggestions when taken) and a gender.
--
-- username: lowercase letters, digits, "." and "_", 3–24 characters, unique
--           regardless of case. Required for every account.
-- gender:   'male' or 'female'. Required at sign-up; accounts created before
--           this migration choose it on their Profile screen.

alter table public.profiles
  add column username text,
  add column gender text;

alter table public.profiles
  add constraint profiles_username_format check (username ~ '^[a-z0-9._]{3,24}$'),
  add constraint profiles_gender_check check (gender in ('male', 'female'));

create unique index profiles_username_lower_idx on public.profiles (lower(username));

-- ---------------------------------------------------------------------------
-- Helpers (internal: not callable through the API).
-- ---------------------------------------------------------------------------

-- Reduces any text to the username alphabet: lowercase, spaces to ".", other
-- characters dropped, no leading/trailing or doubled separators, at most 20
-- characters (room for a suffix); padded to 3 when too short.
create function public.username_base(source text)
returns text
language sql
immutable
set search_path = ''
as $$
  -- (rpad would also cut longer names, so it only pads short ones.)
  select case when length(cleaned) < 3 then rpad(cleaned, 3, '0') else cleaned end
  from (
    select left(
      trim(both '._' from regexp_replace(
        regexp_replace(lower(coalesce(source, '')), '\s+', '.', 'g'),
        '[^a-z0-9._]|([._])(?=[._])', '', 'g'
      )),
      20
    ) as cleaned
  ) as base;
$$;

-- Up to `wanted` usernames built on `base` that nobody has, in a stable,
-- readable order (base+2 digits, base_year, base.eg, base+3 digits), falling
-- back to random 4-digit suffixes so the list is always filled.
create function public.free_usernames(base text, wanted int)
returns text[]
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  stem text := public.username_base(base);
  found text[] := '{}';
  candidate text;
  attempt int := 0;
begin
  while coalesce(array_length(found, 1), 0) < wanted and attempt < 60 loop
    attempt := attempt + 1;
    candidate := case
      when attempt = 1 then stem || (10 + floor(random() * 90))::int
      when attempt = 2 then stem || '_' || to_char(now(), 'YY')
      when attempt = 3 then stem || '.eg'
      when attempt = 4 then stem || (100 + floor(random() * 900))::int
      else stem || (1000 + floor(random() * 9000))::int
    end;
    if candidate ~ '^[a-z0-9._]{3,24}$'
       and not candidate = any (found)
       and not exists (select 1 from public.profiles p where lower(p.username) = candidate) then
      found := found || candidate;
    end if;
  end loop;
  return found;
end;
$$;

revoke execute on function public.username_base(text) from public, anon, authenticated;
revoke execute on function public.free_usernames(text, int) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Backfill existing accounts, then make the username required.
-- ---------------------------------------------------------------------------

do $$
declare
  row record;
  wanted text;
begin
  for row in
    select p.id, p.name, u.email
    from public.profiles p
    left join auth.users u on u.id = p.id
    where p.username is null
    order by p.created_at
  loop
    wanted := public.username_base(coalesce(nullif(split_part(row.email, '@', 1), ''), row.name));
    if exists (select 1 from public.profiles p where lower(p.username) = wanted) then
      wanted := (public.free_usernames(wanted, 1))[1];
    end if;
    update public.profiles set username = wanted where id = row.id;
  end loop;
end;
$$;

alter table public.profiles alter column username set not null;

-- ---------------------------------------------------------------------------
-- Sign-up: the profile takes the username and gender sent as metadata.
-- A missing or malformed username gets a free one built from the email; a
-- taken one fails the sign-up (the app checks availability first).
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  wanted text := lower(trim(new.raw_user_meta_data ->> 'username'));
  chosen_gender text := lower(trim(new.raw_user_meta_data ->> 'gender'));
begin
  if wanted is null or wanted !~ '^[a-z0-9._]{3,24}$' then
    wanted := (public.free_usernames(split_part(coalesce(new.email, ''), '@', 1), 1))[1];
  end if;
  if chosen_gender not in ('male', 'female') then
    chosen_gender := null;
  end if;

  insert into public.profiles (id, name, username, gender)
  values (
    new.id,
    left(coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      split_part(coalesce(new.email, ''), '@', 1)
    ), 80),
    wanted,
    chosen_gender
  );
  insert into public.user_settings (user_id) values (new.id);
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Live availability check for the Sign-Up and Profile screens.
-- Returns only whether the name is valid and free, plus free alternatives;
-- nothing about who holds a taken name.
--   { "username": "seif", "valid": true, "available": false,
--     "suggestions": ["seif42", "seif_26", "seif.eg", "seif318"] }
-- ---------------------------------------------------------------------------

create function public.check_username_availability(candidate text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  normalized text := lower(trim(both from ltrim(trim(coalesce(candidate, '')), '@')));
  is_valid boolean;
  is_taken boolean;
begin
  is_valid := normalized ~ '^[a-z0-9._]{3,24}$';
  if not is_valid then
    return jsonb_build_object(
      'username', normalized,
      'valid', false,
      'available', false,
      'suggestions', case
        when length(regexp_replace(normalized, '[^a-z0-9]', '', 'g')) > 0
          then to_jsonb(public.free_usernames(normalized, 4))
        else '[]'::jsonb
      end
    );
  end if;

  -- The caller's own username counts as available to them (Profile edits).
  is_taken := exists (
    select 1 from public.profiles p
    where lower(p.username) = normalized
      and p.id is distinct from auth.uid()
  );

  return jsonb_build_object(
    'username', normalized,
    'valid', true,
    'available', not is_taken,
    'suggestions', case when is_taken then to_jsonb(public.free_usernames(normalized, 4)) else '[]'::jsonb end
  );
end;
$$;

revoke execute on function public.check_username_availability(text) from public;
grant execute on function public.check_username_availability(text) to anon, authenticated;
