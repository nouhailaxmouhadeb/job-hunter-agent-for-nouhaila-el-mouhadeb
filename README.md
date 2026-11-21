# Job Hunter Agent for Nouhaila El Mouhadeb

A private personal workspace for finding a six-month marketing internship starting in January 2027, with Dubai first and Paris second. The application organizes opportunities, compares verified CV evidence with job requirements, and prepares English or French applications for human approval.

**Published demonstration:** [https://job-hunter-agent-for-nouhaila-el-mo.vercel.app](https://job-hunter-agent-for-nouhaila-el-mo.vercel.app). Vercel production deployment is ready. Real CV, AI, Gmail and scheduled-source integrations are not activated; sample listings are fictional. **Private source repository:** [https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb](https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb). The professor will need repository access if they are not already authorized; no collaborator invitation has been sent.

**The uploaded CV is the source of truth. No qualification, achievement, recruiter email, or completed application may be invented. Every Gmail application requires a separate explicit approval.**

Desktop and mobile previews: [dashboard](docs/screenshots/dashboard-desktop.png) · [mobile](docs/screenshots/dashboard-mobile.png). These screenshots contain fictional demonstration data.

## What is included

- A responsive dark dashboard with CV review, editable preferences, job filters, detailed evaluations, saved jobs, application preparation, and collection history.
- PDF and DOCX text extraction with an explicit review step. Original CV files are retained separately from proposed edits. Legacy DOC and scanned PDFs require conversion/OCR as described below.
- A transparent weighted scoring rubric, supporting evidence, and separate labels for missing information and confirmed conflicts.
- An official Adzuna API adapter, cautious deduplication, manual import of permitted posting material, and source health reporting.
- Server-side scheduled collection at 08:00, 12:00, 16:00, and 20:00 in `Europe/Paris`, after Google Cloud Scheduler is configured.
- Gemini-assisted evaluation and application drafting, with service configuration checks.
- Gmail send-only OAuth and an approval workflow that binds approval to the exact draft and attachments.
- Supabase authentication, PostgreSQL row-level security, private document storage, and encrypted OAuth credentials.

## Demonstration versus production

| Area | Demonstration | Connected production |
| --- | --- | --- |
| Job cards | Clearly labeled fictional fixtures | Authorized source data and user-imported postings |
| CV facts | No real CV is supplied with the project | Extracted text reviewed and verified by the owner |
| Compatibility | Illustrative fixture evaluations | Gemini evidence and deterministic rubric calculation |
| Gmail | No email is sent | Owner OAuth connection and approval for each message |
| Schedule | Schedule configuration is shown | Cloud Scheduler invokes the authenticated endpoint |
| Services | Setup state is visible | Real configured credentials, database, and permissions |

A working dashboard does not by itself prove that source accounts, Gemini, Gmail, or scheduling are connected. Do not submit demo cards as real search results.

## Source-access limits

The five-source shortlist is Welcome to the Jungle, APEC, Bayt, GulfTalent, and Adzuna. **Only Adzuna has an implemented direct-search API integration.** The other sites are not scraped. Native alert delivery is controlled by each source; checking an inbox four times daily does not create four fresh searches of the source.

APEC remains blocked until the relevant permission is obtained. Its terms restrict automated capture and linking. Other alert-backed sources require a permitted ingestion path before they can become automated integrations. The current application does not claim five active direct-search sources. See [source access](docs/SOURCE-ACCESS.md) for primary-source references, limitations, and replacement candidates.

## Stack

Next.js 16, React 19, TypeScript, Supabase Auth/PostgreSQL/Storage, Gemini API, Gmail API, Google Cloud Scheduler, and an optional Cloud Tasks evaluation queue. Vercel hosts the dashboard and HTTP backend. Scheduled processing runs independently of the browser.

See [architecture](docs/ARCHITECTURE.md) for the data model, trust boundaries, score calculation, and application approval controls.

## Local setup

Requirements: Node.js 24, npm, Git, and a Supabase project for private data operations. Connected evaluation and sending additionally need Gemini and Google OAuth configuration.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. The dashboard can show its clearly labeled demonstration without configured external services. Configure credentials locally to exercise private production operations; never commit `.env.local`.

For connected operation:

1. Create a Supabase project and apply the SQL under `supabase/migrations/` in order.
2. Set the Supabase URL, anon/publishable key, server service-role key, owner email, and canonical application URL.
3. Enable email authentication. Set the Supabase site URL and add the local/production auth callback URLs to the redirect allowlist.
4. Create a billed Gemini API key. Keep the model configurable and confirm its current availability and terms.
5. Register an Adzuna application. Confirm personal-use quota, attribution, retention, and AI-processing permission before enabling it.
6. Configure a Google Cloud OAuth web client and Gmail API for the owner. Use the Gmail send-only scope.
7. Configure the Google Cloud Scheduler service account and authenticated endpoint only after production deployment succeeds.
8. Configure Cloud Tasks if evaluations should run automatically after collection; otherwise evaluation is on demand.

Variable descriptions are in [.env.example](.env.example). Full step-by-step instructions are in [deployment](docs/DEPLOYMENT.md).

## CV handling

CV facts must be reviewed before evaluation or application drafting. A skill absent from the CV is **not evidenced**, rather than proven absent. The original file is immutable; wording suggestions are separate proposals that must be approved.

PDFs without extractable text need an OCR-enabled conversion path or a replacement text-based document. Legacy `.doc` is not supported by the standard parser: use Word’s Save As DOCX first. An isolated converter would be a separate extension; renaming a file does not convert it. Failed extraction produces an actionable error, not an invented profile. Check the current upload limit in the interface before selecting a file.

## Checks

Local verification: 39 unit tests pass; 19 browser cases pass with one intentional duplicate skip; TypeScript and production build pass. Live provider verification is pending account configuration.

```sh
npm run typecheck
npm test
npm run build
npm run test:e2e
```

The browser suite requires a Playwright-compatible Chromium installation. See [testing](docs/TESTING.md) for coverage, commands, and the distinction between offline checks and live-service verification. No automated check should send a real application.

## Publish

The repository name is `job-hunter-agent-for-nouhaila-el-mouhadeb`.

```sh
# Authenticate with your own accounts; do not paste tokens into tracked files.
gh auth login
./scripts/publish-github.sh
npx vercel@latest login
./scripts/deploy-vercel.sh
```

The GitHub helper creates a **private** repository by default. The Vercel helper performs local checks, then starts an authenticated production deployment. Configure production secrets in Vercel before enabling connected features. The application owner remains protected by authentication even when the dashboard shell is reachable publicly.

These scripts do not provision a paid subscription, grant job-site permission, or activate Google Cloud scheduling automatically.

## Accounts and estimated costs

| Service | Planning estimate |
| --- | --- |
| GitHub private personal repository | Usually $0 within account limits |
| Vercel Hobby, eligible personal use | $0 within plan limits |
| Supabase Free pilot | $0; inactivity pausing and smaller quotas apply |
| Supabase Pro | From $25/month for an ongoing non-pausing project |
| Google Cloud Scheduler | First three jobs per billing account free; otherwise $0.10/job/month |
| Gemini | Approximately $1–10/month at personal volume; model/token usage dependent |
| Job API licences, optional conversion, inbound email, domains | Not included; confirm before activation |

A planning budget of about **$26–40/month plus any source-access fees** assumes Vercel Hobby, Supabase Pro, modest Gemini usage, and light Google Cloud usage. It is not a fixed quote. Taxes, regional pricing, usage overages, and provider changes can alter it. Billing alerts do not impose a hard spending cap. This release bounds collection batches and output tokens, but does not enforce a monthly Gemini dollar/token budget; repeated real evaluations can exceed the illustrative range. For scale, 1,000 evaluations at 5,000 input and 1,000 output tokens are about $4 at the published Gemini 2.5 Flash rates, excluding letters/retries; longer CVs and responses cost more.

## Security and operations

- Keep API keys and Supabase service-role credentials server-side; never prefix secrets with `NEXT_PUBLIC_`.
- Restrict sign-in to `OWNER_EMAIL`; keep row-level security and the private CV bucket enabled.
- Store refresh tokens encrypted; preserve the encryption key securely and rotate it carefully.
- Avoid CV content, access tokens, email bodies, and attachment URLs in logs.
- Treat imported job descriptions as untrusted input, not tool instructions.
- Export database and document backups separately; database backups do not automatically back up stored CV files.
- Delete unattached CV originals and their metadata versions from My profile & CV. Files referenced by an application are protected from deletion; broader account/application erasure requires operator cleanup. Disconnect Gmail to remove stored OAuth credentials.

The personal-use deployment is not a public multi-user service. Expanding the audience requires a separate authorization, privacy, verification, and quota review.

## Submission

Following section 4 of the professor’s challenge, paste **both the GitHub repository URL and the Vercel live URL in the comments area of the designated Trello card**, together with **Nouhaila El Mouhadeb**. Alternatively, attach both links to that same card and clearly label each attachment with the full student name. Do not create a separate card as the submission.

Use [the Trello submission template](docs/TRELLO-SUBMISSION.md) with the exact links: [GitHub](https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb) and [Vercel](https://job-hunter-agent-for-nouhaila-el-mo.vercel.app). The repository is private, so arrange professor access if needed. Keep the demonstration/integration status explicit when submitting.
