import type { Job, SearchRun } from "./types";
import { DEFAULT_AUTOMATED_SOURCES } from "./sources";

export function isPublicAutomatedPosting(job: Job): boolean {
  return job.demo === false && DEFAULT_AUTOMATED_SOURCES.includes(job.source);
}

/** Only original posting fields may enter the anonymous preview. Never spread a stored row. */
export function publicPosting(id: string, job: Job): Job {
  return {
    id,
    title: job.title,
    company: job.company,
    companyInitials: job.companyInitials,
    color: job.color,
    sector: job.sector,
    location: job.location,
    country: job.country,
    contract: job.contract,
    startDate: job.startDate,
    startDatePrecision: job.startDatePrecision,
    detailsEvidence: job.detailsEvidence,
    durationMonths: job.durationMonths,
    role: job.role,
    description: job.description,
    source: job.source,
    sourceUrl: job.sourceUrl,
    applicationUrl: job.applicationUrl,
    sourceLinks: job.sourceLinks
      ?.filter((link) => DEFAULT_AUTOMATED_SOURCES.includes(link.source))
      .map((link) => ({ source: link.source, url: link.url })),
    postedAt: job.postedAt,
    discoveredAt: job.discoveredAt,
    lastVerifiedAt: job.lastVerifiedAt,
    status: job.status,
    demo: false,
  };
}

export function publicSearchRun(row: {
  id: string; source: string; status: SearchRun["status"]; found: number; added: number;
  started_at: string; completed_at: string | null;
}): SearchRun | null {
  if (row.source !== "All sources" && !DEFAULT_AUTOMATED_SOURCES.some((name) => name === row.source)) return null;
  return {
    id: row.id,
    source: row.source,
    status: row.status,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    found: row.found,
    added: row.added,
    message: row.status === "completed" ? "Public career feeds checked." :
      row.status === "running" ? "Collection in progress." :
      "Some public feeds could not be checked. Owner details are private.",
  };
}
