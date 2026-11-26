import { LEVER_BOARDS } from './config';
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
function countryName(value: unknown): string {
  const country = text(value);
  return ({ FR: 'France', AE: 'United Arab Emirates' } as Record<string, string>)[country] ?? country;
}
function postedDate(value: unknown): string | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/** Normalize only public posting fields. Never collect applicant or recruiter records. */
export function normalizeLever(raw: unknown, board: BoardSpec): SourcePosting | null {
  const job = record(raw);
  if (!job) return null;
  const id = text(job.id);
  const title = text(job.text);
  const url = text(job.hostedUrl);
  if (!id || !title || !url) return null;
  const categories = record(job.categories) ?? {};
  const locations = [text(categories.location)];
  if (Array.isArray(categories.allLocations)) {
    for (const location of categories.allLocations) {
      const value = text(location);
      if (value && !locations.includes(value)) locations.push(value);
    }
  }
  const description: string[] = [];
  function add(value: unknown) {
    const segment = text(value);
    if (!segment || description.some(previous => previous.includes(segment))) return;
    for (let index = description.length - 1; index >= 0; index--) {
      if (segment.includes(description[index])) description.splice(index, 1);
    }
    description.push(segment);
  }
  add(text(job.openingPlain) || job.opening);
  add(text(job.descriptionPlain) || job.description);
  add(text(job.descriptionBodyPlain) || job.descriptionBody);
  if (Array.isArray(job.lists)) {
    for (const item of job.lists) {
      const section = record(item);
      if (!section) continue;
      const heading = text(section.text);
      const content = text(section.content);
      if (content) add(`${heading ? `${heading}:\n` : ''}${content}`);
    }
  }
  add(text(job.additionalPlain) || job.additional);
  const commitment = text(categories.commitment);
  const detailsEvidence = [
    commitment ? `Lever categories.commitment: ${commitment}` : '',
    text(categories.department) ? `Lever department: ${text(categories.department)}` : '',
    text(categories.team) ? `Lever team: ${text(categories.team)}` : '',
    text(job.workplaceType) ? `Lever workplaceType: ${text(job.workplaceType)}` : '',
  ].filter(Boolean);
  return makePosting({
    source: 'Lever', sourceId: id, board: board.token,
    title, company: board.company, sector: board.sector,
    location: locations.filter(Boolean).join(' / '), country: countryName(job.country),
    description: description.join('\n\n'),
    contractLabel: commitment || undefined,
    postedAt: postedDate(job.createdAt),
    url, applicationUrl: text(job.applyUrl) || undefined,
    detailsEvidence,
  });
}

/** Official GET Postings API: at most five documented 100-record pages per configured board. */
export async function fetchLever(context: FetchContext): Promise<SourceFetchResult> {
  const result = resultFor('Lever');
  for (const board of LEVER_BOARDS) {
    let fetched = 0;
    let complete = false;
    let malformed = 0;
    try {
      const seen = new Set<string>();
      for (let page = 0; page < 5; page++) {
        const url = new URL(`https://api.lever.co/v0/postings/${encodeURIComponent(board.token)}`);
        url.searchParams.set('mode', 'json');
        url.searchParams.set('limit', '100');
        url.searchParams.set('skip', String(page * 100));
        const payload = await getJSON(url.toString(), context);
        if (!Array.isArray(payload)) throw new Error('The published-postings response is not an array.');
        fetched += payload.length;
        result.fetched += payload.length;
        let newIds = 0;
        for (const raw of payload) {
          const posting = normalizeLever(raw, board);
          if (!posting) { malformed++; continue; }
          if (seen.has(posting.sourceId)) continue;
          seen.add(posting.sourceId);
          newIds++;
          if (relevantPosting(posting, context)) result.postings.push(posting);
        }
        if (payload.length < 100) { complete = true; break; }
        if (newIds === 0) throw new Error('Pagination repeated an existing page; the board snapshot is incomplete.');
      }
      if (!complete) {
        const message = `${board.company}: the five-page safety limit was reached; this is a partial board snapshot.`;
        result.errors.push(message);
      }
      if (malformed) {
        complete = false;
        result.errors.push(`${board.company}: ${malformed} published rows lacked valid public identity fields; absence checks were skipped.`);
      }
      if (complete) result.activeIds[board.token] = [...seen];
      result.boards.push({ board: board.token, fetched, complete });
      if (!complete) result.complete = false;
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'The public job board could not be read.';
      const message = `${board.company}: ${detail}`;
      result.errors.push(message);
      result.boards.push({ board: board.token, fetched, complete: false, error: message });
      result.complete = false;
    }
  }
  return result;
}
