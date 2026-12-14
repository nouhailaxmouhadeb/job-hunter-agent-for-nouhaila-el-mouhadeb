-- Hosted GoTrue assigns the Auth UUID. Bind its insert to the independent
-- server-created reservation through app_metadata, never user_metadata.
create or replace function job_hunter_private.register_managed_workspace() returns trigger
language plpgsql security definer set search_path = pg_catalog
as $$
declare reservation_id uuid; committed_id uuid; marker text;
begin
  if new.raw_app_meta_data->>'workspace_kind' = 'owner' then
    insert into public.workspace_accounts(user_id, kind) values(new.id, 'owner');
    return new;
  end if;
  marker := new.raw_app_meta_data->>'guest_reservation_id';
  -- Existing reserved-ID admin clients remain compatible. New clients send an
  -- explicit server marker and use the UUID returned by Auth for all ownership.
  if marker is null then reservation_id := new.id;
  elsif marker ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then reservation_id := marker::uuid;
  else raise exception 'A valid guest workspace reservation marker is required';
  end if;
  if new.raw_app_meta_data->>'workspace_kind' is distinct from 'guest'
    or new.email is distinct from ('guest-' || reservation_id::text || '@guest.job-hunter.invalid') then
    raise exception 'New accounts require a managed guest workspace reservation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('job-hunter:guest-signup:v1', 0));
  update job_hunter_private.guest_signup_reservations set state = 'committed'
    where user_id = reservation_id and state = 'pending' and expires_at > now()
    returning user_id into committed_id;
  if committed_id is null then raise exception 'A valid guest workspace reservation is required'; end if;
  insert into public.workspace_accounts(user_id, kind, expires_at) values(new.id, 'guest', now() + interval '7 days');
  return new;
end;
$$;
revoke all on function job_hunter_private.register_managed_workspace() from public, anon, authenticated, service_role;
