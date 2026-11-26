# Source access and coverage

The default five automatic sources are documented public employer feeds. They avoid scraping restricted job boards and require no job-data API keys. They are a curated employer selection, not exhaustive platform-wide search engines.

## Validated defaults

All configured board feeds responded successfully on **26 November 2026 at approximately 19:51 UTC**. Counts describe that point-in-time validation, not permanent availability or a stored search run.

| Provider | Public interface / official documentation | Reviewed employer boards | Published records / role-location matches |
| --- | --- | --- | --- |
| Lever | `api.lever.co/v0/postings/{board}?mode=json` · [Postings API](https://github.com/lever/postings-api) | Vestiaire Collective, Ekimetrics, Deliverect | 41 / 7 |
| Ashby | `api.ashbyhq.com/posting-api/job-board/{board}` · [Public Job Posting API](https://developers.ashbyhq.com/docs/public-job-posting-api) | Back Market, Voodoo, Ziina, Checkout.com | 297 / 40 |
| Greenhouse | `boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true` · [Job Board API](https://docs.greenhouse.io/job-board) | Artefact, Deliveroo, Sotheby's, Mirakl | 326 / 19 |
| SmartRecruiters | Public company Posting API · [Posting API](https://developers.smartrecruiters.com/docs/posting-api) | AccorCorpo and AccorHotel, bounded Paris/Issy/Dubai queries | 363 / 26 |
| Recruitee XML | `{board}.recruitee.com/api/feeds/offers.xml` · [Official API FAQ](https://support.recruitee.com/en/articles/8213076-faq-api) | AMI PARIS, Focus Entertainment | 52 / 10 |

Deliverect's verified empty board is a successful empty response, not a network failure. Matches are preliminary role/location candidates, not Gemini compatibility scores or confirmed six-month internships. Known incompatible and unspecified logistics remain visible for transparent evaluation.

## Access decisions and technical limits

- Only published public jobs are used. Hidden Ashby postings and candidate/mailbox metadata are discarded.
- Recruitee's public XML feeds are explicitly exempt from the Careers API token requirement announced for February 2027. Do not replace XML with an authenticated JSON endpoint without reviewing access.
- Requests use fixed host/board allowlists, transparent identification, bounded pagination, a 6 MB streamed payload ceiling, and a deadline. Environment settings may choose reviewed boards only.
- At most 20 jobs/provider and 100/run are retained. Subsequent searches prioritize unseen listings. Four runs/day do not make the selection exhaustive.
- Nearby Paris locations preserve their actual city rather than being relabeled Paris. Dubai coverage comes from the configured employers, especially Accor, Ashby, and Greenhouse boards.
- Contract, start, and duration are preserved only when supported. Full-time is not itself a permanent contract; minimum/range duration and ambiguous dates remain unknown.
- Complete-snapshot absence checks may identify withdrawn listings. A provider failure, payload truncation, malformed row, or partial snapshot cannot prove expiry.
- Original posting/application links and last check times remain attached. The app does not invent recruiter email addresses or submit to source portals.
- Public availability does not guarantee unchanged terms forever. Review official documentation and employer/provider restrictions before expanding boards, republishing full datasets, or changing use.

## Optional sources considered

| Source | Access decision |
| --- | --- |
| Welcome to the Jungle | Optional permitted personal import/native alerts; no automated direct scraping implemented. [Terms](https://www.welcometothejungle.com/fr/pages/terms) |
| APEC | Blocked until written permission covers intended capture, reuse, AI processing, and links. `APEC_PERMISSION_GRANTED=true` enables manual import only. [Terms](https://www.apec.fr/infos-legales/infos-cgu.html) |
| Bayt | Optional permitted manual import/native alerts; no direct automated adapter. [Terms](https://www.bayt.com/en/pages/terms/) |
| GulfTalent | Optional permitted manual import/native alerts; no direct automated adapter. [Terms](https://www.gulftalent.com/terms) |
| Adzuna | Optional sixth API adapter. Requires developer credentials, confirmed licence/AI-processing rights, quotas, and attribution. France coverage is implemented; UAE coverage is not assumed. [API terms](https://developer.adzuna.com/docs/terms_of_service) |

No optional/manual source is counted among the default five. Native alert frequency belongs to its provider; reading an inbox four times/day would not create four new searches. No mailbox-read ingestion pipeline is included. TheMuse's closed public API was excluded after an access failure, rather than represented as functioning.

See [deployment](DEPLOYMENT.md) for configuration and [publication record](DEPLOYMENT-RECORD.md) for actual persisted/scheduled execution evidence.
