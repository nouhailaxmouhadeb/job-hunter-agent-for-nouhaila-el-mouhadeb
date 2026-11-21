# Verification

Tests are separated into offline code checks, browser interaction checks, and live integration checks. Passing one category does not prove the others. No fixture should be reported as a real job result.

## Local commands

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run test:e2e
```

For a missing browser runtime, install a compatible Playwright Chromium using the project's runner, then rerun the browser suite. If the `tsx` CLI cannot create its IPC socket in a restricted sandbox, the equivalent unit-test invocation is `node --import tsx --test --test-isolation=none tests/*.test.ts`. The `check` script runs type checking, unit tests, and a production build. CI runs the same offline checks without secrets.

## Offline coverage

Use meaningful cases for:

- Scoring: missing information versus a confirmed conflict, hard-conflict caps, evidence coverage, and deterministic totals.
- Deduplication: tracking parameters, distinct requisitions, and differing locations.
- Scheduling: Paris winter/summer offsets, date boundaries, and duplicate slots.
- Approval: edited contents invalidate approval; expiration and one-use behavior prevent replay.
- Input handling: malformed documents/URLs, excessive lengths, unsupported file types, and missing configuration.

Test fixtures must be synthetic and contain no CV, credentials, or recruiter information.

## Browser acceptance

Verify the dashboard at desktop and mobile widths, including:

1. Navigation, job filters, and a result-empty state.
2. Job details, explanation, uncertainty labels, and source attribution.
3. Saved jobs and application status changes.
4. Preferences edits and persistence behavior.
5. Explicit demo labels and disconnected-service states.
6. CV upload/verification when private authentication is configured.
7. Application editing, approval invalidation, and prevention of unapproved sending.
8. Keyboard access, focus visibility, dialog dismissal, and no horizontal mobile overflow.

A browser test must never click a real send action using a live Gmail account.

## Live acceptance checklist — requires owner accounts

| Integration | Evidence required |
| --- | --- |
| Supabase | Owner-only sign-in, another identity rejected, RLS active, private object access denied anonymously |
| CV | A real owner-supplied PDF/DOCX extracts correctly, facts reviewed, original object preserved |
| Adzuna | Authorized real query, correct attribution and source URL, no fixture substitution |
| Gemini | Verified CV and live posting return evidence-grounded assessment; no unsupported achievements |
| Gmail | OAuth connection succeeds and can be disconnected; a separately approved controlled test message is sent once |
| Scheduler | Authenticated service invocation succeeds while dashboard is closed; invalid identity rejected; slot recorded once |
| Deployment | Production URL loads, private API access requires auth, configured secrets are absent from client code |

Also simulate provider rate limits/timeouts. Partial failures must remain visible and must not erase successful source data. Missing search results must not automatically expire a listing.

## Verification record

The final handoff should record the commands actually run, their result, the tested deployment URL and revision, and any untested live integrations. This document is a procedure, not a claim that all checks have passed.

Recorded on 20 November 2026:

| Check | Result |
| --- | --- |
| `npm test` using Node 24 and `--test-isolation=none` | 39 tests passed, zero failed, zero skipped |
| TypeScript check and production build | Passed in the preparation workspace |
| `npm audit --omit=dev --audit-level=high` | 0 known production dependency vulnerabilities reported |
| Browser interaction QA | In progress; record actual outcomes separately |
| Live Supabase, owner CV, Gemini, Gmail, Adzuna, Scheduler/Tasks | Not verified; owner credentials and service setup required |
| GitHub/Vercel publication | Pending account connection and actual deployment |

The audit checked the current lockfile against npm's advisory service. It is a point-in-time dependency result, not a guarantee of application security. The equivalent direct unit-test command includes `--test-isolation=none` so the actual subtests run in this restricted execution environment.

No live application email was sent. Production URLs must be filled after actual deployment.


## Verified local handoff — 20 November 2026

- `npm run check`: passed TypeScript, all **39 unit tests**, and the optimized production build.
- Browser suite: **19 passed, 1 intentionally skipped**. The skipped mobile case duplicates the desktop-driven 320/768/1024/1440px viewport sweep.
- The browser suite covers the disconnected demonstration, filters, persistent saved jobs/preferences, detail focus trapping, application/CV demo guards, source/schedule states, and private API cache/auth checks. It does not prove configured Supabase, Gemini, Gmail, or cloud jobs work in production.
- Final desktop/mobile screenshots are under `docs/screenshots/`; a separate two-case screenshot smoke passed after hiding the development indicator.
- Production dependency audit: **0 known vulnerabilities** reported by `npm audit --omit=dev --audit-level=high`.
- `bash -n scripts/*.sh`: passed.
- Synthetic PDF/DOCX fixtures are test documents, not Nouhaila’s CV.
- Posting metadata tests preserve month/day precision and keep ambiguous dates/durations unknown.
- Live CV parsing through authenticated storage, proposal generation/approval, Gemini scoring, Gmail OAuth/send, Adzuna access, SQL/RLS execution, cloud queue/scheduler, and GitHub/Vercel publication still require account setup and live verification. No real email was sent.

The final browser rerun also passed against the optimized production server: 19 passed, 1 intentional duplicate skip, in 34.7 seconds. The tested source includes conservative posting-detail extraction and editable/approvable CV proposals; provider-dependent proposal generation still requires live credentials.

## Public Vercel verification — 21 November 2026

The deployed production demonstration at https://job-hunter-agent-for-nouhaila-el-mo.vercel.app passed the same browser suite: **19 passed, 1 intentional duplicate viewport skip, in 33.3 seconds**. Anonymous navigation, filters, saved state, job details, mobile widths, CV/send demo guards, and private API response behavior were verified on the public host.

The managed test environment required its configured HTTPS proxy and provided CA in Chromium's trusted certificate store. TLS verification remained enabled. An initial browser attempt failed because that environment configuration was missing; it did not reach the application. After configuring the environment, the full public-host suite passed without an application code change.

This verifies the published demonstration. It does not verify activated Supabase, Gemini, Gmail, job-source accounts or scheduled jobs, which remain unconfigured.
