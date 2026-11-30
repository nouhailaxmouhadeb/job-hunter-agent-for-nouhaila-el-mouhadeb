-- Provider credentials are usable only through authenticated server routes.
-- The browser receives presence booleans, never this row or its ciphertext.
create table if not exists public.private_credentials (
  owner_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('google-gemini')),
  encrypted_api_key text not null check (length(encrypted_api_key) between 40 and 2048),
  updated_at timestamptz not null default now(),
  primary key (owner_id, provider)
);
alter table public.private_credentials enable row level security;
revoke all on public.private_credentials from public, anon, authenticated;
grant select, insert, update, delete on public.private_credentials to service_role;
-- Deliberately no authenticated read/write policy: RLS is not a substitute for
-- server-side authentication, owner binding, or encryption of provider secrets.
