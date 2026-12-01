import test from "node:test";
import assert from "node:assert/strict";
import { prepareSharedCatalogue, sharedCatalogueRevision, SHARED_CATALOGUE_LIMIT } from "../lib/shared-catalogue";
import { DEMO_JOBS } from "../lib/demo";
import type { Job } from "../lib/types";

const publicJob: Job = { ...DEMO_JOBS[0], source: "Lever", demo: false };
const key = "a".repeat(64);

test("Shared catalogue copies only public postings and never the owner's CV assessment or private imports", () => {
  const master = { ...publicJob, privateNotes: "synthetic private note", ownerEmail: "private@example.test", sourceRecord: { board: "internal" } };
  const a = prepareSharedCatalogue([
    { id: "root-job", canonical_key: key, data: master },
    { id: "manual-job", canonical_key: "b".repeat(64), data: { ...master, source: "APEC" } },
    { id: "demo-job", canonical_key: "c".repeat(64), data: { ...master, demo: true } },
  ]);
  const b = prepareSharedCatalogue([{ id: "root-job", canonical_key: key, data: master }]);
  assert.equal(a.length, 1);
  assert.notEqual(a[0].id, "root-job");
  assert.notEqual(a[0].id, b[0].id);
  assert.equal(a[0].canonical_key, `shared:${key}`);
  assert.equal(a[0].content_hash, b[0].content_hash);
  for (const field of ["evaluation", "privateNotes", "ownerEmail", "sourceRecord"]) assert.equal(field in a[0].data, false);
  assert.equal(master.evaluation, publicJob.evaluation, "the owner's original record is never modified");
});

test("Repeated public presence checks retain a private score's revision; changed content and expiry invalidate it", () => {
  const a = { ...publicJob, detailsEvidence: ["Publication presence: no longer returned as of 2030-01-01T08:00:00.001Z. Closure is not independently confirmed."] };
  const b = { ...a, id: "another-workspace-id", discoveredAt: "2030-01-02T00:00:00Z", lastVerifiedAt: "2030-01-02T08:00:00Z", detailsEvidence: ["Publication presence: no longer returned as of 2030-01-02T08:00:00.001Z. Closure is not independently confirmed."] };
  assert.equal(sharedCatalogueRevision(a), sharedCatalogueRevision(b));
  assert.notEqual(sharedCatalogueRevision(a), sharedCatalogueRevision({ ...a, description: `${a.description} New required skill.` }));
  assert.notEqual(sharedCatalogueRevision(a), sharedCatalogueRevision({ ...a, status: "expired" }));
});

test("Shared catalogue rejects invalid identities, deduplicates entries and bounds every snapshot", () => {
  const rows = Array.from({ length: SHARED_CATALOGUE_LIMIT + 10 }, (_, index) => ({
    id: `root-${index}`, canonical_key: index.toString(16).padStart(64, "0"), data: publicJob,
  }));
  assert.equal(prepareSharedCatalogue(rows).length, SHARED_CATALOGUE_LIMIT);
  assert.equal(prepareSharedCatalogue([rows[0], rows[0], { ...rows[1], canonical_key: "invalid" }]).length, 1);
});
