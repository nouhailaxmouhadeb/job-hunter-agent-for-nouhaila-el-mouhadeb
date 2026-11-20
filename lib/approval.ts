import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { ApplicationDraft } from "./types";
export const APPROVAL_TTL_MS = 10 * 60 * 1000;
export function draftHash(draft: ApplicationDraft): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        jobId: draft.jobId,
        language: draft.language,
        recipient: draft.recipient,
        recipientSource: draft.recipientSource,
        subject: draft.subject,
        body: draft.body,
        coverLetter: draft.coverLetter,
        attachmentPaths: draft.attachmentPaths,
      }),
    )
    .digest("hex");
}
export function newApprovalToken() {
  return randomBytes(32).toString("base64url");
}
export function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
export function safeEqual(a: string, b: string) {
  const aBuffer = Buffer.from(a),
    bBuffer = Buffer.from(b);
  return aBuffer.length === bBuffer.length && timingSafeEqual(aBuffer, bBuffer);
}
export function validateDraftForSend(draft: ApplicationDraft) {
  if (
    !/^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?)+$/i.test(
      draft.recipient,
    ) ||
    /[\r\n]/.test(draft.recipient)
  )
    throw new Error("Enter one verified recipient email address.");
  if (!draft.recipientSource.trim())
    throw new Error(
      "Provide the recipient source or your manual verification note.",
    );
  if (!draft.subject.trim() || /[\r\n]/.test(draft.subject))
    throw new Error("Enter a subject without line breaks.");
  if (!draft.body.trim())
    throw new Error("Review the email body before approving.");
  if (!draft.attachmentPaths.length)
    throw new Error("Attach a reviewed CV before approving.");
}
