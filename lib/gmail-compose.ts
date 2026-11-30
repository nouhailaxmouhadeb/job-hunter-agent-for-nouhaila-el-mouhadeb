import type { ApplicationDraft } from "./types";

export const GMAIL_COMPOSE_ORIGIN = "https://mail.google.com";
export const GMAIL_COMPOSE_MAX_URL_LENGTH = 8000;

/** Prepare only Gmail's public compose form. This never sends or uploads files. */
export function buildGmailComposeLink(draft: ApplicationDraft): string {
  if (!draft.id.trim() || !["draft", "approved", "failed"].includes(draft.status)) {
    throw new Error("Select a saved, editable application draft before opening Gmail.");
  }
  if (
    draft.recipient.length > 320 ||
    !/^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?)+$/i.test(draft.recipient) ||
    /[\u0000-\u0020\u007f\u2028\u2029]/.test(draft.recipient) ||
    /%(?:0a|0d)/i.test(draft.recipient)
  ) {
    throw new Error("Enter one verified recipient email address without added headers.");
  }
  if (!draft.recipientSource.trim() || draft.recipientSource.length > 2000) {
    throw new Error("Provide the original recipient source or your verification note. Email addresses are never guessed.");
  }
  if (
    !draft.subject.trim() || draft.subject.length > 250 ||
    /[\u0000-\u001f\u007f\u2028\u2029]/.test(draft.subject) ||
    /%(?:0a|0d)/i.test(draft.subject)
  ) {
    throw new Error("Use a reviewed subject of at most 250 characters without line breaks.");
  }
  if (!draft.body.trim() || draft.body.length > 12000 || /[\u0000\u000b\u000c]/.test(draft.body)) {
    throw new Error("Use a reviewed email body of at most 12,000 characters.");
  }
  if (!draft.attachmentPaths.length || draft.attachmentPaths.some(path => !path.trim())) {
    throw new Error("Select your verified CV before approving the application materials.");
  }
  // Private storage paths and attachment data must never enter a third-party URL.
  if (draft.attachmentPaths.some(path => [path, encodeURIComponent(path)].some(reference => draft.subject.includes(reference) || draft.body.includes(reference)))) {
    throw new Error("Remove private document paths from the email text before opening Gmail.");
  }
  const compose = new URL("/mail/", GMAIL_COMPOSE_ORIGIN);
  compose.searchParams.set("view", "cm");
  compose.searchParams.set("fs", "1");
  compose.searchParams.set("to", draft.recipient);
  compose.searchParams.set("su", draft.subject);
  compose.searchParams.set("body", draft.body);
  if (compose.href.length > GMAIL_COMPOSE_MAX_URL_LENGTH) {
    throw new Error("This email is too long for a reliable Gmail compose link. Shorten and save the email body before approving it again; your separate cover letter can stay unchanged.");
  }
  return compose.href;
}
