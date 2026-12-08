-- RoadSense: trigger functions are not part of the API.
-- handle_new_user, recount_hazard_votes and trim_recent_destinations are
-- SECURITY DEFINER trigger functions. Postgres grants EXECUTE to PUBLIC by
-- default, so the security advisor lists them as callable over
-- /rest/v1/rpc/. Triggers fire whatever the caller's EXECUTE grants are, so
-- revoking leaves the triggers working.
--
-- public.rls_auto_enable() is left alone: it is Supabase's built-in event
-- trigger function behind the "ensure_rls" event trigger, not ours.

revoke execute on function public.handle_new_user()          from public, anon, authenticated;
revoke execute on function public.recount_hazard_votes()     from public, anon, authenticated;
revoke execute on function public.trim_recent_destinations() from public, anon, authenticated;
