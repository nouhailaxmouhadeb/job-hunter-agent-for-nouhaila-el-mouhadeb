import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { RECRUITEE_BOARDS } from './config';
import { getText, makePosting, record, text, relevantPosting, resultFor, sourceError, type BoardSpec, type FetchContext, type SourcePosting, type SourceFetchResult } from './shared';

/** This allowlist intentionally excludes mailbox_email, candidate data, questionnaires and screening fields. */
export function normalizeRecruitee(raw: unknown, board: BoardSpec): SourcePosting | null {
  const item = record(raw);
  const id = typeof item.id === 'number' ? String(item.id) : text(item.id, 160);
  const title = text(item.title, 300);
  const url = text(item.careers_url, 2000);
  const employment = text(item.employment_type_code, 100);
  if (!id || !title || !url) return null;
  const description = [text(item.description), text(item.requirements)].filter(Boolean).join('\n\n');
  const detailsEvidence: string[] = [];
  if (employment) detailsEvidence.push(`Recruitee employment_type_code: ${employment}`);
  const closeAt = text(item.close_at, 100);
  if (closeAt) detailsEvidence.push(`Provider close date: ${closeAt}`);
  const result = makePosting({
    source: 'Recruitee', sourceId: id, board: board.token,
    title, company: text(item.company_name, 200) || board.company, sector: board.sector,
    location: text(item.location, 300) || text(item.city, 150), country: text(item.country, 100),
    description, contractLabel: /^internship$/i.test(employment) ? 'Internship' : employment || undefined,
    postedAt: text(item.published_at, 100) || undefined, url, applicationUrl: text(item.apply_url, 2000) || undefined, detailsEvidence,
  });
  if (result && closeAt && !Number.isNaN(Date.parse(closeAt)) && Date.parse(closeAt) < Date.now()) result.job.status = 'expired';
  return result;
}

export function parseRecruiteeXml(xml: string): unknown[] {
  // Reject entity declarations and DTDs rather than resolving any external/internal entity.
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('The XML feed contains unsupported entity declarations.');
  if (XMLValidator.validate(xml) !== true) throw new Error('The published-job XML feed is malformed.');
  const parser = new XMLParser({ ignoreAttributes: true, processEntities: true, parseTagValue: false, trimValues: true });
  const root = record(parser.parse(xml));
  const offers = record(root.offers);
  if (!('offers' in root)) throw new Error('Unexpected published-job XML root.');
  if (offers.offer === undefined) return [];
  return Array.isArray(offers.offer) ? offers.offer : [offers.offer];
}

export async function fetchRecruitee(context: FetchContext): Promise<SourceFetchResult> {
  const result = resultFor('Recruitee');
  for (const board of RECRUITEE_BOARDS) {
    try {
      const body = await getText(`https://${board.token}.recruitee.com/api/feeds/offers.xml`, context);
      const raw = parseRecruiteeXml(body);
      result.fetched += raw.length;
      let malformed = 0;
      const activeIds: string[] = [];
      for (const item of raw) {
        const posting = normalizeRecruitee(item, board);
        if (!posting) { malformed++; continue; }
        activeIds.push(posting.sourceId);
        if (relevantPosting(posting, context)) result.postings.push(posting);
      }
      const complete = malformed === 0;
      const error = malformed ? `${malformed} published rows lacked valid identity fields.` : undefined;
      result.boards.push({ board: board.token, fetched: raw.length, complete, ...(error ? { error } : {}) });
      if (complete) result.activeIds[board.token] = activeIds;
      else { result.complete = false; result.errors.push(`${board.company}: ${error}`); }
    } catch (error) {
      const detail = `${board.company}: ${sourceError(error)}`;
      result.complete = false; result.errors.push(detail); result.boards.push({ board: board.token, fetched: 0, complete: false, error: detail });
    }
  }
  return result;
}
