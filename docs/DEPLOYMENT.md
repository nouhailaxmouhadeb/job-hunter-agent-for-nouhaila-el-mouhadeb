# Setup and deployment

This guide publishes source to GitHub and the web app to Vercel. It does not grant third-party job-site permission, automatically purchase a plan, or silently activate email sending.

## 1. Accounts

Use accounts controlled by Nouhaila El Mouhadeb:

- GitHub for the private source repository.
- Vercel for hosting and production environment variables.
- Supabase for Auth, database, and private CV storage.
- Google Cloud for Gmail OAuth and authenticated scheduling.
- Billed Gemini API access for CV-based evaluation and writing.
- An Adzuna developer account for the permitted job-search API.

A personal single-user deployment does not authorize a public multi-user release. Review provider verification and privacy obligations before expansion.

## 2. Install and configure local source

```sh
npm ci
cp .env.example .env.local
```

Fill values in `.env.local` privately. Configure `APP_URL` as `http://localhost:3000` locally and the actual HTTPS deployment origin in production. Set `OWNER_EMAIL` to the exact owner login address.

Environment variables beginning with `NEXT_PUBLIC_` are readable by browsers. Only the Supabase project URL and anon/publishable key belong there. Service-role keys, Gemini keys, OAuth secrets, and encryption keys are server-only.

## 3. Supabase

1. Create a project in the chosen region and choose the required plan.
2. Apply `supabase/migrations/001_initial.sql` in the SQL editor. Review it before running.
3. Confirm row-level security is enabled and the `cv-documents` storage bucket is private.
4. Pre-create the owner authentication account in the Supabase dashboard. The app uses `shouldCreateUser: false`; it does not allow public account creation.
5. Enable email sign-in and use appropriate transactional-email delivery for the production project.
6. Add `http://localhost:3000/auth/callback` and the actual production `https://YOUR-VERCEL-ORIGIN/auth/callback` to the authentication redirect allowlist. Set the production site URL accordingly.
7. Configure the Supabase URL, anon key, service-role key, owner email, and application URL in local and production settings.

Do not use a public bucket to simplify attachment delivery. Back up CV objects separately from database snapshots. Supabase Free can pause after inactivity; Pro avoids this specific pause policy but does not eliminate outages.

## 4. Gemini

Create a billed key and set `GEMINI_API_KEY`. Set `GEMINI_MODEL` to a supported model; the default is `gemini-2.5-flash`. Check current pricing, available quotas, and data-processing terms before use. Set provider budgets/alerts and quotas deliberately. The app has bounded batch/output limits but no monthly dollar/token spending cap; an alert alone does not stop billing.

Uploading a CV does not automatically verify its facts. Review the extracted profile before requesting an evaluation or a cover letter. Gemini output is a draft and may require correction. Never present invented achievements as verified CV facts.

## 5. Gmail OAuth

1. Enable Gmail API in the owner's Google Cloud project.
2. Configure the consent screen for a private personal application and register an OAuth **Web application** client.
3. Request only `https://www.googleapis.com/auth/gmail.send` for application sending.
4. Add the exact callback URL `http://localhost:3000/api/gmail/callback` locally and `https://YOUR-VERCEL-ORIGIN/api/gmail/callback` in production.
5. Set `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` server-side.
6. Generate `TOKEN_ENCRYPTION_KEY` as a random 32-byte base64 value using a trusted local secret tool. For example, run `openssl rand -base64 32` privately, then store the result only in ignored/provider secret settings. Do not paste it into source or support logs.
7. Connect Gmail from the authenticated dashboard and approve Google's OAuth consent.

Refresh tokens are encrypted with AES-256-GCM. Preserve the encryption key securely; changing it without a migration requires reconnecting Gmail. OAuth state is protected by a signed value and an HttpOnly cookie.

External OAuth applications in Testing commonly have seven-day refresh-token expiration. Configure the enduring personal application appropriately for production. Google's personal-use exceptions and unverified-app warnings depend on audience/scopes; a broader release may require verification. Sending access does not permit reading alerts. Gmail inbox ingestion would require a separate restricted read scope and is not implemented here.

Application approval is per message. Editing the recipient, subject, body, letter, or attachment set invalidates previous approval. An approval token is short-lived and one-use. Do not test a live send without explicit owner approval for the exact message.

## 6. Job sources

Review [source access](SOURCE-ACCESS.md). Obtain an Adzuna app ID/key, validate current rights and quota, then set both `ADZUNA_ENABLED=true` and `ADZUNA_LICENSE_CONFIRMED=true`. Keep `APEC_PERMISSION_GRANTED=false` until the required permission is documented; setting it true enables permitted manual import only, not crawling. No source adapter bypasses login, robots, CAPTCHA, or site restrictions.

At most four API collection runs per day is different from four fresh native-alert deliveries. This release has no automated inbox-alert pipeline and must not be presented as five live search integrations.

## 7. GitHub publication

Review `.gitignore`, confirm no CV or `.env` file is tracked, run checks, and create descriptive commits. Then:

```sh
gh auth login
./scripts/publish-github.sh
```

The helper requires a clean committed working tree and creates the exact private repository name. It will not overwrite an unrelated `origin`. If the professor needs access, invite that account using GitHub's access controls rather than making sensitive material public.

## 8. Vercel deployment

```sh
npx vercel@latest login
./scripts/deploy-vercel.sh
```

Choose the owner's account and link/create the project. Configure server secrets in Vercel's project settings for the intended environments. Set the final canonical `APP_URL`, update both Supabase and Google redirect allowlists, and redeploy after configuration changes.

Verify that the actual production URL loads and private APIs require authentication. A deployment without service credentials may show the demonstration dashboard but is not a connected autonomous assistant. Do not copy a guessed URL into Trello.

Vercel Hobby can be appropriate for eligible personal use within its limits. Use the external scheduler below rather than assuming all native scheduling plans meet the timing requirement. If stronger platform limits are needed, Vercel Pro adds a separate charge.

## 9. Scheduled collection

The collector exposes `POST /api/search/scheduled`. It verifies the Google OIDC token audience and allowed service-account identity. Configure `SCHEDULER_AUDIENCE` and `SCHEDULER_SERVICE_ACCOUNT_EMAIL` to match the actual job.

After production configuration is ready and the owner has signed in at least once, authenticate `gcloud` with the owner's account. The caller needs permission to create the dedicated service account and act as that identity. Run the reviewed script with nonsecret project settings:

```sh
GCP_PROJECT_ID="your-billed-project" \
APP_URL="https://your-actual-vercel-origin" \
SCHEDULER_REGION="europe-west1" \
./scripts/setup-scheduler.sh
```

This command creates or updates an **active** scheduled job. It prints the expected audience and service-account email; copy those nonsecret values into the corresponding Vercel environment settings and redeploy. Configure the expected values in advance where possible. The script does not assign broad administrator roles, and missing IAM rights must be resolved deliberately in the owner's project.

The intended schedule is:

```text
cron:     0 8,12,16,20 * * *
timezone: Europe/Paris
```

Cloud Scheduler requires a billing-enabled Google Cloud project. Its first three jobs per billing account are normally free; otherwise pricing is $0.10 per job per month, not per execution. Confirm current prices. A scheduled trigger is not a guarantee of completion at the exact minute.

After activation, verify a production execution with the browser closed, check its recorded slot, and confirm an invalid service identity is rejected. Do not activate a real recurring job before the production configuration and source licence are ready.

## 10. Optional automatic evaluation queue

Cloud Tasks can queue evaluations after collection so that each verified-CV assessment runs independently of the collection request. Without queue configuration, collection remains available but evaluation must be requested on demand; do not report unattended evaluation as active.

Set `GOOGLE_CLOUD_PROJECT`, `CLOUD_TASKS_LOCATION`, `CLOUD_TASKS_QUEUE`, `TASKS_SERVICE_ACCOUNT_EMAIL`, and `TASKS_AUDIENCE` to match the actual queue and HTTP evaluation endpoint. `TASKS_AUDIENCE` is the full production URL `https://YOUR-VERCEL-ORIGIN/api/search/evaluate`.

The Vercel worker needs dedicated Google Cloud credentials through `GCP_SERVICE_ACCOUNT_JSON`, stored only as an encrypted server environment secret. Never commit the account JSON or include it in logs. Grant only queue-enqueue permission and the necessary service-account impersonation permission for the dedicated task invocation identity. Do not grant project-wide Owner or Editor merely to simplify deployment. Review the implemented queue helper's expected credential format and confirm the configured project/region before enabling it.

The repository includes `scripts/setup-task-queue.sh`. It creates a queue with bounded concurrency/retries and a dedicated signer identity. Use an existing dedicated enqueuer service account; the script does not generate or print private keys:

```sh
GCP_PROJECT_ID="your-billed-project" \
APP_URL="https://your-actual-vercel-origin" \
ENQUEUER_SERVICE_ACCOUNT_EMAIL="your-enqueuer@your-billed-project.iam.gserviceaccount.com" \
./scripts/setup-task-queue.sh
```

The enqueuer credential accepts JSON text in `GCP_SERVICE_ACCOUNT_JSON`, including whitespace/newlines. The setup script grants `roles/cloudtasks.enqueuer` and `roles/iam.serviceAccountUser` on the dedicated signer identity, rather than granting project-wide administration. Copy its printed nonsecret queue settings to Vercel, provision the credential privately, and redeploy.

New listings and changed primary-source descriptions can be queued. CV/preference changes require on-demand reevaluation of existing jobs. Tasks skipped because a verified CV is missing must also be evaluated after CV verification. Cached results are version-sensitive.

Use a separate task service identity for authenticated evaluation requests. The evaluation endpoint must verify OIDC audience and service identity and must not expose sending or approval operations. Live queue operation remains unverified until a real task is recorded as completed. Confirm current Cloud Tasks charges and quotas; its free allowance is not a guarantee of zero total Google Cloud cost.

## 11. Operational acceptance

Run the offline and browser checks in [testing](TESTING.md). Record live integrations separately, including untested ones. Inspect search history after a provider outage and confirm that errors remain visible. Verify a document backup and restore process before relying on uploaded CV storage.

Use [the Trello template](TRELLO-SUBMISSION.md) only after replacing pending URLs and test claims with actual evidence. Never include API keys, OAuth tokens, CVs, or email contents in a public card.

## Data removal and retention

No automatic retention job or self-service CV deletion endpoint is included. Original files and their reviewed version records remain in the private project until the owner removes them. Gmail disconnect removes the local token and attempts provider revocation; if provider revocation fails, the response instructs the owner to revoke the app in Google account settings.

For complete manual removal, disconnect Gmail first, then remove owner application drafts/approvals and CV database records through the authorized Supabase dashboard, and separately delete the corresponding `cv-documents` objects. Multiple reviewed CV versions can reference the same original object; check all references before removing a single object. Database cascades do not delete storage objects. Review saved backups and provider retention separately. Do not delete an attachment while an application is in `sending` or an unresolved `uncertain` state.
