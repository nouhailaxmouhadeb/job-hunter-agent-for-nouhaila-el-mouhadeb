import type { SourceName } from '../../types';
export type PublicSource = Extract<SourceName, 'Lever' | 'Ashby' | 'Greenhouse' | 'SmartRecruiters' | 'Recruitee'>;
export interface BoardSpec { token: string; company: string; sector: string; cities?: string[] }

/** Employer boards verified through documented public interfaces. Env may select a subset, never an arbitrary URL. */
export const BOARD_REGISTRY: Record<PublicSource, readonly BoardSpec[]> = {
  Lever: [
    { token: 'vestiairecollective', company: 'Vestiaire Collective', sector: 'Premium retail' },
    { token: 'ekimetrics', company: 'Ekimetrics', sector: 'Marketing analytics' },
    { token: 'deliverect', company: 'Deliverect', sector: 'Hospitality technology' },
  ],
  Ashby: [
    { token: 'backmarket', company: 'Back Market', sector: 'Retail' },
    { token: 'voodoo', company: 'Voodoo', sector: 'Technology' },
    { token: 'ziina', company: 'Ziina', sector: 'Financial technology' },
    { token: 'checkout.com', company: 'Checkout.com', sector: 'Financial technology' },
  ],
  Greenhouse: [
    { token: 'artefactjobs', company: 'Artefact', sector: 'Marketing analytics' },
    { token: 'deliveroo', company: 'Deliveroo', sector: 'Hospitality technology' },
    { token: 'sothebys', company: "Sotheby's", sector: 'Luxury' },
    { token: 'mirakl', company: 'Mirakl', sector: 'Retail technology' },
  ],
  SmartRecruiters: [
    { token: 'AccorCorpo', company: 'Accor', sector: 'Hospitality', cities: ['Paris', 'Issy-les-Moulineaux', 'Dubai'] },
    { token: 'AccorHotel', company: 'Accor', sector: 'Hospitality', cities: ['Dubai'] },
  ],
  Recruitee: [
    { token: 'amiparis', company: 'AMI PARIS', sector: 'Luxury' },
    { token: 'focusentertainment', company: 'Focus Entertainment', sector: 'Entertainment' },
  ],
};
const ENV_NAMES: Record<PublicSource, string> = { Lever: 'LEVER_BOARDS', Ashby: 'ASHBY_BOARDS', Greenhouse: 'GREENHOUSE_BOARDS', SmartRecruiters: 'SMARTRECRUITERS_BOARDS', Recruitee: 'RECRUITEE_BOARDS' };
export function configuredBoards(source: PublicSource): BoardSpec[] {
  const selected = process.env[ENV_NAMES[source]];
  const registry = BOARD_REGISTRY[source];
  if (selected === undefined) return [...registry];
  const tokens = [...new Set(selected.split(',').map(item => item.trim()).filter(Boolean))];
  if (tokens.some(token => !registry.some(board => board.token === token))) throw new Error(`${source}: an unverified employer board was configured. Select only documented, allowlisted boards.`);
  return tokens.map(token => registry.find(board => board.token === token)!);
}
const CONFIGURATION_ERRORS: Partial<Record<PublicSource, string>> = {};
function safeConfiguredBoards(source: PublicSource): BoardSpec[] {
  try { return configuredBoards(source); }
  catch (error) { CONFIGURATION_ERRORS[source] = error instanceof Error ? error.message : 'The employer board configuration is invalid.'; return []; }
}
export function boardConfigurationError(source: PublicSource): string | undefined { return CONFIGURATION_ERRORS[source]; }
export const LEVER_BOARDS = safeConfiguredBoards('Lever');
export const ASHBY_BOARDS = safeConfiguredBoards('Ashby');
export const GREENHOUSE_BOARDS = safeConfiguredBoards('Greenhouse');
export const SMARTRECRUITERS_BOARDS = safeConfiguredBoards('SmartRecruiters');
export const RECRUITEE_BOARDS = safeConfiguredBoards('Recruitee');

export function allowedRequestUrl(input: string): boolean {
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return false;
    const parts = url.pathname.split('/').filter(Boolean);
    if (url.hostname === 'api.lever.co') return parts.length === 3 && parts[0] === 'v0' && parts[1] === 'postings' && BOARD_REGISTRY.Lever.some(board => board.token === parts[2]);
    if (url.hostname === 'api.ashbyhq.com') return parts.length === 3 && parts[0] === 'posting-api' && parts[1] === 'job-board' && BOARD_REGISTRY.Ashby.some(board => board.token === parts[2]);
    if (url.hostname === 'boards-api.greenhouse.io') return (parts.length === 4 || parts.length === 5) && parts[0] === 'v1' && parts[1] === 'boards' && parts[3] === 'jobs' && BOARD_REGISTRY.Greenhouse.some(board => board.token === parts[2]) && (!parts[4] || /^\d{1,30}$/.test(parts[4]));
    if (url.hostname === 'api.smartrecruiters.com') return (parts.length === 4 || parts.length === 5) && parts[0] === 'v1' && parts[1] === 'companies' && parts[3] === 'postings' && BOARD_REGISTRY.SmartRecruiters.some(board => board.token === parts[2]) && (!parts[4] || /^[a-zA-Z0-9-]+$/.test(parts[4])) && (parts[4] !== undefined || url.searchParams.get('destination') === 'PUBLIC');
    return BOARD_REGISTRY.Recruitee.some(board => url.hostname === `${board.token}.recruitee.com`) && url.pathname === '/api/feeds/offers.xml' && !url.search;
  } catch { return false; }
}
