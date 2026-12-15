# Testing and acceptance evidence

Source tests, actual provider requests, production storage, scheduled execution and Gmail delivery are separate checks. Synthetic fixtures never become Nouhaila's qualifications or real job results.

## Reproducible source checks

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run test:e2e
```

The corrected guest source release `f95096d` passes **121 unit tests** and TypeScript, including provider-assigned workspace identity, credential isolation and public catalogue projection tests. Its [GitHub Actions workflow 49300315172](https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb/actions/runs/49300315172) succeeded. The earlier guest UI source `e00c971` passed **43 browser cases**, with one intentional duplicate viewport skip. Live guest acceptance is being recorded separately below.

The 30 November release passed TypeScript, **104 unit tests**, optimized build and **31 browser cases**, with one intentionally duplicated viewport case skipped. GitHub Actions run [46444707973](https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb/actions/runs/46444707973) records the full release result. The subsequent PDF-runtime fix `c730808` also passed the full workflow in [46655904386](https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb/actions/runs/46655904386).

Tests cover PDF/DOCX extraction with synthetic files, source-supported facts, qualified skills, dates/durations, deduplication, scoring, cache provenance, source transport bounds, queue retries/leases, Paris DST, signed nonces, private public-data projection, exact application approvals, email-token validation, credential encryption and Gmail-compose URL integrity. Owner/public browser mocks also check that secrets are cleared from forms and never appear in URLs.

Browser tests require Chromium. Managed execution environments may need their inherited proxy and CA configuration; keep TLS verification enabled.

The final runtime also passed GitHub Actions 49490703019 with 121 unit tests and 45 browser passes, plus one intentional skip. The production end-to-end guest flow passed on desktop and a mobile viewport.

## Guest workspace acceptance

The guest workflow adds a separate isolation boundary. It was deployed on 14 December 2026 as `dpl_A5uHSqDM8razvEa8bf3MSUVKmHGx`. The owner/public results below remain a dated baseline. Final guest production checks passed on 15 December 2026. The actual browser flow and A/B API checks are recorded in DEPLOYMENT-RECORD.md, including the provider-cache limitation. The repeatable acceptance checklist is:

1. Start two independent browser contexts, create guest A and B, and confirm distinct Supabase sessions with no synthetic internal email displayed.
2. Upload distinct synthetic PDF/DOCX files, review supported excerpts, and confirm each context sees only its own CV, preferences and status. Recheck that the owner’s original CV bytes and metadata remain unchanged.
3. Confirm both guests receive the same original public posting URLs with different private job IDs. No owner evaluation, manual import, saved state, application draft or private field may be copied.
4. Exercise cross-user IDs on CV download/review, saved jobs, evaluation and application routes. Each unauthorized access must fail before provider calls or private data retrieval. Test direct Supabase RLS and private storage access as well as HTTP routes.
5. Confirm missing guest AI keys produce an explicit setup state. Guest requests must never select server Google keys, owner encrypted keys, Gateway OIDC or owner credits. Test key isolation and removal without exposing key material or making a billed request.
6. Confirm all direct Gmail OAuth/approval/send routes reject guests while reviewed web compose uses only the guest’s own saved draft. No email is sent as a test.
7. Verify atomic signup limits, upload/version limits under concurrency, expired-session denial, fair bounded evaluation claims and the active-account capacity cap. A guest refresh must synchronize the catalogue without fetching all providers again.
8. Delete the two synthetic guest workspaces and verify removal of only their private objects and rows. Guest B and the owner must remain intact when A is deleted; scheduled expiry cleanup must never select the owner.

Use synthetic documents and fake application contents for these checks. Do not commit provider keys, session cookies, private CV extracts, storage paths or raw API responses. A passing UI mock does not prove live database isolation.

## Actual production acceptance — owner/public baseline

| Flow | Observed result |
| --- | --- |
| Public dashboard | Real automatic-provider jobs, original links and working filters; no fictional fallback, CV or evaluation data exposed |
| Public browser | Four additional desktop/mobile cases passed against live data, with no private API requests, no JavaScript errors and no page-width overflow |
| Authentication | Real Supabase email-token proof verified, followed by secure HttpOnly cookies and owner-only API access; delivery of login email was not tested |
| Original CV | Private database/profile retrieval and authenticated download matched the supplied original bytes; anonymous private API requests returned 401 |
| PDF/DOCX upload | Both real production POST requests returned HTTP 201; extraction matched local parsing and privately stored bytes matched synthetic fixtures. Temporary artifacts removed; original CV and prior queue/job metadata preserved |
| Saved state | Real save, preparing-status update and removal succeeded; temporary tracking state was cleared |
| Discovery | Parent/per-source histories and actual stored postings; subsequent capped runs retain unseen postings and preserve existing data |
| Schedule | Both native jobs active, signed pg_net worker probe HTTP 200, and actual 16:00/20:00/08:00/12:00 Paris slots recorded across 30 Nov–1 Dec |
| AI readiness | A real synthetic request reported that Gateway account/payment verification is required; no score or tailored letter was fabricated |
| Gmail | Review/invalidation/manual-attachment workflow and URL handoff tested; no actual Google Send or API send performed |

See [DEPLOYMENT-RECORD.md](DEPLOYMENT-RECORD.md) for deployment IDs, counts, timestamps and remaining owner setup. An API key's presence does not itself prove a successful model request. The latest owner CV remains unverified until reviewed in the application.

## Additional connected checks after owner setup

1. Save a private Google key or complete Gateway verification, then pass the synthetic AI test.
2. Review exact CV excerpts and reconcile availability in preferences.
3. Resume blocked work, observe real current-version Gemini scores, evidence and unknown/conflict distinctions.
4. Prepare an English or French letter and inspect every assertion against the reviewed CV.
5. For a known recipient, approve the exact saved draft and manually attach/downloaded documents in Gmail before the owner's final Send. For a portal, use the original application link.

A live send requires separate approval of recipient, contents and attachments. Never send an application as an automated test. Opening Gmail or an external portal does not prove delivery/submission and must not set a fabricated sent status.

## Independent public-source validator

```sh
node --import tsx scripts/validate-sources.ts
```

This queries reviewed employer feeds without a CV or database mutation. Source coverage is curated rather than exhaustive. Counts change; preliminary role/location matches are not Gemini scores or proven internship eligibility. Retention and publication-presence checks are bounded, so partial coverage remains explicit.

## Artifacts

`docs/screenshots/release-public-*.png` shows the actual public release. Older `dashboard-*` screenshots contain clearly labeled fictional data from the earlier demonstration. Private CVs, provider keys, session cookies, signed file URLs and application contents do not belong in committed traces, screenshots, logs or Trello attachments.
