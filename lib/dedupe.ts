import { createHash } from "node:crypto";
import type { Job } from "./types";

export function normalizeIdentity(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function canonicalizeUrl(input: string): string {
  const parsed = new URL(input);
  parsed.hash = "";
  for (const key of [...parsed.searchParams.keys()]) {
    if (/^(utm_|gclid$|fbclid$|ref$|source$)/i.test(key))
      parsed.searchParams.delete(key);
  }
  parsed.searchParams.sort();
  parsed.hostname = parsed.hostname.toLowerCase();
  if (parsed.pathname !== "/")
    parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  return parsed.toString();
}

/** Exact normalized identifiers only: do not fuzzy-merge distinct internships. */
export function jobFingerprint(
  job: Pick<
    Job,
    "title" | "company" | "location" | "startDate" | "durationMonths"
  >,
): string {
  const identity = [job.company, job.title, job.location].map(
    normalizeIdentity,
  );
  identity.push(
    job.startDate ?? "unknown-start",
    String(job.durationMonths ?? "unknown-duration"),
  );
  return createHash("sha256").update(identity.join("|")).digest("hex");
}

export function listingKey(
  source: string,
  sourceId: string | undefined,
  url: string | null,
): string {
  const identity = sourceId
    ? `${source}:${sourceId}`
    : `${source}:${url ? canonicalizeUrl(url) : "missing"}`;
  return createHash("sha256").update(identity).digest("hex");
}

export function contentHash(
  job: Pick<
    Job,
    | "title"
    | "company"
    | "location"
    | "contract"
    | "startDate"
    | "durationMonths"
    | "description"
  >,
): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        job.title,
        job.company,
        job.location,
        job.contract,
        job.startDate,
        job.durationMonths,
        job.description,
      ]),
    )
    .digest("hex");
}

type ListingIdentity = Pick<
  Job,
  | "title"
  | "company"
  | "location"
  | "startDate"
  | "durationMonths"
  | "sourceUrl"
> & { source?: string };

export function areSameListing(
  a: ListingIdentity,
  b: ListingIdentity,
): boolean {
  if (
    a.sourceUrl &&
    b.sourceUrl &&
    canonicalizeUrl(a.sourceUrl) === canonicalizeUrl(b.sourceUrl)
  )
    return true;
  // Different requisitions from one source can share a title/company/location. Preserve them.
  if (a.source && b.source && a.source === b.source) return false;
  // Unknown employers or vague locations are not sufficient for cross-source deduplication.
  if (
    [a.company, b.company, a.location, b.location].some(
      (value) => !value || /not specified|unknown/i.test(value),
    )
  )
    return false;
  return jobFingerprint(a) === jobFingerprint(b);
}
