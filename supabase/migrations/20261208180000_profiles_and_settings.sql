-- RoadSense: profiles and per-user settings.
-- One profile and one settings row are created for every sign-up (email,
-- Google or Apple) by a trigger on auth.users. Users read and edit only their own.

-- Shared helper: keeps updated_at current on every row change.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles (email lives in auth.users; the app reads it from the session)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null default '' check (char_length(name) <= 80),
  phone       text check (phone is null or phone ~ '^\+?[0-9 ()-]{6,20}$'),
  -- Object path inside the private "avatars" bucket: '<user id>/<file>'.
  avatar_path text check (avatar_path is null or avatar_path like id::text || '/%'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.profiles is 'One row per signed-up user: display name, phone and avatar path.';

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

alter table public.profiles enable row level security;

create policy "Users read their own profile"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

create policy "Users update their own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- user_settings: one typed column per field of the app's Settings type.
-- Defaults match DEFAULT_SETTINGS in src/models/utils/constants.ts.
-- ---------------------------------------------------------------------------
create table public.user_settings (
  user_id             uuid primary key references public.profiles (id) on delete cascade,
  alert_distance_m    integer not null default 300 check (alert_distance_m in (200, 300, 500, 800)),
  enabled_types       text[]  not null
    default array['camera', 'police', 'bump', 'accident', 'pothole', 'checkpoint', 'flooding']
    check (
      cardinality(enabled_types) >= 1
      and enabled_types <@ array['camera', 'police', 'bump', 'accident', 'pothole', 'checkpoint', 'flooding']
    ),
  voice_enabled       boolean not null default true,
  sound_enabled       boolean not null default true,
  units               text    not null default 'kmh' check (units = 'kmh'),
  amber_threshold_pct integer not null default 90 check (amber_threshold_pct in (85, 90, 95)),
  sound_mode          text    not null default 'all' check (sound_mode in ('all', 'cameras', 'vibrate', 'muted')),
  map_type            text    not null default 'standard' check (map_type in ('standard', 'satellite')),
  show_traffic        boolean not null default false,
  north_up            boolean not null default false,
  show_road_name      boolean not null default true,
  -- Personal over-speed warning; null = off.
  speed_alarm_kmh     integer check (speed_alarm_kmh is null or speed_alarm_kmh between 20 and 250),
  location_source     text    not null default 'gps' check (location_source in ('gps', 'demo')),
  hidden_on_map       text[]  not null default '{}'
    check (hidden_on_map <@ array['camera', 'police', 'bump', 'accident', 'pothole', 'checkpoint', 'flooding']),
  show_limit_sign     boolean not null default true,
  show_speedometer    boolean not null default true,
  show_alerts_ahead   boolean not null default true,
  updated_at          timestamptz not null default now()
);

comment on table public.user_settings is 'Per-user app settings; mirrors the Settings entity.';

create trigger user_settings_touch_updated_at
  before update on public.user_settings
  for each row execute function public.touch_updated_at();

alter table public.user_settings enable row level security;

create policy "Users read their own settings"
  on public.user_settings for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Users create their own settings"
  on public.user_settings for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users update their own settings"
  on public.user_settings for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- New sign-up -> profile + default settings. The name comes from sign-up
-- metadata ({ name } from email sign-up, full_name/name from Google or Apple),
-- falling back to the part of the email before the "@".
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name)
  values (
    new.id,
    left(coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      split_part(coalesce(new.email, ''), '@', 1)
    ), 80)
  );
  insert into public.user_settings (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
