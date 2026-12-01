import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateJob,
  evaluationCacheKey,
  redactContactDetails,
  cvAvailabilityWarnings,
  prepareMaterials,
} from "../lib/server/gemini";
import { DEFAULT_PREFERENCES, type CVProfile, type Job } from "../lib/types";
import { syntheticGeminiDependencies, SYNTHETIC_GUEST_ID, SYNTHETIC_OWNER_ID } from "./helpers/gemini";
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
    () => evaluateJob(job, { ...cv, verified: false }, DEFAULT_PREFERENCES, SYNTHETIC_OWNER_ID, syntheticGeminiDependencies()),
    /verify/,
  );
});
test("Fabricated tool matches and missing skills without job evidence are discarded", async () => {
  const originalFetch = globalThis.fetch;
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
    const evaluated = await evaluateJob(job, cv, DEFAULT_PREFERENCES, SYNTHETIC_OWNER_ID, syntheticGeminiDependencies());
    assert.deepEqual(evaluated.matchingSkills, ["Excel"]);
    assert.deepEqual(evaluated.missingSkills, ["SQL"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Explicit CV availability disagreements remain unresolved profile warnings", () => {
  const warnings = cvAvailabilityWarnings("Internship availability: March 2031", "2031-01-01");
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /2031-03/);
  assert.match(warnings[0], /2031-01/);
  assert.equal(cvAvailabilityWarnings("Education: March 2031", "2031-01-01").length, 0);
  assert.equal(cvAvailabilityWarnings("Availability:\nMarch 2031", "2031-01-01").length, 1);
  assert.equal(cvAvailabilityWarnings("Stage à partir de janvier 2031", "2031-01-01").length, 0);
  assert.equal(cvAvailabilityWarnings("Disponible à partir de février 2031", "2031-01-01").length, 1);
});

test("Short model quotes preserve source proficiency and cannot turn NoSQL into SQL", async () => {
  const originalFetch = globalThis.fetch;
  const qualifiedCV: CVProfile = {
    ...cv,
    text: "Google Ads (foundational knowledge)\nMailchimp: independent practice with fictitious CRM data.\nEnglish — B2 (TOEIC)\nNoSQL database coursework.",
    facts: {
      education: [], experience: [],
      skills: ["Google Ads (foundational knowledge)", "Mailchimp: independent practice with fictitious CRM data.", "NoSQL database coursework."],
      languages: ["English — B2 (TOEIC)"],
    },
  };
  const listing = { ...job, description: "Google Ads, Mailchimp, English, and SQL are required." };
  globalThis.fetch = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({
    summary: "Assessment based on explicitly evidenced proficiency.",
    matchingSkills: [
      { skill: "Google Ads", cvQuote: "Google Ads", jobQuote: listing.description },
      { skill: "Mailchimp", cvQuote: "Mailchimp", jobQuote: listing.description },
      { skill: "English", cvQuote: "English", jobQuote: listing.description },
      { skill: "SQL", cvQuote: "NoSQL database coursework.", jobQuote: listing.description },
    ],
    missingSkills: [{ skill: "SQL", jobQuote: listing.description }],
    unknowns: [], breakdown: [],
  }) }] } }] }), { status: 200 });
  try {
    const evaluated = await evaluateJob(listing, qualifiedCV, DEFAULT_PREFERENCES, SYNTHETIC_OWNER_ID, syntheticGeminiDependencies());
    assert.deepEqual(evaluated.matchingSkills, [
      "Google Ads — foundational evidence only", "Mailchimp — practice/academic evidence only", "English — CV level B2",
    ]);
    assert.deepEqual(evaluated.missingSkills, ["SQL"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("guest application prompt derives candidate identity only from the verified guest CV", async () => {
  const originalFetch = globalThis.fetch;
  const guestCV: CVProfile = { ...cv, id: "synthetic-guest-cv", text: "Alex Example\nSkills: Excel.", facts: { education: [], experience: [], skills: ["Excel"], languages: [] } };
  const dependencies = syntheticGeminiDependencies({ OWNER_USER_ID: SYNTHETIC_OWNER_ID, GEMINI_PROVIDER: "vercel", VERCEL: "1" }, new Map([[SYNTHETIC_GUEST_ID, "synthetic-guest-private-key"]]));
  globalThis.fetch = async (_input, init) => {
    const payload = JSON.parse(String(init?.body));
    const prompt = payload.systemInstruction.parts[0].text;
    assert.match(prompt, /candidate identified only by the supplied verified CV/);
    assert.match(prompt, /otherwise omit the name/);
    assert.equal(prompt.includes("Nouhaila"), false);
    const candidateData = JSON.parse(payload.contents[0].parts[0].text);
    assert.equal(candidateData.cv.text, guestCV.text);
    assert.equal(new Headers(init?.headers).get("x-goog-api-key"), "synthetic-guest-private-key");
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ subject: "Application", body: "Draft for review", coverLetter: "Dear recruitment team,\nAlex Example" }) }] } }] }), { status: 200 });
  };
  try {
    const materials = await prepareMaterials(job, guestCV, "en", DEFAULT_PREFERENCES, SYNTHETIC_GUEST_ID, dependencies);
    assert.match(materials.coverLetter, /Alex Example/);
  } finally { globalThis.fetch = originalFetch; }
});
