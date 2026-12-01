-- Explicit private guest identities. Apply with the owner already provisioned,
-- then seed that owner's workspace_accounts row using the private service role.
-- All account creation is bounded before GoTrue inserts into auth.users.
create table public.workspace_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  kind text not null check (kind in ('owner', 'guest')),
  created_at timestamptz not null default now(),
  last_active_at timestamptz not null default now(),
  expires_at timestamptz,
  last_evaluated_at timestamptz,
  deletion_started_at timestamptz,
  check ((kind = 'owner' and expires_at is null) or (kind = 'guest' and expires_at is not null))
);
create index workspace_guest_expiry_idx on public.workspace_accounts(expires_at) where kind = 'guest';
alter table public.workspace_accounts enable row level security;
revoke all on public.workspace_accounts from public, anon, authenticated;
grant select on public.workspace_accounts to authenticated;
grant all on public.workspace_accounts to service_role;
create policy workspace_account_read on public.workspace_accounts for select to authenticated
  using (user_id = (select auth.uid()) and deletion_started_at is null and (kind = 'owner' or expires_at > now()));

create table job_hunter_private.guest_signup_reservations (
  user_id uuid primary key default gen_random_uuid(),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  state text not null default 'pending' check (state in ('pending','committed','released'))
);
create index guest_signup_reservations_created_idx on job_hunter_private.guest_signup_reservations(created_at);
revoke all on job_hunter_private.guest_signup_reservations from public, anon, authenticated, service_role;

create function public.reserve_guest_workspace(p_fingerprint text) returns jsonb
language plpgsql security definer set search_path = pg_catalog
as $$
declare reserved_id uuid;
begin
  if p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$' then raise exception 'Invalid signup fingerprint'; end if;
  perform pg_advisory_xact_lock(hashtextextended('job-hunter:guest-signup:v1', 0));
  -- Fingerprints are keyed hashes, never raw IP addresses. Retain at most 48h.
  delete from job_hunter_private.guest_signup_reservations where created_at < now() - interval '48 hours';
  if (select count(*) from job_hunter_private.guest_signup_reservations
      where fingerprint = p_fingerprint and created_at > now() - interval '1 hour') >= 8 then
    return jsonb_build_object('allowed', false, 'reason', 'rate');
  end if;
  if (select count(*) from job_hunter_private.guest_signup_reservations
      where created_at >= (date_trunc('day', now() at time zone 'UTC') at time zone 'UTC')) >= 30 then
    return jsonb_build_object('allowed', false, 'reason', 'rate');
  end if;
  -- Include expired accounts until their files/account have actually been purged:
  -- a failed cleanup cannot cause an unbounded accumulation of Auth users.
  if (select count(*) from public.workspace_accounts where kind = 'guest') +
     (select count(*) from job_hunter_private.guest_signup_reservations where state = 'pending' and expires_at > now()) >= 50 then
    return jsonb_build_object('allowed', false, 'reason', 'capacity');
  end if;
  insert into job_hunter_private.guest_signup_reservations(fingerprint) values(p_fingerprint) returning user_id into reserved_id;
  return jsonb_build_object('allowed', true, 'user_id', reserved_id);
end;
$$;

-- The Auth insertion and workspace row commit together. Even a server crash
-- after createUser leaves a registered, bounded account eligible for cleanup.
create function job_hunter_private.register_managed_workspace() returns trigger
language plpgsql security definer set search_path = pg_catalog
as $$
declare reserved_id uuid;
begin
  if new.raw_app_meta_data->>'workspace_kind' = 'owner' then
    -- app_metadata is writable only by trusted Auth administration, unlike
    -- user_metadata. App owner privilege still requires the configured id/email.
    insert into public.workspace_accounts(user_id, kind) values(new.id, 'owner');
    return new;
  end if;
  if new.raw_app_meta_data->>'workspace_kind' is distinct from 'guest' or
      new.email is distinct from ('guest-' || new.id::text || '@guest.job-hunter.invalid') then
    raise exception 'New accounts must be provisioned through a private workspace reservation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('job-hunter:guest-signup:v1', 0));
  update job_hunter_private.guest_signup_reservations set state = 'committed'
    where user_id = new.id and state = 'pending' and expires_at > now()
    returning user_id into reserved_id;
  if reserved_id is null then raise exception 'A valid guest workspace reservation is required'; end if;
  insert into public.workspace_accounts(user_id, kind, expires_at) values(new.id, 'guest', now() + interval '7 days');
  return new;
end;
$$;
create trigger register_managed_workspace after insert on auth.users
  for each row execute function job_hunter_private.register_managed_workspace();
revoke all on function job_hunter_private.register_managed_workspace() from public, anon, authenticated, service_role;

create function public.release_guest_workspace_reservation(p_user_id uuid) returns void
language sql security definer set search_path = pg_catalog
as $$
  update job_hunter_private.guest_signup_reservations set state = 'released'
    where user_id = p_user_id and state = 'pending';
$$;

create function public.touch_guest_workspace(p_user_id uuid) returns setof public.workspace_accounts
language plpgsql security definer set search_path = pg_catalog
as $$
begin
  -- Row locking makes an expiry/deletion claim race fail closed. Only actual
  -- visitor requests renew retention; catalogue/AI workers never call this.
  return query update public.workspace_accounts
    set last_active_at = case when last_active_at < now() - interval '15 minutes' then now() else last_active_at end,
        expires_at = case when last_active_at < now() - interval '15 minutes' then now() + interval '7 days' else expires_at end
    where user_id = p_user_id and kind = 'guest' and expires_at > now() and deletion_started_at is null
    returning *;
end;
$$;

create function public.claim_guest_workspace_deletion(p_user_id uuid, p_expired_only boolean default true) returns boolean
language plpgsql security definer set search_path = pg_catalog
as $$
declare claimed uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('workspace-cv:' || p_user_id::text, 0));
  update public.workspace_accounts set deletion_started_at = now(), expires_at = least(expires_at, now() - interval '1 second')
    where user_id = p_user_id and kind = 'guest' and (not p_expired_only or expires_at <= now())
      and (deletion_started_at is null or deletion_started_at < now() - interval '5 minutes')
    returning user_id into claimed;
  return claimed is not null;
end;
$$;

revoke all on function public.reserve_guest_workspace(text) from public, anon, authenticated;
revoke all on function public.release_guest_workspace_reservation(uuid) from public, anon, authenticated;
revoke all on function public.touch_guest_workspace(uuid) from public, anon, authenticated;
revoke all on function public.claim_guest_workspace_deletion(uuid,boolean) from public, anon, authenticated;
grant execute on function public.reserve_guest_workspace(text) to service_role;
grant execute on function public.release_guest_workspace_reservation(uuid) to service_role;
grant execute on function public.touch_guest_workspace(uuid) to service_role;
grant execute on function public.claim_guest_workspace_deletion(uuid,boolean) to service_role;

-- A Supabase JWT may outlive guest retention. Enforce expiry on direct database
-- and Storage reads as well as in Next.js; the helper exposes no other identity.
create function public.current_workspace_active() returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select exists(select 1 from public.workspace_accounts
    where user_id = (select auth.uid()) and deletion_started_at is null and (kind = 'owner' or expires_at > now()));
$$;
revoke all on function public.current_workspace_active() from public, anon;
grant execute on function public.current_workspace_active() to authenticated, service_role;

do $$
declare scoped_table text;
begin
  foreach scoped_table in array array['preferences','jobs','cvs','saved_jobs','applications','search_runs','pending_evaluations'] loop
    execute format('create policy active_workspace_only on public.%I as restrictive for all to authenticated using ((select public.current_workspace_active())) with check ((select public.current_workspace_active()))', scoped_table);
  end loop;
end;
$$;
create policy active_workspace_cv_storage on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'cv-documents' or (select public.current_workspace_active()));

-- All mutations already go through validated server routes. Public guests must
-- not bypass preference validation or write arbitrary JSON through direct REST.
drop policy owner_preferences on public.preferences;
drop policy owner_saved_jobs on public.saved_jobs;
revoke insert, update, delete on public.preferences, public.saved_jobs from authenticated;
create policy workspace_preferences_read on public.preferences for select to authenticated using ((select auth.uid()) = owner_id);
create policy workspace_saved_jobs_read on public.saved_jobs for select to authenticated using ((select auth.uid()) = owner_id);
