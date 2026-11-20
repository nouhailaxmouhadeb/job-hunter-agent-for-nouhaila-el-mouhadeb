import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  extractSections,
  factsSupportedByText,
  MAX_CV_BYTES,
  parseCV,
  safeFileName,
} from "../lib/server/cv";

test("PDF extraction reads a real synthetic PDF, not invented profile facts", async () => {
  const bytes = await readFile(
    new URL("./fixtures/synthetic-cv.pdf", import.meta.url),
  );
  const result = await parseCV(
    new File([bytes], "synthetic.pdf", { type: "application/pdf" }),
  );
  assert.match(result.text, /Synthetic CV fixture/);
  assert.match(result.text, /MSc Digital Marketing/);
  assert.deepEqual(result.facts.experience, []);
});

test("DOCX extraction preserves actual text and proposes only exact section excerpts", async () => {
  const bytes = await readFile(
    new URL("./fixtures/synthetic-cv.docx", import.meta.url),
  );
  const result = await parseCV(new File([bytes], "synthetic.docx"));
  assert.deepEqual(result.facts.skills, ["Spreadsheet analysis"]);
  assert.deepEqual(result.facts.languages, ["French"]);
  assert.equal(factsSupportedByText(result.facts, result.text), true);
});

test("unsupported qualifications cannot enter the verified fact set", () => {
  const text =
    "EDUCATION\nMSc Digital Marketing\nSKILLS\nSpreadsheet analysis\nLANGUAGES\nFrench";
  const facts = extractSections(text);
  assert.equal(factsSupportedByText(facts, text), true);
  facts.skills.push("Advanced Python and SQL");
  assert.equal(factsSupportedByText(facts, text), false);
});

test("upload rejects disguised files, legacy DOC and oversized documents", async () => {
  await assert.rejects(
    parseCV(new File(["not a PDF"], "renamed.pdf")),
    /does not match a PDF/,
  );
  await assert.rejects(
    parseCV(new File(["not a zip"], "renamed.docx")),
    /does not match a Word/,
  );
  await assert.rejects(parseCV(new File(["old file"], "old.doc")), /Save As/);
  await assert.rejects(
    parseCV(new File([new Uint8Array(MAX_CV_BYTES + 1)], "large.pdf")),
    /smaller than 4 MB/,
  );
  assert.equal(safeFileName("../../secret <cv>.pdf").includes("/"), false);
});
