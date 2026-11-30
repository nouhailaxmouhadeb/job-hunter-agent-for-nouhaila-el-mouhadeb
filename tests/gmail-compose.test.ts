import test from "node:test";
import assert from "node:assert/strict";
import { buildGmailComposeLink, GMAIL_COMPOSE_MAX_URL_LENGTH } from "../lib/gmail-compose";
import type { ApplicationDraft } from "../lib/types";

const draft: ApplicationDraft = {
  id: "synthetic-application", jobId: "synthetic-job", language: "fr", status: "draft", createdAt: "2026-11-26",
  recipient: "recruitment+internship@example.test", recipientSource: "Manually checked in the original posting.",
  subject: "Candidature CRM — six mois", body: "Bonjour,\nVeuillez trouver ma candidature.\nCordialement.",
  coverLetter: "Separate verified letter, never sent through the compose URL.", attachmentPaths: ["private-owner/verified-cv/source.pdf"],
};

test("Gmail compose uses only the fixed Google origin and preserves exact reviewed text", () => {
  const link = new URL(buildGmailComposeLink(draft));
  assert.equal(link.origin, "https://mail.google.com");
  assert.equal(link.pathname, "/mail/");
  assert.equal(link.searchParams.get("view"), "cm");
  assert.equal(link.searchParams.get("to"), draft.recipient);
  assert.equal(link.searchParams.get("su"), draft.subject);
  assert.equal(link.searchParams.get("body"), draft.body);
  assert.deepEqual([...link.searchParams.keys()], ["view", "fs", "to", "su", "body"]);
  assert.equal(link.searchParams.get("fs"), "1");
  assert.equal(link.searchParams.has("send"), false);
  assert.equal(link.href.includes("private-owner"), false);
  assert.equal(link.href.includes("verified-cv"), false);
  assert.equal(link.href.includes(encodeURIComponent(draft.coverLetter)), false);
  assert.equal(link.href.includes(encodeURIComponent(draft.recipientSource)), false);
});

test("Gmail compose rejects recipient/header injection and requires traceable recipient verification", () => {
  for (const recipient of [
    "", "one@example.test,two@example.test", "one@example.test;two@example.test", "mailto:one@example.test",
    "one@example.test\r\nBcc:attacker@example.test", "one@example.test?bcc=attacker@example.test",
    "one%0aBcc@example.test", "https://attacker.test", "one@example.test\u2028Bcc:other@example.test",
  ]) assert.throws(() => buildGmailComposeLink({ ...draft, recipient }));
  for (const subject of ["", "Subject\nBcc:other@example.test", "Subject\rBcc:other@example.test", "Subject%0aBcc", "Subject\u2028More", "x".repeat(251)]) {
    assert.throws(() => buildGmailComposeLink({ ...draft, subject }));
  }
  assert.throws(() => buildGmailComposeLink({ ...draft, recipientSource: " " }));
});

test("body query-like text stays inside the body and cannot add recipients or an external origin", () => {
  const body = "Review details &bcc=other@example.test&to=another@example.test\nhttps://attacker.test/#\" <>";
  const link = new URL(buildGmailComposeLink({ ...draft, body }));
  assert.equal(link.searchParams.get("body"), body);
  assert.equal(link.searchParams.has("bcc"), false);
  assert.equal(link.searchParams.getAll("to").length, 1);
  assert.equal(link.origin, "https://mail.google.com");
});

test("oversize or locked/unsaved drafts cannot open a compose link and attachments remain manual", () => {
  for (const patch of [
    { id: "" }, { body: "" }, { body: "x".repeat(12001) }, { body: "界".repeat(1200) },
    { attachmentPaths: [] }, { attachmentPaths: [""] }, { attachmentPaths: [" "] },
    { body: `Document: ${draft.attachmentPaths[0]}` },
    { body: `Document: ${encodeURIComponent(draft.attachmentPaths[0])}` },
    { status: "sent" as const }, { status: "sending" as const }, { status: "uncertain" as const },
  ]) assert.throws(() => buildGmailComposeLink({ ...draft, ...patch }));
  assert.ok(buildGmailComposeLink(draft).length < GMAIL_COMPOSE_MAX_URL_LENGTH);
  assert.equal(draft.status, "draft");
});
