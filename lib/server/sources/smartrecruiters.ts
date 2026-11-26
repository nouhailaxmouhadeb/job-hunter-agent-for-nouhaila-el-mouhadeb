import type { SourcePosting, FetchContext, SourceFetchResult, BoardSpec } from './shared';
import { getJSON, makePosting, relevantPosting, resultFor, sourceError, prioritize } from './shared';
import { SMARTRECRUITERS_BOARDS } from './config';

const PAGE_SIZE = 100;
const MAX_PAGES_PER_CITY = 3;
const MAX_DETAILS_PER_RUN = 30;
function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function string(value: unknown): string { return typeof value === 'string' ? value.trim() : ''; }
function postingId(item: Record<string, unknown>): string {
  const candidate = typeof item.id === 'number' || typeof item.id === 'string' ? String(item.id) : '';
  return /^[a-zA-Z0-9-]{1,160}$/.test(candidate) ? candidate : '';
}
function descriptionFor(item: Record<string, unknown>): string {
  const sections = record(item.jobAd)?.sections;
  const entries = Array.isArray(sections) ? sections : Object.values(record(sections) ?? {});
  return entries.map(section => {
    const part = record(section);
    return part && string(part.text) ? `${string(part.title)}\n${string(part.text)}` : '';
  }).filter(Boolean).join('\n\n') || string(item.description);
}
function countryFor(value: unknown): string {
  const country = string(value);
  if (country.toLowerCase() === 'ae') return 'United Arab Emirates';
  if (country.toLowerCase() === 'fr') return 'France';
  return country || 'Not specified';
}
function wantedCity(city: string, context: FetchContext): boolean {
  if (/dubai|duba[ïi]/i.test(city)) return context.preferences.locations.some(value => /dubai|duba[ïi]/i.test(value));
  const wantsParis = context.preferences.locations.some(value => /paris/i.test(value));
  if (/^paris$/i.test(city)) return wantsParis;
  // The only configured non-Paris French city is explicitly opt-in metro coverage.
  return wantsParis && context.includeParisMetro;
}

/** A public Posting API summary or detail. No private/internal posting API is called. */
export function normalizeSmartRecruiters(raw: unknown, board: BoardSpec): SourcePosting | null {
  const item = record(raw);
  if (!item) return null;
  const id = postingId(item);
  const title = string(item.name);
  const locationData = record(item.location);
  const location = string(locationData?.city) || string(locationData?.fullLocation) || 'Not specified';
  if (!id || !title) return null;
  const employment = record(item.typeOfEmployment);
  const providerLabel = string(employment?.label);
  const providerId = string(employment?.id);
  const detailsEvidence: string[] = [];
  if (providerLabel || providerId) detailsEvidence.push(`Provider typeOfEmployment: ${providerLabel || 'label not supplied'}${providerId ? ` (identifier: ${providerId})` : ''}`);
  // The provider commonly emits id=permanent,label=Full-time on internship postings.
  // The raw identifier is retained as evidence, never converted into a contract assertion.
  const contractLabel = /^(?:full|part)[\s_-]?time$/i.test(providerLabel) ? undefined : providerLabel || undefined;
  const url = string(item.applyUrl) || `https://jobs.smartrecruiters.com/${encodeURIComponent(board.token)}/${encodeURIComponent(id)}`;
  return makePosting({
    source: 'SmartRecruiters', sourceId: id, board: board.token,
    title, company: board.company, sector: board.sector,
    location, country: countryFor(locationData?.country), description: descriptionFor(item),
    contractLabel, postedAt: string(item.releasedDate) || undefined,
    url, applicationUrl: url, detailsEvidence,
  });
}

interface Candidate { board: BoardSpec; raw: Record<string, unknown>; summary: SourcePosting }
interface BoardCollection { board: BoardSpec; fetched: number; complete: boolean; errors: string[]; candidates: Candidate[] }

async function collectBoard(board: BoardSpec, context: FetchContext): Promise<BoardCollection> {
  const result: BoardCollection = { board, fetched: 0, complete: true, errors: [], candidates: [] };
  const cities = board.cities ? board.cities.filter(city => wantedCity(city, context)) : [undefined];
  const seen = new Set<string>();
  for (const city of cities) {
    let offset = 0;
    for (let page = 0; page < MAX_PAGES_PER_CITY; page++) {
      const url = new URL(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(board.token)}/postings`);
      url.searchParams.set('destination', 'PUBLIC');
      url.searchParams.set('limit', String(PAGE_SIZE));
      url.searchParams.set('offset', String(offset));
      if (city) url.searchParams.set('city', city);
      let payload: Record<string, unknown> | null;
      try {
        payload = record(await getJSON(url.toString(), context));
        if (!payload || !Array.isArray(payload.content)) throw new Error('Unexpected public posting list response.');
      } catch (error) {
        result.complete = false;
        result.errors.push(`${city ?? 'all locations'}: ${sourceError(error)}`);
        break;
      }
      const rows = payload.content as unknown[];
      result.fetched += rows.length;
      for (const raw of rows) {
        const item = record(raw);
        if (!item) { result.complete = false; continue; }
        const id = postingId(item);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const summary = normalizeSmartRecruiters(item, board);
        if (summary && relevantPosting(summary, context)) result.candidates.push({ board, raw: item, summary });
      }
      offset += rows.length;
      const total = typeof payload.totalFound === 'number' ? payload.totalFound : undefined;
      if (rows.length < PAGE_SIZE || (total !== undefined && offset >= total)) break;
      if (page === MAX_PAGES_PER_CITY - 1) {
        result.complete = false;
        result.errors.push(`${city ?? 'all locations'}: pagination capped at ${MAX_PAGES_PER_CITY * PAGE_SIZE} published listings; additional results may exist.`);
      }
    }
  }
  return result;
}

export async function fetchSmartRecruiters(context: FetchContext): Promise<SourceFetchResult> {
  const result = resultFor('SmartRecruiters');
  const boards = await Promise.all(SMARTRECRUITERS_BOARDS.map(board => collectBoard(board, context)));
  const candidates = boards.flatMap(board => board.candidates);
  const ranked = prioritize(candidates.map(candidate => candidate.summary));
  // Stable sorting preserves internship/date order inside each group while giving
  // previously uncollected IDs a turn before expanding already stored postings.
  ranked.sort((a, b) => {
    const aKey = `${a.job.source}:${a.sourceId}`;
    const bKey = `${b.job.source}:${b.sourceId}`;
    const unseenOrder = Number(context.knownSourceIds?.has(aKey) ?? false) - Number(context.knownSourceIds?.has(bKey) ?? false);
    if (unseenOrder) return unseenOrder;
    // Rotate known records by actual detail-fetch time, not mere feed presence.
    if (context.knownSourceIds?.has(aKey) && context.knownSourceIds?.has(bKey)) return (context.knownCheckedAt?.get(aKey) ?? '').localeCompare(context.knownCheckedAt?.get(bKey) ?? '');
    return 0;
  });
  const candidateById = new Map(candidates.map(candidate => [candidate.summary.sourceId, candidate]));
  const selected = ranked.slice(0, MAX_DETAILS_PER_RUN).map(summary => candidateById.get(summary.sourceId)!);
  if (ranked.length > selected.length) {
    const skipped = ranked.slice(MAX_DETAILS_PER_RUN);
    for (const board of boards) {
      const count = skipped.filter(posting => posting.board === board.board.token).length;
      if (count) {
        board.complete = false;
        board.errors.push(`${count} additional relevant summaries were not expanded because this run is capped at ${MAX_DETAILS_PER_RUN} full posting details.`);
      }
    }
  }
  // Two concurrent detail reads keep request volume bounded and leave room for other sources.
  for (let start = 0; start < selected.length; start += 2) {
    const expanded = await Promise.all(selected.slice(start, start + 2).map(async candidate => {
      const id = postingId(candidate.raw);
      try {
        const url = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(candidate.board.token)}/postings/${encodeURIComponent(id)}`;
        const raw = await getJSON(url, context);
        const posting = normalizeSmartRecruiters(raw, candidate.board);
        if (!posting) throw new Error('The public posting detail is missing required identity fields.');
        return relevantPosting(posting, context) ? posting : null;
      } catch (error) {
        const board = boards.find(value => value.board.token === candidate.board.token)!;
        board.complete = false;
        board.errors.push(`Posting ${id}: ${sourceError(error)}`);
        // Do not replace an existing full description with a summary after a failed detail call.
        return null;
      }
    }));
    result.postings.push(...expanded.filter((posting): posting is SourcePosting => Boolean(posting)));
  }
  for (const board of boards) {
    result.fetched += board.fetched;
    result.boards.push({ board: board.board.token, fetched: board.fetched, complete: board.complete, ...(board.errors.length ? { error: board.errors.join(' ').slice(0, 700) } : {}) });
    if (!board.complete) result.complete = false;
    result.errors.push(...board.errors.map(error => `${board.board.token}: ${error}`));
  }
  return result;
}
