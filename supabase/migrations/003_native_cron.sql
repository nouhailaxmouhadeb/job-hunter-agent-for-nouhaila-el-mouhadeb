-- This migration installs capabilities only. It contains no application URL or secret
-- and does not activate a schedule. An operator runs setup-supabase-cron.mjs afterward.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
create schema if not exists vault;
create extension if not exists supabase_vault with schema vault;

create schema if not exists job_hunter_private;
revoke all on schema job_hunter_private from public, anon, authenticated, service_role;

create table if not exists job_hunter_private.cron_configuration (
  singleton boolean primary key default true check (singleton),
  target_origin text not null,
  secret_id uuid not null,
  configured_at timestamptz not null default now()
);
revoke all on job_hunter_private.cron_configuration from public, anon, authenticated, service_role;

-- Shared signer allows exactly two internal endpoints. Neither path nor origin can
-- be supplied by the web caller; only the operator and private dispatchers invoke it.
create or replace function job_hunter_private.enqueue_signed_native_request(p_path text, p_slot text)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  config job_hunter_private.cron_configuration%rowtype;
  secret_value text;
  epoch_seconds text;
  request_nonce text;
  signing_message text;
  signature text;
  crypto_schema text;
  request_id bigint;
begin
  if p_path is null or p_path not in ('/api/search/scheduled', '/api/search/evaluate-native') or p_slot is null then
    raise exception 'Unsupported native scheduler request';
  end if;
  select * into config from job_hunter_private.cron_configuration where singleton;
  if not found then raise exception 'Native scheduler configuration is missing'; end if;
  if config.target_origin !~ '^https://[a-z0-9][a-z0-9.-]*[.]vercel[.]app$' then
    raise exception 'Native scheduler application origin is invalid';
  end if;
  select decrypted_secret into secret_value from vault.decrypted_secrets where id = config.secret_id;
  if secret_value is null then raise exception 'Native scheduler Vault secret is missing'; end if;
  epoch_seconds := floor(extract(epoch from clock_timestamp()))::bigint::text;
  request_nonce := gen_random_uuid()::text;
  signing_message := concat_ws(E'\n', 'job-hunter-cron-v1', 'POST', config.target_origin,
    p_path, epoch_seconds, request_nonce, p_slot);
  select n.nspname into crypto_schema from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pgcrypto';
  if crypto_schema is null then raise exception 'The signing extension is unavailable'; end if;
  execute format('select encode(%I.hmac(convert_to($1, ''UTF8''), convert_to($2, ''UTF8''), ''sha256''), ''hex'')', crypto_schema)
    into signature using signing_message, secret_value;
  select net.http_post(
    url := config.target_origin || p_path,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-job-hunter-timestamp', epoch_seconds,
      'x-job-hunter-nonce', request_nonce,
      'x-job-hunter-signature', 'v1=' || signature
    ),
    body := jsonb_build_object('version', 1, 'timestamp', epoch_seconds, 'nonce', request_nonce, 'slot', p_slot),
    timeout_milliseconds := 300000
  ) into request_id;
  return request_id;
end;
$$;

create or replace function job_hunter_private.dispatch_scheduled_search()
returns bigint
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  local_now timestamp;
  slot_key text;
begin
  delete from public.scheduler_nonces where received_at < now() - interval '1 day';
  local_now := clock_timestamp() at time zone 'Europe/Paris';
  if extract(hour from local_now) not in (8,12,16,20)
     or extract(minute from local_now) <> 0 then return null; end if;
  slot_key := to_char(local_now, 'YYYY-MM-DD"T"HH24:00') || '[Europe/Paris]';
  return job_hunter_private.enqueue_signed_native_request('/api/search/scheduled', slot_key);
end;
$$;

-- Only a database operator can configure/rotate the shared secret or choose the origin.
-- The installer is intentionally outside public, so it is not a PostgREST RPC.
create or replace function job_hunter_private.install_native_cron(p_app_url text, p_secret text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  stored_secret_id uuid;
  native_job_id bigint;
begin
  if p_app_url !~ '^https://[a-z0-9][a-z0-9.-]*[.]vercel[.]app$' then
    raise exception 'Set APP_URL to the exact canonical HTTPS Vercel application origin';
  end if;
  if p_secret is null or octet_length(p_secret) < 32 or octet_length(p_secret) > 512 or p_secret ~ E'[\r\n]' then
    raise exception 'Use a native scheduler secret with at least 32 bytes';
  end if;
  select id into stored_secret_id from vault.secrets where name = 'job_hunter_native_cron';
  if stored_secret_id is null then
    select vault.create_secret(p_secret, 'job_hunter_native_cron', 'HMAC-only native search scheduler credential') into stored_secret_id;
  else
    perform vault.update_secret(stored_secret_id, p_secret);
  end if;
  insert into job_hunter_private.cron_configuration(singleton, target_origin, secret_id)
    values(true, p_app_url, stored_secret_id)
    on conflict(singleton) do update set target_origin = excluded.target_origin,
      secret_id = excluded.secret_id, configured_at = now();
  -- pg_cron uses UTC by default. An hourly tick plus the explicit IANA-zone SQL
  -- guard handles both Paris seasons without changing server/global timezones.
  select cron.schedule('job-hunter-paris-search', '0 * * * *',
    'select job_hunter_private.dispatch_scheduled_search();') into native_job_id;
  perform cron.alter_job(native_job_id, active := true);
  return jsonb_build_object('jobId', native_job_id, 'tick', '0 * * * *',
    'timezone', 'Europe/Paris', 'collectionHours', jsonb_build_array(8,12,16,20), 'active', true);
end;
$$;

revoke all on function job_hunter_private.enqueue_signed_native_request(text,text) from public, anon, authenticated, service_role;
revoke all on function job_hunter_private.dispatch_scheduled_search() from public, anon, authenticated, service_role;
revoke all on function job_hunter_private.install_native_cron(text,text) from public, anon, authenticated, service_role;
grant execute on function job_hunter_private.enqueue_signed_native_request(text,text) to postgres;
grant execute on function job_hunter_private.dispatch_scheduled_search() to postgres;
grant execute on function job_hunter_private.install_native_cron(text,text) to postgres;
-- postgres owns these functions and the scheduled job. No web identity can invoke them.
