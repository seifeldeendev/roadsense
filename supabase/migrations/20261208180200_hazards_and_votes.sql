-- RoadSense: community hazard reports and "still there?" votes.
--
-- Rules carried over from the app (src/models/utils/constants.ts and
-- src/models/logic/hazards):
--   * a report lives for a time that depends on its type (HAZARD_TTL_MS);
--   * it counts as expired once 3 drivers vote that it is gone, or its time is up.
-- The database owns these rules: it stamps expires_at on insert, and it
-- recomputes confirmations, denials and status from hazard_votes on every
-- vote insert, update and delete. Clients never write the counts.

-- How long a report of each type stays up.
create or replace function public.hazard_ttl(hazard_type text)
returns interval
language sql
immutable
set search_path = ''
as $$
  select case hazard_type
    when 'accident'   then interval '2 hours'
    when 'checkpoint' then interval '4 hours'
    when 'flooding'   then interval '24 hours'
    when 'pothole'    then interval '7 days'
  end;
$$;

-- A report this many drivers say is gone counts as expired.
create or replace function public.hazard_denial_limit()
returns integer
language sql
immutable
set search_path = ''
as $$ select 3 $$;

-- ---------------------------------------------------------------------------
-- hazards
-- ---------------------------------------------------------------------------
create table public.hazards (
  id            uuid primary key default gen_random_uuid(),
  type          text not null check (type in ('accident', 'pothole', 'checkpoint', 'flooding')),
  lat           double precision not null check (lat between -90 and 90),
  lng           double precision not null check (lng between -180 and 180),
  heading       smallint check (heading is null or heading between 0 and 359),
  reported_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  confirmations integer not null default 0 check (confirmations >= 0),
  denials       integer not null default 0 check (denials >= 0),
  status        text not null default 'active' check (status in ('active', 'expired'))
);

comment on table public.hazards is 'Community-reported road hazards; counts and status are maintained by triggers.';

create index hazards_active_idx on public.hazards (status, expires_at);
create index hazards_lat_lng_idx on public.hazards (lat, lng);
create index hazards_reported_by_idx on public.hazards (reported_by);

-- A new report always starts fresh: the reporter is the caller, the clock is
-- the database's, the expiry comes from the type, and the counts start at 0.
create or replace function public.hazards_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.reported_by   := coalesce(auth.uid(), new.reported_by);
  new.created_at    := now();
  new.expires_at    := now() + public.hazard_ttl(new.type);
  new.confirmations := 0;
  new.denials       := 0;
  new.status        := 'active';
  return new;
end;
$$;

create trigger hazards_before_insert
  before insert on public.hazards
  for each row execute function public.hazards_before_insert();

alter table public.hazards enable row level security;

create policy "Signed-in users read hazards"
  on public.hazards for select to authenticated
  using (true);

create policy "Signed-in users report hazards as themselves"
  on public.hazards for insert to authenticated
  with check (reported_by = (select auth.uid()));

-- No update or delete policy: counts and status change only through votes.

-- What the app shows: reports that are still active and in time.
create view public.active_hazards
with (security_invoker = true)
as
  select *
  from public.hazards
  where status = 'active'
    and expires_at > now()
    and denials < public.hazard_denial_limit();

-- Marks reports whose time is up as expired. Safe to run on a schedule
-- (for example pg_cron every 15 minutes); reads go through active_hazards,
-- so a report past its time is hidden even before this runs.
create or replace function public.expire_hazards()
returns integer
language sql
security definer
set search_path = ''
as $$
  with expired as (
    update public.hazards
    set status = 'expired'
    where status = 'active'
      and (expires_at <= now() or denials >= public.hazard_denial_limit())
    returning 1
  )
  select count(*)::integer from expired;
$$;

revoke execute on function public.expire_hazards() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- hazard_votes: one vote per user per hazard; a user may change it.
-- ---------------------------------------------------------------------------
create table public.hazard_votes (
  hazard_id   uuid not null references public.hazards (id) on delete cascade,
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  still_there boolean not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (hazard_id, user_id)
);

comment on table public.hazard_votes is 'One "still there?" vote per user per hazard.';

create index hazard_votes_user_id_idx on public.hazard_votes (user_id);

create trigger hazard_votes_touch_updated_at
  before update on public.hazard_votes
  for each row execute function public.touch_updated_at();

alter table public.hazard_votes enable row level security;

create policy "Users read their own votes"
  on public.hazard_votes for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Users cast their own vote"
  on public.hazard_votes for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users change their own vote"
  on public.hazard_votes for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users withdraw their own vote"
  on public.hazard_votes for delete to authenticated
  using (user_id = (select auth.uid()));

-- A vote can change its answer, never the hazard or voter it belongs to.
revoke update on public.hazard_votes from anon, authenticated;
grant update (still_there) on public.hazard_votes to authenticated;

-- Recomputes a hazard's counts and status from all of its votes. Counting
-- (rather than adding or subtracting) keeps the totals right for inserts,
-- changed votes, withdrawn votes and repeated runs alike.
create or replace function public.recount_hazard_votes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid := coalesce(new.hazard_id, old.hazard_id);
begin
  update public.hazards h
  set confirmations = v.yes,
      denials       = v.no,
      status = case
        when v.no >= public.hazard_denial_limit() or h.expires_at <= now() then 'expired'
        else 'active'
      end
  from (
    select
      count(*) filter (where still_there)::integer     as yes,
      count(*) filter (where not still_there)::integer as no
    from public.hazard_votes
    where hazard_id = target
  ) v
  where h.id = target;
  return null;
end;
$$;

create trigger hazard_votes_recount
  after insert or update or delete on public.hazard_votes
  for each row execute function public.recount_hazard_votes();
