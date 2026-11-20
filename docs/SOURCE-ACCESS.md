# Job sources and access policy

The shortlist has five sources, but this repository does **not** claim that all five have authorized direct-search API integrations. Current source status must be visible in the dashboard.

| Source | Search relevance | Implemented/allowed path | Remaining limitation |
| --- | --- | --- | --- |
| Welcome to the Jungle | Paris internships and marketing | Native alerts exist; permitted user-supplied material may be imported | Direct scraping prohibited; no validated public candidate search API |
| APEC | Paris internships and graduate roles | Disabled pending permission | Terms restrict automated capture/navigation and linking; do not import or publish deep links without clearance |
| Bayt | Dubai and UAE | Native alerts exist; permitted user-supplied material may be imported | Alerts are daily/weekly; no validated public search API; no automated inbox ingestion in this release |
| GulfTalent | Dubai and Gulf | Native alerts exist; permitted user-supplied material may be imported | Scraping restricted; no validated public search API; delivery cadence/completeness outside app control |
| Adzuna | Paris/France | Official API, explicitly enabled with developer credentials | Confirm quota, pricing, attribution, retention and AI-processing terms; no assumed UAE coverage |

## Source references

- Welcome to the Jungle: [alert guide](https://help.welcometothejungle.com/comment-optimiser-sa-recherche-demploi-en-activant-les-alertes) and [platform terms](https://www.welcometothejungle.com/fr/pages/terms).
- APEC: [alert FAQ](https://www.apec.fr/faq.html?question=comment-ajouter-une-recherche-d-offres-a-l-alerte-e-mail) and [terms](https://www.apec.fr/infos-legales/infos-cgu.html), particularly linking and content capture restrictions.
- Bayt: [official alert instructions](https://www.bayt.com/en/blog/32049/a-step-by-step-guide-to-creating-the-perfect-job-alert-on-bayt-com/) and [terms](https://www.bayt.com/en/pages/terms/).
- GulfTalent: [alert registration](https://www.gulftalent.com/register/jobalert) and [terms](https://www.gulftalent.com/terms).
- Adzuna: [API overview](https://developer.adzuna.com/overview) and [API terms](https://developer.adzuna.com/docs/terms_of_service).

Terms and availability can change. These references are a technical access review, not a representation that a provider has approved the project. Record written permissions and account-specific limits before activation.

## Four daily runs

A scheduled run can query an authorized API and process data already supplied through a permitted channel. It cannot force a source to deliver new email alerts. Display the last attempted collection and last successful collection separately. A failed/disabled source must not show a fresh successful search time.

Manual import accepts the owner-provided URL/text; it is not a universal remote-page fetcher. Do not paste third-party content unless the intended personal processing and storage are permitted. APEC stays blocked without its required clearance.

## Adzuna activation checklist

1. Register an application under the owner's developer account.
2. Validate France/Paris internship coverage with a real sample query.
3. Review account quota, free evaluation restrictions, and ongoing personal-use pricing.
4. Confirm attribution requirements and link behavior in the rendered UI.
5. Confirm retention, caching, and Gemini-processing rights for the intended use.
6. Enable the adapter only after these checks; blank credentials must leave it inactive.

The implemented collection is bounded: up to seven preferred-role queries, the first 25 results per query, and a maximum of 50 unique listings per run. It queries Paris through the France API, does not exhaust all pages, and does not cover Dubai. API descriptions can be shortened. Do not invent start dates, full requirements, recruiter contacts, or original employer URLs absent from the response.

## Alternatives

[Jooble's official REST API](https://jooble.org/api/about) is a candidate replacement subject to access approval, Dubai/Paris coverage, licence, quota, and cost confirmation. Hosco is relevant to hospitality, but native alerts do not establish permission to scrape. France Travail is not a guaranteed available API: its [official catalogue](https://www.data.gouv.fr/dataservices/api-offres-demploi) currently reports the service as unavailable pending a distribution/reuse review.

Third-party scraper services, robots.txt permissions, public page visibility, and browser network endpoints do not themselves establish permission for this use.

## Completion criterion for five sources

The five-source requirement remains outstanding until five providers each have a documented permitted access method, usable account credentials where needed, successful real-data validation, and an honest freshness description. Until then, report the implementation as an authorized API plus clearly labeled inactive/manual sources.
