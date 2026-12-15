# Production and acceptance record

Student: **Nouhaila El Mouhadeb**

- Application: https://job-hunter-agent-for-nouhaila-el-mo.vercel.app
- Source: https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb
- Current production deployment: `dpl_8QkLDdNzDjCYXZLyMYj4nuxiYt9T` (15 December 2026).
- Runtime source: `5a776027b4aa46afde5f085c3bf7b2a021b16b87`.
- GitHub repository: public visibility verified on 14 December 2026.
- Next.js 16 / Node.js 24 on Vercel Hobby; Supabase Free.

The public application serves real postings. **Use my CV** opens a private guest workspace without email registration. CVs, evaluations, saved decisions, drafts and credentials require that workspace's authenticated session and remain separate from the owner and other guests. Guest access is tied to browser cookies and expires after seven days of inactivity. Guests use their own Gemini keys and cannot use the owner's key, Gateway credits or Gmail API connection. This record distinguishes verified operations from remaining account setup.

## Guest release — 14 December 2026

The runtime deployment is READY on the public production aliases. Migrations **006–008** were applied on 1 December by private database build `dpl_DN9G1hMX7quumwfoacH8zfN5mwYC`, bringing the schema to **13 public application tables** and registering the existing owner workspace. Certificate verification and deployment protection remained enabled.

Migration **009** was applied on 14 December by private build `dpl_3cgCq2TjSxEZJTtUgN7KYs9rY937`, retaining 13 application tables. It binds a guest reservation to the UUID returned by the hosted Auth provider. Migration **010** was then applied by private build `dpl_H9ANmRkY4vhJ29Vm4thdLAyrejHg`; guest registration validates the final server-owned Auth metadata at transaction commit, keeping account creation and the reservation atomic. Migration **011** adds commit-time reservation freshness and was applied by private build `dpl_iVmyaQoLc7bNbUEPSNJqpjW6nq2p`. The final ledger includes migrations 001–011 and 13 application tables.

The corrected source `f95096d` passes **121 unit tests** and TypeScript; [GitHub Actions 49300315172](https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb/actions/runs/49300315172) completed successfully for that runtime. The earlier guest UI source passed **43 local desktop/mobile browser cases**, with one intentional duplicate viewport skip, and [GitHub Actions 46664790053](https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb/actions/runs/46664790053) completed successfully for `e00c971`.

Final production checks on 15 December passed: guest creation returned HTTP201; real synthetic PDF and DOCX uploads were extracted privately; two guests received the same real catalogue with distinct job IDs; cross-workspace CV and saved-state requests were denied; private key storage was encrypted and isolated; CV version review, the two-original limit, no-key AI rejection and owner-only Gmail guards worked. All temporary accounts and files were removed, and the original owner's CV SHA-256 stayed unchanged.

A further live browser flow passed on the final runtime: public entry, guest startup, PDF upload, source-supported fact approval, real postings, filtering, saved jobs, desktop/mobile layout and workspace deletion. The latest source passed TypeScript, 121 unit tests and the production build; [GitHub Actions 49490703019](https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb/actions/runs/49490703019) succeeded. The delayed-initial-load regression and other guest cases passed 12 local desktop/mobile checks. No live Gemini assessment or application send is claimed.

Direct database RLS denied the owner's CV and expired guest rows while allowing active own rows; Storage denied cross-workspace files. A previously fetched own Storage URL could still return a cached copy after expiry, even with zero-cache upload metadata. Application access and database reads enforce expiry; scheduled cleanup removes stored objects. Downloaded or provider-cached copies cannot be recalled. This limit is separate from cross-workspace isolation.

## Owner/public acceptance baseline — 30 November–1 December 2026

| Component | Evidence |
| --- | --- |
| Database | Initial migrations 001–005 created 11 application tables with RLS and private storage. The guest release subsequently applied 006–008, as recorded above. |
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

These runs were recorded independently of an open dashboard. The 14 December row is a fresh server-run check; the earlier rows preserve the original acceptance evidence:

| Paris slot | UTC start | UTC completion | Found | Added |
| --- | --- | --- | ---: | ---: |
| 30 Nov 2026, 16:00 | 15:00:00 | 15:00:16 | 105 | 1 |
| 30 Nov 2026, 20:00 | 19:00:02 | 19:00:21 | 104 | 0 |
| 1 Dec 2026, 08:00 | 07:00:02 | 07:00:15 | 103 | 0 |
| 1 Dec 2026, 12:00 | 11:00:02 | 11:00:16 | 107 | 4 |
| 14 Dec 2026, 12:00 | 11:00:02.711 | 11:00:20.916 | 101 | 1 |

The configured hours are 08:00, 12:00, 16:00 and 20:00 **Europe/Paris**. An hourly UTC database tick uses an IANA-zone guard; a separate minute tick dispatches eligible evaluations. Unique slots and signed nonces prevent duplicate/replayed work. A partial run can reflect bounded coverage, retained results or publication-presence checks even when all five providers return data. Counts are not claims of compatible internships.

## Remaining owner setup

- The real synthetic Gemini readiness check returned a setup error: Vercel account/payment verification is required before Gateway credits can be used. No purchase or automatic top-up was attempted.
- On 14 December the owner’s latest CV was still unverified and no private Google key was saved. No live Gemini score or tailored letter is claimed. The owner can save a key in private Settings, test it, review the CV and resume evaluations. Google quotas/billing are separate from the $1/month Gateway pilot budget.
- Direct Gmail API OAuth remains optional and unconfigured. The available web-compose flow requires the owner to attach downloaded files and perform the final Send in Gmail.
- GitHub public visibility was confirmed on 14 December; repository access no longer requires a visibility change or professor invitation.

## PDF deployment correction

An actual PDF upload exposed missing dynamically loaded PDF.js worker and native canvas assets in the Vercel bundle. Route-scoped output tracing now includes those dependencies. Parsing from the isolated traced files and actual production PDF/DOCX uploads succeeded after deployment. The original CV SHA-256 digest and existing job/queue metadata remained unchanged throughout testing.

## Source and browser checks

The earlier owner/public release passed TypeScript, **104 unit tests**, optimized production build and **31 browser cases**, with one intentional duplicate viewport skip. The corrected guest source passes 121 unit tests and TypeScript; its current browser and live guest receipts are recorded separately. GitHub Actions for the PDF-runtime fix: [46655904386](https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb/actions/runs/46655904386). The preceding release also passed [46444707973](https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb/actions/runs/46444707973). Four further anonymous production cases passed against real data after the mobile location-bar correction.

Actual public screenshots are `docs/screenshots/release-public-*.png`. Older `dashboard-*` screenshots contain labeled fictional fixtures. Offline local mode still supports those fixtures; production does not substitute them for a failed real feed.

Direct source uploads do not establish GitHub auto-deployment. The repository contains maintained source, SQL migrations, setup commands and history. No CV, provider secret, session cookie, private evaluation or application draft is included in source or submission artifacts.

## Submission

Section 4 of the challenge requires the full student name and both URLs in the comments of the designated Trello card, or both links attached there and labeled with the name. Use [TRELLO-SUBMISSION.md](TRELLO-SUBMISSION.md) with the actual activation status. A submitted link does not replace the required functional checks.
