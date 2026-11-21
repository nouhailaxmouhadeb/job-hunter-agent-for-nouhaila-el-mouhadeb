# Nouhaila El Mouhadeb — Job Hunter Agent

Copy the following into the Trello card after publication and replace all pending fields with verified results.

**Project:** Job Hunter Agent for Nouhaila El Mouhadeb

**Student:** Nouhaila El Mouhadeb

**Application URL:** https://job-hunter-agent-for-nouhaila-el-mo.vercel.app

**GitHub repository:** PENDING — the owner must create the empty private repository `job-hunter-agent-for-nouhaila-el-mouhadeb`; the connected GitHub app cannot create repositories. Code will be pushed after the repository exists.

**Deployed application source:** `70ce2f2ea70cc01d348f07e968b072e4505f4f57` (documentation may have later commits).

## Purpose

A private assistant for a six-month internship beginning in January 2027, with Dubai preferred over Paris. It prioritizes CRM, lifecycle/email marketing, customer analytics, digital marketing, paid media, and UX in luxury, hospitality, beauty, and premium retail. The uploaded and reviewed CV supplies verified qualifications.

## Delivered workflow

- CV upload and extracted-fact review.
- Job discovery/import, filtering, evaluation explanations, and saved/application states.
- Transparent 1–10 compatibility scoring with missing information separated from confirmed conflicts.
- English/French application preparation and editable materials.
- Gmail send-only connection with explicit approval for every application.
- Server-side scheduling at 08:00, 12:00, 16:00, and 20:00 Europe/Paris, once the scheduled integration is activated.

## Honest status at submission

- **Demo versus real results:** The published dashboard uses clearly labeled fictional companies and illustrative evaluations. No real job search or CV-based Gemini evaluation has run.
- **Live services connected:** Vercel production hosting on Hobby. Supabase, Gemini, Gmail and job-source credentials are not configured.
- **Scheduled execution verified:** Not activated; server scheduler setup remains pending cloud credentials and authorized job sources.
- **Tests completed locally:** 39 unit tests passed; 19 browser cases passed against the public Vercel deployment and 1 duplicate viewport sweep skipped; production build and TypeScript passed; production dependency audit reported 0 vulnerabilities. Connected live services remain unverified.
- **Known limits:** Only Adzuna has a direct API adapter; other sources remain inactive/manual until permission and ingestion are resolved. Five automated direct searches are not currently delivered. APEC requires clearance. Legacy DOC and scanned PDFs need conversion/OCR outside the standard parser.
- **Costs:** Vercel Hobby for this demonstration, within the free plan limits. No paid database, AI, job-data or scheduler service was activated by this publication.

## Documentation

The repository contains setup/deployment instructions, a secret-free `.env.example`, architecture notes, source access decisions, test procedures, and publishing scripts.

Do not put an owner's CV, OAuth credentials, recruiter contact data, or private application materials into a public Trello attachment. Repository access for the professor can be granted separately if the repository remains private.
