# Testing and acceptance evidence

Offline tests verify implementation. Live provider requests, database persistence, scheduled executions, and approved Gmail sends are distinct checks. Synthetic CVs and demo fixtures are never presented as Nouhaila's qualifications or live jobs.

## Commands

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Unit tests use `node --import tsx --test --test-isolation=none tests/*.test.ts`. Browser tests need a Playwright-compatible Chromium installation. Local Linux may use `/usr/bin/chromium`; CI should install the configured browser. A remote execution environment may need its supplied HTTPS proxy and CA; keep certificate verification enabled.

## Source review — 26 November 2026

- **86 unit tests, TypeScript, and the optimized production build passed** after the five-source/native-queue/AI-provider review.
- Tests cover real synthetic PDF/DOCX extraction, unsupported fact rejection, qualified skills, dates/durations, deduplication, scoring, current-version visibility, public-data projection, bounded source transport, queue leases/retries/blocked states, HMAC replay protection, Paris DST, and exact application approvals.
- New browser tests use synthetic public/owner API responses to check that signed-out visitors do not request private APIs, cannot open CV/saved/application data, and never receive fictional fallback jobs after a live feed error. They also cover visible blocked-queue states and persistence errors.
- The current browser review passed **25 cases**, with one intentional duplicated viewport skip. It includes public/owner synthetic API states and existing demo regressions; it does not prove connected Supabase, Gemini, Gmail, or cron operation.

GitHub Actions run [45888893443](https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb/actions/runs/45888893443) succeeded for source commit `0842185acf885c29f5cce64dc3809b1718a6c9d8`: TypeScript, all 86 unit tests, optimized build, and the full browser suite (**25 passed, 1 intentional duplicate skip**, 45.8s). It verifies the source implementation; it does not activate the hosted backend.

## Live public-source validation

On 26 November 2026 at approximately 19:51 UTC, all configured boards completed without HTTP errors:

| Source | Public records | Preliminary role/location matches |
| --- | ---: | ---: |
| Lever | 41 | 7 |
| Ashby | 297 | 40 |
| Greenhouse | 326 | 19 |
| SmartRecruiters | 363 | 26 |
| Recruitee XML | 52 | 10 |

Run the validator without a CV or database write:

```sh
node --import tsx scripts/validate-sources.ts
```

In a managed environment, use its inherited proxy/CA configuration (Node 24 may require `NODE_USE_ENV_PROXY=1`). A network-path failure is not itself a provider-permission conclusion. These feeds are curated employer boards and counts can change. Matches are not Gemini scores, stored jobs, or proven internship compatibility.

## Connected acceptance checklist

| Flow | Required evidence |
| --- | --- |
| Public preview | Only real automatic-provider metadata, original links and source times; no manual imports, demo rows, CV/evaluation/owner/draft fields; configured errors remain errors |
| Private API | Anonymous 401, wrong-owner 403, owner-only CV download and operations, private/no-store responses |
| CV | Actual PDF/DOCX parsed faithfully, original stored privately, reviewed exact excerpts retained, failed parsing never fabricates facts |
| Evaluation | Successful real Gemini call, evidence-supported score, qualified skill levels, unknowns separate from conflicts, current CV/preferences/model provenance |
| Queue | Real pending work claimed and completed; credits/review failures visibly blocked; no endless retry or fabricated score |
| Source persistence | Real parent/per-source histories, duplicate protection, failures preserve prior jobs, trustworthy expiry checks |
| Schedule | Both installed cron jobs, authenticated HTTP completion and actual search history while dashboard closed; correct Paris slot |
| Drafts | English/French materials use verified facts and omit disputed availability; original CV remains unchanged |
| Gmail | Owner OAuth consent, encrypted refresh token, exact reviewed recipient/content/attachments and separately approved live test |
| GitHub/Vercel | Actual repository/deployment URLs, reviewed source commit, successful production build, public alias and protected private data |

Never send a real application as an automated test. A prepared draft, approval UI test, generated OAuth link, cron request ID, or configured API key does not prove a live send/execution succeeded. No live application email has been sent by this implementation session.

## Historical published demonstration

The 21 November 2026 production demo passed 19 desktop/mobile browser cases with one intentional duplicated viewport skip. The earlier local suite contained 39 unit tests; screenshots under `docs/screenshots/` show fictional demo data. These historical checks remain useful but do not describe the current backend's activation. The earlier dependency audit reported zero known production vulnerabilities at that time; it is a point-in-time result, not a permanent guarantee.

The protected preview for commit `0842185` reached Vercel READY on 26 November 2026. That confirms build/hosting, not database, model, scheduler, or Gmail execution. It was not promoted to the public production alias. See [DEPLOYMENT-RECORD.md](DEPLOYMENT-RECORD.md) for the current deployment and connected-service evidence.
