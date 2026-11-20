import test from "node:test";
import assert from "node:assert/strict";
import {
  draftHash,
  newApprovalToken,
  tokenHash,
  validateDraftForSend,
} from "../lib/approval";
import type { ApplicationDraft } from "../lib/types";
const draft: ApplicationDraft = {
  id: "a",
  jobId: "j",
  language: "en",
  recipient: "recruiter@example.com",
  recipientSource: "Manually verified from the original job posting",
  subject: "Application",
  body: "Dear team, please find my application.",
  coverLetter: "Verified letter",
  attachmentPaths: ["owner/cv/file.pdf"],
  status: "draft",
  createdAt: "2026-11-20",
};
test("Every reviewable content change invalidates the approval fingerprint", () => {
  for (const patch of [
    { recipient: "other@example.com" },
    { recipient: "Recruiter@example.com" },
    { subject: "Updated" },
    { body: "Updated" },
    { coverLetter: "Updated" },
    { recipientSource: "Updated" },
    { attachmentPaths: ["owner/cv/new.pdf"] },
    { language: "fr" as const },
  ])
    assert.notEqual(draftHash(draft), draftHash({ ...draft, ...patch }));
});
test("Changing only operational status does not invalidate the email contents", () => {
  assert.equal(draftHash(draft), draftHash({ ...draft, status: "approved" }));
});
test("Approval token is random, stored as a hash, and is not the content hash", () => {
  const a = newApprovalToken(),
    b = newApprovalToken();
  assert.notEqual(a, b);
  assert.notEqual(tokenHash(a), a);
  assert.notEqual(tokenHash(a), draftHash(draft));
});
test("Recipient and subject cannot inject MIME headers", () => {
  assert.throws(() =>
    validateDraftForSend({
      ...draft,
      recipient: "recruiter@example.com\r\nBcc: attacker@example.com",
    }),
  );
  assert.throws(() =>
    validateDraftForSend({
      ...draft,
      subject: "Subject\nBcc: attacker@example.com",
    }),
  );
});
test("No send is valid without verified recipient provenance, email contents, and a CV attachment", () => {
  for (const patch of [
    { recipient: "" },
    { recipientSource: "" },
    { body: "" },
    { subject: "" },
    { attachmentPaths: [] },
  ])
    assert.throws(() => validateDraftForSend({ ...draft, ...patch }));
  assert.doesNotThrow(() => validateDraftForSend(draft));
});
