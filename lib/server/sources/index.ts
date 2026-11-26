import { fetchLever } from './lever';
import { fetchAshby } from './ashby';
import { fetchGreenhouse } from './greenhouse';
import { fetchSmartRecruiters } from './smartrecruiters';
import { fetchRecruitee } from './recruitee';
import { boardConfigurationError } from './config';
import { type FetchContext, type SourceFetchResult, type PublicSource, resultFor, sourceError } from './shared';
export { fetchLever, fetchAshby, fetchGreenhouse, fetchSmartRecruiters, fetchRecruitee };
export type { FetchContext, SourceFetchResult, SourcePosting, PublicSource } from './shared';
export const PUBLIC_ADAPTERS: { source: PublicSource; fetch: (context: FetchContext) => Promise<SourceFetchResult> }[] = [
  { source: 'Lever', fetch: fetchLever }, { source: 'Ashby', fetch: fetchAshby }, { source: 'Greenhouse', fetch: fetchGreenhouse }, { source: 'SmartRecruiters', fetch: fetchSmartRecruiters }, { source: 'Recruitee', fetch: fetchRecruitee },
];
export async function fetchPublicSources(context: FetchContext): Promise<SourceFetchResult[]> {
  return Promise.all(PUBLIC_ADAPTERS.map(async adapter => {
    try {
      const result = await adapter.fetch(context);
      if (result.boards.length === 0) { result.complete = false; result.errors.push(boardConfigurationError(adapter.source) ?? 'No employer boards were configured for this provider.'); }
      return result;
    } catch (error) { const result = resultFor(adapter.source); result.complete = false; result.errors.push(sourceError(error)); return result; }
  }));
}
