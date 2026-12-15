# Job Hunter Agent for Nouhaila El Mouhadeb

A job-search assistant created for Nouhaila El Mouhadeb, with private visitor workspaces. The default search targets a six-month marketing internship in Dubai, with Paris as a second choice. Each workspace can review its own CV, edit preferences, evaluate a shared catalogue of public employer postings, and prepare English or French applications for explicit approval.

**Application:** https://job-hunter-agent-for-nouhaila-el-mo.vercel.app
**Source repository:** https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb

Each uploaded CV is the source of truth for its own workspace. No qualification, achievement, recruiter address, or completed application may be invented. The initial search preference is January 2027. The owner must reconcile availability with the reviewed CV before relying on it in an application. The application flags disagreements rather than silently replacing either source.

## Features

- Responsive dark glassmorphism dashboard, source/location/role/score filters, detailed evaluations, saved jobs, application statuses, and search history.
- PDF and Word DOCX extraction, reviewable source excerpts, immutable originals, and separately editable CV improvement proposals. Visitors can start a private, browser-bound workspace without an email registration.
- A shared real job catalogue with separate CVs, preferences, scores, saved decisions, and application drafts for every workspace. Guest workspaces use their own Gemini key; they cannot use Nouhaila’s credentials or Gmail connection.
- Five documented public-source adapters: Lever, Ashby, Greenhouse, SmartRecruiters, and Recruitee XML. Each searches curated employer feeds, preserves original links and logistics, deduplicates conservatively, and reports failures.
- Server collection at **08:00, 12:00, 16:00, and 20:00 Europe/Paris**, independent of an open dashboard, with the installed native Supabase schedule.
- A durable database evaluation queue with bounded concurrency/retries, version-sensitive caching, and clear blocked states when CV review or AI access is missing.
- Gemini evaluations using a published rubric and verified evidence; English/French letters without invented experience.
- Reviewed Gmail web compose: approve the exact saved draft, download the CV/letter, attach them manually in Gmail, and perform the final Send there. Optional send-only OAuth retains one-use content approval for API sends. External portals receive prepared materials and an application link.
- Supabase Auth, workspace authorization, PostgreSQL row-level security, private CV storage, and encrypted OAuth refresh tokens and workspace Google keys. Guest access expires after seven days of inactivity; users can explicitly delete their own guest workspace.

## Implementation and activation status

The public application serves **real job postings**. The **Use my CV** guest workflow was deployed on **14 December 2026**. Production guest CV upload, private isolation, shared searches and deletion were verified on 15 December 2026. The [release record](docs/DEPLOYMENT-RECORD.md) separates verified operation from account setup still required.

| Component | Verified operation / remaining setup |
| --- | --- |
| Job discovery | Five documented public providers, persistent deduplicated postings, filters, source links and search history; 137 public postings returned on 14 December 2026 |
| Server scheduling | Native Supabase jobs installed; a fresh 12:00 Europe/Paris run completed on 14 December, finding 101 postings and adding one |
| Owner workspace | Owner token verification, secure HttpOnly session cookies, private CV retrieval/download integrity, saved jobs and tracking status verified in production |
| Guest workspaces | **Use my CV** is deployed: browser-bound private sessions, own CVs and shared public job catalogue. PDF/DOCX uploads, independent accounts, private tracking and deletion verified in production |
| CV | Original stored privately and registered in the application; extracted facts still require owner review before Gemini use |
| Gemini | Structured scoring/letters, Gateway OIDC, and encrypted owner Google key setup implemented; the live readiness check is blocked by Gateway account/payment verification, and no owner key was present at acceptance |
| Gmail | Reviewed web-compose workflow and attachment downloads implemented/tested; final attachment and Send are manual in Gmail. Optional API OAuth is not configured; no actual application email has been sent |
| GitHub access | Public repository and descriptive history; public visibility verified on 14 December 2026 |

The indexed count changes over time. It does not mean every posting is a suitable internship: contract/date gaps and confirmed conflicts are evaluated separately. Bounded coverage can produce a partial search status even when all five providers return data.

When no backend is configured locally, the app shows clearly labeled fictional demonstration fixtures. Production instead exposes only original public posting fields from the five automatic providers. CVs, compatibility evaluations, saved decisions, drafts, recipients, attachments, manual imports, and demo rows are excluded from anonymous discovery.

![Real public job feed on desktop](docs/screenshots/release-public-desktop.png)

Actual public-release screenshots are labeled `release-public-*`; the older `dashboard-*` images contain fictional demonstration data.

## Stack and architecture

Next.js 16, React 19, TypeScript, Supabase Auth/PostgreSQL/Storage/Cron/Vault/pg_net, Gemini through Vercel AI Gateway or the Google API, and Gmail web compose with an optional Gmail API mode. Vercel hosts the web UI and HTTP backend. No separate billed Google Cloud scheduling project is required for the default architecture.

See [architecture](docs/ARCHITECTURE.md), [source access](docs/SOURCE-ACCESS.md), and [deployment](docs/DEPLOYMENT.md).

## Local setup

Use Node.js 24, npm, and Git:

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. Without service configuration, this is the labeled offline demonstration. Keep `.env.local`, CVs, and credentials out of Git.

For connected operation:

1. Install/link Supabase and apply migrations **001–011 in order**, once each. Register the configured owner in `workspace_accounts` before enabling the active-workspace RLS guard.
2. Configure the owner account, application origin, public Supabase URL/key, server secret, encryption key, and server-only owner ID. The same server-controlled setup provisions bounded guest identities; no visitor identity is accepted from request JSON.
3. Set Supabase's Site URL and callback allowlist; disable public signups. An app-only original email-link verification fallback is available when a redirect is misconfigured.
4. Select the owner’s Gemini access. Gateway OIDC requires eligible credits/account verification. Alternatively, save a Google AI Studio key in the authenticated Settings panel; it is encrypted server-side and explicitly selects direct Gemini. A server environment key is also supported for the configured owner only. Every guest must save a separate Google key in their own workspace; guests never fall back to server or owner credentials.
5. Deploy the application, then install Supabase Cron using the reviewed operator script.
6. Review extracted CV facts and resolve availability; collection and evaluation can then run unattended.
7. Use the reviewed Gmail web-compose workflow for manual final sending. Optional Gmail API OAuth and sending remain restricted to the configured owner; guests use their own browser Gmail session and manually attach documents and send.

## Using a visitor workspace

Choose **Use my CV** on the public page, read the private-workspace notice, and start a guest workspace. Upload a PDF or DOCX, review the extracted facts, and confirm only source-supported information. The workspace receives the same permitted public catalogue as the owner, with different internal job IDs and no copied owner scores or notes. Its preferences, saved jobs, evaluations and drafts are private.

Guest sessions are tied to the current browser and expire after **seven days of inactivity**. Clearing cookies or changing browsers loses access; there is no guest email recovery. Download any materials you want to keep. The workspace deletion control removes the guest account and its private documents. Expired workspaces are removed by bounded scheduled cleanup.

The pilot allows at most **50 stored guest workspaces**, including expired accounts awaiting cleanup. Guest creation is rate-limited to **eight attempts per IP per hour** and **30 attempts globally per day** using a keyed IP digest, rather than a stored raw address. Each guest can retain **two original CVs and 20 CV versions**; atomic reservations also bound concurrent uploads. The shared catalogue contains at most 300 public postings and does not create an unrestricted job-site crawler per visitor.

Visitors can browse and save jobs without an AI key. Compatibility scoring and tailored letters require the visitor’s own Google AI Studio key and a reviewed CV. Google’s quota, billing and data terms apply to that visitor’s key. A missing key produces a setup state rather than a fabricated score.

Detailed account and activation instructions: [deployment guide](docs/DEPLOYMENT.md) and [owner connection guide](docs/OWNER-SETUP.md).

## Source coverage and limits

The default five providers expose documented public employer feeds without job API keys. They do **not** provide exhaustive searches of every employer on their platforms. Employer boards are allowlisted in source control; optional environment settings may select a subset, never an arbitrary URL. Collection retains at most **20 listings per provider and 100 per run**, prioritizing unseen listings on later runs.

Welcome to the Jungle, Bayt, and GulfTalent remain optional permitted manual-import sources. APEC stays blocked unless written permission is recorded; enabling it permits manual import only. Adzuna is an optional separately licensed adapter. These optional sources are not counted among the five default automatic providers. No CAPTCHA, login restriction, or undocumented endpoint is bypassed. See [source access](docs/SOURCE-ACCESS.md).

## Transparent compatibility scoring

Weights: role alignment **30%**, analytical/technical exposure **20%**, CV skill evidence **20%**, internship logistics **20%**, and sector **10%**. The application calculates a 1–10 score from evidence, rather than accepting a model's arbitrary total.

Unknown dates, duration, or skills make a result provisional. A requested skill absent from the CV is **not evidenced**, rather than proven absent. Confirmed hard conflicts are displayed and cap the score at 3. Foundational knowledge, independent fictitious-data practice, and stated language levels remain qualified. Exclusively content/community work receives lower analytical fit.

## CV and application boundaries

Uploads accept PDF/DOCX up to 4 MB. Password-protected, unreadable, or scanned documents produce actionable errors; OCR and legacy `.doc` conversion are not bundled. Use Word → Save As DOCX or export a text-based PDF. Originals are never overwritten by wording suggestions.

Every application displays the actual recipient and its provenance, subject, body, letter, and attachment set. Editing any of them invalidates approval. Web compose opens only an explicitly reviewed saved draft: download and manually attach its CV/letter, then perform the final Send in Gmail. Opening the link never marks the application sent. For optional API sending, an ambiguous response is marked uncertain without automatic resend. A portal link does not imply submission.

## Checks and publishing

```sh
npm run typecheck
npm test
npm run build
npm run test:e2e
```

The guest runtime `f95096d` passes **121 unit tests** and TypeScript, with a successful [GitHub Actions workflow 49300315172](https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb/actions/runs/49300315172). The earlier guest UI run passed **43 local browser cases**, with one intentional duplicate viewport skip. Successful live guest acceptance and the final 121-unit-test release are recorded independently in [testing](docs/TESTING.md) and the [release record](docs/DEPLOYMENT-RECORD.md). The earlier owner/public release passed 104 unit tests, 31 browser cases and four further anonymous production cases. Synthetic fixtures never represent real opportunities or send application emails.

```sh
gh auth login
./scripts/publish-github.sh
npx vercel@latest login
./scripts/deploy-vercel.sh
```

The GitHub helper creates a private repository by default and will not overwrite an unrelated origin. Configure production secrets in Vercel and redeploy after changes. GitHub auto-deployment is not implied by a direct API upload.

## Accounts and potential costs

| Service | Personal pilot |
| --- | --- |
| GitHub public repository | Usually $0 within account limits |
| Vercel Hobby | $0 for eligible personal use within plan limits |
| Supabase Free | $0 within quotas; database/storage limits and inactivity pausing apply |
| Supabase Cron / Vault / pg_net | Uses the project's database resources; no separate Google Scheduler account required |
| Gemini via Gateway or Google API | Usage dependent; guests supply their own Google key and pay any usage attributable to that key. Owner Gateway credits are not shared |
| Gmail web compose / optional API | Web compose uses the visitor’s own browser Gmail session; optional owner API mode has sending limits and OAuth rules |
| Optional plans, domains, job-data licences, OCR | Separate, only if selected |

A **$1 USD monthly project budget** was configured in Vercel AI Gateway to constrain the pilot. It does not purchase credits or enable auto top-up, and requests crossing a limit can create a small overrun. Direct Google API usage is outside that Gateway budget. At the checked Gemini 3.1 Flash-Lite rates ($0.25/M input and $1.50/M output tokens), 1,000 assessments of 5,000 input + 1,000 output tokens would be about $2.75 before letters, retries, taxes, or provider changes; the current $1 pilot budget would stop earlier. Free hosting does not make AI usage permanently free.

## Security and operations

Keep service keys, encryption keys, OAuth secrets, and scheduler credentials server-side. Public Supabase keys rely on RLS; never expose service credentials with `NEXT_PUBLIC_`. Preserve the exact primary-owner identity and validate every guest against its active workspace record. Scope all private queries to the authenticated workspace ID and keep documents in the private bucket. Avoid CV contents, access tokens, email bodies, and signed attachment URLs in logs. Treat posting text as untrusted data.

Database and stored CV objects need separate backups. The owner can delete unreferenced CV originals and metadata versions; application-linked files are protected against accidental deletion. Disconnecting Gmail removes stored credentials. Guest signup is server-provisioned and bounded for this pilot. It does not expose a general registration API, allow other owner accounts, or share private provider credentials. Keep public Supabase signup disabled.

## Professor / Trello submission

Under section 4 of the challenge, put **both URLs and Nouhaila El Mouhadeb's full name in the comments of the designated Trello card**, or attach both links to that same card with names containing the full student name. Do not create a separate submission card. Use the [Trello template](docs/TRELLO-SUBMISSION.md), retaining the actual integration status. The repository is public; visibility was verified on 14 December 2026. Keep the actual AI activation status in the submission rather than claiming unverified live scores or sent applications.
