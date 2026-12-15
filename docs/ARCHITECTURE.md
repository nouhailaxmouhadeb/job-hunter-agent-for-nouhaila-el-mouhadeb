# Architecture

The assistant collects one shared public catalogue and evaluates it separately for the configured owner and bounded private guest workspaces. It never approves or sends applications unattended. Guest rollout and live acceptance are recorded separately from the prior owner-only release.

```mermaid
flowchart LR
  Owner[Authenticated Nouhaila] --> Web[Next.js / Vercel]
  Guest[Private guest session / own CV and key] --> Web
  Public[Anonymous visitor] --> Preview[Public posting metadata only]
  Preview --> DB[(Supabase PostgreSQL / RLS)]
  Cron[Supabase Cron UTC tick] --> Guard[Europe/Paris hour guard]
  Guard -->|Vault HMAC + nonce| Collect[Scheduled collector]
  Collect --> Feeds[Five documented public employer feeds]
  Collect --> DB
  Collect --> Sync[Sanitized catalogue copies / private job IDs]
  Sync --> DB
  Sync --> Queue[Workspace-scoped pending evaluations]
  Queue --> Worker[Signed fair minute worker / one workspace batch]
  Worker --> Gemini[Workspace Google key / owner-only Gateway fallback]
  Worker --> DB
  Web --> DB
  Web --> CV[Private immutable CV originals]
  Web --> Review[Exact application review]
  Review --> Compose[Own Gmail web compose / manual attachments and Send]
  Review --> Approval[One-use content approval]
  Approval --> Gmail[Gmail send-only API]
```

## State and trust boundaries

- **Next.js:** dashboard, workspace-scoped private routes, PDF/DOCX parsing, source adapters and drafts. Direct Gmail OAuth, approval tokens and API sending remain primary-owner-only.
- **Supabase Auth:** a pre-created primary owner with an exact identity/email allowlist, plus server-provisioned guest identities. Guests use real Supabase sessions in HttpOnly cookies and must have an active server-owned `workspace_accounts` row. Random internal guest addresses are not real mailboxes or a claim to a visitor’s email. Disable public provider signups; the app’s bounded start route uses admin provisioning and never returns its generated password.
- **PostgreSQL:** preferences, normalized jobs, source provenance, CV versions, saved states, drafts, approvals, encrypted credentials, history, pending evaluations, and nonce receipts.
- **Private object storage:** original CVs under authenticated workspace/version paths. No source document belongs in Git, public discovery, or demo fixtures.
- **Gemini:** evidence-based structured assessments and draft writing. The deterministic rubric computes scores; AI has no sending tool.
- **Public preview:** accepts only real postings from the five automatic providers and explicitly projects their original job fields. Owner-supplied manual imports and demo rows remain outside this feed. It strips CV-derived evaluations, owner identity, notes, saved decisions, drafts, and attachment information. It does not fall back to fictional jobs after a configured backend error.

Migrations `001_initial.sql` through `011_guest_commit_expiry.sql` are ordered and should be applied once with migration tracking. Migration 006 adds active-workspace enforcement; seed the exact configured owner account before serving the new runtime. The first migration is intentionally not a blindly repeatable reset.

| Entity | Purpose |
| --- | --- |
| `preferences` | Ordered locations, target roles/sectors, availability, duration, language, threshold |
| `cvs` | Immutable original reference, extracted text, reviewable facts, verification state |
| `jobs` | Public posting data, private evaluation, canonical key, content fingerprint |
| `saved_jobs` | Saved/preparing/applied/interviewing/rejected/offer states |
| `search_runs` | Parent run and per-source child attempts, real counters, scheduling slot |
| `pending_evaluations` | Durable status, retry count, next attempt, lease and bounded error |
| `applications` / `approvals` | Exact draft contents and one-use approval/send transitions |
| `oauth_tokens` | AES-256-GCM encrypted Gmail refresh tokens |
| `private_credentials` | Server-only Google key, authenticated encryption bound to workspace/provider |
| `workspace_accounts` | Server-managed owner/guest identity, activity, expiry and fair evaluation timestamp |
| Guest signup reservations | Atomic capacity/rate reservations and crash-safe server provisioning |
| `workspace_cv_claims` | Atomic per-workspace original/version/rate limits before upload or review |
| `scheduler_nonces` | Server-only replay receipts |
| `job_hunter_private` / Vault | Operator-only schedule configuration and signing secret |

RLS restricts private rows and storage access to their authenticated active workspace. Server routes independently validate the workspace and scope queries to its ID; request-supplied IDs never select a credential owner. Credentials and approval writes remain server-only. The service role does not receive permission to invoke operator-only cron installation or signing functions.

## Scheduling and evaluation

Supabase Cron makes an hourly UTC tick. SQL checks the explicit `Europe/Paris` wall clock and dispatches only at 08:00, 12:00, 16:00, or 20:00. This handles winter/summer transitions without changing global database time. Vault stores the signing credential; requests bind version, method, exact origin/path, timestamp, nonce, and slot. Short freshness checks, nonce uniqueness, a parent-run active constraint, and unique slots limit replay and duplicate runs.

A separate minute tick dispatches evaluation only when eligible pending work exists, the latest CV is verified, the workspace is active, and no unexpired batch is running. It fairly chooses one eligible workspace per tick using its last evaluation timestamp; guests with no private Google key do not inherit owner credentials or consume owner Gateway credits. Claims use row/advisory locks, at most five jobs, two concurrent requests, bounded retries, and ten-minute leases. Credit/configuration/review failures become blocked states; transient failures back off, with at most three attempts. Existing source failures never erase stored jobs or create placeholder scores.

CV/preference changes reset queue entries and cached evaluations. The private jobs route also hides a score unless its CV version and complete content/preferences/model cache key match current verified inputs. Missing or failed invalidation cannot expose stale assessments.

The optional existing Google Cloud Scheduler/Cloud Tasks path remains available, but it is not required for the default native setup. Source APIs are fetched once for the master catalogue, rather than once per guest.

## Collection and deduplication

Five adapters query documented public feeds from allowlisted employer boards: Lever, Ashby, Greenhouse, SmartRecruiters, and Recruitee XML. HTTP calls, pagination, stream size, per-provider retention, and overall runtime are bounded. At most 20 listings/provider and 100/run are retained; subsequent runs prioritize unseen opportunities. Source counts are not a claim of global platform coverage.

After collection, a bounded synchronization copies only the public posting projection to active guests. It excludes manual imports, demo jobs, CV-derived evaluation, owner notes and application data. Each guest has its own job UUID, canonical-key uniqueness and foreign-key-linked saved/application state. Unchanged content preserves that guest’s evaluation; changed content invalidates and queues only that workspace’s score. A guest-triggered search refreshes this shared catalogue instead of multiplying traffic to the five sources. Visitors share the same bounded Dubai/Paris-oriented discovery coverage; personal preferences refine their own evaluation, rather than starting an unrestricted independent crawler.

Source IDs and canonical URLs identify duplicates. Conservative cross-source matching preserves distinct locations, dates, durations, and requisitions. Provenance is retained. A missing posting is considered expired only after a trustworthy complete source snapshot supports that conclusion; failed, truncated, or malformed snapshots cannot establish absence. Manual imports remain unverified unless separately checked.

## Evidence and scoring

Weights are role 30%, analytical/technical 20%, CV evidence 20%, logistics 20%, and sector 10%. Unknown dimensions are excluded and lower certainty. Confirmed hard logistics conflicts cap the score at 3; absent data is not a conflict. Full-time hours alone do not establish a permanent contract. Date precision and supporting source excerpts survive normalization, while ranges, bounds, flexibility, and missing years remain unknown.

CV statements retain their actual level, including foundational knowledge, independent fictitious-data practice, and language proficiency. A skill absent from the CV is not evidenced, rather than proven absent. Any disagreement between search preferences and CV availability remains a review warning until resolved; letters omit disputed availability.

## Application approval

The reviewed web-compose path opens a saved exact draft in the user’s own browser Gmail session. This is the only Gmail integration available to guests. Editing invalidates its local review snapshot. Documents must be downloaded and manually attached; final Send happens in Gmail. Opening the link never marks an application sent. The following atomic token flow applies to the optional direct API mode.

The owner reviews the recipient and provenance, subject, body, cover letter, and attachments. Approval hashes those exact contents, expires quickly, and can be consumed once. Any edit invalidates it. The database claims the send atomically before Gmail is called. An interrupted or ambiguous provider response becomes uncertain and is not automatically resent.

No recruiter address is inferred from a naming convention. External portals receive prepared materials and the original link; opening that link never marks submission completed.

## Guest lifecycle and limits

Guest access belongs to the current browser session. Seven days without activity expires access; there is no email recovery or cross-browser identity claim. Users can delete only their own guest workspace, including private CV/draft objects and its Auth identity. Bounded scheduled cleanup removes expired guests and never targets the primary owner.

Creation uses an atomic reservation: at most 50 stored guest accounts plus outstanding reservations, including expired accounts waiting for cleanup. The hosted Auth provider assigns the identity UUID; server-owned application metadata binds that identity to the reservation. A deferred constraint validates the final Auth row and current reservation expiry at transaction commit, after the provider has written its metadata. All private ownership uses the provider-returned UUID, while the internal synthetic address identifies the reservation. Attempts are limited to eight per keyed IP digest per hour and 30 globally per day. Raw IP addresses are not retained. Upload/review reservations serialize each guest’s CV operations, allowing at most two retained original documents and 20 metadata versions, with 15 operations per five minutes and 50 per day. An inserted CV’s claim ID prevents concurrent requests from double-counting or bypassing the cap.

Guests may save and browse the shared catalogue without an AI key. Every AI request explicitly selects the authenticated workspace’s encrypted key. The server environment key, Vercel OIDC and Gateway budget are fallback options for the configured owner only. Provider failures never switch a guest to those credentials.

## Limits and operations

OCR and legacy DOC conversion are external steps. Public feed coverage is curated; source terms and availability can change. Gateway identity/configuration alone does not prove credits or usable model access. Gmail web compose requires final manual attachments and Send; optional API delivery requires the owner's OAuth client and consent. Every real application needs individual approval. Database and object backups are separate. Deployed behavior and live checks are recorded in [DEPLOYMENT-RECORD.md](DEPLOYMENT-RECORD.md), not inferred from offline test results.
