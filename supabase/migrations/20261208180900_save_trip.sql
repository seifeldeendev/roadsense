-- RoadSense: save a recorded drive in one call, all or nothing.
-- The app sends the Trip entity as JSON (times in ms since epoch); the trip,
-- its GPS points and its alerts are written in one transaction, so a dropped
-- connection never leaves a trip without its points. seq is each point's and
-- alert's position in the drive, from 0.
--
-- SECURITY INVOKER: it runs as the signed-in caller, so the row-level security
-- on trips, trip_points and trip_alerts applies exactly as for direct writes.

create or replace function public.save_trip(trip jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_trip_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'sign in to save trips' using errcode = '42501';
  end if;

  insert into public.trips (
    user_id, started_at, ended_at, distance_m, duration_s,
    max_speed_kmh, avg_speed_kmh, over_limit_count
  )
  values (
    (select auth.uid()),
    to_timestamp((trip ->> 'startedAt')::double precision / 1000),
    to_timestamp((trip ->> 'endedAt')::double precision / 1000),
    (trip ->> 'distanceM')::double precision,
    round((trip ->> 'durationS')::numeric)::integer,
    (trip ->> 'maxSpeedKmh')::real,
    (trip ->> 'avgSpeedKmh')::real,
    round((trip ->> 'overLimitCount')::numeric)::integer
  )
  returning id into new_trip_id;

  insert into public.trip_points (trip_id, seq, recorded_at, lat, lng, speed_kmh, heading, limit_kmh)
  select
    new_trip_id,
    (point.ordinality - 1)::integer,
    to_timestamp((point.value ->> 'ts')::double precision / 1000),
    (point.value ->> 'lat')::double precision,
    (point.value ->> 'lng')::double precision,
    (point.value ->> 'speedKmh')::real,
    (point.value ->> 'heading')::real,
    coalesce(round((point.value ->> 'limitKmh')::numeric)::smallint, 0)
  from jsonb_array_elements(coalesce(trip -> 'points', '[]'::jsonb)) with ordinality as point (value, ordinality);

  insert into public.trip_alerts (trip_id, seq, fired_at, kind, ref_id, distance_m)
  select
    new_trip_id,
    (alert.ordinality - 1)::integer,
    to_timestamp((alert.value ->> 'ts')::double precision / 1000),
    alert.value ->> 'kind',
    alert.value ->> 'refId',
    (alert.value ->> 'distanceM')::real
  from jsonb_array_elements(coalesce(trip -> 'alerts', '[]'::jsonb)) with ordinality as alert (value, ordinality);

  return new_trip_id;
end;
$$;

comment on function public.save_trip(jsonb) is 'Saves a recorded drive (trip, points, alerts) atomically for the signed-in user.';

-- Signed-in drivers only.
revoke execute on function public.save_trip(jsonb) from public, anon;
grant execute on function public.save_trip(jsonb) to authenticated;
