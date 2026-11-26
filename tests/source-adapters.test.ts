import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_PREFERENCES } from '../lib/types';
import { DEFAULT_AUTOMATED_SOURCES, isAllowedSourceUrl } from '../lib/sources';
import { BOARD_REGISTRY, allowedRequestUrl } from '../lib/server/sources/config';
import { makePosting, relevantPosting, getJSON, getText, text, type FetchContext } from '../lib/server/sources/shared';
import { normalizeLever, fetchLever } from '../lib/server/sources/lever';
import { normalizeAshby, fetchAshby } from '../lib/server/sources/ashby';
import { normalizeGreenhouse } from '../lib/server/sources/greenhouse';
import { normalizeSmartRecruiters, fetchSmartRecruiters } from '../lib/server/sources/smartrecruiters';
import { normalizeRecruitee, parseRecruiteeXml } from '../lib/server/sources/recruitee';
const context: FetchContext = { preferences: DEFAULT_PREFERENCES, includeParisMetro: true };
function fixture(name: string): Record<string, unknown> { return JSON.parse(readFileSync(new URL(`./fixtures/public-sources/${name}`, import.meta.url), 'utf8')); }
const leverBoard = BOARD_REGISTRY.Lever[0];
const ashbyBoard = BOARD_REGISTRY.Ashby[0];
const ghBoard = BOARD_REGISTRY.Greenhouse[0];
const srBoard = BOARD_REGISTRY.SmartRecruiters[0];
const recruiteeBoard = BOARD_REGISTRY.Recruitee[0];

test('exactly five default sources are real documented public providers', () => {
  assert.deepEqual(DEFAULT_AUTOMATED_SOURCES, ['Lever', 'Ashby', 'Greenhouse', 'SmartRecruiters', 'Recruitee']);
  assert.equal(new Set(DEFAULT_AUTOMATED_SOURCES).size, 5);
});
test('allowlist rejects arbitrary hosts, unverified boards and nonpublic destinations', async () => {
  for (const url of [
    'https://api.lever.co.evil.example/v0/postings/vestiairecollective',
    'https://api.lever.co/v0/postings/unverified-board',
    'http://api.ashbyhq.com/posting-api/job-board/backmarket',
    'https://api.smartrecruiters.com/v1/companies/AccorCorpo/postings?destination=INTERNAL',
    'https://api.smartrecruiters.com/v1/companies/unknown/postings?destination=PUBLIC',
    'https://amiparis.recruitee.com/api/offers',
    'https://amiparis.recruitee.com/api/feeds/offers.xml?url=http://127.0.0.1',
  ]) {
    assert.equal(allowedRequestUrl(url), false, url);
  }
  let called = false;
  await assert.rejects(getJSON('https://127.0.0.1/private', { ...context, fetcher: async () => { called = true; return new Response('{}'); } }), /allowlist/);
  assert.equal(called, false);
  assert.equal(isAllowedSourceUrl('Lever', 'javascript:alert(1)'), false);
});
test('real public fixtures normalize without mock scores or fabricated availability', () => {
  const lever = normalizeLever(fixture('lever-vestiaire.json'), leverBoard)!;
  assert.match(lever.job.title, /Performance Marketing Intern/);
  assert.equal(lever.job.source, 'Lever');
  assert.equal(lever.job.contract, 'Internship');
  assert.equal(lever.job.demo, false);
  assert.equal(lever.job.evaluation, undefined);
  assert.equal(lever.job.startDate, '2027-01-01');
  assert.equal(lever.job.durationMonths, null);
  const ashby = normalizeAshby(fixture('ashby-backmarket.json'), ashbyBoard)!;
  assert.equal(ashby.job.contract, 'Internship');
  assert.equal(ashby.job.startDate, '2027-01-01');
  assert.equal(ashby.job.durationMonths, 6);
  assert.equal(ashby.job.startDatePrecision, 'month');
});
test('Ashby hidden jobs are excluded and FullTime is not permanent', () => {
  const raw = fixture('ashby-backmarket.json');
  assert.equal(normalizeAshby({ ...raw, isListed: false }, ashbyBoard), null);
  const full = normalizeAshby({ ...raw, title: 'CRM Specialist', descriptionPlain: 'Manage customer retention and analytics.', employmentType: 'FullTime' }, ashbyBoard)!;
  assert.equal(full.job.contract, 'Not specified');
});
test('explicit permanent employment survives incidental internship references', () => {
  const raw = fixture('lever-vestiaire.json');
  const result = normalizeLever({ ...raw, text: 'Senior Analytics Engineer', categories: { location: 'Paris', commitment: 'Permanent contract' }, descriptionPlain: 'Lead analytics. We mentor students through our internship program.', description: '', descriptionBody: '', descriptionBodyPlain: '', lists: [], additional: '', additionalPlain: '' }, leverBoard)!;
  assert.equal(result.job.contract, 'Permanent contract');
});
test('Greenhouse updated_at does not become publication date and HTML is decoded', () => {
  const raw = fixture('greenhouse-artefact.json');
  const job = normalizeGreenhouse({ ...raw, first_published: undefined, published_at: undefined }, ghBoard)!.job;
  assert.equal(job.postedAt, null);
  assert.match(job.description, /January 2027/);
  assert.doesNotMatch(job.description, /&lt;|<p>/);
  assert.ok(job.detailsEvidence?.some(item => item.startsWith('Provider last update:')));
});
test('SmartRecruiters full-time template is not a permanent conflict; ambiguous months stay unknown', () => {
  const raw = fixture('smartrecruiters-accor.json');
  const posting = normalizeSmartRecruiters({ ...raw, typeOfEmployment: { id: 'permanent', label: 'Full-time' } }, srBoard)!;
  assert.equal(posting.job.contract, 'Internship');
  assert.equal(posting.job.startDate, null);
  assert.equal(posting.job.durationMonths, 6);
  assert.ok(posting.job.detailsEvidence?.some(item => item.includes('identifier: permanent')));
});
test('Recruitee projected public fields exclude mailbox and candidate data', () => {
  const posting = normalizeRecruitee({ ...fixture('recruitee-ami.json'), mailbox_email: 'not-a-recruiter@example.invalid', candidates: [{ private: 'do not collect' }] }, recruiteeBoard)!;
  assert.equal(posting.job.source, 'Recruitee');
  assert.equal(posting.job.contract, 'Internship');
  assert.equal(posting.job.startDate, '2027-03-01');
  assert.equal(posting.job.durationMonths, 6);
  assert.doesNotMatch(JSON.stringify(posting), /not-a-recruiter|do not collect|mailbox_email|candidates/);
});
test('Recruitee XML rejects entity declarations and malformed documents', () => {
  assert.throws(() => parseRecruiteeXml('<!DOCTYPE x [<!ENTITY ex SYSTEM "file:///etc/passwd">]><offers/>'), /entity declarations/);
  assert.throws(() => parseRecruiteeXml('<offers><offer></offers>'), /malformed/);
  assert.deepEqual(parseRecruiteeXml('<offers/>'), []);
});
test('location filtering preserves suburb name and excludes unrelated HR acquisition jobs', () => {
  const post = makePosting({ source: 'Lever', sourceId: 'test', board: leverBoard.token, company: leverBoard.company, sector: leverBoard.sector, title: 'CRM Intern', description: 'Customer analytics internship.', location: 'Issy-les-Moulineaux', country: 'France', url: 'https://jobs.lever.co/vestiairecollective/test' })!;
  assert.equal(relevantPosting(post, context), true);
  assert.equal(post.job.location, 'Issy-les-Moulineaux');
  assert.equal(relevantPosting(post, { ...context, includeParisMetro: false }), false);
  assert.equal(relevantPosting({ ...post, job: { ...post.job, title: 'Talent Acquisition Intern' } }, context), false);
});
test('Lever pagination must advance and a failed board never reports complete', async () => {
  const calls: string[] = [];
  const raw = fixture('lever-vestiaire.json');
  const mocked: typeof fetch = async input => {
    const url = String(input); calls.push(url);
    const parsed = new URL(url);
    if (!parsed.pathname.endsWith('/vestiairecollective')) return new Response('[]', { headers: { 'Content-Type': 'application/json' } });
    const rows = Array.from({ length: 100 }, (_, index) => ({ ...raw, id: `same-${index}` }));
    return new Response(JSON.stringify(rows), { headers: { 'Content-Type': 'application/json' } });
  };
  const result = await fetchLever({ ...context, fetcher: mocked });
  assert.equal(result.complete, false);
  assert.ok(result.errors.some(error => /repeated/.test(error)));
  assert.ok(calls.some(url => new URL(url).searchParams.get('skip') === '100'));
  assert.equal(result.activeIds.vestiairecollective, undefined);
});
test('text sanitizer decodes nested HTML without retaining scripts', () => {
  assert.equal(text('&amp;lt;p&amp;gt;CRM &amp;amp; analytics&amp;lt;/p&amp;gt;'), 'CRM & analytics');
  assert.equal(text('<script>private()</script><p>Marketing</p>'), 'Marketing');
});

test('one failing provider does not erase or falsify successful empty feeds', async () => {
  const { fetchPublicSources } = await import('../lib/server/sources');
  const mocked: typeof fetch = async input => {
    const url = new URL(String(input));
    if (url.hostname === 'api.lever.co') return new Response('rate limited', { status: 429 });
    if (url.hostname === 'api.ashbyhq.com') return Response.json({ jobs: [] });
    if (url.hostname === 'boards-api.greenhouse.io') return Response.json({ jobs: [], meta: { total: 0 } });
    if (url.hostname === 'api.smartrecruiters.com') return Response.json({ content: [], totalFound: 0 });
    if (url.hostname.endsWith('.recruitee.com')) return new Response('<offers/>', { headers: { 'Content-Type': 'text/xml' } });
    throw new Error('Unexpected request');
  };
  const results = await fetchPublicSources({ ...context, fetcher: mocked });
  assert.equal(results.length, 5);
  assert.equal(results.find(result => result.source === 'Lever')!.complete, false);
  assert.ok(results.find(result => result.source === 'Lever')!.errors.some(error => /rate limit/i.test(error)));
  for (const result of results.filter(result => result.source !== 'Lever')) {
    assert.equal(result.complete, true, result.source);
    assert.equal(result.errors.length, 0, result.source);
    assert.equal(result.postings.length, 0);
  }
});

test('unsafe source links and expired collection deadlines are rejected without network access', async () => {
  const raw = fixture('ashby-backmarket.json');
  assert.equal(normalizeAshby({ ...raw, jobUrl: 'https://jobs.ashbyhq.com.evil.example/backmarket/job' }, ashbyBoard), null);
  assert.equal(normalizeAshby({ ...raw, applyUrl: 'javascript:alert(1)' }, ashbyBoard), null);
  let called = false;
  await assert.rejects(getJSON('https://api.ashbyhq.com/posting-api/job-board/backmarket', { ...context, deadline: Date.now() - 1, fetcher: async () => { called = true; return Response.json({ jobs: [] }); } }), /deadline/);
  assert.equal(called, false);
});

test('an oversized streamed source is cancelled even without a truthful content length', async () => {
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(3_000_000));
      controller.enqueue(new Uint8Array(3_000_001));
    },
    cancel() { cancelled = true; },
  });
  await assert.rejects(getText('https://api.ashbyhq.com/posting-api/job-board/backmarket', {
    ...context,
    fetcher: async () => new Response(stream, { headers: { 'content-length': '1' } }),
  }), /safe collection size/);
  assert.equal(cancelled, true);
});

test('a malformed listed row makes absence checks unavailable without rejecting hidden Ashby jobs', async () => {
  const raw = fixture('ashby-backmarket.json');
  const mocked: typeof fetch = async input => {
    const target = new URL(String(input)).pathname;
    if (target.endsWith('/backmarket')) return Response.json({ jobs: [raw, { ...raw, id: 'malformed', jobUrl: '' }] });
    return Response.json({ jobs: [{ ...raw, isListed: false }] });
  };
  const result = await fetchAshby({ ...context, fetcher: mocked });
  assert.equal(result.activeIds.backmarket, undefined);
  assert.equal(result.boards.find(board => board.board === 'backmarket')!.complete, false);
  assert.equal(result.boards.find(board => board.board === 'voodoo')!.complete, true);
  assert.equal(result.complete, false);
  assert.ok(result.errors.some(error => /listed rows lacked valid/.test(error)));
});
