# Architecture

The single-owner assistant collects and evaluates postings unattended after configuration. It never approves or sends applications unattended.

```mermaid
flowchart LR
  Owner[Authenticated Nouhaila] --> Web[Next.js / Vercel]
  Public[Anonymous visitor] --> Preview[Public posting metadata only]
  Preview --> DB[(Supabase PostgreSQL / RLS)]
  Cron[Supabase Cron UTC tick] --> Guard[Europe/Paris hour guard]
  Guard -->|Vault HMAC + nonce| Collect[Scheduled collector]
  Collect --> Feeds[Five documented public employer feeds]
  Collect --> DB
  Collect --> Queue[Durable pending evaluations]
  Queue --> Worker[Signed minute worker / bounded batches]
  Worker --> Gemini[Gemini / Gateway OIDC or Google key]
  Worker --> DB
  Web --> DB
  Web --> CV[Private immutable CV originals]
  Owner --> Review[Exact application review]
  Review --> Approval[One-use content approval]
  Approval --> Gmail[Gmail send-only API]
```

## State and trust boundaries

- **Next.js:** dashboard, owner-only routes, PDF/DOCX parsing, source adapters, drafts, and approved sending.
- **Supabase Auth:** pre-created owner, allowlisted email, no application registration flow. Disable provider signups as part of setup.
- **PostgreSQL:** preferences, normalized jobs, source provenance, CV versions, saved states, drafts, approvals, encrypted credentials, history, pending evaluations, and nonce receipts.
- **Private object storage:** original CVs under owner/version paths. No source document belongs in Git, public discovery, or demo fixtures.
- **Gemini:** evidence-based structured assessments and draft writing. The deterministic rubric computes scores; AI has no sending tool.
- **Public preview:** accepts only real postings from the five automatic providers and explicitly projects their original job fields. Owner-supplied manual imports and demo rows remain outside this feed. It strips CV-derived evaluations, owner identity, notes, saved decisions, drafts, and attachment information. It does not fall back to fictional jobs after a configured backend error.

Migrations `001_initial.sql` through `005_private_credentials.sql` are ordered and should be applied once with migration tracking. The first migration is intentionally not a blindly repeatable reset.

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
| `private_credentials` | Server-only owner Google key, authenticated encryption bound to owner/provider |
| `scheduler_nonces` | Server-only replay receipts |
| `job_hunter_private` / Vault | Operator-only schedule configuration and signing secret |

RLS restricts private rows to their owner. Server routes also verify the owner, and credentials/approval writes remain server-only. The service role does not receive permission to invoke operator-only cron installation or signing functions.

## Scheduling and evaluation

Supabase Cron makes an hourly UTC tick. SQL checks the explicit `Europe/Paris` wall clock and dispatches only at 08:00, 12:00, 16:00, or 20:00. This handles winter/summer transitions without changing global database time. Vault stores the signing credential; requests bind version, method, exact origin/path, timestamp, nonce, and slot. Short freshness checks, nonce uniqueness, a parent-run active constraint, and unique slots limit replay and duplicate runs.

A separate minute tick dispatches evaluation only when eligible pending work exists, the latest CV is verified, and no unexpired owner batch is running. Claims use row/advisory locks, at most five jobs, two concurrent requests, bounded retries, and ten-minute leases. Credit/configuration/review failures become blocked states; transient failures back off, with at most three attempts. Existing source failures never erase stored jobs or create placeholder scores.

CV/preference changes reset queue entries and cached evaluations. The private jobs route also hides a score unless its CV version and complete content/preferences/model cache key match current verified inputs. Missing or failed invalidation cannot expose stale assessments.

The optional existing Google Cloud Scheduler/Cloud Tasks path remains available, but it is not required for the default native setup.

## Collection and deduplication

Five adapters query documented public feeds from allowlisted employer boards: Lever, Ashby, Greenhouse, SmartRecruiters, and Recruitee XML. HTTP calls, pagination, stream size, per-provider retention, and overall runtime are bounded. At most 20 listings/provider and 100/run are retained; subsequent runs prioritize unseen opportunities. Source counts are not a claim of global platform coverage.

Source IDs and canonical URLs identify duplicates. Conservative cross-source matching preserves distinct locations, dates, durations, and requisitions. Provenance is retained. A missing posting is considered expired only after a trustworthy complete source snapshot supports that conclusion; failed, truncated, or malformed snapshots cannot establish absence. Manual imports remain unverified unless separately checked.

## Evidence and scoring

Weights are role 30%, analytical/technical 20%, CV evidence 20%, logistics 20%, and sector 10%. Unknown dimensions are excluded and lower certainty. Confirmed hard logistics conflicts cap the score at 3; absent data is not a conflict. Full-time hours alone do not establish a permanent contract. Date precision and supporting source excerpts survive normalization, while ranges, bounds, flexibility, and missing years remain unknown.

CV statements retain their actual level, including foundational knowledge, independent fictitious-data practice, and language proficiency. A skill absent from the CV is not evidenced, rather than proven absent. Any disagreement between search preferences and CV availability remains a review warning until resolved; letters omit disputed availability.

## Application approval

The reviewed web-compose path opens a saved exact draft in the owner's Gmail. Editing invalidates its local review snapshot. Documents must be downloaded and manually attached; final Send happens in Gmail. Opening the link never marks an application sent. The following atomic token flow applies to the optional direct API mode.

The owner reviews the recipient and provenance, subject, body, cover letter, and attachments. Approval hashes those exact contents, expires quickly, and can be consumed once. Any edit invalidates it. The database claims the send atomically before Gmail is called. An interrupted or ambiguous provider response becomes uncertain and is not automatically resent.

No recruiter address is inferred from a naming convention. External portals receive prepared materials and the original link; opening that link never marks submission completed.

## Limits and operations

OCR and legacy DOC conversion are external steps. Public feed coverage is curated; source terms and availability can change. Gateway identity/configuration alone does not prove credits or usable model access. Gmail web compose requires final manual attachments and Send; optional API delivery requires the owner's OAuth client and consent. Every real application needs individual approval. Database and object backups are separate. Deployed behavior and live checks are recorded in [DEPLOYMENT-RECORD.md](DEPLOYMENT-RECORD.md), not inferred from offline test results.
