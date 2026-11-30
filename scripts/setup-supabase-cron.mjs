#!/usr/bin/env node
/**
 * Run only after migrations 001–004 and after deploying SUPABASE_CRON_SECRET.
 * Required env: POSTGRES_URL_NON_POOLING (or POSTGRES_URL), APP_URL,
 * SUPABASE_CRON_SECRET. No secret or connection string is printed.
 * Use node --env-file=/secure/path/.env.local scripts/setup-supabase-cron.mjs
 * or inject the env directly. This script never reads/pulls remote credentials.
 */
import postgres from 'postgres';
import { readFileSync } from 'node:fs';

const connectionString = process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL;
const secret = process.env.SUPABASE_CRON_SECRET;
const appUrl = process.env.APP_URL;
let origin;
try {
  const url = new URL(appUrl || '');
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !['', '/'].includes(url.pathname) || !url.hostname.endsWith('.vercel.app') || url.port) throw new Error();
  origin = url.origin;
} catch {
  console.error('Set APP_URL to the exact canonical HTTPS Vercel origin, without a path.');
  process.exit(1);
}
if (!connectionString || !secret || Buffer.byteLength(secret) < 32 || Buffer.byteLength(secret) > 512 || /[\r\n]/.test(secret)) {
  console.error('Required: POSTGRES_URL_NON_POOLING (or POSTGRES_URL), APP_URL, and a SUPABASE_CRON_SECRET of at least 32 bytes.');
  process.exit(1);
}

let sql;
try {
  // Provider URLs often use sslmode=require, which encrypts traffic but does
  // not validate the server certificate in this driver. Keep both certificate
  // and hostname verification enabled for these operator credentials.
  // Supabase's shared pooler uses its published private CA. Trust only the
  // bundled official CA (or an operator-supplied CA file); keep normal hostname
  // verification and fail-closed certificate validation enabled.
  const caFile = process.env.SUPABASE_DB_CA_FILE || new URL('../supabase/certs/prod-ca-2021.crt', import.meta.url);
  const ca = readFileSync(caFile, 'utf8');
  sql = postgres(connectionString, { max: 1, prepare: false, connect_timeout: 15, idle_timeout: 5, ssl: { rejectUnauthorized: true, ca }, onnotice: () => {} });
  const rows = await sql`select job_hunter_private.install_native_cron(${origin}, ${secret}) as result`;
  const installed = rows[0]?.result;
  if (!installed?.active) throw new Error('Installation was not confirmed');
  console.log(JSON.stringify({ installed: true, jobId: installed.jobId, evaluationJobId: installed.evaluationJobId, tick: installed.tick, evaluationTick: installed.evaluationTick, timezone: installed.timezone, collectionHours: installed.collectionHours }));
  console.log('Schedule installed. Enqueue success does not prove HTTP completion: verify actual search history and pg_net HTTP responses.');
} catch (error) {
  // Database errors may include connection information or parameter values. Do not echo them.
  console.error('Native schedule installation failed. Check database connectivity, migrations 001–004, and database-operator permissions. No credentials were printed.');
  if (typeof error?.code === 'string' && /^[A-Z0-9]{5}$/.test(error.code)) console.error(`Database error code: ${error.code}`);
  process.exitCode = 1;
} finally {
  await sql?.end({ timeout: 5 });
}
