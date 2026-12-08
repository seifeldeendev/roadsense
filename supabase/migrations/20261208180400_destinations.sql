-- RoadSense: the destination catalog offered by the trip planner, and each
-- user's recent destinations (the app keeps the 5 most recent).

create table public.destinations (
  id         text primary key,
  name       text not null,
  area       text not null default '',
  lat        double precision not null check (lat between -90 and 90),
  lng        double precision not null check (lng between -180 and 180),
  sort_order integer not null default 0
);

comment on table public.destinations is 'Public catalog of planner destinations.';

alter table public.destinations enable row level security;

create policy "Anyone can read destinations"
  on public.destinations for select to anon, authenticated
  using (true);

-- Matches MOCK_DESTINATIONS in src/models/repositories/mock/routes.ts.
insert into public.destinations (id, name, area, lat, lng, sort_order) values
  ('dest-city-stars',     'City Stars',               'Nasr City',           30.0732, 31.3482,  1),
  ('dest-cfc',            'Cairo Festival City',      'New Cairo',           30.023,  31.4055,  2),
  ('dest-tahrir',         'Tahrir Square',            'Downtown',            30.0444, 31.2357,  3),
  ('dest-airport',        'Cairo Airport Terminal 3', 'Heliopolis',          30.1115, 31.4078,  4),
  ('dest-bue',            'BUE El Shorouk',           'El Shorouk City',     30.5877, 31.7129,  5),
  ('dest-mall-of-egypt',  'Mall of Egypt',            '6th of October City', 29.9727, 31.0166,  6),
  ('dest-zamalek',        'Cairo Tower',              'Zamalek',             30.0459, 31.2243,  7),
  ('dest-maadi',          'Road 9',                   'Maadi',               29.9602, 31.2569,  8),
  ('dest-giza',           'Giza Pyramids',            'Al Haram, Giza',      29.9792, 31.1342,  9),
  ('dest-cairo-uni',      'Cairo University',         'Giza',                30.0276, 31.2101, 10)
on conflict (id) do update
  set name = excluded.name, area = excluded.area, lat = excluded.lat, lng = excluded.lng,
      sort_order = excluded.sort_order;

-- Recents can be catalog entries or places found by search (geocoder ids), so
-- each row keeps its own copy of the place rather than a foreign key.
create table public.recent_destinations (
  user_id        uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  destination_id text not null,
  name           text not null,
  area           text not null default '',
  lat            double precision not null check (lat between -90 and 90),
  lng            double precision not null check (lng between -180 and 180),
  used_at        timestamptz not null default now(),
  primary key (user_id, destination_id)
);

comment on table public.recent_destinations is 'Each user''s most recently chosen destinations (newest 5 kept).';

create index recent_destinations_user_used_idx on public.recent_destinations (user_id, used_at desc);

alter table public.recent_destinations enable row level security;

create policy "Users manage their own recent destinations"
  on public.recent_destinations for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Keep only the newest 5 per user, as the app does (MAX_RECENT).
create or replace function public.trim_recent_destinations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.recent_destinations r
  where r.user_id = new.user_id
    and r.destination_id not in (
      select destination_id
      from public.recent_destinations
      where user_id = new.user_id
      order by used_at desc, destination_id
      limit 5
    );
  return null;
end;
$$;

create trigger recent_destinations_trim
  after insert or update of used_at on public.recent_destinations
  for each row execute function public.trim_recent_destinations();
