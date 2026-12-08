-- RoadSense: recorded drives. A trip has its summary row, the GPS points it
-- was driven through, and the alerts that fired during it. Users see and
-- manage only their own trips.

create table public.trips (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  started_at       timestamptz not null,
  ended_at         timestamptz not null,
  distance_m       double precision not null default 0 check (distance_m >= 0),
  duration_s       integer not null default 0 check (duration_s >= 0),
  max_speed_kmh    real not null default 0 check (max_speed_kmh >= 0),
  avg_speed_kmh    real not null default 0 check (avg_speed_kmh >= 0),
  over_limit_count integer not null default 0 check (over_limit_count >= 0),
  created_at       timestamptz not null default now(),
  check (ended_at >= started_at)
);

comment on table public.trips is 'One recorded drive: summary figures for the trip list and stats.';

create index trips_user_started_idx on public.trips (user_id, started_at desc);

create table public.trip_points (
  trip_id     uuid not null references public.trips (id) on delete cascade,
  seq         integer not null check (seq >= 0),
  recorded_at timestamptz not null,
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  speed_kmh   real not null check (speed_kmh >= 0),
  heading     real not null,
  limit_kmh   smallint not null default 0 check (limit_kmh >= 0),
  primary key (trip_id, seq)
);

comment on table public.trip_points is 'GPS points of a trip, in driving order (seq).';

create table public.trip_alerts (
  trip_id    uuid not null references public.trips (id) on delete cascade,
  seq        integer not null check (seq >= 0),
  fired_at   timestamptz not null,
  kind       text not null check (kind in ('camera', 'hazard')),
  -- radar_cameras.id or hazards.id; not a foreign key, because the trip
  -- outlives the hazard and the radar export can change.
  ref_id     text not null,
  distance_m real not null check (distance_m >= 0),
  primary key (trip_id, seq)
);

comment on table public.trip_alerts is 'Alerts that fired during a trip, in order.';

alter table public.trips enable row level security;
alter table public.trip_points enable row level security;
alter table public.trip_alerts enable row level security;

create policy "Users manage their own trips"
  on public.trips for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Points and alerts belong to whoever owns the trip.
create or replace function public.owns_trip(trip uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1 from public.trips t where t.id = trip and t.user_id = (select auth.uid())
  );
$$;

create policy "Users manage points of their own trips"
  on public.trip_points for all to authenticated
  using (public.owns_trip(trip_id))
  with check (public.owns_trip(trip_id));

create policy "Users manage alerts of their own trips"
  on public.trip_alerts for all to authenticated
  using (public.owns_trip(trip_id))
  with check (public.owns_trip(trip_id));
