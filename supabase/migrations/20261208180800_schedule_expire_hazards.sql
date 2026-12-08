-- RoadSense: mark hazard reports past their time (or denied by 3 drivers) as
-- expired every 15 minutes. Reads already go through active_hazards, so this
-- keeps the stored status tidy rather than gating what the app shows.

create extension if not exists pg_cron;

-- cron.schedule with a job name replaces an existing job of that name, so
-- re-running this migration does not add a second job.
select cron.schedule(
  'expire-hazards',
  '*/15 * * * *',
  $$select public.expire_hazards()$$
);
