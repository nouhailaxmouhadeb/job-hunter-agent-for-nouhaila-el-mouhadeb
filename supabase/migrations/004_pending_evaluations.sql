-- Durable automatic evaluation queue. It contains identifiers and bounded error
-- messages only, never uploaded CV text, model prompts, credentials, or emails.
create table if not exists public.pending_evaluations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid not null,
  status text not null default 'pending' check (status in ('pending','running','blocked','completed','failed')),
  attempts integer not null default 0 check (attempts between 0 and 3),
  next_attempt_at timestamptz not null default now(),
  lease_expires_at timestamptz,
  last_error text check (length(last_error) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, job_id),
  foreign key (job_id, owner_id) references public.jobs(id, owner_id) on delete cascade
);
create index if not exists pending_evaluations_claim_idx on public.pending_evaluations(owner_id, status, next_attempt_at);
alter table public.pending_evaluations enable row level security;
revoke all on public.pending_evaluations from anon, authenticated;
grant select on public.pending_evaluations to authenticated;
grant all on public.pending_evaluations to service_role;
drop policy if exists "owner_evaluation_queue_read" on public.pending_evaluations;
create policy "owner_evaluation_queue_read" on public.pending_evaluations for select to authenticated
  using ((select auth.uid()) = owner_id);

create or replace function public.enqueue_job_evaluation(p_owner_id uuid, p_job_id uuid)
returns uuid
language plpgsql security definer set search_path = pg_catalog
as $$
declare queue_id uuid;
begin
  if not exists(select 1 from public.jobs j where j.id = p_job_id and j.owner_id = p_owner_id
      and coalesce((j.data->>'demo')::boolean, false) = false and coalesce(j.data->>'status', 'unknown') <> 'expired') then
    raise exception 'A current real job in this workspace is required';
  end if;
  insert into public.pending_evaluations(owner_id, job_id) values(p_owner_id, p_job_id)
  on conflict(owner_id, job_id) do update set status = 'pending', attempts = 0,
    next_attempt_at = now(), lease_expires_at = null, last_error = null, updated_at = now()
  returning id into queue_id;
  return queue_id;
end;
$$;

-- Call this only after a changed preference set or successfully verified new CV.
-- Invalidating updated_at also prevents a prior in-flight evaluation from saving.
create or replace function public.enqueue_owner_job_evaluations(p_owner_id uuid)
returns integer
language plpgsql security definer set search_path = pg_catalog
as $$
declare queued_count integer;
begin
  update public.jobs j set data = j.data - 'evaluation', updated_at = now()
    where j.owner_id = p_owner_id and coalesce((j.data->>'demo')::boolean, false) = false
      and coalesce(j.data->>'status', 'unknown') <> 'expired';
  insert into public.pending_evaluations(owner_id, job_id)
    select p_owner_id, j.id from public.jobs j where j.owner_id = p_owner_id
      and coalesce((j.data->>'demo')::boolean, false) = false
      and coalesce(j.data->>'status', 'unknown') <> 'expired'
  on conflict(owner_id, job_id) do update set status = 'pending', attempts = 0,
    next_attempt_at = now(), lease_expires_at = null, last_error = null, updated_at = now();
  get diagnostics queued_count = row_count;
  return queued_count;
end;
$$;

create or replace function public.claim_pending_evaluations(p_owner_id uuid, p_limit integer default 5)
returns setof public.pending_evaluations
language plpgsql security definer set search_path = pg_catalog
as $$
begin
  -- Serialize batch claims per owner; a second worker cannot multiply concurrency.
  perform pg_advisory_xact_lock(hashtextextended('job-hunter-evaluation:' || p_owner_id::text, 0));
  -- A crashed last attempt must become visibly failed, never run forever.
  update public.pending_evaluations set status = 'failed', lease_expires_at = null,
    last_error = 'Automatic evaluation reached its retry limit. Review and retry explicitly.', updated_at = now()
    where owner_id = p_owner_id and attempts >= 3 and (
      status = 'pending' or (status = 'running' and lease_expires_at <= now())
    );
  if exists(select 1 from public.pending_evaluations q where q.owner_id = p_owner_id
      and q.status = 'running' and q.lease_expires_at > now()) then return; end if;
  return query
    with candidates as (
      select q.id from public.pending_evaluations q
        where q.owner_id = p_owner_id and q.attempts < 3 and q.next_attempt_at <= now()
          and (q.status = 'pending' or (q.status = 'running' and q.lease_expires_at <= now()))
        order by q.next_attempt_at, q.created_at
        for update skip locked
        limit greatest(0, least(coalesce(p_limit,5),5))
    )
    update public.pending_evaluations q set status = 'running', attempts = q.attempts + 1,
      lease_expires_at = now() + interval '10 minutes', last_error = null, updated_at = now()
      from candidates c where q.id = c.id returning q.*;
end;
$$;

revoke all on function public.enqueue_job_evaluation(uuid,uuid) from public, anon, authenticated;
revoke all on function public.enqueue_owner_job_evaluations(uuid) from public, anon, authenticated;
revoke all on function public.claim_pending_evaluations(uuid,integer) from public, anon, authenticated;
grant execute on function public.enqueue_job_evaluation(uuid,uuid) to service_role;
grant execute on function public.enqueue_owner_job_evaluations(uuid) to service_role;
grant execute on function public.claim_pending_evaluations(uuid,integer) to service_role;

create or replace function job_hunter_private.dispatch_pending_evaluations()
returns bigint
language plpgsql security definer set search_path = pg_catalog
as $$
declare minute_key text;
begin
  -- Sweep expired exhausted leases even when no other work remains to trigger a worker.
  update public.pending_evaluations set status = 'failed', lease_expires_at = null,
    last_error = 'Automatic evaluation reached its retry limit. Review and retry explicitly.', updated_at = now()
    where status = 'running' and attempts >= 3 and lease_expires_at <= now();
  if not exists(
    select 1 from public.pending_evaluations q where q.attempts < 3 and q.next_attempt_at <= now()
      and (q.status = 'pending' or (q.status = 'running' and q.lease_expires_at <= now()))
      and coalesce((select cv.verified from public.cvs cv where cv.owner_id = q.owner_id order by cv.created_at desc limit 1), false)
      and not exists(select 1 from public.pending_evaluations running where running.owner_id = q.owner_id
        and running.status = 'running' and running.lease_expires_at > now())
  ) then return null; end if;
  minute_key := 'evaluation:' || to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"');
  return job_hunter_private.enqueue_signed_native_request('/api/search/evaluate-native', minute_key);
end;
$$;

-- Replace the operator-only installer from 003 so one setup call installs both jobs
-- using the same encrypted Vault credential and fixed canonical application origin.
create or replace function job_hunter_private.install_native_cron(p_app_url text, p_secret text)
returns jsonb
language plpgsql security definer set search_path = pg_catalog
as $$
declare stored_secret_id uuid; search_job_id bigint; evaluation_job_id bigint;
begin
  if p_app_url !~ '^https://[a-z0-9][a-z0-9.-]*[.]vercel[.]app$' then
    raise exception 'Set APP_URL to the exact canonical HTTPS Vercel application origin';
  end if;
  if p_secret is null or octet_length(p_secret) < 32 or octet_length(p_secret) > 512 or p_secret ~ E'[\r\n]' then
    raise exception 'Use a native scheduler secret with at least 32 bytes';
  end if;
  select id into stored_secret_id from vault.secrets where name = 'job_hunter_native_cron';
  if stored_secret_id is null then
    select vault.create_secret(p_secret, 'job_hunter_native_cron', 'HMAC-only native search/evaluation scheduler credential') into stored_secret_id;
  else perform vault.update_secret(stored_secret_id, p_secret); end if;
  insert into job_hunter_private.cron_configuration(singleton, target_origin, secret_id)
    values(true, p_app_url, stored_secret_id)
    on conflict(singleton) do update set target_origin = excluded.target_origin,
      secret_id = excluded.secret_id, configured_at = now();
  select cron.schedule('job-hunter-paris-search', '0 * * * *',
    'select job_hunter_private.dispatch_scheduled_search();') into search_job_id;
  select cron.schedule('job-hunter-pending-evaluations', '* * * * *',
    'select job_hunter_private.dispatch_pending_evaluations();') into evaluation_job_id;
  perform cron.alter_job(search_job_id, active := true);
  perform cron.alter_job(evaluation_job_id, active := true);
  return jsonb_build_object('jobId', search_job_id, 'evaluationJobId', evaluation_job_id,
    'tick', '0 * * * *', 'evaluationTick', '* * * * *', 'timezone', 'Europe/Paris',
    'collectionHours', jsonb_build_array(8,12,16,20), 'active', true);
end;
$$;
revoke all on function job_hunter_private.dispatch_pending_evaluations() from public, anon, authenticated, service_role;
revoke all on function job_hunter_private.install_native_cron(text,text) from public, anon, authenticated, service_role;
grant execute on function job_hunter_private.dispatch_pending_evaluations() to postgres;
grant execute on function job_hunter_private.install_native_cron(text,text) to postgres;
