import "server-only";
import { randomUUID } from "node:crypto";
import type { Job, Preferences, SearchRun, SourceName } from "../types";
import { DEFAULT_PREFERENCES } from "../types";
import {
  areSameListing,
  canonicalizeUrl,
  contentHash,
  listingKey,
} from "../dedupe";
import { isAllowedSourceUrl } from "../sources";
import { extractPostingDetails } from "../posting-details";
import { adminDb } from "./db";
import { ApiError } from "./http";
import { enqueueEvaluation, evaluationQueueConfigured } from "./task-queue";
import { enqueuePendingEvaluation } from "./evaluation-queue";
import { PUBLIC_ADAPTERS, type FetchContext, type SourceFetchResult, type SourcePosting } from "./sources";
import { prioritize } from "./sources/shared";
import { boardConfigurationError, type PublicSource } from "./sources/config";

type StoredJob = Job & {
  sourceRecord?: { id: string; board: string; detailsCheckedAt?: string };
  sourceLinks?: { source: SourceName; url: string | null }[];
};
interface ExistingRow {
  id: string;
  data: StoredJob;
  canonical_key: string;
  content_hash: string;
}
interface AdzunaListing {
  id?: string;
  title?: string;
  description?: string;
  redirect_url?: string;
  created?: string;
  company?: { display_name?: string };
  location?: { display_name?: string };
  contract_type?: string;
  contract_time?: string;
}

export function adzunaConfigured(): boolean {
  return (
    process.env.ADZUNA_ENABLED === "true" &&
    process.env.ADZUNA_LICENSE_CONFIRMED === "true" &&
    Boolean(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY)
  );
}

function plainText(value: unknown, max = 25_000): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

async function fetchAdzuna(role: string): Promise<AdzunaListing[]> {
  const url = new URL("https://api.adzuna.com/v1/api/jobs/fr/search/1");
  url.searchParams.set("app_id", process.env.ADZUNA_APP_ID!);
  url.searchParams.set("app_key", process.env.ADZUNA_APP_KEY!);
  url.searchParams.set("results_per_page", "25");
  url.searchParams.set("what", `${role} stage`);
  url.searchParams.set("where", "Paris");
  url.searchParams.set("sort_by", "date");
  url.searchParams.set("content-type", "application/json");
  for (let attempt = 0; attempt < 2; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
        redirect: "error",
      });
    } catch {
      if (attempt === 0) continue;
      throw new ApiError(
        502,
        "Adzuna did not respond. No existing jobs were deleted.",
      );
    }
    if (response.status === 429)
      throw new ApiError(
        429,
        "Adzuna quota reached. Wait for the provider limit to reset.",
      );
    if (!response.ok) {
      if (response.status >= 500 && attempt === 0) continue;
      throw new ApiError(
        502,
        "Adzuna access failed. Check credentials, permissions, and provider status.",
      );
    }
    const payload = (await response.json()) as { results?: unknown };
    if (!Array.isArray(payload.results))
      throw new ApiError(502, "Adzuna returned an unexpected response.");
    return payload.results.slice(0, 25) as AdzunaListing[];
  }
  return [];
}

function toJob(raw: AdzunaListing, role: string): Job | null {
  const title = plainText(raw.title, 300);
  const url =
    typeof raw.redirect_url === "string" &&
    isAllowedSourceUrl("Adzuna", raw.redirect_url)
      ? raw.redirect_url
      : null;
  if (!title || !url) return null;
  const company = plainText(raw.company?.display_name, 200) || "Not specified";
  const description = plainText(raw.description);
  const details = extractPostingDetails(description, title);
  const suppliedContract = plainText(raw.contract_type, 100);
  // Work-time values do not identify an internship or any other contract type.
  const sourceContract = /^(?:full|part)[_ -]?time$/i.test(suppliedContract)
    ? ""
    : suppliedContract;
  const now = new Date().toISOString();
  return {
    id: randomUUID(),
    title,
    company,
    companyInitials: company
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase(),
    color: "#9bd8c5",
    sector: "Not specified",
    location: plainText(raw.location?.display_name, 300) || "Not specified",
    country: "France",
    contract: sourceContract || details.contract || "Not specified",
    startDate: details.startDate,
    startDatePrecision: details.startDatePrecision,
    durationMonths: details.durationMonths,
    detailsEvidence: details.detailsEvidence,
    role,
    description,
    source: "Adzuna",
    sourceUrl: url,
    applicationUrl: url,
    postedAt:
      raw.created && !Number.isNaN(Date.parse(raw.created))
        ? new Date(raw.created).toISOString()
        : null,
    discoveredAt: now,
    lastVerifiedAt: now,
    status: "active",
    demo: false,
  };
}

/** Preserve original primary source plus all exact-match source references. */
export async function storeJob(
  ownerId: string,
  incoming: Job,
  sourceId?: string,
  knownRows?: ExistingRow[],
): Promise<{ added: boolean; id: string; changed: boolean }> {
  const db = adminDb();
  const canonicalKey = listingKey(
    incoming.source,
    sourceId,
    incoming.sourceUrl,
  );
  const { data: exact, error: exactError } = await db
    .from("jobs")
    .select("id,data,canonical_key,content_hash")
    .eq("owner_id", ownerId)
    .eq("canonical_key", canonicalKey)
    .maybeSingle();
  if (exactError) throw new ApiError(500, "Could not check existing jobs.");
  let existing = exact as ExistingRow | null;
  if (!existing) {
    let candidates = knownRows;
    if (!candidates) {
      const result = await db
        .from("jobs")
        .select("id,data,canonical_key,content_hash")
        .eq("owner_id", ownerId)
        .order("created_at", { ascending: false })
        .limit(1000);
      if (result.error)
        throw new ApiError(500, "Could not check matching jobs.");
      candidates = result.data as ExistingRow[];
    }
    existing =
      candidates?.find((row) => areSameListing(row.data, incoming)) ?? null;
  }
  const hash = contentHash(incoming);
  if (existing) {
    const links = [
      ...(existing.data.sourceLinks ?? [
        { source: existing.data.source, url: existing.data.sourceUrl },
      ]),
    ];
    if (
      !links.some(
        (link) =>
          link.source === incoming.source && link.url === incoming.sourceUrl,
      )
    )
      links.push({ source: incoming.source, url: incoming.sourceUrl });
    // For a cross-source duplicate keep the original description and identity; do not combine incompatible assertions.
    const samePrimary = existing.canonical_key === canonicalKey;
    const next: StoredJob = samePrimary
      ? {
          ...incoming,
          id: existing.id,
          discoveredAt: existing.data.discoveredAt,
          sourceLinks: links,
        }
      : { ...existing.data, sourceLinks: links };
    if (
      samePrimary &&
      existing.content_hash === hash &&
      existing.data.evaluation
    )
      next.evaluation = existing.data.evaluation;
    const changed = samePrimary && existing.content_hash !== hash;
    const { error } = await db
      .from("jobs")
      .update({
        data: next,
        content_hash: samePrimary ? hash : existing.content_hash,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .eq("owner_id", ownerId);
    if (error) throw new ApiError(500, "Could not refresh the saved listing.");
    existing.data = next;
    if (samePrimary) existing.content_hash = hash;
    return { added: false, id: existing.id, changed };
  }
  const stored: StoredJob = {
    ...incoming,
    sourceLinks: [{ source: incoming.source, url: incoming.sourceUrl }],
  };
  const { error } = await db.from("jobs").insert({
    id: incoming.id,
    owner_id: ownerId,
    data: stored,
    canonical_key: canonicalKey,
    content_hash: hash,
  });
  if (error?.code === "23505") {
    const { data: concurrent } = await db
      .from("jobs")
      .select("id")
      .eq("owner_id", ownerId)
      .eq("canonical_key", canonicalKey)
      .single();
    if (!concurrent)
      throw new ApiError(
        409,
        "A matching listing is being saved. Retry the import.",
      );
    return { added: false, id: concurrent.id, changed: false };
  }
  if (error) throw new ApiError(500, "Could not save the new listing.");
  knownRows?.push({
    id: incoming.id,
    data: stored,
    canonical_key: canonicalKey,
    content_hash: hash,
  });
  return { added: true, id: incoming.id, changed: true };
}

export async function queueStoredJobEvaluation(ownerId: string, jobId: string, revision = 'initial'): Promise<'cloud' | 'native'> {
  if (evaluationQueueConfigured()) {
    try { if (await enqueueEvaluation(ownerId, jobId, revision)) return 'cloud'; } catch { /* A durable native task is the fallback, never a lost evaluation. */ }
  }
  await enqueuePendingEvaluation(ownerId, jobId);
  return 'native';
}

type CollectedSource = Omit<SourceFetchResult, 'source'> & { source: SourceName };
const PER_SOURCE_STORE_LIMIT = 20;
const RUN_STORE_LIMIT = 100;

async function collectAdzuna(context: FetchContext): Promise<CollectedSource> {
  const result: CollectedSource = { source: 'Adzuna', fetched: 0, postings: [], complete: false, errors: [], boards: [], activeIds: {} };
  if (!context.preferences.locations.some(location => /paris/i.test(location))) {
    result.errors.push('The optional France API does not cover your selected locations.');
    return result;
  }
  const seen = new Set<string>();
  for (const role of [...new Set(context.preferences.roles)].slice(0, 7)) {
    try {
      const rows = await fetchAdzuna(role);
      result.fetched += rows.length;
      for (const raw of rows) {
        const job = toJob(raw, role);
        if (!job) continue;
        const id = `fr:${raw.id ?? job.sourceUrl}`;
        if (seen.has(id)) continue;
        seen.add(id);
        result.postings.push({ job, sourceId: id, board: 'fr' });
      }
    } catch (error) { result.errors.push(error instanceof ApiError ? error.message : 'The optional Adzuna query failed.'); }
  }
  // This optional endpoint reads only page one for each role: absence must never imply expiry.
  result.boards.push({ board: 'fr', fetched: result.fetched, complete: false });
  return result;
}

async function refreshPublishedPresence(ownerId: string, knownRows: ExistingRow[], result: CollectedSource): Promise<number> {
  let noLongerReturned = 0;
  const now = new Date().toISOString();
  const db = adminDb();
  let checked = 0;
  const oldestFirst = [...knownRows].sort((a, b) => (a.data.lastVerifiedAt ?? "").localeCompare(b.data.lastVerifiedAt ?? ""));
  for (const row of oldestFirst) {
    if (checked >= 50) break;
    if (row.data.source !== result.source || !row.data.sourceRecord) continue;
    const identity = row.data.sourceRecord;
    const active = result.activeIds[identity.board];
    if (!active) continue; // Never inspect absence in a failed, filtered, or incomplete feed.
    const present = active.includes(identity.id);
    if (present && row.data.lastVerifiedAt && Date.now() - Date.parse(row.data.lastVerifiedAt) < 5 * 60_000) continue;
    checked++;
    const evidence = (row.data.detailsEvidence ?? []).filter(item => !item.startsWith('Publication presence:'));
    let next: StoredJob;
    if (present) {
      next = { ...row.data, lastVerifiedAt: now, ...(row.data.status === 'unknown' && row.data.detailsEvidence?.some(item => item.startsWith('Publication presence:')) ? { status: 'active' as const } : {}), detailsEvidence: evidence };
    } else {
      noLongerReturned++;
      next = { ...row.data, status: row.data.status === 'expired' ? 'expired' : 'unknown', detailsEvidence: [...evidence, `Publication presence: no longer returned by the complete ${result.source} published-job feed as of ${now}. Closure is not independently confirmed.`] };
    }
    const { error } = await db.from('jobs').update({ data: next, updated_at: now }).eq('id', row.id).eq('owner_id', ownerId);
    if (error) throw new ApiError(500, 'Could not record publication-presence checks.');
    row.data = next;
  }
  return noLongerReturned;
}

export async function collectJobs(ownerId: string, slotKey: string | null = null): Promise<SearchRun & { duplicate?: boolean; sources?: SearchRun[] }> {
  const db = adminDb();
  const now = new Date().toISOString();
  const staleBefore = new Date(Date.now() - 10 * 60_000).toISOString();
  const { error: staleError } = await db.from('search_runs').update({ status: 'failed', completed_at: now, message: 'The prior execution timed out. Existing jobs were preserved.' }).eq('owner_id', ownerId).eq('status', 'running').lt('started_at', staleBefore);
  if (staleError) throw new ApiError(500, 'Could not check prior collection state.');
  const run: SearchRun = { id: randomUUID(), startedAt: now, completedAt: null, status: 'running', source: 'All sources', found: 0, added: 0, message: 'Collecting documented public employer feeds from five platforms.' };
  const { error: claimError } = await db.from('search_runs').insert({ id: run.id, owner_id: ownerId, slot_key: slotKey, parent_run_id: null, source: run.source, status: run.status, found: 0, added: 0, message: run.message, started_at: now });
  if (claimError?.code === '23505') {
    if (slotKey) {
      const { data } = await db.from('search_runs').select('*').eq('owner_id', ownerId).eq('slot_key', slotKey).maybeSingle();
      if (data) return { ...fromRunRow(data), duplicate: true };
    }
    throw new ApiError(409, 'Another collection run is already active. Check search history before retrying.');
  }
  if (claimError) throw new ApiError(500, 'Could not record this run. Apply all database migrations before enabling collection.');
  const children: SearchRun[] = [];
  let stored = 0;
  try {
    const [{ data: preferenceRow, error: preferenceError }, { data: existingRows, error: existingError }] = await Promise.all([
      db.from('preferences').select('data').eq('owner_id', ownerId).maybeSingle(),
      db.from('jobs').select('id,data,canonical_key,content_hash').eq('owner_id', ownerId).order('created_at', { ascending: false }).limit(1000),
    ]);
    if (preferenceError || existingError) throw new ApiError(500, 'Could not read preferences or existing job identities.');
    const preferences = (preferenceRow?.data ?? DEFAULT_PREFERENCES) as Preferences;
    const knownRows = (existingRows ?? []) as ExistingRow[];
    const knownSourceIds = new Set(knownRows.flatMap(row => row.data.sourceRecord ? [`${row.data.source}:${row.data.sourceRecord.id}`] : []));
    const knownCheckedAt = new Map<string, string>(knownRows.flatMap(row => row.data.sourceRecord ? [[`${row.data.source}:${row.data.sourceRecord.id}`, row.data.sourceRecord.detailsCheckedAt ?? row.data.discoveredAt] as const] : []));
    const knownContent = new Map<string, string>(knownRows.flatMap(row => row.data.sourceRecord ? [[`${row.data.source}:${row.data.sourceRecord.id}`, row.content_hash] as const] : []));
    const context: FetchContext = { preferences, includeParisMetro: process.env.INCLUDE_PARIS_METRO !== 'false', knownSourceIds, knownCheckedAt, deadline: Date.now() + 160_000 };
    const adapters: { source: SourceName; fetch: (context: FetchContext) => Promise<CollectedSource> }[] = [...PUBLIC_ADAPTERS];
    if (adzunaConfigured()) adapters.push({ source: 'Adzuna', fetch: collectAdzuna });
    const results = await Promise.all(adapters.map(async adapter => {
      const child: SearchRun = { id: randomUUID(), startedAt: new Date().toISOString(), completedAt: null, status: 'running', source: adapter.source, found: 0, added: 0, message: 'Reading configured documented public employer feeds.' };
      children.push(child);
      const { error } = await db.from('search_runs').insert({ id: child.id, owner_id: ownerId, parent_run_id: run.id, slot_key: null, source: child.source, status: child.status, found: 0, added: 0, message: child.message, started_at: child.startedAt });
      if (error) throw new ApiError(500, 'Could not record per-source collection. Verify the source-history migration.');
      let result: CollectedSource;
      try {
        result = await adapter.fetch(context);
        if (!result.boards.length) { result.complete = false; result.errors.push(boardConfigurationError(adapter.source as PublicSource) ?? 'No employer board is configured for this source.'); }
      } catch (error) {
        result = { source: adapter.source, postings: [], fetched: 0, complete: false, errors: [error instanceof Error ? error.message : 'Source collection failed.'], boards: [], activeIds: {} };
      }
      return { child, result };
    }));
    for (const { child, result } of results) {
      child.found = result.postings.length;
      const errors = [...result.errors];
      let retained = 0; let queued = 0; let queueFailures = 0;
      const unscoredUnchangedIds: string[] = [];
      const priority = (posting: SourcePosting) => {
        const key = `${posting.job.source}:${posting.sourceId}`;
        return !knownSourceIds.has(key) ? 0 : knownContent.get(key) !== contentHash(posting.job) ? 1 : 2;
      };
      const ranked = prioritize(result.postings).sort((a, b) => priority(a) - priority(b) || (knownCheckedAt.get(`${a.job.source}:${a.sourceId}`) ?? '').localeCompare(knownCheckedAt.get(`${b.job.source}:${b.sourceId}`) ?? ''));
      const seen = new Set<string>();
      for (const posting of ranked) {
        if (retained >= PER_SOURCE_STORE_LIMIT || stored >= RUN_STORE_LIMIT) break;
        if (seen.has(posting.sourceId)) continue;
        seen.add(posting.sourceId);
        try {
          const identified: StoredJob = { ...posting.job, sourceRecord: { id: posting.sourceId, board: posting.board, detailsCheckedAt: new Date().toISOString() } };
          const outcome = await storeJob(ownerId, identified, posting.sourceId, knownRows);
          retained++; stored++;
          if (outcome.added) child.added++;
          if (outcome.changed && posting.job.status !== 'expired') {
            try { await queueStoredJobEvaluation(ownerId, outcome.id, contentHash(posting.job)); queued++; }
            catch { queueFailures++; }
          } else if (posting.job.status !== 'expired' && !knownRows.find(row => row.id === outcome.id)?.data.evaluation) {
            unscoredUnchangedIds.push(outcome.id);
          }
        } catch (error) { errors.push(error instanceof ApiError ? error.message : 'A listing could not be stored.'); }
      }
      if (unscoredUnchangedIds.length) {
        // Recover a previously failed enqueue on a later search without resetting
        // an existing task's blocked state, retry backoff, or active worker lease.
        const { data: recovered, error: recoveryError } = await db.from('pending_evaluations').upsert(
          [...new Set(unscoredUnchangedIds)].map(jobId => ({ owner_id: ownerId, job_id: jobId })),
          { onConflict: 'owner_id,job_id', ignoreDuplicates: true },
        ).select('job_id');
        if (recoveryError) errors.push('Could not recover missing evaluation tasks; existing tasks were preserved.');
        else queued += recovered?.length ?? 0;
      }
      let noLongerReturned = 0;
      try { noLongerReturned = await refreshPublishedPresence(ownerId, knownRows, result); }
      catch (error) { errors.push(error instanceof ApiError ? error.message : 'Presence checks could not be recorded.'); }
      const capped = result.postings.length > retained;
      const successfulReads = result.boards.some(board => board.complete) || result.fetched > 0;
      child.status = !successfulReads ? 'failed' : errors.length || !result.complete || capped || queueFailures ? 'partial' : 'completed';
      child.completedAt = new Date().toISOString();
      const boardSummary = result.boards.map(board => `${board.board}: ${board.fetched}${board.complete ? '' : ' (partial)'}`).join('; ');
      child.message = `${result.fetched} public records read; ${child.found} location/role matches; ${retained} retained; ${child.added} new; ${queued} evaluations queued${queueFailures ? `, ${queueFailures} enqueue failures` : ''}. ${capped ? `Safety cap: ${PER_SOURCE_STORE_LIMIT}/source and ${RUN_STORE_LIMIT}/run; unseen jobs take priority on later runs. ` : ''}${noLongerReturned ? `${noLongerReturned} prior listings are no longer returned; closure remains unconfirmed. ` : ''}${context.includeParisMetro ? 'Paris coverage includes nearby suburbs with their actual city shown. ' : 'Paris suburbs are excluded. '}${boardSummary ? `Boards: ${boardSummary}. ` : ''}${errors.length ? `Issues: ${errors.join(' ').slice(0, 1000)}` : ''}`;
      const { error } = await db.from('search_runs').update({ status: child.status, found: child.found, added: child.added, message: child.message, completed_at: child.completedAt }).eq('id', child.id).eq('owner_id', ownerId);
      if (error) throw new ApiError(500, 'A source finished but its history could not be saved.');
    }
    run.found = children.reduce((sum, child) => sum + child.found, 0);
    run.added = children.reduce((sum, child) => sum + child.added, 0);
    run.status = children.every(child => child.status === 'failed') ? 'failed' : children.every(child => child.status === 'completed') ? 'completed' : 'partial';
    run.message = `${children.filter(child => child.status !== 'failed').length}/${children.length} sources returned public data. ${run.found} location/role matches; ${stored} retained; ${run.added} new jobs. See per-source history for HTTP failures, board scope, caps, evaluation queues, and bounded publication-presence checks (up to50 prior records/source). No private candidate data or protected pages were accessed.`;
  } catch (error) {
    run.status = 'failed';
    run.message = error instanceof ApiError ? error.message : 'Collection could not finish. Existing jobs and completed source records were preserved.';
    // Do not leave child rows running after a failed coordinator.
    for (const child of children.filter(child => child.status === 'running')) {
      child.status = 'failed'; child.completedAt = new Date().toISOString(); child.message = 'Collection coordinator stopped before this source could be recorded.';
      await db.from('search_runs').update({ status: child.status, completed_at: child.completedAt, message: child.message }).eq('id', child.id).eq('owner_id', ownerId);
    }
  }
  run.completedAt = new Date().toISOString();
  const { error } = await db.from('search_runs').update({ status: run.status, found: run.found, added: run.added, message: run.message, completed_at: run.completedAt }).eq('id', run.id).eq('owner_id', ownerId);
  if (error) throw new ApiError(500, 'Collection finished but its summary could not be saved. Check history before retrying.');
  return { ...run, sources: children };
}

export function fromRunRow(row: Record<string, unknown>): SearchRun {
  return {
    id: String(row.id),
    startedAt: String(row.started_at),
    completedAt: typeof row.completed_at === "string" ? row.completed_at : null,
    status: row.status as SearchRun["status"],
    source: String(row.source),
    found: Number(row.found),
    added: Number(row.added),
    message: String(row.message ?? ""),
  };
}

export function sanitizeImportedText(text: string): string {
  return plainText(text);
}
export function normalizedImportedUrl(url: string): string {
  return canonicalizeUrl(url);
}
