# Production and acceptance record

Student: **Nouhaila El Mouhadeb**

- Application: https://job-hunter-agent-for-nouhaila-el-mo.vercel.app
- Source: https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb
- Current production deployment: `dpl_254sV2RJCYAVRby8DWikWiPaBP8F` (1 December 2026).
- Runtime source: `c730808dfd3f63a521d9b709af6a14e43fe0ea41`.
- Next.js 16 / Node.js 24 on Vercel Hobby; Supabase Free.

The public application serves real postings. Private CVs, evaluations, saved decisions, drafts and credentials require owner access. This record distinguishes verified operations from remaining account setup.

## Verified operations

| Component | Evidence |
| --- | --- |
| Database | Migrations 001–005 applied: empty public schema became 11 application tables. RLS and private storage installed. |
| Discovery | Five public providers returned real data. Initial collection added 74 postings, the following server run added 30, and the first scheduled run added 1. The indexed total was 109 on 1 December, including listings requiring compatibility review. |
| Owner access | A real provider email-token proof was verified in production; secure HttpOnly cookies and owner-only API access worked. Email delivery itself was not tested. |
| Original CV | Privately stored and registered. Authenticated retrieval/download matched its original SHA-256 digest. Anonymous private API access was denied. Owner fact review remains required. |
| Upload formats | Actual production PDF and Word DOCX uploads returned HTTP 201; extracted text matched local parsing, facts were source-supported, private object bytes matched the fixtures. All temporary CV rows/files were removed. |
| Tracking | Real save, preparing-status update and removal verified; temporary tracking state cleared. |
| Scheduling | Both native jobs active. A signed pg_net worker probe received HTTP 200. Actual collection slots are listed below. |
| Public UI | Four production checks passed on desktop/mobile: real postings, filters, original links, private gates, no private API requests, no JavaScript errors, no page-width overflow. |
| Gmail | Reviewed web-compose and manual attachment/Send workflow implemented and tested. Opening Gmail does not claim delivery. No real application email has been sent. |

The official Supabase CA is bundled in `supabase/certs/`. Certificate and hostname verification remained enabled. Schema setup ran during a private Vercel build without an exposed maintenance API or changes to deployment protection. Database build: `dpl_8G3LPMBZGa58gxYL4PtEaVNhfKMv`; scheduler installer: `dpl_4TDn1hXNsrXjQKpmQN3g1qtH97BZ`.

## Actual scheduled collection

These runs were recorded independently of an open dashboard:

| Paris slot | UTC start | UTC completion | Found | Added |
| --- | --- | --- | ---: | ---: |
| 30 Nov 2026, 16:00 | 15:00:00 | 15:00:16 | 105 | 1 |
| 30 Nov 2026, 20:00 | 19:00:02 | 19:00:21 | 104 | 0 |
| 1 Dec 2026, 08:00 | 07:00:02 | 07:00:15 | 103 | 0 |
| 1 Dec 2026, 12:00 | 11:00:02 | 11:00:16 | 107 | 4 |

The configured hours are 08:00, 12:00, 16:00 and 20:00 **Europe/Paris**. An hourly UTC database tick uses an IANA-zone guard; a separate minute tick dispatches eligible evaluations. Unique slots and signed nonces prevent duplicate/replayed work. A partial run can reflect bounded coverage, retained results or publication-presence checks even when all five providers return data. Counts are not claims of compatible internships.

## Remaining owner setup

- The real synthetic Gemini readiness check returned a setup error: Vercel account/payment verification is required before Gateway credits can be used. No purchase or automatic top-up was attempted.
- On 1 December no private Google key was saved and the CV was not owner-verified. No live Gemini score or tailored letter is claimed. The owner can save a key in private Settings, test it, review the CV and resume evaluations. Google quotas/billing are separate from the $1/month Gateway pilot budget.
- Direct Gmail API OAuth remains optional and unconfigured. The available web-compose flow requires the owner to attach downloaded files and perform the final Send in Gmail.
- GitHub was private at the latest check. The owner approved public visibility, but the connector's administration request was denied with HTTP 403. The owner must change the repository setting or grant professor access; no invitation was sent.

## PDF deployment correction

An actual PDF upload exposed missing dynamically loaded PDF.js worker and native canvas assets in the Vercel bundle. Route-scoped output tracing now includes those dependencies. Parsing from the isolated traced files and actual production PDF/DOCX uploads succeeded after deployment. The original CV SHA-256 digest and existing job/queue metadata remained unchanged throughout testing.

## Source and browser checks

The release passed TypeScript, **104 unit tests**, optimized production build and **31 browser cases**, with one intentional duplicate viewport skip. GitHub Actions for the PDF-runtime fix: [46655904386](https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb/actions/runs/46655904386). The preceding release also passed [46444707973](https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb/actions/runs/46444707973). Four further anonymous production cases passed against real data after the mobile location-bar correction.

Actual public screenshots are `docs/screenshots/release-public-*.png`. Older `dashboard-*` screenshots contain labeled fictional fixtures. Offline local mode still supports those fixtures; production does not substitute them for a failed real feed.

Direct source uploads do not establish GitHub auto-deployment. The repository contains maintained source, SQL migrations, setup commands and history. No CV, provider secret, session cookie, private evaluation or application draft is included in source or submission artifacts.

## Submission

Section 4 of the challenge requires the full student name and both URLs in the comments of the designated Trello card, or both links attached there and labeled with the name. Use [TRELLO-SUBMISSION.md](TRELLO-SUBMISSION.md) with the actual activation status. A submitted link does not replace the required functional checks.
