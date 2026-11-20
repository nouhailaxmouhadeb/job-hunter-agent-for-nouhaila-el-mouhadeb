-- Job Hunter Agent for Nouhaila El Mouhadeb.
-- Run once through Supabase migrations or the SQL editor. Never expose service_role.
create extension if not exists pgcrypto;

create table public.preferences (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  canonical_key text not null,
  content_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, canonical_key),
  unique (id, owner_id)
);
create index jobs_owner_created_idx on public.jobs(owner_id, created_at desc);

create table public.cvs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  file_name text not null,
  storage_path text not null,
  text text not null check (length(text) between 30 and 120000),
  facts jsonb not null default '{"education":[],"experience":[],"skills":[],"languages":[]}',
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, owner_id)
);
create index cvs_owner_created_idx on public.cvs(owner_id, created_at desc);

create table public.saved_jobs (
  owner_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid not null,
  status text not null default 'saved' check (status in ('saved','preparing','applied','interviewing','rejected','offer')),
  updated_at timestamptz not null default now(),
  primary key (owner_id, job_id),
  foreign key (job_id, owner_id) references public.jobs(id, owner_id) on delete cascade
);

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid not null,
  data jsonb not null,
  status text not null default 'draft' check (status in ('draft','approved','sending','sent','uncertain','failed')),
  approval_hash text,
  approved_at timestamptz,
  sent_at timestamptz,
  gmail_message_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id),
  foreign key (job_id, owner_id) references public.jobs(id, owner_id) on delete cascade
);
create index applications_owner_created_idx on public.applications(owner_id, created_at desc);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid not null,
  content_hash text not null,
  token_hash text not null unique,
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (application_id, owner_id) references public.applications(id, owner_id) on delete cascade
);

create table public.oauth_tokens (
  owner_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  encrypted_refresh_token text not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, provider)
);

create table public.search_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  slot_key text,
  source text not null,
  status text not null check (status in ('running','completed','partial','failed')),
  found integer not null default 0 check (found >= 0),
  added integer not null default 0 check (added >= 0),
  message text not null default '',
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (owner_id, slot_key)
);
create index search_runs_owner_started_idx on public.search_runs(owner_id, started_at desc);
create unique index search_runs_one_active_per_owner on public.search_runs(owner_id) where status = 'running';

-- Owner-scoped data access. Create only the intended owner's Auth user and disable signup.
alter table public.preferences enable row level security;
alter table public.jobs enable row level security;
alter table public.cvs enable row level security;
alter table public.saved_jobs enable row level security;
alter table public.applications enable row level security;
alter table public.search_runs enable row level security;
alter table public.approvals enable row level security;
alter table public.oauth_tokens enable row level security;

create policy "owner_preferences" on public.preferences for all to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "owner_jobs_read" on public.jobs for select to authenticated using ((select auth.uid()) = owner_id);
create policy "owner_cvs_read" on public.cvs for select to authenticated using ((select auth.uid()) = owner_id);
create policy "owner_saved_jobs" on public.saved_jobs for all to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "owner_applications_read" on public.applications for select to authenticated using ((select auth.uid()) = owner_id);
create policy "owner_search_runs_read" on public.search_runs for select to authenticated using ((select auth.uid()) = owner_id);
-- No authenticated policies on tokens/approvals: access is server-only through service_role.
-- CV writes are server-only to preserve immutable source records and evidence validation.
-- Application writes are server-only to enforce approval/send state transitions.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cv-documents','cv-documents',false,4194304,array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain'])
on conflict (id) do nothing;

create policy "owner_cv_documents_read" on storage.objects for select to authenticated
using (bucket_id = 'cv-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
-- Private uploads are performed only by authenticated application routes via service_role.
-- There is deliberately no storage UPDATE policy, so an original is never overwritten.

-- One transaction claims a one-use approval before Gmail is called. Fail closed on races.
-- Invocation is restricted to service_role; callers must still verify the authenticated owner.
create or replace function public.claim_application_send(
  p_application_id uuid,
  p_owner_id uuid,
  p_token_hash text,
  p_content_hash text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  draft public.applications%rowtype;
  approval public.approvals%rowtype;
begin
  select * into draft from public.applications
    where id = p_application_id and owner_id = p_owner_id for update;
  if not found or draft.status <> 'approved' or draft.approval_hash is distinct from p_content_hash then
    raise exception 'Application is not approved for this exact content';
  end if;

  select * into approval from public.approvals
    where application_id = p_application_id and owner_id = p_owner_id
      and token_hash = p_token_hash and content_hash = p_content_hash
      and expires_at > now() and consumed_at is null for update;
  if not found then raise exception 'Approval has expired or was already consumed'; end if;

  update public.approvals set consumed_at = now() where id = approval.id;
  update public.applications set status = 'sending', data = jsonb_set(data, '{status}', '"sending"'::jsonb), updated_at = now()
    where id = p_application_id and owner_id = p_owner_id returning * into draft;
  return to_jsonb(draft);
end;
$$;
revoke all on function public.claim_application_send(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.claim_application_send(uuid,uuid,text,text) to service_role;
