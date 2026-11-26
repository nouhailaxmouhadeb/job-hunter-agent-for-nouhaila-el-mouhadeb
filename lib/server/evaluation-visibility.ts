import type { CVProfile, Job, Preferences } from "../types";
import { evaluationCacheKey } from "./gemini";

/** Never present a previous profile's score as a current CV assessment. */
export function withCurrentEvaluation(job: Job, cv: CVProfile | null, preferences: Preferences): Job {
  if (!job.evaluation) return job;
  const { evaluation, ...listing } = job;
  if (!cv?.verified || evaluation.cvVersion !== cv.id) return listing;
  try {
    const savedKey = (evaluation as typeof evaluation & { cacheKey?: string }).cacheKey;
    return savedKey && savedKey === evaluationCacheKey(job, cv, preferences) ? job : listing;
  } catch {
    // A provider configuration problem must not expose an obsolete evaluation or
    // prevent the owner from viewing the source listing itself.
    return listing;
  }
}
