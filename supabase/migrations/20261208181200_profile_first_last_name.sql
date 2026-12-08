-- First and last name on profiles; `name` stays as their synced display form.
--
-- * profiles.first_name / last_name (≤ 40 characters each), backfilled from
--   `name`: the first word is the first name, the rest the last name.
-- * profiles_sync_name: whenever first_name or last_name is written, `name`
--   becomes trim(first_name || ' ' || last_name), so the two never drift.
-- * handle_new_user() saves first_name and last_name from sign-up metadata
--   (falling back to splitting `name` / `full_name`, or Google's given_name /
--   family_name), keeping username and gender as before.
-- All trigger functions: empty search_path, EXECUTE revoked from API roles.

alter table public.profiles
  add column if not exists first_name text not null default '' check (char_length(first_name) <= 40),
  add column if not exists last_name  text not null default '' check (char_length(last_name) <= 40);

comment on column public.profiles.first_name is 'Given name, shown on its own on the Profile screen.';
comment on column public.profiles.last_name is 'Family name; `name` is kept as first_name || '' '' || last_name.';

update public.profiles
set first_name = left(split_part(trim(name), ' ', 1), 40),
    last_name  = left(trim(substr(trim(name), char_length(split_part(trim(name), ' ', 1)) + 1)), 40)
where first_name = '' and last_name = '' and trim(name) <> '';

create or replace function public.sync_profile_name()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.first_name := trim(new.first_name);
  new.last_name := trim(new.last_name);
  if new.first_name <> '' or new.last_name <> '' then
    new.name := left(trim(new.first_name || ' ' || new.last_name), 80);
  end if;
  return new;
end;
$$;

comment on function public.sync_profile_name() is
  'Trigger: keeps profiles.name equal to trim(first_name || '' '' || last_name).';

revoke execute on function public.sync_profile_name() from public, anon, authenticated;

drop trigger if exists profiles_sync_name on public.profiles;
create trigger profiles_sync_name
  before insert or update of first_name, last_name on public.profiles
  for each row
  execute function public.sync_profile_name();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  wanted text := lower(trim(meta ->> 'username'));
  chosen_gender text := lower(trim(meta ->> 'gender'));
  full_name text := coalesce(
    nullif(trim(meta ->> 'name'), ''),
    nullif(trim(meta ->> 'full_name'), ''),
    split_part(coalesce(new.email, ''), '@', 1)
  );
  given text := coalesce(nullif(trim(meta ->> 'first_name'), ''), nullif(trim(meta ->> 'given_name'), ''));
  family text := coalesce(nullif(trim(meta ->> 'last_name'), ''), nullif(trim(meta ->> 'family_name'), ''));
begin
  if wanted is null or wanted !~ '^[a-z0-9._]{3,24}$' then
    wanted := (public.free_usernames(split_part(coalesce(new.email, ''), '@', 1), 1))[1];
  end if;
  if chosen_gender not in ('male', 'female') then
    chosen_gender := null;
  end if;
  -- No separate names given: split the full name at its first space.
  if given is null and family is null then
    given := split_part(full_name, ' ', 1);
    family := trim(substr(full_name, char_length(given) + 1));
  end if;

  -- profiles_sync_name derives `name` from these two.
  insert into public.profiles (id, name, first_name, last_name, username, gender)
  values (
    new.id,
    left(full_name, 80),
    left(coalesce(given, ''), 40),
    left(coalesce(family, ''), 40),
    wanted,
    chosen_gender
  );
  insert into public.user_settings (user_id) values (new.id);
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
