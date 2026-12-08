-- Username and gender are permanent: chosen once at sign-up, never changed.
--
-- A BEFORE UPDATE trigger on public.profiles refuses any update that changes
-- username or gender once they hold a value (a null may still be filled once).
-- It raises SQLSTATE 'RS001' with a readable message; the app maps that code
-- to a friendly error. Inserts (the sign-up trigger) are not affected.

create or replace function public.lock_profile_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.username is not null and new.username is distinct from old.username then
    raise exception 'Your username cannot be changed after sign-up'
      using errcode = 'RS001', hint = 'username is permanent';
  end if;
  if old.gender is not null and new.gender is distinct from old.gender then
    raise exception 'Your gender cannot be changed after sign-up'
      using errcode = 'RS001', hint = 'gender is permanent';
  end if;
  return new;
end;
$$;

comment on function public.lock_profile_identity() is
  'Trigger: blocks changing profiles.username or profiles.gender once set.';

-- A trigger function only: nobody calls it through the API.
revoke execute on function public.lock_profile_identity() from public, anon, authenticated;

drop trigger if exists profiles_lock_identity on public.profiles;
create trigger profiles_lock_identity
  before update of username, gender on public.profiles
  for each row
  execute function public.lock_profile_identity();
