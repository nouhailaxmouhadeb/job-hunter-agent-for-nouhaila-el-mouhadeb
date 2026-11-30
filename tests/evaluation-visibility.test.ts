import test from "node:test";
import assert from "node:assert/strict";
import type { CVProfile, Job } from "../lib/types";
import { DEFAULT_PREFERENCES } from "../lib/types";
import { evaluationCacheKey } from "../lib/server/gemini";
import { withCurrentEvaluation } from "../lib/server/evaluation-visibility";

const cv: CVProfile = {
  id: "synthetic-cv-version-1", fileName: "synthetic.pdf", text: "Skills: Excel.",
  facts: { education: [], experience: [], skills: ["Excel"], languages: [] },
  verified: true, uploadedAt: "2030-01-01T00:00:00Z",
};
const job: Job = {
  id: "synthetic-job", title: "Analytics Intern", company: "Synthetic company", companyInitials: "S", color: "#123456",
  sector: "Hospitality", location: "Paris", country: "FR", contract: "Internship", startDate: null,
  durationMonths: null, role: "Customer analytics", description: "Analyze customer reports with Excel.",
  source: "Lever", sourceUrl: "https://jobs.lever.co/example/synthetic", postedAt: null,
  discoveredAt: "2030-01-01T00:00:00Z", lastVerifiedAt: null, status: "active", demo: false,
};
function evaluatedJob(): Job {
  return { ...job, evaluation: {
    score: 7, confidence: "medium", summary: "Synthetic assessment", matchingSkills: ["Excel"],
    missingSkills: [], unknowns: [], conflicts: [], breakdown: [], cvVersion: cv.id,
    ...{ cacheKey: evaluationCacheKey(job, cv, DEFAULT_PREFERENCES) },
  } };
}

test("A verified evaluation is shown only for the current source CV and preferences", () => {
  const current = evaluatedJob();
  assert.equal(withCurrentEvaluation(current, cv, DEFAULT_PREFERENCES).evaluation?.score, 7);
  assert.equal(withCurrentEvaluation(current, { ...cv, id: "new-unverified-upload", verified: false }, DEFAULT_PREFERENCES).evaluation, undefined);
  assert.equal(withCurrentEvaluation(current, { ...cv, id: "new-verified-version" }, DEFAULT_PREFERENCES).evaluation, undefined);
  assert.equal(withCurrentEvaluation(current, null, DEFAULT_PREFERENCES).evaluation, undefined);
});

test("A failed queue reset cannot expose a previous preference set's cached score", () => {
  const current = evaluatedJob();
  const result = withCurrentEvaluation(current, cv, { ...DEFAULT_PREFERENCES, durationMonths: 4 });
  assert.equal(result.evaluation, undefined);
  assert.equal(result.sourceUrl, job.sourceUrl);
  assert.equal(current.evaluation?.score, 7, "masking does not mutate the stored source record");
});

test("changing credentials or transport preserves an assessment by the same underlying Gemini model", () => {
  const before = { model: process.env.GEMINI_MODEL, provider: process.env.GEMINI_PROVIDER };
  try {
    process.env.GEMINI_MODEL = "gemini-3.1-flash-lite";
    process.env.GEMINI_PROVIDER = "vercel";
    const gatewayKey = evaluationCacheKey(job, cv, DEFAULT_PREFERENCES);
    process.env.GEMINI_PROVIDER = "google";
    assert.equal(evaluationCacheKey(job, cv, DEFAULT_PREFERENCES), gatewayKey);
    process.env.GEMINI_MODEL = "google/gemini-3.1-flash-lite";
    assert.equal(evaluationCacheKey(job, cv, DEFAULT_PREFERENCES), gatewayKey);
    process.env.GEMINI_MODEL = "gemini-3.1-flash";
    assert.notEqual(evaluationCacheKey(job, cv, DEFAULT_PREFERENCES), gatewayKey);
  } finally {
    if (before.model === undefined) delete process.env.GEMINI_MODEL; else process.env.GEMINI_MODEL = before.model;
    if (before.provider === undefined) delete process.env.GEMINI_PROVIDER; else process.env.GEMINI_PROVIDER = before.provider;
  }
});
