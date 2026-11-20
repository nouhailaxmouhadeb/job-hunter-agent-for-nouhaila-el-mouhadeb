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

type StoredJob = Job & {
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
    return {
      added: false,
      id: existing.id,
      changed: samePrimary && existing.content_hash !== hash,
    };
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

export async function collectJobs(
  ownerId: string,
  slotKey: string | null = null,
): Promise<SearchRun & { duplicate?: boolean }> {
  if (!adzunaConfigured())
    throw new ApiError(
      503,
      "No automated source is connected. Configure authorized Adzuna access; other sources currently support permitted manual imports only.",
    );
  const db = adminDb();
  const now = new Date().toISOString();
  // Recover interrupted serverless executions only after twice the maximum route duration.
  const staleBefore = new Date(Date.now() - 10 * 60_000).toISOString();
  const { error: staleError } = await db
    .from("search_runs")
    .update({
      status: "failed",
      completed_at: now,
      message:
        "The previous run timed out before recording completion. Existing jobs were preserved.",
    })
    .eq("owner_id", ownerId)
    .eq("status", "running")
    .lt("started_at", staleBefore);
  if (staleError)
    throw new ApiError(500, "Could not check prior collection state.");
  const run: SearchRun = {
    id: randomUUID(),
    startedAt: now,
    completedAt: null,
    status: "running",
    source: "Adzuna",
    found: 0,
    added: 0,
    message:
      "Collecting official API results. Other sources are not being searched.",
  };
  const { error: claimError } = await db.from("search_runs").insert({
    id: run.id,
    owner_id: ownerId,
    slot_key: slotKey,
    source: run.source,
    status: run.status,
    found: 0,
    added: 0,
    message: run.message,
    started_at: now,
  });
  if (claimError?.code === "23505" && slotKey) {
    const { data } = await db
      .from("search_runs")
      .select("*")
      .eq("owner_id", ownerId)
      .eq("slot_key", slotKey)
      .single();
    if (data) return { ...fromRunRow(data), duplicate: true };
    throw new ApiError(409, "This time slot has already been claimed.");
  }
  if (claimError)
    throw new ApiError(500, "Could not record the collection run.");
  try {
    const { data: preferenceRow, error: preferenceError } = await db
      .from("preferences")
      .select("data")
      .eq("owner_id", ownerId)
      .maybeSingle();
    if (preferenceError)
      throw new ApiError(500, "Could not read search preferences.");
    const preferences = (preferenceRow?.data ??
      DEFAULT_PREFERENCES) as Preferences;
    if (!preferences.locations.some((location) => /paris/i.test(location))) {
      run.status = "completed";
      run.message =
        "Skipped: the connected France API does not cover your selected locations. No Dubai API is connected.";
    } else {
      const roles = [...new Set(preferences.roles)].slice(0, 7);
      let failures = 0;
      let queued = 0;
      let queueFailures = 0;
      const { data: existingRows, error: existingError } = await db
        .from("jobs")
        .select("id,data,canonical_key,content_hash")
        .eq("owner_id", ownerId)
        .order("created_at", { ascending: false })
        .limit(1000);
      if (existingError)
        throw new ApiError(500, "Could not read listing identities.");
      const knownRows = (existingRows ?? []) as ExistingRow[];
      const observed = new Set<string>();
      for (const role of roles) {
        if (run.found >= 50) break;
        let listings: AdzunaListing[];
        try {
          listings = await fetchAdzuna(role);
        } catch (error) {
          failures++;
          if (error instanceof ApiError && error.status === 429) break;
          continue;
        }
        for (const raw of listings) {
          if (run.found >= 50) break;
          const job = toJob(raw, role);
          if (!job) continue;
          const key = listingKey(job.source, raw.id, job.sourceUrl);
          if (observed.has(key)) continue;
          observed.add(key);
          run.found++;
          const result = await storeJob(ownerId, job, raw.id, knownRows);
          if (result.added) run.added++;
          if (result.changed && evaluationQueueConfigured()) {
            try {
              if (await enqueueEvaluation(ownerId, result.id, contentHash(job)))
                queued++;
            } catch {
              queueFailures++;
            }
          }
        }
      }
      run.status =
        failures || queueFailures
          ? run.found > 0
            ? "partial"
            : "failed"
          : "completed";
      const evaluationMessage = evaluationQueueConfigured()
        ? `${queued} evaluations queued${queueFailures ? `; ${queueFailures} enqueue failures (evaluate manually)` : ""}. `
        : "Automatic evaluation queue is not configured; evaluations are available on demand after CV verification. ";
      run.message = `${run.found} unique API listings checked (50-listing run cap); ${run.added} added. ${failures ? `${failures} query group(s) failed or were rate limited. ` : ""}${evaluationMessage}Other sources were not searched. Results use provider descriptions, which may be incomplete. Expiry is not inferred from absence.`;
    }
  } catch (error) {
    run.status = "failed";
    run.message =
      error instanceof ApiError
        ? error.message
        : "Collection failed. Existing listings were preserved.";
  }
  run.completedAt = new Date().toISOString();
  const { error: finishError } = await db
    .from("search_runs")
    .update({
      status: run.status,
      found: run.found,
      added: run.added,
      message: run.message,
      completed_at: run.completedAt,
    })
    .eq("id", run.id)
    .eq("owner_id", ownerId);
  if (finishError)
    throw new ApiError(
      500,
      "Collection finished but its status could not be saved. Check search history before retrying.",
    );
  return run;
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
