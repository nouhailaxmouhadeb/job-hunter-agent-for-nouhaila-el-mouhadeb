import { createHash, randomUUID } from "node:crypto";
import { isPublicAutomatedPosting, publicPosting } from "./public-discovery";
import type { Job } from "./types";

export const SHARED_CATALOGUE_LIMIT = 300;
export interface SharedCatalogueRow {
  id: string;
  canonical_key: string;
  content_hash: string;
  data: Job;
}

/** Refresh timestamps are metadata; a new check must not erase a valid private score. */
export function sharedCatalogueRevision(job: Job): string {
  const { id: _id, discoveredAt: _discovered, lastVerifiedAt: _verified, evaluation: _evaluation, ...posting } = publicPosting("", job);
  // Publication-presence evidence contains the time of each check. Status carries
  // the actual change; repeated checks of the same state do not change the job.
  posting.detailsEvidence = posting.detailsEvidence?.map(item => item.replace(/as of \d{4}-\d{2}-\d{2}T[^.\s]+(?:\.\d+)?Z/g, "as of the latest source check"));
  return createHash("sha256").update(JSON.stringify(posting)).digest("hex");
}

/** The only cross-workspace payload. Deliberately excludes all candidate data. */
export function prepareSharedCatalogue(rows: { id: string; canonical_key: string; data: Job }[]): SharedCatalogueRow[] {
  const seen = new Set<string>();
  const result: SharedCatalogueRow[] = [];
  for (const row of rows) {
    if (result.length >= SHARED_CATALOGUE_LIMIT) break;
    if (!/^[a-f0-9]{64}$/.test(row.canonical_key) || !isPublicAutomatedPosting(row.data) || seen.has(row.canonical_key)) continue;
    seen.add(row.canonical_key);
    const id = randomUUID();
    const data = publicPosting(id, row.data);
    result.push({ id, data, canonical_key: `shared:${row.canonical_key}`, content_hash: sharedCatalogueRevision(data) });
  }
  return result;
}
