import test from "node:test";
import assert from "node:assert/strict";
import {
  areSameListing,
  canonicalizeUrl,
  jobFingerprint,
  listingKey,
} from "../lib/dedupe";
import { isAllowedSourceUrl } from "../lib/sources";
const base = {
  title: "CRM Marketing Intern",
  company: "Maison Étoile",
  location: "Paris",
  startDate: "2027-01-01",
  durationMonths: 6,
  sourceUrl: null,
};

test("dedupe ignores tracking but preserves meaningful query IDs", () => {
  assert.equal(
    canonicalizeUrl("https://example.com/jobs/12/?utm_source=email#apply"),
    "https://example.com/jobs/12",
  );
  assert.notEqual(
    listingKey("Adzuna", undefined, "https://example.com/job?id=1"),
    listingKey("Adzuna", undefined, "https://example.com/job?id=2"),
  );
});
test("cross-source exact matching normalizes accents and punctuation", () => {
  assert.equal(
    areSameListing(base, {
      ...base,
      company: "Maison Etoile",
      title: "CRM - Marketing Intern",
    }),
    true,
  );
});
test("different dates, durations, or locations remain separate opportunities", () => {
  assert.equal(
    areSameListing(base, { ...base, startDate: "2027-06-01" }),
    false,
  );
  assert.notEqual(
    jobFingerprint(base),
    jobFingerprint({ ...base, durationMonths: 3 }),
  );
  assert.equal(areSameListing(base, { ...base, location: "Dubai" }), false);
});
test("unknown employers are insufficient for cross-source merging", () => {
  assert.equal(
    areSameListing(
      { ...base, company: "Not specified" },
      { ...base, company: "Not specified" },
    ),
    false,
  );
});
test("source URL validation rejects disguised hosts, credentials, and active schemes", () => {
  assert.equal(
    isAllowedSourceUrl("Bayt", "https://www.bayt.com/en/job/1"),
    true,
  );
  for (const url of [
    "https://bayt.com.evil.example/job",
    "https://bayt.com@evil.example/job",
    "javascript:alert(1)",
    "http://bayt.com/job",
    "https://bayt.com:444/job",
  ])
    assert.equal(isAllowedSourceUrl("Bayt", url), false);
});

test("separate requisitions from one source do not merge by title alone", () => {
  assert.equal(
    areSameListing(
      { ...base, source: "Adzuna", sourceUrl: "https://adzuna.fr/job/1" },
      { ...base, source: "Adzuna", sourceUrl: "https://adzuna.fr/job/2" },
    ),
    false,
  );
  assert.equal(
    areSameListing({ ...base, source: "Adzuna" }, { ...base, source: "Bayt" }),
    true,
  );
});
