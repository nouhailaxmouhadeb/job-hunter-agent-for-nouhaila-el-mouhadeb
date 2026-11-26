import { DEFAULT_PREFERENCES } from '../lib/types';
import { fetchPublicSources } from '../lib/server/sources';

async function main() {
  const results = await fetchPublicSources({ preferences: DEFAULT_PREFERENCES, includeParisMetro: true });
  for (const result of results) console.log(JSON.stringify({
    checkedAt: new Date().toISOString(), source: result.source, rawPublishedRecordsRead: result.fetched,
    matchingRolesAndLocations: result.postings.length, completeConfiguredScope: result.complete, boards: result.boards,
    errors: result.errors,
    sampleJobs: result.postings.filter(posting => posting.job.contract === 'Internship').slice(0, 5).map(({ job, sourceId }) => ({ sourceId, title: job.title, company: job.company, location: job.location, contract: job.contract, startDate: job.startDate, startDatePrecision: job.startDatePrecision, durationMonths: job.durationMonths, url: job.sourceUrl, demo: job.demo })),
  }));
  if (results.some(result => result.fetched === 0 || result.boards.every(board => !board.complete))) process.exitCode = 1;
}
void main().catch(() => { console.error('Public source validation failed. No private data was accessed.'); process.exitCode = 1; });
