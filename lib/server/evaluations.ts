import { adminDb } from "./db";
import { ApiError } from "./http";
import {
  latestVerifiedCV,
  ownerJobRecord,
  ownerPreferences,
} from "./application-data";
import { evaluateJob, evaluationCacheKey } from "./gemini";
import type { Evaluation } from "../types";

export async function evaluateStoredJob(
  ownerId: string,
  jobId: string,
): Promise<Evaluation> {
  const [record, cv, preferences] = await Promise.all([
    ownerJobRecord(ownerId, jobId),
    latestVerifiedCV(ownerId),
    ownerPreferences(ownerId),
  ]);
  const { job, updatedAt } = record;
  const cacheKey = evaluationCacheKey(job, cv, preferences);
  const existing = job.evaluation as
    | (Evaluation & { cacheKey?: string })
    | undefined;
  if (existing?.cacheKey === cacheKey) return existing;
  const result = await evaluateJob(job, cv, preferences, ownerId);
  // A new upload or preferences edit can happen while the model is working.
  // Never publish the older profile's score as if it used the current facts.
  const [currentCV, currentPreferences] = await Promise.all([
    latestVerifiedCV(ownerId), ownerPreferences(ownerId),
  ]);
  if (currentCV.id !== cv.id || JSON.stringify(currentPreferences) !== JSON.stringify(preferences)) {
    throw new ApiError(409, "Your CV or preferences changed during evaluation. Evaluate the current verified version.");
  }
  const evaluation = { ...result, cacheKey };
  const { data: updated, error } = await adminDb()
    .from("jobs")
    .update({
      data: { ...job, evaluation },
      updated_at: new Date().toISOString(),
    })
    .eq("id", jobId)
    .eq("owner_id", ownerId)
    .eq("updated_at", updatedAt)
    .select("id")
    .maybeSingle();
  if (error)
    throw new ApiError(500, "Evaluation completed but could not be saved.");
  if (!updated)
    throw new ApiError(
      409,
      "The listing changed during evaluation. Evaluate its latest version.",
    );
  return evaluation;
}
