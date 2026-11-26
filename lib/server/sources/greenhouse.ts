import type { SourcePosting, FetchContext, SourceFetchResult, BoardSpec } from './shared';
import { getJSON, makePosting, relevantPosting, resultFor, sourceError } from './shared';
import { GREENHOUSE_BOARDS } from './config';

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function string(value: unknown): string { return typeof value === 'string' ? value.trim() : ''; }
function validDate(value: unknown): string | undefined {
  const candidate = string(value);
  return candidate && Number.isFinite(Date.parse(candidate)) ? new Date(candidate).toISOString() : undefined;
}
function countryFor(location: string): string {
  if (/\b(?:Dubai|United Arab Emirates|UAE)\b/i.test(location)) return 'United Arab Emirates';
  if (/\b(?:Paris|France|Issy-les-Moulineaux)\b/i.test(location)) return 'France';
  return 'Not specified';
}

/** Normalize only published Job Board API data, never Harvest or candidate records. */
export function normalizeGreenhouse(raw: unknown, board: BoardSpec): SourcePosting | null {
  const item = record(raw);
  if (!item) return null;
  const id = typeof item.id === 'number' || typeof item.id === 'string' ? String(item.id) : '';
  const title = string(item.title);
  const url = string(item.absolute_url);
  const location = string(record(item.location)?.name) || 'Not specified';
  if (!id || !title || !url) return null;
  const metadata = Array.isArray(item.metadata) ? item.metadata.map(record).filter((value): value is Record<string, unknown> => Boolean(value)) : [];
  const contractField = metadata.find(field => /employment type|contract type|type de contrat/i.test(string(field.name)) && string(field.value));
  const providerLabel = string(contractField?.value);
  // Full-time / part-time is a work-time label and does not prove a contract type.
  const contractLabel = /^(?:full|part)[\s_-]?time$/i.test(providerLabel) ? undefined : providerLabel || undefined;
  const detailsEvidence: string[] = [];
  if (providerLabel) detailsEvidence.push(`Provider ${string(contractField?.name)}: ${providerLabel}`);
  const updated = validDate(item.updated_at);
  if (updated) detailsEvidence.push(`Provider last update: ${updated}`);
  return makePosting({
    source: 'Greenhouse', sourceId: id, board: board.token,
    title, company: board.company, sector: board.sector, location, country: countryFor(location),
    description: string(item.content), contractLabel,
    // updated_at is not a publication date. Do not populate postedAt from it.
    postedAt: validDate(item.first_published) ?? validDate(item.published_at),
    url, applicationUrl: url, detailsEvidence,
  });
}

export async function fetchGreenhouse(context: FetchContext): Promise<SourceFetchResult> {
  const result = resultFor('Greenhouse');
  const boards = await Promise.all(GREENHOUSE_BOARDS.map(async board => {
    const postings: SourcePosting[] = [];
    const activeIds: string[] = [];
    try {
      const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board.token)}/jobs?content=true`;
      const payload = record(await getJSON(url, context));
      if (!payload || !Array.isArray(payload.jobs)) throw new Error('Unexpected published-job response.');
      let invalid = 0;
      for (const raw of payload.jobs) {
        const posting = normalizeGreenhouse(raw, board);
        if (!posting) invalid++;
        else {
          activeIds.push(posting.sourceId);
          if (relevantPosting(posting, context)) postings.push(posting);
        }
      }
      const advertised = record(payload.meta)?.total;
      const truncated = typeof advertised === 'number' && advertised > payload.jobs.length;
      const error = invalid ? `${invalid} published rows had missing or invalid identity fields.` : truncated ? 'The feed returned fewer rows than the advertised total.' : undefined;
      return { board: board.token, fetched: payload.jobs.length, complete: !invalid && !truncated, ...(error ? { error } : {}), postings, activeIds };
    } catch (error) {
      return { board: board.token, fetched: 0, complete: false, error: sourceError(error), postings, activeIds };
    }
  }));
  for (const board of boards) {
    result.postings.push(...board.postings);
    if (board.complete) result.activeIds[board.board] = board.activeIds;
    result.fetched += board.fetched;
    result.boards.push({ board: board.board, fetched: board.fetched, complete: board.complete, ...(board.error ? { error: board.error } : {}) });
    if (!board.complete) {
      result.complete = false;
      result.errors.push(`${board.board}: ${board.error}`);
    }
  }
  return result;
}
