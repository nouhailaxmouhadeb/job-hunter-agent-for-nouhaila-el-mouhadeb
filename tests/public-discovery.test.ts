import test from "node:test";
import assert from "node:assert/strict";
import { isPublicAutomatedPosting, publicPosting, publicSearchRun } from "../lib/public-discovery";
import { DEMO_JOBS } from "../lib/demo";

test("public discovery explicitly strips CV evaluations and unexpected private row fields", () => {
  const job = { ...DEMO_JOBS[0], privateNotes: "private", ownerEmail: "private@example.test", attachmentPaths: ["private/cv.pdf"], sourceLinks: [
    { source: "Lever" as const, url: "https://jobs.lever.co/example/public" },
    { source: "APEC" as const, url: "https://www.apec.fr/private-owner-import" },
  ] };
  const publicJob = publicPosting("public-id", job);
  assert.equal(publicJob.id, "public-id");
  assert.equal(publicJob.demo, false);
  assert.equal(publicJob.sourceUrl, job.sourceUrl);
  assert.equal("evaluation" in publicJob, false);
  assert.deepEqual(publicJob.sourceLinks, [{ source: "Lever", url: "https://jobs.lever.co/example/public" }]);
  for (const field of ["privateNotes", "ownerEmail", "attachmentPaths"]) assert.equal(field in publicJob, false);
});

test("public history never forwards operator error messages or unknown sources", () => {
  const row = { id: "run", source: "Lever", status: "failed" as const, found: 0, added: 0, started_at: new Date().toISOString(), completed_at: null, message: "private operator diagnostic" };
  assert.equal(publicSearchRun(row)?.message.includes("private operator diagnostic"), false);
  assert.equal(publicSearchRun({ ...row, source: "private internal source" }), null);
});

test("owner-supplied imports and demo fixtures never enter the public discovery feed", () => {
  const job = { ...DEMO_JOBS[0], demo: false };
  assert.equal(isPublicAutomatedPosting(job), false);
  assert.equal(isPublicAutomatedPosting({ ...job, source: "Lever" }), true);
  assert.equal(isPublicAutomatedPosting({ ...job, source: "Lever", demo: true }), false);
});
