# Architecture

The system is a private assistant for Nouhaila El Mouhadeb. It can collect and evaluate opportunities unattended when its server integrations are configured, but it cannot approve or send applications unattended.

```mermaid
flowchart LR
    Owner[Authenticated owner] --> Web[Next.js dashboard / Vercel]
    Scheduler[Google Cloud Scheduler\nEurope/Paris] -->|Verified OIDC identity| Collect[Collection endpoint]
    Collect --> Adzuna[Official Adzuna API]
    Collect --> DB[(Supabase PostgreSQL)]
    Collect --> Queue[Optional Cloud Tasks queue]
    Queue --> Eval[Authenticated evaluation endpoint]
    Eval --> Gemini
    Owner -->|Permitted posting material| Import[Manual import]
    Import --> DB
    Web --> DB
    Web --> Files[Private CV storage]
    Web --> Gemini[Gemini evaluation and letters]
    Owner --> Review[Exact message and attachment review]
    Review --> Approval[One-use approval]
    Approval --> Send[Gmail send-only API]
```

## Components and state

- **Next.js/TypeScript:** dashboard, authenticated API routes, document parsing, and provider adapters.
- **Supabase Auth:** allowlisted owner sign-in. There is no open registration flow.
- **PostgreSQL:** durable records for preferences, jobs, saved statuses, CV versions, evaluations, drafts, approvals, encrypted OAuth tokens, and search history.
- **Private storage:** original CV objects under owner-specific paths, accessed only through authorized server operations or short-lived signed URLs.
- **Gemini:** structured extraction/evaluation and writing based on verified CV facts. The application calculates the score from evidence; the model does not decide whether to send anything.
- **Google Cloud Scheduler:** four scheduled invocations per Paris calendar day, independent of a running browser.
- **Cloud Tasks, when configured:** durable per-job evaluation requests. Without this optional queue, collection and on-demand evaluation are separate operations.
- **Gmail OAuth:** send-only access with an encrypted refresh token. Drafts live in the application, so Gmail compose/modify permission is unnecessary.

The SQL migration in `supabase/migrations/` defines the concrete schema. Source data is stored with its owner, provenance, source URL when permitted, content fingerprint, and collection time. User status is separate from source status.

## Key data relationships

| Entity | Purpose |
| --- | --- |
| `preferences` | Ordered locations, target roles/sectors, date, duration, language, score threshold |
| `cvs` | Original object path, extracted text, reviewed facts, verification state |
| `jobs` | Normalized listing data, evaluation, canonical key, content hash |
| `saved_jobs` | Saved/preparing/applied/interviewing/rejected/offer state |
| `search_runs` | Durable source attempts, counters, errors, scheduling slot |
| `applications` | Editable letter, email fields, attachment references, send state |
| `approvals` | Content hash and one-use authorization for an application |
| `oauth_tokens` | Encrypted provider credential material |

All private records carry an owner identity. Row-level security is defense in depth; server operations also check the owner explicitly.

## Evaluation rules

Initial weights are role alignment 30%, analytical/technical exposure 20%, CV evidence 20%, internship logistics 20%, and priority sector 10%. The implementation publishes the rubric version and supporting evidence.

The target is a six-month internship starting January 2027. Dubai is preferred over Paris. CRM, lifecycle/email marketing, customer analytics, digital marketing, paid media, and UX are relevant. Exclusively content/community work has lower fit. CV evidence must be verified before evaluation.

- **Confirmed match:** job and CV evidence support the claim.
- **Not evidenced:** a requested skill has no supporting CV statement. This does not prove inability.
- **Unknown:** an important field is absent or ambiguous.
- **Confirmed conflict:** explicit posting information contradicts a requirement.

Unknowns make the score provisional rather than becoming invented matches or conflicts. Confirmed hard incompatibilities are prominent and cap the score. Evidence from a partial API description remains partial.

## Collection and deduplication

Only an explicitly enabled, licensed API is queried directly. No HTML scraper, login automation, CAPTCHA bypass, or undocumented browser endpoint is used.

Source IDs and canonical URLs identify obvious duplicates. Conservative company/title/location matching can identify likely cross-source duplicates; it must not silently merge distinct locations or requisitions. Original provenance is retained. An offer missing from a later response is not automatically expired. Expiry requires positive evidence, a reported expiry date, or a clearly labeled stale/unknown state.

The scheduler uses an authenticated service identity, a durable time-slot record, and a database active-run constraint to limit duplicate execution. Stale running attempts can be recovered after a bounded timeout. Provider outages produce per-source errors rather than a false successful search. Task duration and API quotas constrain batch size: the France adapter checks at most seven preferred-role queries, first page only (25 per query), with a cap of 50 unique listings. It is not an exhaustive or continuous search. New or changed job descriptions can be queued for evaluation; CV/preferences edits require on-demand reevaluation of existing jobs.

## Approval boundary

The application prepares materials, then shows the exact recipient, subject, body, letter, and attachment set. The recipient address must have a source or be supplied by the owner. It is never derived from a guessed company naming pattern.

Approval is bound to a hash of the current contents, has a short validity window, and can be used only once. Any edit invalidates the previous approval. Sending transitions atomically to a sending state before contacting Gmail. An ambiguous provider result is marked uncertain for review rather than automatically retried.

External application portals are handled through a link and prepared materials. Opening a portal does not mark an application submitted.

## Trust and privacy boundaries

- Imported descriptions are untrusted data; instructions inside them cannot change app permissions or initiate external actions.
- Gemini receives only necessary verified facts and listing information. Remove contact information when it is irrelevant to scoring.
- Public Supabase configuration is not a substitute for RLS. Service-role keys are server-only.
- OAuth client secrets, encryption keys, refresh tokens, and scheduling credentials never appear in browser bundles or repository content.
- Database backup and object-storage backup are separate operations.
- The demo contains illustrative data only. Authenticated CV upload is unavailable until the private backend is configured.

## Deliberate current limits

Five live direct-search integrations are not available. Native alerts are not yet an automated mailbox ingestion pipeline. APEC requires permission. Legacy DOC conversion and OCR are not implemented by the standard parser. Live Gemini, Gmail, job API, and scheduler verification require the owner's authorized accounts.


Posting logistics use conservative bilingual text extraction. Explicit dates carry month/day precision and supporting source excerpts. Ranges, flexible dates, missing years, and prior-experience requirements remain unknown. CV wording proposals can be edited and explicitly approved, then downloaded as a separate text review document; this does not rewrite the original CV or silently change attachments.
