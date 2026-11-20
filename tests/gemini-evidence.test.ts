import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateJob,
  evaluationCacheKey,
  redactContactDetails,
} from "../lib/server/gemini";
import { DEFAULT_PREFERENCES, type CVProfile, type Job } from "../lib/types";
const job: Job = {
  id: "job",
  title: "CRM Intern",
  company: "Example",
  companyInitials: "E",
  color: "#000",
  sector: "Luxury",
  location: "Dubai",
  country: "UAE",
  contract: "Internship",
  startDate: "2027-01-01",
  durationMonths: 6,
  role: "CRM",
  description: "Use Excel and SQL for customer analysis.",
  source: "Adzuna",
  sourceUrl: null,
  postedAt: null,
  discoveredAt: "2026-11-20",
  lastVerifiedAt: null,
  status: "unknown",
  demo: false,
};
const cv: CVProfile = {
  id: "cv1",
  fileName: "cv.pdf",
  text: "Skills: Excel. Experience: commercial coordination.",
  facts: {
    education: [],
    experience: ["commercial coordination"],
    skills: ["Excel"],
    languages: [],
  },
  verified: true,
  uploadedAt: "2026-11-20",
};
test("Evaluation cache survives source freshness updates but invalidates substantive changes", () => {
  const key = evaluationCacheKey(job, cv, DEFAULT_PREFERENCES);
  assert.equal(
    key,
    evaluationCacheKey(
      { ...job, lastVerifiedAt: "2026-11-21", discoveredAt: "2026-11-21" },
      cv,
      DEFAULT_PREFERENCES,
    ),
  );
  assert.notEqual(
    key,
    evaluationCacheKey(
      { ...job, description: "Changed duties" },
      cv,
      DEFAULT_PREFERENCES,
    ),
  );
  assert.notEqual(
    key,
    evaluationCacheKey(job, { ...cv, id: "cv2" }, DEFAULT_PREFERENCES),
  );
  assert.notEqual(
    key,
    evaluationCacheKey(job, cv, { ...DEFAULT_PREFERENCES, durationMonths: 3 }),
  );
});
test("Contact redaction preserves education years and dates", () => {
  const result = redactContactDetails(
    "2019-2023; start 01/01/2027; nouhaila@example.com; +33 6 12 34 56 78",
  );
  assert.ok(result.includes("2019-2023"));
  assert.ok(result.includes("01/01/2027"));
  assert.ok(!result.includes("nouhaila@example.com"));
  assert.ok(!result.includes("+33 6 12 34 56 78"));
});
test("Unverified CV cannot trigger a Gemini request", async () => {
  await assert.rejects(
    () => evaluateJob(job, { ...cv, verified: false }, DEFAULT_PREFERENCES),
    /verify/,
  );
});
test("Fabricated tool matches and missing skills without job evidence are discarded", async () => {
  const originalFetch = globalThis.fetch,
    originalKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test-key-never-sent";
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    summary: "Assessment based on the supplied documents.",
                    matchingSkills: [
                      {
                        skill: "Excel",
                        cvQuote: "Skills: Excel.",
                        jobQuote: "Use Excel and SQL",
                      },
                      {
                        skill: "Python",
                        cvQuote: "Skills: Excel.",
                        jobQuote: "Use Excel and SQL",
                      },
                      {
                        skill: "SQL",
                        cvQuote: "Skills: SQL.",
                        jobQuote: "Use Excel and SQL",
                      },
                    ],
                    missingSkills: [
                      { skill: "SQL", jobQuote: "Use Excel and SQL" },
                      { skill: "Salesforce", jobQuote: "Use Salesforce." },
                      { skill: "Excel", jobQuote: "Use Excel and SQL" },
                    ],
                    unknowns: [],
                    breakdown: [
                      {
                        key: "skills",
                        earned: 0.5,
                        evidence: "Excel is evidenced; SQL is not.",
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200 },
    );
  try {
    const evaluated = await evaluateJob(job, cv, DEFAULT_PREFERENCES);
    assert.deepEqual(evaluated.matchingSkills, ["Excel"]);
    assert.deepEqual(evaluated.missingSkills, ["SQL"]);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
  }
});
