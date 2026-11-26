-- One atomic owner/slot parent claim, with independent real per-source history.
alter table public.search_runs add column if not exists parent_run_id uuid
  references public.search_runs(id) on delete cascade;
create index if not exists search_runs_parent_idx on public.search_runs(parent_run_id);
drop index if exists public.search_runs_one_active_per_owner;
create unique index search_runs_one_active_per_owner on public.search_runs(owner_id)
  where status = 'running' and parent_run_id is null;

-- Short-lived request receipts are server-only; they are not application/user data.
create table if not exists public.scheduler_nonces (
  nonce uuid primary key,
  slot_key text not null,
  received_at timestamptz not null default now()
);
alter table public.scheduler_nonces enable row level security;
revoke all on public.scheduler_nonces from anon, authenticated;
grant select, insert, delete on public.scheduler_nonces to service_role;
