-- RoadSense: the Egypt road database (speed cameras, police posts, speed
-- bumps, speed-bump zones). Read by everyone, written only by the seed
-- migration / service role. Rows come from assets/data/radars_eg.json through
-- the app's own parser (scripts/build-radar-seed.mjs).

create table public.radar_cameras (
  id              text primary key check (id like 'eg-%'),
  lat             double precision not null check (lat between -90 and 90),
  lng             double precision not null check (lng between -180 and 180),
  heading         smallint check (heading is null or heading between 0 and 359),
  -- 0 = no known limit (the app compares against nothing).
  speed_limit_kmh smallint not null default 0 check (speed_limit_kmh between 0 and 200),
  road_name       text not null default '',
  type            text not null
    check (type in ('fixed', 'average', 'red_light', 'police', 'speed_bump', 'bump_zone')),
  -- Position in the source feed: "the road database's order" that the
  -- CameraRepository contract returns rows in.
  feed_order      integer not null unique,
  updated_at      timestamptz not null default now()
);

comment on table public.radar_cameras is 'Fixed road points from the Egypt road database export.';

-- Map-bounds queries: lat range scan, then lng filter.
create index radar_cameras_lat_lng_idx on public.radar_cameras (lat, lng);

create trigger radar_cameras_touch_updated_at
  before update on public.radar_cameras
  for each row execute function public.touch_updated_at();

alter table public.radar_cameras enable row level security;

-- Public read; no insert/update/delete policy, so app clients cannot write.
create policy "Anyone can read radar cameras"
  on public.radar_cameras for select to anon, authenticated
  using (true);

-- PostGIS, where the database offers it (it does on Supabase): a geography
-- column kept in step with lat/lng, and a GiST index for radius and box queries.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'postgis') then
    create schema if not exists extensions;
    create extension if not exists postgis with schema extensions;
    execute $sql$
      alter table public.radar_cameras
        add column location extensions.geography(point, 4326)
        generated always as (
          extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography
        ) stored
    $sql$;
    execute 'create index radar_cameras_location_gist on public.radar_cameras using gist (location)';
  else
    raise notice 'PostGIS not available: radar_cameras uses the (lat, lng) index only';
  end if;
end;
$$;

-- CameraRepository.getInBounds: points inside the box (edges included), in feed order.
create or replace function public.radar_cameras_in_bounds(
  min_lat double precision,
  max_lat double precision,
  min_lng double precision,
  max_lng double precision
)
returns setof public.radar_cameras
language sql
stable
security invoker
set search_path = ''
as $$
  select *
  from public.radar_cameras
  where lat between min_lat and max_lat
    and lng between min_lng and max_lng
  order by feed_order;
$$;
