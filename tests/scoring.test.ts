import test from "node:test";
import assert from "node:assert/strict";
import {
  assessLogistics,
  calculateScore,
  finalizeEvaluation,
} from "../lib/scoring";
import { DEFAULT_PREFERENCES, type Job } from "../lib/types";
const job: Job = {
  id: "j",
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
  description: "CRM",
  source: "Adzuna",
  sourceUrl: null,
  postedAt: null,
  discoveredAt: "2026-11-20",
  lastVerifiedAt: null,
  status: "unknown",
  demo: false,
};
test("Unknown dimensions do not become a confirmed mismatch or zero score", () => {
  assert.deepEqual(calculateScore([{ weight: 100, earned: null }]), {
    score: null,
    coverage: 0,
  });
  const result = assessLogistics(
    { ...job, startDate: null, durationMonths: null },
    DEFAULT_PREFERENCES,
  );
  assert.equal(result.conflicts.length, 0);
  assert.equal(result.unknowns.length, 2);
});
test("Confirmed incorrect internship timing caps an otherwise strong score at 3", () => {
  const evaluated = finalizeEvaluation(
    {
      summary: "Relevant work",
      matchingSkills: [],
      missingSkills: [],
      unknowns: [],
      conflicts: [],
      breakdown: ["role", "analytical", "skills", "sector"].map((key) => ({
        key,
        label: key,
        weight: 1,
        earned: 1,
        evidence: "Explicit evidence",
      })),
    },
    { ...job, startDate: "2027-09-01" },
    DEFAULT_PREFERENCES,
  );
  assert.equal(evaluated.score, 3);
  assert.match(evaluated.conflicts[0], /2027-09-01/);
});
test("Paris is eligible and slightly below Dubai as a preference, with no hard conflict", () => {
  const dubai = assessLogistics(job, DEFAULT_PREFERENCES),
    paris = assessLogistics({ ...job, location: "Paris" }, DEFAULT_PREFERENCES);
  assert.equal(paris.conflicts.length, 0);
  assert.ok(paris.earned! < dubai.earned!);
});
test("No model-provided weights can override the published rubric", () => {
  const result = finalizeEvaluation(
    {
      summary: "",
      matchingSkills: [],
      missingSkills: [],
      unknowns: [],
      conflicts: ["invented conflict"],
      breakdown: [
        {
          key: "role",
          label: "fake",
          weight: 10000,
          earned: 1,
          evidence: "Evidence",
        },
      ],
    },
    job,
    DEFAULT_PREFERENCES,
  );
  assert.equal(result.breakdown[0].weight, 30);
  assert.equal(result.conflicts.length, 0);
  assert.equal(
    result.breakdown.reduce((sum, d) => sum + d.weight, 0),
    100,
  );
});
test("Out of scope contract and duration are confirmed conflicts, absent details remain unknown", () => {
  const permanent = assessLogistics(
    { ...job, contract: "CDI", durationMonths: 3 },
    DEFAULT_PREFERENCES,
  );
  assert.equal(permanent.conflicts.length, 2);
  const unknown = assessLogistics(
    { ...job, location: "France", contract: "Not specified" },
    DEFAULT_PREFERENCES,
  );
  assert.equal(unknown.conflicts.length, 0);
  assert.equal(unknown.unknowns.length, 2);
});

test("Full-time hours or trainee title alone do not establish an incompatible contract", () => {
  for (const contract of ["Full-time", "Trainee"]) {
    const assessed = assessLogistics({ ...job, contract }, DEFAULT_PREFERENCES);
    assert.equal(assessed.conflicts.length, 0);
    assert.ok(
      assessed.unknowns.includes("An internship contract is not confirmed."),
    );
  }
  assert.equal(
    assessLogistics(
      { ...job, contract: "Full-time internship" },
      DEFAULT_PREFERENCES,
    ).unknowns.length,
    0,
  );
});
