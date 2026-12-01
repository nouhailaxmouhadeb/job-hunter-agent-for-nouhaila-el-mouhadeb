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

The 30 November release passed TypeScript, **104 unit tests**, optimized build and **31 browser cases**, with one intentionally duplicated viewport case skipped. GitHub Actions run [46444707973](https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb/actions/runs/46444707973) records the full release result. The subsequent PDF-runtime fix `c730808` also passed the full workflow in [46655904386](https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb/actions/runs/46655904386).

Tests cover PDF/DOCX extraction with synthetic files, source-supported facts, qualified skills, dates/durations, deduplication, scoring, cache provenance, source transport bounds, queue retries/leases, Paris DST, signed nonces, private public-data projection, exact application approvals, email-token validation, credential encryption and Gmail-compose URL integrity. Owner/public browser mocks also check that secrets are cleared from forms and never appear in URLs.

Browser tests require Chromium. Managed execution environments may need their inherited proxy and CA configuration; keep TLS verification enabled.

## Actual production acceptance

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
