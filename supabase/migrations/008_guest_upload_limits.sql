-- Guest CV limits are claimed atomically before parsing or private storage writes.
create table public.workspace_cv_claims (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('upload', 'review')),
  state text not null default 'holding' check (state in ('holding', 'released', 'completed')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '5 minutes'
);
create index workspace_cv_claims_owner_idx on public.workspace_cv_claims(owner_id, created_at);
alter table public.workspace_cv_claims enable row level security;
revoke all on public.workspace_cv_claims from public, anon, authenticated;
grant select, insert, update, delete on public.workspace_cv_claims to service_role;

create function public.reserve_workspace_cv_operation(p_user_id uuid, p_kind text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  account public.workspace_accounts%rowtype;
  claim_id uuid;
  originals integer;
  versions integer;
  pending_uploads integer;
  pending_versions integer;
begin
  if p_kind not in ('upload', 'review') then raise exception 'invalid_cv_operation'; end if;
  perform pg_advisory_xact_lock(hashtextextended('workspace-cv:' || p_user_id::text, 0));
  select * into account from public.workspace_accounts where user_id = p_user_id;
  if not found or account.deletion_started_at is not null or (account.kind = 'guest' and account.expires_at <= now()) then
    raise exception 'workspace_inactive';
  end if;
  if account.kind = 'guest' then
    delete from public.workspace_cv_claims where owner_id = p_user_id and created_at < now() - interval '1 day';
    if (select count(*) from public.workspace_cv_claims where owner_id = p_user_id and created_at > now() - interval '5 minutes') >= 15
      or (select count(*) from public.workspace_cv_claims where owner_id = p_user_id) >= 50 then
      raise exception 'cv_rate_limit';
    end if;
    select count(distinct storage_path), count(*) into originals, versions from public.cvs where owner_id = p_user_id;
    select count(*) filter (where c.kind = 'upload'), count(*) into pending_uploads, pending_versions
      from public.workspace_cv_claims c where c.owner_id = p_user_id and c.state = 'holding' and c.expires_at > now()
      and not exists (select 1 from public.cvs v where v.id = c.id and v.owner_id = p_user_id);
    if p_kind = 'upload' and originals + pending_uploads >= 2 then raise exception 'cv_original_limit'; end if;
    if versions + pending_versions >= 20 then raise exception 'cv_version_limit'; end if;
  end if;
  insert into public.workspace_cv_claims(owner_id, kind) values (p_user_id, p_kind) returning id into claim_id;
  return claim_id;
end;
$$;
revoke all on function public.reserve_workspace_cv_operation(uuid, text) from public, anon, authenticated;
grant execute on function public.reserve_workspace_cv_operation(uuid, text) to service_role;

-- Deletion cannot pass a parser/upload already admitted by the same lock.
create or replace function public.claim_guest_workspace_deletion(p_user_id uuid, p_expired_only boolean default true) returns boolean
language plpgsql security definer set search_path = pg_catalog
as $$
declare claimed uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('workspace-cv:' || p_user_id::text, 0));
  if exists (select 1 from public.workspace_cv_claims c where c.owner_id = p_user_id
    and c.state = 'holding' and c.expires_at > now()
    and not exists (select 1 from public.cvs v where v.id = c.id and v.owner_id = p_user_id)) then
    return false;
  end if;
  update public.workspace_accounts set deletion_started_at = now(), expires_at = least(expires_at, now() - interval '1 second')
    where user_id = p_user_id and kind = 'guest' and (not p_expired_only or expires_at <= now())
      and (deletion_started_at is null or deletion_started_at < now() - interval '5 minutes')
    returning user_id into claimed;
  return claimed is not null;
end;
$$;
revoke all on function public.claim_guest_workspace_deletion(uuid,boolean) from public, anon, authenticated;
grant execute on function public.claim_guest_workspace_deletion(uuid,boolean) to service_role;

-- Keep visitor draft storage bounded even under simultaneous requests.
create function public.enforce_guest_application_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.workspace_accounts where user_id = new.owner_id and kind = 'guest') then
    perform pg_advisory_xact_lock(hashtextextended('workspace-drafts:' || new.owner_id::text, 0));
    if (select count(*) from public.applications where owner_id = new.owner_id) >= 30 then
      raise exception 'guest_application_limit';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_guest_application_limit() from public, anon, authenticated;
create trigger guest_application_limit before insert on public.applications
for each row execute function public.enforce_guest_application_limit();
