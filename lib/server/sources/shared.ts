import { randomUUID } from 'node:crypto';
import type { Job, Preferences } from '../../types';
import { extractPostingDetails } from '../../posting-details';
import { isAllowedSourceUrl } from '../../sources';
import { allowedRequestUrl, type PublicSource, type BoardSpec } from './config';
export type { PublicSource, BoardSpec } from './config';
export interface FetchContext { preferences: Preferences; includeParisMetro: boolean; fetcher?: typeof fetch; deadline?: number; knownSourceIds?: ReadonlySet<string>; knownCheckedAt?: ReadonlyMap<string, string> }
export interface SourcePosting { job: Job; sourceId: string; board: string }
export interface SourceFetchResult {
  source: PublicSource; postings: SourcePosting[]; fetched: number; complete: boolean; errors: string[]; activeIds: Record<string, string[]>;
  boards: { board: string; fetched: number; complete: boolean; error?: string }[];
}
export function resultFor(source: PublicSource): SourceFetchResult { return { source, postings: [], fetched: 0, complete: true, errors: [], boards: [], activeIds: {} }; }
export function sourceError(error: unknown): string { return error instanceof Error ? error.message.slice(0, 350) : 'The source could not be collected.'; }

/** Only fixed documented public GET routes are fetched. No URLs from descriptions are visited. */
export async function getText(url: string, context: FetchContext): Promise<string> {
  if (!allowedRequestUrl(url)) throw new Error('The request is outside the documented employer-board allowlist.');
  const fetcher = context.fetcher ?? fetch;
  for (let attempt = 0; attempt < 2; attempt++) {
    let response: Response;
    const remaining = context.deadline ? context.deadline - Date.now() : 12_000;
    if (remaining < 1000) throw new Error('The bounded source collection deadline was reached; this snapshot is partial.');
    try {
      response = await fetcher(url, { method: 'GET', headers: { Accept: 'application/json, application/xml, text/xml;q=0.9', 'User-Agent': 'NouhailaJobHunter/1.0 (private personal job search; documented public API)' }, redirect: 'error', signal: AbortSignal.timeout(Math.min(12_000, remaining)), cache: 'no-store' });
    } catch {
      if (!attempt) continue;
      throw new Error('The public source timed out or was unreachable. Existing listings were preserved.');
    }
    if (response.status === 429) throw new Error('The public source rate limit was reached; this source was not refreshed.');
    if (!response.ok) {
      if (!attempt && response.status >= 500) continue;
      throw new Error(`The public source returned HTTP ${response.status}; this source was not refreshed.`);
    }
    const declared = Number(response.headers.get('content-length') ?? 0);
    if (declared > 6_000_000) throw new Error('Source payload exceeded the safe collection size.');
    // Content-Length may be missing, compressed, or incorrect. Enforce the same
    // bound while reading instead of buffering an arbitrary response first.
    const reader = response.body?.getReader();
    if (!reader) return '';
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > 6_000_000) {
        await reader.cancel().catch(() => {});
        throw new Error('Source payload exceeded the safe collection size.');
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, received).toString('utf8');
  }
  throw new Error('Source request failed.');
}
export async function getJSON(url: string, context: FetchContext): Promise<unknown> {
  const body = await getText(url, context);
  try { return JSON.parse(body); } catch { throw new Error('The public source returned invalid JSON.'); }
}
export function text(value: unknown, max = 25_000): string {
  if (typeof value !== 'string') return '';
  const entities: Record<string, string> = { amp: '&', nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>', eacute: 'é', Eacute: 'É', egrave: 'è', agrave: 'à', ecirc: 'ê', ocirc: 'ô', ucirc: 'û', ccedil: 'ç', rsquo: '’', ndash: '–', mdash: '—' };
  // Decode escaped HTML before stripping tags; scripts are removed together with their body.
  let decoded = value;
  for (let pass = 0; pass < 3; pass++) decoded = decoded.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') { const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1)); return Number.isInteger(point) && point >= 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole; }
    return entities[code] ?? whole;
  });
  return decoded.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
export function record(value: unknown): Record<string, unknown> { return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
export function stringList(value: unknown): string[] { return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []; }
export interface PostingInput {
  source: PublicSource; sourceId: string; board: string; title: string; company: string; sector: string;
  location: string; country: string; description: string; contractLabel?: string; postedAt?: string | null;
  url: string; applicationUrl?: string; detailsEvidence?: string[];
}
export function makePosting(input: PostingInput): SourcePosting | null {
  const title = text(input.title, 300); const company = text(input.company, 200); const description = text(input.description);
  if (!title || !company || !input.sourceId || !isAllowedSourceUrl(input.source, input.url)) return null;
  if (input.applicationUrl && !isAllowedSourceUrl(input.source, input.applicationUrl)) return null;
  const details = extractPostingDetails(`${title}. ${description}`, title);
  const rawContract = text(input.contractLabel, 180);
  const evidence = [...details.detailsEvidence, ...(input.detailsEvidence ?? [])];
  if (rawContract) evidence.push(`Provider employment label: ${rawContract}`);
  // Work time is not a contract type. Explicit internship text wins over generic provider templates.
  const explicitTitleInternship = /\b(?:internship|intern|stage|stagiaire)\b/i.test(title);
  const explicitLabelInternship = /\b(?:internship|intern|stage|stagiaire)\b/i.test(rawContract);
  const authoritativeOtherContract = /\b(?:permanent|CDI|CDD|fixed[- ]term|contractor|apprentice|apprenticeship|alternance|apprentissage|temporary|freelance)\b/i.test(rawContract);
  const explicitInternship = explicitLabelInternship || explicitTitleInternship || (!authoritativeOtherContract && details.contract === 'Internship' && !/\b(?:senior|head|director|vice president|VP|principal|staff)\b/i.test(title));
  const workTimeOnly = /^(?:(?:full|part)[_ -]?time(?:\s*\(contract unspecified\))?|permanent\s*\/\s*full[- ]?time)$/i.test(rawContract);
  const conflictingContract = authoritativeOtherContract && explicitTitleInternship && !explicitLabelInternship;
  if (conflictingContract) evidence.push('Contract evidence conflicts: the title identifies an internship but the provider supplies a different contract type; verification required.');
  const contract = conflictingContract ? 'Not specified' : explicitInternship ? 'Internship' : workTimeOnly ? 'Not specified' : rawContract || 'Not specified';
  const now = new Date().toISOString();
  const job: Job = {
    id: randomUUID(), title, company, companyInitials: company.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase(), color: '#9bd8c5', sector: text(input.sector, 100) || 'Not specified',
    location: text(input.location, 300) || 'Not specified', country: text(input.country, 100) || 'Not specified', contract,
    startDate: details.startDate, startDatePrecision: details.startDatePrecision, durationMonths: details.durationMonths, detailsEvidence: evidence,
    role: identifyRole(title, description), description, source: input.source, sourceUrl: input.url, applicationUrl: input.applicationUrl ?? input.url,
    postedAt: input.postedAt && !Number.isNaN(Date.parse(input.postedAt)) ? new Date(input.postedAt).toISOString() : null,
    discoveredAt: now, lastVerifiedAt: now, status: 'active', demo: false,
  };
  return { job, sourceId: `${input.board}:${input.sourceId}`, board: input.board };
}
export function identifyRole(title: string, description: string): string {
  const context = `${title} ${description.slice(0, 1200)}`;
  if (/\b(?:CRM|lifecycle|r[ée]tention|retention|fid[ée]lisation)\b/i.test(context)) return 'CRM';
  if (/\b(?:email|e-mail|e-mailing|emailing)\b/i.test(context)) return 'Email marketing';
  if (/\b(?:UX|UI|user experience|exp[ée]rience utilisateur)\b/i.test(title)) return 'UX';
  if (/\b(?:paid|media buying|acquisition|performance marketing|growth|affiliat)\b/i.test(context)) return 'Paid media';
  if (/\b(?:insights?|analytics|analytique|e-merchandising|data scientist|data analyst)\b/i.test(context)) return 'Customer analytics';
  return 'Digital marketing';
}
const METRO = /\b(?:issy[- ]les[- ]moulineaux|boulogne[- ]billancourt|levallois(?:[- ]perret)?|neuilly(?:[- ]sur[- ]seine)?|clichy|saint[- ]ouen|saint[- ]denis|courbevoie|puteaux|nanterre|pantin|meudon|v[ée]lizy|la d[ée]fense|[îi]le[- ]de[- ]france)\b/i;
export function relevantPosting(posting: SourcePosting, context: FetchContext): boolean {
  const { job } = posting;
  const wantedDubai = context.preferences.locations.some(location => /dubai|duba[ïi]/i.test(location));
  const wantedParis = context.preferences.locations.some(location => /paris/i.test(location));
  const located = (wantedDubai && /\bdubai\b|duba[ïi]/i.test(job.location)) || (wantedParis && (/\bparis\b/i.test(job.location) || (context.includeParisMetro && METRO.test(job.location))));
  if (!located) return false;
  const combined = `${job.title} ${job.description.slice(0, 2000)}`;
  // A description's routine "maintain CRM" must not admit unrelated sales/operations positions.
  if (/\b(?:talent acquisition|recruiter|recruitment|recruiting|human resources|ressources humaines|financial analyst|finance analyst|accounting|treasury)\b/i.test(job.title)) return false;
  const titleRelevant = /\b(?:marketing|CRM|lifecycle|growth|acquisition|email|e-mail|paid|media|performance|ecommerce|e-commerce|affiliation|merchandising|insights?|analytics|analyst|analytique|UX|UI|e[- ]?retail|e[- ]?merchandising|digital|customer|consumer|client|revenue|data scientist)\b/i.test(job.title);
  if (!titleRelevant) return false;
  const preferencePatterns = context.preferences.roles.map(role => {
    if (/CRM|lifecycle|email/i.test(role)) return /\b(?:CRM|lifecycle|email|e-mail|r[ée]tention|retention|fid[ée]lisation|marketing)\b/i;
    if (/analytics|analyt/i.test(role)) return /\b(?:analytics|analyt|analys|data|insights?|consumer|customer|performance|marketing)\b/i;
    if (/paid|media/i.test(role)) return /\b(?:paid|media|acquisition|growth|performance|marketing)\b/i;
    if (/UX/i.test(role)) return /\b(?:UX|UI|user experience|exp[ée]rience utilisateur)\b/i;
    return /\b(?:marketing|digital|CRM|acquisition|growth|media)\b/i;
  });
  return preferencePatterns.length === 0 || preferencePatterns.some(pattern => pattern.test(combined));
}
export function prioritize(postings: SourcePosting[]): SourcePosting[] {
  return [...postings].sort((a, b) => Number(b.job.contract === 'Internship') - Number(a.job.contract === 'Internship') || (b.job.postedAt ?? '').localeCompare(a.job.postedAt ?? ''));
}
