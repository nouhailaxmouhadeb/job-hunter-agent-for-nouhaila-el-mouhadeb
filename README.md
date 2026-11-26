# Job Hunter Agent for Nouhaila El Mouhadeb

A personal workspace for finding a six-month marketing internship in Dubai, with Paris as a second choice. It collects public employer postings, compares them with reviewed CV evidence, and prepares English or French applications for explicit approval.

**Application:** https://job-hunter-agent-for-nouhaila-el-mo.vercel.app
**Private GitHub repository:** https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb

The uploaded CV is the source of truth. No qualification, achievement, recruiter address, or completed application may be invented. The initial search preference is January 2027. The owner must reconcile availability with the reviewed CV before relying on it in an application. The application flags disagreements rather than silently replacing either source.

## Features

- Responsive dark glassmorphism dashboard, source/location/role/score filters, detailed evaluations, saved jobs, application statuses, and search history.
- PDF and Word DOCX extraction, reviewable source excerpts, immutable originals, and separately editable CV improvement proposals.
- Five documented public-source adapters: Lever, Ashby, Greenhouse, SmartRecruiters, and Recruitee XML. Each searches curated employer feeds, preserves original links and logistics, deduplicates conservatively, and reports failures.
- Server collection at **08:00, 12:00, 16:00, and 20:00 Europe/Paris**, independent of an open dashboard, after the native Supabase schedule is installed.
- A durable database evaluation queue with bounded concurrency/retries, version-sensitive caching, and clear blocked states when CV review or AI access is missing.
- Gemini evaluations using a published rubric and verified evidence; English/French letters without invented experience.
- Gmail send-only OAuth, exact message/attachment review, and a one-use approval for every send. External portals receive prepared materials and an application link.
- Supabase Auth, owner authorization, PostgreSQL row-level security, private CV storage, and encrypted OAuth refresh tokens.

## Implementation and activation status

Source code and configured accounts are different kinds of evidence. The [publication record](docs/DEPLOYMENT-RECORD.md) records the last verified deployment and live checks. **The production URL still serves the earlier labeled demonstration while the updated backend awaits release and database activation.**

| Component | Current evidence / remaining activation |
| --- | --- |
| GitHub / Vercel | Existing private repository and published production URL |
| Five job providers | All five public feeds verified live on 26 November 2026; persistence and scheduled execution require the deployed backend and installed cron jobs |
| Supabase | Free integration installed in Vercel and owner Auth account prepared; original CV secured in private storage; application SQL schema, profile row, job persistence, and cron activation remain pending |
| CV | Original PDF stored without overwrite, downloaded bytes matched the original, and anonymous public download was denied; application profile registration awaits migrations and owner review before Gemini |
| Gemini | Gateway OIDC and direct-key transports implemented; real model access/credits must pass the authenticated **Test AI connection** action |
| Gmail | Send-only OAuth and approval code implemented; owner's Google OAuth client and consent remain required; no live application has been sent |

When no backend is configured, the app intentionally shows clearly labeled fictional demonstration fixtures. A configured, signed-out deployment instead loads a public preview of real posting metadata from the five automatic providers only, without owner-supplied manual imports, demo rows, CVs, compatibility evaluations, saved decisions, drafts, recipients, or attachments. Existing screenshots under [docs/screenshots](docs/screenshots/) show fictional demonstration data.

## Stack and architecture

Next.js 16, React 19, TypeScript, Supabase Auth/PostgreSQL/Storage/Cron/Vault/pg_net, Gemini through Vercel AI Gateway or the Google API, and Gmail API. Vercel hosts the web UI and HTTP backend. No separate billed Google Cloud scheduling project is required for the default architecture.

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

1. Install/link Supabase and apply migrations **001–004 in order**, once each.
2. Configure the owner account, application origin, public Supabase URL/key, server secret, and server-only owner ID.
3. Set Supabase's Site URL and authentication callback allowlist; disable public signups.
4. Select Gemini transport. On Vercel, Gateway OIDC needs no provider key but still requires eligible model access/credits. Direct Google access uses a privately configured key.
5. Deploy the application, then install Supabase Cron using the reviewed operator script.
6. Review extracted CV facts and resolve availability; collection and evaluation can then run unattended.
7. Configure Google's Gmail OAuth client and grant send-only consent before reviewing any email application.

Detailed account and activation instructions: [deployment guide](docs/DEPLOYMENT.md) and [owner connection guide](docs/OWNER-SETUP.md).

## Source coverage and limits

The default five providers expose documented public employer feeds without job API keys. They do **not** provide exhaustive searches of every employer on their platforms. Employer boards are allowlisted in source control; optional environment settings may select a subset, never an arbitrary URL. Collection retains at most **20 listings per provider and 100 per run**, prioritizing unseen listings on later runs.

Welcome to the Jungle, Bayt, and GulfTalent remain optional permitted manual-import sources. APEC stays blocked unless written permission is recorded; enabling it permits manual import only. Adzuna is an optional separately licensed adapter. These optional sources are not counted among the five default automatic providers. No CAPTCHA, login restriction, or undocumented endpoint is bypassed. See [source access](docs/SOURCE-ACCESS.md).

## Transparent compatibility scoring

Weights: role alignment **30%**, analytical/technical exposure **20%**, CV skill evidence **20%**, internship logistics **20%**, and sector **10%**. The application calculates a 1–10 score from evidence, rather than accepting a model's arbitrary total.

Unknown dates, duration, or skills make a result provisional. A requested skill absent from the CV is **not evidenced**, rather than proven absent. Confirmed hard conflicts are displayed and cap the score at 3. Foundational knowledge, independent fictitious-data practice, and stated language levels remain qualified. Exclusively content/community work receives lower analytical fit.

## CV and application boundaries

Uploads accept PDF/DOCX up to 4 MB. Password-protected, unreadable, or scanned documents produce actionable errors; OCR and legacy `.doc` conversion are not bundled. Use Word → Save As DOCX or export a text-based PDF. Originals are never overwritten by wording suggestions.

Every application displays the actual recipient and its provenance, subject, body, letter, and attachment set. Editing any of them invalidates approval. An ambiguous Gmail response is marked uncertain for manual review, without automatic resend. A portal link does not imply an application was submitted.

## Checks and publishing

```sh
npm run typecheck
npm test
npm run build
npm run test:e2e
```

The latest source review passed **86 unit tests**, TypeScript, production build, and **25 browser cases** (plus one intentional duplicate skip). These source checks do not establish live backend activation; see [testing](docs/TESTING.md). Synthetic tests never represent real opportunities or send application emails.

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
| GitHub private repository | Usually $0 within account limits |
| Vercel Hobby | $0 for eligible personal use within plan limits |
| Supabase Free | $0 within quotas; database/storage limits and inactivity pausing apply |
| Supabase Cron / Vault / pg_net | Uses the project's database resources; no separate Google Scheduler account required |
| Gemini via Gateway or Google API | Usage dependent; credits, model eligibility, billing, and data-processing terms must be checked |
| Gmail API / Google OAuth client | Usually no separate API charge at personal volume; Gmail sending limits and OAuth rules apply |
| Optional plans, domains, job-data licences, OCR | Separate, only if selected |

A **$1 USD monthly project budget** was configured in Vercel AI Gateway to constrain the pilot. It does not purchase credits or enable auto top-up, and requests crossing a limit can create a small overrun. Direct Google API usage is outside that Gateway budget. At the checked Gemini 3.1 Flash-Lite rates ($0.25/M input and $1.50/M output tokens), 1,000 assessments of 5,000 input + 1,000 output tokens would be about $2.75 before letters, retries, taxes, or provider changes; the current $1 pilot budget would stop earlier. Free hosting does not make AI usage permanently free.

## Security and operations

Keep service keys, encryption keys, OAuth secrets, and scheduler credentials server-side. Public Supabase keys rely on RLS; never expose service credentials with `NEXT_PUBLIC_`. Use the exact owner allowlist and private document bucket. Avoid CV contents, access tokens, email bodies, and signed attachment URLs in logs. Treat posting text as untrusted data.

Database and stored CV objects need separate backups. The owner can delete unreferenced CV originals and metadata versions; application-linked files are protected against accidental deletion. Disconnecting Gmail removes stored credentials. This is a personal single-owner application, not a general public sign-up service.

## Professor / Trello submission

Under section 4 of the challenge, put **both URLs and Nouhaila El Mouhadeb's full name in the comments of the designated Trello card**, or attach both links to that same card with names containing the full student name. Do not create a separate submission card. Use the [Trello template](docs/TRELLO-SUBMISSION.md), retaining the actual integration status. The professor needs access to the private GitHub repository to review the code; no collaborator invitation has been sent.
