-- Hosted GoTrue writes custom app_metadata after the initial user INSERT.
-- Validate the final identity at transaction commit, retaining atomic signup.
create or replace function job_hunter_private.register_managed_workspace() returns trigger
language plpgsql security definer set search_path = pg_catalog
as $$
declare reservation_id uuid; committed_id uuid; marker text; identity auth.users%rowtype;
begin
  -- GoTrue applies custom admin app_metadata after INSERT, in the same Auth
  -- transaction. A deferred trigger must re-read the final row; NEW contains
  -- the earlier INSERT snapshot even when the constraint fires at COMMIT.
  select * into identity from auth.users where id = new.id;
  if not found then return new; end if;
  if identity.raw_app_meta_data->>'workspace_kind' = 'owner' then
    insert into public.workspace_accounts(user_id, kind) values(identity.id, 'owner');
    return new;
  end if;
  marker := identity.raw_app_meta_data->>'guest_reservation_id';
  -- Existing reserved-ID admin clients remain compatible. New clients send an
  -- explicit server marker and use the UUID returned by Auth for all ownership.
  if marker is null then reservation_id := identity.id;
  elsif marker ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then reservation_id := marker::uuid;
  else raise exception 'A valid guest workspace reservation marker is required';
  end if;
  if identity.raw_app_meta_data->>'workspace_kind' is distinct from 'guest'
    or identity.email is distinct from ('guest-' || reservation_id::text || '@guest.job-hunter.invalid') then
    raise exception 'New accounts require a managed guest workspace reservation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('job-hunter:guest-signup:v1', 0));
  update job_hunter_private.guest_signup_reservations set state = 'committed'
    where user_id = reservation_id and state = 'pending' and expires_at > now()
    returning user_id into committed_id;
  if committed_id is null then raise exception 'A valid guest workspace reservation is required'; end if;
  insert into public.workspace_accounts(user_id, kind, expires_at) values(identity.id, 'guest', now() + interval '7 days');
  return new;
end;
$$;
revoke all on function job_hunter_private.register_managed_workspace() from public, anon, authenticated, service_role;

-- Registration remains part of Auth's transaction: failure rolls back the user,
-- identity, metadata updates and reservation claim together.
drop trigger register_managed_workspace on auth.users;
create constraint trigger register_managed_workspace
  after insert on auth.users deferrable initially deferred
  for each row execute function job_hunter_private.register_managed_workspace();
