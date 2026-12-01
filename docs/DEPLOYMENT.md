# Setup and deployment

Use accounts controlled by Nouhaila El Mouhadeb. This guide configures the implemented application; [DEPLOYMENT-RECORD.md](DEPLOYMENT-RECORD.md) records what was actually verified. Do not infer account activation or live sends from a passing build.

## 1. Accounts and secrets

Required: GitHub, Vercel, and Supabase. Gemini can use Vercel AI Gateway OIDC or a direct Google API key. Reviewed Gmail web compose uses the owner's existing Gmail account; its final attachment and Send steps are manual. Optional API sending requires a Google Cloud OAuth web client and consent. The five default public job feeds need no developer accounts or keys. Google Cloud Scheduler/Tasks are optional alternatives, not dependencies of the default native scheduler.

```sh
npm ci
cp .env.example .env.local
```

Keep local values in ignored `.env.local`; use encrypted Vercel environment variables in production. Set `APP_URL` to `http://localhost:3000` locally and the exact canonical HTTPS production origin when deployed. `OWNER_EMAIL` is the allowed login address; `OWNER_USER_ID` is its pre-created Supabase UUID. Do not place secrets in `NEXT_PUBLIC_*` variables.

## 2. Supabase database and owner

1. Create/link a Supabase project, including through Vercel Marketplace's Free integration if desired. Avoid creating a duplicate project when the integration already exists.
2. Review and apply **001_initial.sql → 002_source_runs.sql → 003_native_cron.sql → 004_pending_evaluations.sql → 005_private_credentials.sql** from `supabase/migrations/`. Use normal Supabase migration tracking or an operator ledger; apply each once. Migration 001 creates tables/policies and is not a database reset or blindly repeatable script.
3. Confirm RLS on private tables and `cv-documents` is a **private** bucket. Its 4 MB object limit matches the app parser.
4. Pre-create the owner in Supabase Auth and configure `OWNER_EMAIL`/`OWNER_USER_ID`. The app's email flow uses `shouldCreateUser:false`. Disable public signups in Supabase's auth settings.
5. Set the public URL/key and server service-role/secret key in Vercel. The native integration may provision these automatically. Modern publishable/secret key alternatives are supported; choose one valid key family rather than keeping stale placeholders.
6. Set Supabase's Site URL and allowlisted callback URLs. The existing production values are in [OWNER-SETUP.md](OWNER-SETUP.md).
7. Confirm email delivery for the owner. Supabase's default mail service has recipient/rate restrictions; configure a production mail provider when necessary. A generated auth link or configured key alone does not prove the user received a working login email.

Production callback: `https://job-hunter-agent-for-nouhaila-el-mo.vercel.app/auth/callback`. Local callback: `http://localhost:3000/auth/callback`. Do not make the CV bucket public to fix an authentication issue. Back up stored objects separately from database records.

## 3. Gemini transport

Default deployment settings:

```text
GEMINI_PROVIDER=vercel
GEMINI_MODEL=gemini-3.1-flash-lite
```

The Gateway identifier becomes `google/gemini-3.1-flash-lite`. On Vercel, request-time OIDC supplies short-lived identity using `@vercel/oidc`; no Google provider key is needed for that transport. Model eligibility and available Gateway credits are still required. Free credits are conditional and may require account/payment verification. Do not enable purchases or auto top-up without the owner's decision.

For local/CI Gateway access, configure an appropriate Gateway credential privately. Alternatively set `GEMINI_PROVIDER=google` and `GEMINI_API_KEY` for direct Google access, with applicable billing, quotas, and CV data-processing terms. Direct Google spend is outside a Vercel Gateway project budget. Unsupported models or provider errors do not trigger an unannounced paid fallback.

A $1/month Vercel project budget was configured for this pilot; it is not a credit purchase or an absolute guarantee against a crossing-request overrun. Preserve appropriate controls if changing providers. Use Settings → **Test AI connection** while authenticated: it sends a small synthetic readiness request without CV/job content. Configuration checks alone intentionally do not claim live success.

The signed-in owner can instead save a Google AI Studio key in **Settings & connections → Connect your evaluations**. Migration 005 stores it encrypted with authenticated encryption bound to that owner and provider. The browser receives a presence flag, never the saved key. A saved owner key explicitly selects direct Google without changing global process environment or falling back after a provider failure. Test the connection before resuming the queue.

Review/verify CV facts before assessment or drafting. Missing review, unavailable credits, and configuration failures block the durable evaluation queue instead of creating scores. Resume blocked work explicitly after resolving the cause.

## 4. Gmail web compose and optional OAuth

The web-compose path needs no application OAuth client. The owner reviews the saved recipient, provenance, subject, body, letter, and attachments, approves the exact draft, downloads the documents, and opens it in Gmail. Attach the files manually and perform the final Send there. Opening Gmail does not mark the application sent. Unknown recruiter addresses remain blank; portal applications use the original link.

For optional direct API sending:

1. Open [Google Cloud Console](https://console.cloud.google.com/), choose/create the owner's project, and enable **Gmail API** under APIs & Services →Library.
2. Configure Google Auth Platform/OAuth consent for a personal application branded **Job Hunter Agent for Nouhaila El Mouhadeb**. If using External →Testing, add the owner's Google account as a test user.
3. Create an OAuth client of type **Web application**. Name it for this project.
4. Add the canonical authorized JavaScript origin and exact redirect URI:

   ```text
   Origin: https://job-hunter-agent-for-nouhaila-el-mo.vercel.app
   Redirect: https://job-hunter-agent-for-nouhaila-el-mo.vercel.app/api/gmail/callback
   ```

5. Save `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` in Vercel's encrypted project environment settings. Do not paste their values into chat, source, Trello, or logs. Redeploy after changes.
6. Configure/preserve `TOKEN_ENCRYPTION_KEY`: random 32 bytes encoded as base64. Generate privately with a trusted secret tool, for example `openssl rand -base64 32`, and store only in provider/ignored local secrets.
7. Sign into the application as the owner, choose **Connect Gmail**, and review Google's consent. The application requests only `https://www.googleapis.com/auth/gmail.send`, with offline consent for token refresh.

The encryption key protects refresh tokens with AES-256-GCM. Replacing it without migrating existing credentials requires reconnecting Gmail. Testing-mode refresh tokens may expire after seven days. An enduring production/personal configuration and any Google verification requirements depend on audience/scopes. Do not expand into a public multi-user Gmail app without reviewing those rules.

Gmail sending does not read an inbox or ingest job alerts. Every application requires a separate exact approval; never test a real send without the owner's explicit approval of recipient, contents, and attachments.

## 5. Five public feeds

Default feeds are enabled from the reviewed registry, without job-data keys. Do not set board environment variables to empty strings unless intentionally disabling that provider. Optional values select allowlisted boards only; arbitrary URLs are rejected. Review [SOURCE-ACCESS.md](SOURCE-ACCESS.md) before changing coverage.

Adzuna is optional and disabled until credentials, rights, quotas, retention, AI processing, and attribution are confirmed. Keep APEC blocked until written permission is documented. These optional sources do not replace the default five or imply inbox automation.

## 6. Publish and deploy

```sh
npm run typecheck
npm test
npm run build
npm run test:e2e
gh auth login
./scripts/publish-github.sh
npx vercel@latest login
./scripts/deploy-vercel.sh
```

The helpers expect reviewed committed changes, use the exact repository/project name, and avoid overwriting an unrelated origin. GitHub is private by default. Grant professor access deliberately; no collaborator invitation is implied by publication.

Configure production environment variables before live operations. Redeploy after changing variables. Preserve the public canonical alias and protection on preview/deployment-specific URLs. Private application routes additionally require owner authentication.

The existing deployment was published through authenticated Vercel source uploads. That does not automatically connect future GitHub commits to deployment; either continue explicit deploys or connect Git integration deliberately.

## 7. Install native server scheduling

Apply migrations 001–005 and deploy the signed routes with the same random `SUPABASE_CRON_SECRET` stored as a Vercel server secret. Then run the reviewed operator command with privately injected environment variables:

```sh
node --env-file=/secure/path/.env.local scripts/setup-supabase-cron.mjs
```

Required operator variables: `POSTGRES_URL_NON_POOLING` (or reachable `POSTGRES_URL`), canonical `APP_URL`, and `SUPABASE_CRON_SECRET`. Never place the connection string or secret on a public command line or commit it. The database operator must be able to connect with certificate-verified TLS. The installer loads the bundled official Supabase CA from `supabase/certs/`; `SUPABASE_DB_CA_FILE` can select an explicitly trusted replacement. Certificate and hostname verification remain enabled. The runtime does not need a database-operator password for ordinary web requests.

The installer stores the secret encrypted in Vault and installs:

- `job-hunter-paris-search`: hourly UTC tick, SQL guard dispatching only 08:00/12:00/16:00/20:00 **Europe/Paris**.
- `job-hunter-pending-evaluations`: minute tick that dispatches only eligible queued work with a verified CV.

Requests are signed for exact origin/path/time/nonce/slot. Web identities, including `service_role`, cannot invoke the private operator installer/signing functions. The app verifies freshness, replay receipts, and atomic time slots before collection. Paris daylight-saving changes are handled by the explicit IANA timezone.

Installer success means the jobs were registered. It does **not** prove an HTTP request completed. `pg_net` starts queued HTTP after transaction commit: verify cron execution details, HTTP response status, actual parent/per-source search history, and stored real jobs. Close the dashboard during a scheduled acceptance check.

The durable queue claims at most 5 jobs/batch with 2 concurrent Gemini calls, bounded retry/backoff, and leases. CV/preference changes requeue jobs and invalidate stale scores. Credit/configuration failures become blocked until reviewed; no synthetic score is inserted.

Supabase Free has smaller quotas and can pause for inactivity. Recurring calls do not constitute a contractual uptime guarantee. Vercel function, provider quota, and database outages can delay a run; actual history is the evidence of completion.

## 8. Optional Google Cloud alternative

Existing `scripts/setup-scheduler.sh` and `scripts/setup-task-queue.sh` retain a separate OIDC-authenticated Google path. They require a billing-enabled project, narrowly scoped identities, correct audiences, and privately managed enqueuer credentials. Do not enable duplicate triggers unintentionally. Native Supabase does not require these variables.

Cloud Scheduler's free first-three-job allowance and Cloud Tasks free tiers are subject to current Google pricing/quotas. Neither script grants broad project Owner/Editor roles or authorizes application sends.

## 9. Acceptance and retention

Use [TESTING.md](TESTING.md) and record connected-provider results separately. Verify public preview privacy, owner CV upload/download, current-version evaluations, source failures, saved statuses, queue blocking/resumption, and actual scheduled completion. A live send needs an independently approved test message; no blanket deployment approval authorizes one.

Delete unreferenced CV originals and their metadata versions from the private profile. Referenced attachments are protected against accidental deletion; broader account/application erasure needs deliberate operator cleanup. Disconnect Gmail to remove stored credentials. Keep private CV files, token material, and application contents out of Git and public Trello attachments.
