-- Shared posting copies retain private ownership. No CV, model result, private
-- import, credential, saved status or application ever crosses a workspace.
create or replace function public.sync_guest_job_catalogue(
  p_user_id uuid, p_rows jsonb, p_slot text, p_source_checked_at timestamptz default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog
as $$
declare
  item jsonb; clean_data jsonb; prior public.jobs%rowtype; run public.search_runs%rowtype;
  new_id uuid; changed boolean; added_count integer := 0; changed_count integer := 0;
  found_count integer := 0; queued_count integer := 0; sync_time timestamptz := clock_timestamp();
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 300
    or p_slot is null or length(p_slot) > 200 then raise exception 'Invalid bounded catalogue synchronisation'; end if;
  -- The RPC is service-only and additionally refuses the primary owner's rows.
  perform pg_advisory_xact_lock(hashtextextended('job-hunter-catalogue:' || p_user_id::text, 0));
  if not exists(select 1 from public.workspace_accounts w where w.user_id = p_user_id
    and w.kind = 'guest' and w.expires_at > sync_time and w.deletion_started_at is null) then raise exception 'An active private visitor workspace is required'; end if;
  select * into run from public.search_runs r where r.owner_id = p_user_id and r.slot_key = p_slot;
  if found then return jsonb_build_object('run', to_jsonb(run), 'duplicate', true); end if;

  for item in select value from jsonb_array_elements(p_rows) loop
    if coalesce(item->>'canonical_key','') !~ '^shared:[a-f0-9]{64}$' or coalesce(item->>'content_hash','') !~ '^[a-f0-9]{64}$'
      or jsonb_typeof(item->'data') is distinct from 'object'
      or item->'data'->>'demo' is distinct from 'false'
      or coalesce(item->'data'->>'source', '') not in ('Lever','Ashby','Greenhouse','SmartRecruiters','Recruitee')
      then raise exception 'Only permitted public postings may be synchronised'; end if;
    -- Defence in depth: do not trust unknown payload keys even from the server.
    select jsonb_object_agg(entry.key, entry.value) into clean_data from jsonb_each(item->'data') entry
      where entry.key = any(array['title','company','companyInitials','color','sector','location','country','contract',
        'startDate','startDatePrecision','detailsEvidence','durationMonths','role','description','source','sourceUrl',
        'applicationUrl','sourceLinks','postedAt','discoveredAt','lastVerifiedAt','status','demo']);
    select * into prior from public.jobs j where j.owner_id = p_user_id and j.canonical_key = item->>'canonical_key' for update;
    if found then
      new_id := prior.id;
      changed := prior.content_hash is distinct from item->>'content_hash';
      clean_data := jsonb_set(clean_data, '{id}', to_jsonb(new_id::text));
      -- Preserve only this visitor's evaluation, never one in the master payload.
      if not changed and prior.data ? 'evaluation' then
        clean_data := clean_data || jsonb_build_object('evaluation', prior.data->'evaluation');
      end if;
      update public.jobs set data = clean_data, content_hash = item->>'content_hash',
        updated_at = case when changed then sync_time else prior.updated_at end
        where id = new_id and owner_id = p_user_id;
      if changed then changed_count := changed_count + 1; end if;
    else
      -- Generate here so even one snapshot reused for 50 visitors gets unique IDs.
      new_id := gen_random_uuid(); changed := true; added_count := added_count + 1;
      clean_data := jsonb_set(clean_data, '{id}', to_jsonb(new_id::text));
      insert into public.jobs(id, owner_id, canonical_key, content_hash, data, created_at, updated_at)
        values(new_id, p_user_id, item->>'canonical_key', item->>'content_hash', clean_data, sync_time, sync_time);
    end if;
    found_count := found_count + 1;
    if changed then
      if coalesce(clean_data->>'status','unknown') = 'expired' then
        -- Invalidate an old lease when the original publication expires.
        update public.pending_evaluations set status = 'failed', lease_expires_at = null,
          last_error = 'The original posting is expired. No evaluation was generated.', updated_at = sync_time
          where owner_id = p_user_id and job_id = new_id;
      else
        perform public.enqueue_job_evaluation(p_user_id, new_id);
        queued_count := queued_count + 1;
      end if;
    end if;
  end loop;
  insert into public.search_runs(owner_id, slot_key, source, status, found, added, started_at, completed_at, message)
    values(p_user_id, p_slot, 'Shared catalogue', 'completed', found_count, added_count, sync_time, clock_timestamp(),
      format('%s public postings synchronised; %s new, %s changed, %s private evaluations queued. Last master source check: %s. This sync does not refetch job providers.',
        found_count, added_count, changed_count, queued_count, coalesce(p_source_checked_at::text,'not yet available')))
    returning * into run;
  return jsonb_build_object('run', to_jsonb(run), 'duplicate', false);
end;
$$;
revoke all on function public.sync_guest_job_catalogue(uuid,jsonb,text,timestamptz) from public, anon, authenticated;
grant execute on function public.sync_guest_job_catalogue(uuid,jsonb,text,timestamptz) to service_role;

-- One bounded native batch globally at a time, with a crash-safe dispatch lease.
-- CVs and keys are never stored in this operator-only table.
create table if not exists job_hunter_private.evaluation_dispatch_lease (
  singleton boolean primary key default true check(singleton),
  workspace_id uuid references public.workspace_accounts(user_id) on delete set null,
  lease_token uuid,
  expires_at timestamptz
);
revoke all on job_hunter_private.evaluation_dispatch_lease from public, anon, authenticated, service_role;
insert into job_hunter_private.evaluation_dispatch_lease(singleton) values(true) on conflict do nothing;

create or replace function public.claim_next_evaluation_workspace()
returns table(workspace_id uuid, lease_token uuid)
language plpgsql security definer set search_path = pg_catalog
as $$
declare selected_id uuid; token uuid := gen_random_uuid();
begin
  perform pg_advisory_xact_lock(hashtextextended('job-hunter-native-workspace-dispatch', 0));
  if exists(select 1 from job_hunter_private.evaluation_dispatch_lease l where l.singleton and l.expires_at > now()) then return; end if;
  select w.user_id into selected_id from public.workspace_accounts w
    where (w.kind = 'owner' or (w.kind = 'guest' and w.expires_at > now() and w.deletion_started_at is null))
      and (w.kind = 'owner' or exists(select 1 from public.private_credentials k where k.owner_id = w.user_id and k.provider = 'google-gemini'))
      and coalesce((select cv.verified from public.cvs cv where cv.owner_id = w.user_id order by cv.created_at desc limit 1), false)
      and exists(select 1 from public.pending_evaluations q join public.jobs j on j.id = q.job_id and j.owner_id = q.owner_id
        where q.owner_id = w.user_id and q.attempts < 3 and q.next_attempt_at <= now()
          and (q.status = 'pending' or (q.status = 'running' and q.lease_expires_at <= now()))
          and coalesce(j.data->>'status','unknown') <> 'expired' and coalesce((j.data->>'demo')::boolean,false) = false)
      and not exists(select 1 from public.pending_evaluations q where q.owner_id = w.user_id and q.status = 'running' and q.lease_expires_at > now())
    order by w.last_evaluated_at asc nulls first, w.created_at, w.user_id
    for update of w skip locked limit 1;
  if selected_id is null then return; end if;
  update public.workspace_accounts w set last_evaluated_at = clock_timestamp() where w.user_id = selected_id;
  update job_hunter_private.evaluation_dispatch_lease l set workspace_id = selected_id,
    lease_token = token, expires_at = now() + interval '10 minutes' where l.singleton;
  return query select selected_id, token;
end;
$$;

create or replace function public.release_evaluation_workspace(p_workspace_id uuid, p_lease_token uuid)
returns void language sql security definer set search_path = pg_catalog
as $$
  update job_hunter_private.evaluation_dispatch_lease set workspace_id = null, lease_token = null, expires_at = null
    where singleton and workspace_id = p_workspace_id and lease_token = p_lease_token;
$$;
revoke all on function public.claim_next_evaluation_workspace() from public, anon, authenticated;
revoke all on function public.release_evaluation_workspace(uuid,uuid) from public, anon, authenticated;
grant execute on function public.claim_next_evaluation_workspace() to service_role;
grant execute on function public.release_evaluation_workspace(uuid,uuid) to service_role;

create or replace function job_hunter_private.dispatch_pending_evaluations()
returns bigint language plpgsql security definer set search_path = pg_catalog
as $$
declare minute_key text;
begin
  update public.pending_evaluations set status = 'failed', lease_expires_at = null,
    last_error = 'Automatic evaluation reached its retry limit. Review and retry explicitly.', updated_at = now()
    where status = 'running' and attempts >= 3 and lease_expires_at <= now();
  if exists(select 1 from job_hunter_private.evaluation_dispatch_lease l where l.singleton and l.expires_at > now()) then return null; end if;
  if not exists(select 1 from public.workspace_accounts w
    where (w.kind = 'owner' or (w.kind = 'guest' and w.expires_at > now() and w.deletion_started_at is null))
      and (w.kind = 'owner' or exists(select 1 from public.private_credentials k where k.owner_id = w.user_id and k.provider = 'google-gemini'))
      and coalesce((select cv.verified from public.cvs cv where cv.owner_id = w.user_id order by cv.created_at desc limit 1), false)
      and exists(select 1 from public.pending_evaluations q join public.jobs j on j.id = q.job_id and j.owner_id = q.owner_id
        where q.owner_id = w.user_id and q.attempts < 3 and q.next_attempt_at <= now()
          and (q.status = 'pending' or (q.status = 'running' and q.lease_expires_at <= now()))
          and coalesce(j.data->>'status','unknown') <> 'expired' and coalesce((j.data->>'demo')::boolean,false) = false)
      and not exists(select 1 from public.pending_evaluations q where q.owner_id = w.user_id and q.status = 'running' and q.lease_expires_at > now())
  ) then return null; end if;
  minute_key := 'evaluation:' || to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"');
  return job_hunter_private.enqueue_signed_native_request('/api/search/evaluate-native', minute_key);
end;
$$;
revoke all on function job_hunter_private.dispatch_pending_evaluations() from public, anon, authenticated, service_role;
grant execute on function job_hunter_private.dispatch_pending_evaluations() to postgres;
