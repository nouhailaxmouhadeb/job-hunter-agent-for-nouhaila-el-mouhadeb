import { ASHBY_BOARDS } from './config';
import {
  getJSON,
  makePosting,
  relevantPosting,
  resultFor,
  type BoardSpec,
  type FetchContext,
  type SourceFetchResult,
  type SourcePosting,
} from './shared';

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}
function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
function postedDate(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}
function contractLabel(employmentType: string, title: string): string | undefined {
  if (employmentType === 'Intern') {
    // Ashby's broad Intern enum is also used for apprenticeships; retain the explicit title distinction.
    return /\b(?:apprentice(?:ship)?|alternance|apprentissage|apprenti(?:e)?)\b/i.test(title)
      ? 'Apprenticeship'
      : 'Internship';
  }
  if (employmentType === 'FullTime') return 'Full-time';
  if (employmentType === 'PartTime') return 'Part-time';
  return employmentType || undefined;
}

/** isListed=false postings are intentionally hidden and must never enter search results. */
export function normalizeAshby(raw: unknown, board: BoardSpec): SourcePosting | null {
  const job = record(raw);
  if (!job || job.isListed !== true) return null;
  const id = text(job.id);
  const title = text(job.title);
  const url = text(job.jobUrl);
  if (!id || !title || !url) return null;
  const locations = [text(job.location)];
  const secondaryEvidence: string[] = [];
  if (Array.isArray(job.secondaryLocations)) {
    for (const secondary of job.secondaryLocations) {
      const location = record(secondary);
      if (!location) continue;
      const value = text(location.location);
      if (value && !locations.includes(value)) locations.push(value);
      if (value) secondaryEvidence.push(`Ashby secondary location: ${value}`);
    }
  }
  const address = record(job.address);
  const postalAddress = record(address?.postalAddress);
  const employmentType = text(job.employmentType);
  return makePosting({
    source: 'Ashby', sourceId: id, board: board.token,
    title, company: board.company, sector: board.sector,
    location: locations.filter(Boolean).join(' / '),
    country: text(postalAddress?.addressCountry),
    description: text(job.descriptionPlain) || text(job.descriptionHtml),
    contractLabel: contractLabel(employmentType, title),
    postedAt: postedDate(job.publishedAt),
    url, applicationUrl: text(job.applyUrl) || undefined,
    detailsEvidence: [
      employmentType ? `Ashby employmentType: ${employmentType}` : '',
      text(job.workplaceType) ? `Ashby workplaceType: ${text(job.workplaceType)}` : '',
      text(job.department) ? `Ashby department: ${text(job.department)}` : '',
      text(job.team) ? `Ashby team: ${text(job.team)}` : '',
      ...secondaryEvidence,
    ].filter(Boolean),
  });
}

/** Documented public Job Posting API returns a full board in one JSON response. */
export async function fetchAshby(context: FetchContext): Promise<SourceFetchResult> {
  const result = resultFor('Ashby');
  for (const board of ASHBY_BOARDS) {
    try {
      const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board.token)}`;
      const payload = record(await getJSON(url, context));
      if (!payload || !Array.isArray(payload.jobs)) throw new Error('The published-postings response has no jobs array.');
      const rawJobs = payload.jobs;
      result.fetched += rawJobs.length;
      const activeIds = new Set<string>();
      let malformed = 0;
      for (const raw of rawJobs) {
        // Hidden rows are intentionally excluded, whereas malformed listed rows
        // make a snapshot incomplete and cannot support absence checks.
        if (record(raw)?.isListed === false) continue;
        const posting = normalizeAshby(raw, board);
        if (posting) {
          activeIds.add(posting.sourceId);
          if (relevantPosting(posting, context)) result.postings.push(posting);
        } else malformed++;
      }
      const complete = malformed === 0;
      const error = malformed ? `${malformed} listed rows lacked valid public identity fields; absence checks were skipped.` : undefined;
      if (complete) result.activeIds[board.token] = [...activeIds];
      else { result.complete = false; result.errors.push(`${board.company}: ${error}`); }
      result.boards.push({ board: board.token, fetched: rawJobs.length, complete, ...(error ? { error } : {}) });
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'The public job board could not be read.';
      const message = `${board.company}: ${detail}`;
      result.errors.push(message);
      result.boards.push({ board: board.token, fetched: 0, complete: false, error: message });
      result.complete = false;
    }
  }
  return result;
}
