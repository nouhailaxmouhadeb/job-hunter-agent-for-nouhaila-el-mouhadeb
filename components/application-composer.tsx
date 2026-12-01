"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Check,
  CheckCheck,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  LockKeyhole,
  Mail,
  Paperclip,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type { ApplicationDraft, Job, Language } from "@/lib/types";
import { buildGmailComposeLink } from "@/lib/gmail-compose";
import s from "./panels.module.css";

type Props = {
  job: Job;
  demo: boolean;
  allowDirectGmail?: boolean;
  onClose: () => void;
  onNotice: (message: string) => void;
  initialDraft?: ApplicationDraft;
};
async function getJson(response: Response) {
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error || "The request could not be completed.");
  return data;
}
function safeUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function reviewSnapshot(draft: ApplicationDraft) {
  return JSON.stringify({
    id: draft.id, jobId: draft.jobId, language: draft.language,
    recipient: draft.recipient, recipientSource: draft.recipientSource,
    subject: draft.subject, body: draft.body, coverLetter: draft.coverLetter,
    attachmentPaths: draft.attachmentPaths,
  });
}

export default function ApplicationComposer({
  job,
  demo: workspaceDemo,
  onClose,
  onNotice,
  initialDraft,
  allowDirectGmail = false,
}: Props) {
  const demo = workspaceDemo || job.demo;
  const titleId = useId();
  const modal = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(false);
  const [language, setLanguage] = useState<Language>(
    initialDraft?.language || "en",
  );
  const [draft, setDraft] = useState<ApplicationDraft | null>(
    initialDraft || null,
  );
  const [busy, setBusy] = useState<
    "generate" | "save" | "approve" | "send" | null
  >(null);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [approvalToken, setApprovalToken] = useState<string | null>(null);
  const [gmailConnection, setGmailConnection] = useState<"checking" | "connected" | "unavailable">(allowDirectGmail && !demo ? "checking" : "unavailable");
  const [gmailWebApproval, setGmailWebApproval] = useState<{ snapshot: string; url: string } | null>(null);
  const [gmailWebOpened, setGmailWebOpened] = useState(false);
  const applicationUrl = safeUrl(job.applicationUrl || job.sourceUrl);

  onCloseRef.current = onClose;
  busyRef.current = !!busy;

  useEffect(() => {
    if (demo || !allowDirectGmail) { setGmailConnection("unavailable"); return; }
    let active = true;
    fetch("/api/gmail/status", { cache: "no-store" })
      .then(async response => response.ok ? response.json() : null)
      .then(result => { if (active) setGmailConnection(result?.connected && result?.configured ? "connected" : "unavailable"); })
      .catch(() => { if (active) setGmailConnection("unavailable"); });
    return () => { active = false; };
  }, [demo, allowDirectGmail]);

  useEffect(() => {
    const oldOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    modal.current?.querySelector<HTMLButtonElement>("button")?.focus();
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (!busyRef.current) onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !modal.current) return;
      const focusable = Array.from(
        modal.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]',
        ),
      ).filter((element) => element.offsetParent !== null);
      const first = focusable[0],
        last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
    document.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = oldOverflow;
      document.removeEventListener("keydown", handleKey);
      previousFocus?.focus();
    };
  }, []);

  function edit(
    field: keyof Pick<
      ApplicationDraft,
      "recipient" | "recipientSource" | "subject" | "body" | "coverLetter"
    >,
    value: string,
  ) {
    if (!draft || busy) return;
    setDraft({ ...draft, [field]: value, status: "draft" });
    setDirty(true);
    setReviewed(false);
    setApprovalToken(null);
    setGmailWebApproval(null);
    setGmailWebOpened(false);
  }

  async function generate() {
    if (demo || busy) return;
    setError("");
    setBusy("generate");
    setApprovalToken(null);
    setReviewed(false);
    setGmailWebApproval(null);
    setGmailWebOpened(false);
    try {
      const data = await getJson(
        await fetch("/api/applications/prepare", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId: job.id, language }),
        }),
      );
      setDraft(data.draft);
      setDirty(false);
      onNotice(
        "Application draft prepared from verified CV facts. Review everything before approval.",
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Application preparation failed.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!draft || busy || demo) return;
    setError("");
    setBusy("save");
    setApprovalToken(null);
    setReviewed(false);
    setGmailWebApproval(null);
    setGmailWebOpened(false);
    try {
      const data = await getJson(
        await fetch(`/api/applications/${draft.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recipient: draft.recipient,
            recipientSource: draft.recipientSource,
            subject: draft.subject,
            body: draft.body,
            coverLetter: draft.coverLetter,
            attachmentPaths: draft.attachmentPaths,
          }),
        }),
      );
      setDraft(data.draft);
      setDirty(false);
      onNotice("Draft saved. Any previous approval has been invalidated.");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Your draft could not be saved.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function approve() {
    if (!allowDirectGmail || !draft || dirty || !reviewed || busy || demo || gmailConnection !== "connected") return;
    setError("");
    setBusy("approve");
    setGmailWebApproval(null);
    try {
      const data = await getJson(
        await fetch(`/api/applications/${draft.id}/approve`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }),
      );
      setDraft(data.draft);
      setApprovalToken(data.approvalToken);
      onNotice(
        "This exact application is approved. Click Send when you are ready.",
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Approval could not be recorded.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function send() {
    if (!allowDirectGmail || !draft || !approvalToken || dirty || !reviewed || busy || demo || gmailConnection !== "connected") return;
    setError("");
    setBusy("send");
    try {
      const response = await fetch(`/api/applications/${draft.id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approvalToken }),
      });
      const data = await response.json();
      if (data.draft) setDraft(data.draft);
      if (!response.ok)
        throw new Error(data.error || "Delivery could not be confirmed.");
      setDraft(data.draft);
      setApprovalToken(null);
      onNotice(
        data.draft.status === "sent"
          ? "Your approved application was sent through Gmail."
          : "Check your application status before taking further action.",
      );
    } catch (e) {
      // A failed request can have reached Gmail. Never retain a token for an automatic retry.
      setApprovalToken(null);
      setReviewed(false);
      setDraft((current) =>
        current ? { ...current, status: "uncertain" } : current,
      );
      setError(
        `${e instanceof Error ? e.message : "Sending could not be confirmed."} Check Gmail and application history before attempting another send.`,
      );
    } finally {
      setBusy(null);
    }
  }

  function downloadLetter() {
    if (!draft?.coverLetter) return;
    const blob = new Blob([draft.coverLetter], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "Cover_Letter.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function approveGmailWeb() {
    if (!draft || demo || dirty || !reviewed || locked) return;
    setError("");
    try {
      const url = buildGmailComposeLink(draft);
      setApprovalToken(null);
      setGmailWebApproval({ snapshot: reviewSnapshot(draft), url });
      setGmailWebOpened(false);
      onNotice("Reviewed email ready for Gmail. Download and manually attach your CV and letter before sending there.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Review the saved application before opening Gmail.");
    }
  }

  const locked =
    !!busy ||
    (!!draft && ["sending", "sent", "uncertain"].includes(draft.status));
  const canApprove =
    !!draft?.recipient &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.recipient) &&
    !!draft.recipientSource.trim() &&
    !!draft.subject.trim() &&
    !!draft.body.trim() &&
    !!draft.attachmentPaths.length;
  const gmailWebReady = !!draft && !demo && !locked && !dirty && reviewed && gmailWebApproval?.snapshot === reviewSnapshot(draft);

  return (
    <div
      className={s.modalBackdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        className={s.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={modal}
      >
        <div className={s.modalHeader}>
          <div>
            <p className={s.eyebrow}>YOUR NEXT CONVERSATION</p>
            <h2 id={titleId}>Prepare your application</h2>
            <div className={s.small}>
              {job.title} · {job.company} · {job.location}
            </div>
          </div>
          <button
            type="button"
            className={s.close}
            aria-label="Close application preparation"
            onClick={onClose}
            disabled={!!busy}
          >
            <X size={17} />
          </button>
        </div>
        <div className={s.steps} aria-label="Application preparation steps">
          <span className={`${s.step} ${!draft ? s.stepActive : ""}`}>
            <strong>1</strong>Prepare
          </span>
          <ArrowRight size={12} />
          <span
            className={`${s.step} ${draft && !approvalToken && !gmailWebReady && draft.status !== "sent" ? s.stepActive : ""}`}
          >
            <strong>2</strong>Review exact contents
          </span>
          <ArrowRight size={12} />
          <span className={`${s.step} ${approvalToken || gmailWebReady ? s.stepActive : ""}`}>
            <strong>3</strong>Approve
          </span>
          <ArrowRight size={12} />
          <span
            className={`${s.step} ${draft?.status === "sent" ? s.stepActive : ""}`}
          >
            <strong>4</strong>Send
          </span>
        </div>
        {error && (
          <div
            className={`${s.note} ${s.error}`}
            style={{ marginBottom: 22 }}
            role="alert"
          >
            {error}
          </div>
        )}
        {demo ? (
          <div className={s.card}>
            <div className={s.empty}>
              <div className={s.emptyIcon}>
                <LockKeyhole size={27} strokeWidth={1.4} />
              </div>
              <h3>Your story deserves verified facts.</h3>
              <p>
                This is a demonstration opportunity. Connect your private
                workspace, upload your CV, and review a real posting to prepare
                an application. No cover letter has been generated and no email
                will be sent.
              </p>
              <span className={s.badge}>
                <ShieldCheck size={13} /> You approve every application
              </span>
            </div>
          </div>
        ) : !draft ? (
          <>
            <div className={s.card}>
              <div className={s.row}>
                <div className={s.fileIcon}>
                  <FileText size={20} />
                </div>
                <div>
                  <h3 style={{ marginBottom: 4 }}>
                    A tailored letter, grounded in your CV
                  </h3>
                  <div className={s.small}>
                    Gemini uses only approved facts and the available job
                    description.
                  </div>
                </div>
              </div>
              <div className={s.field}>
                <label className={s.label}>Cover letter language</label>
                <div className={s.toggle} aria-label="Cover letter language">
                  <button
                    type="button"
                    aria-pressed={language === "en"}
                    disabled={!!busy}
                    onClick={() => setLanguage("en")}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    aria-pressed={language === "fr"}
                    disabled={!!busy}
                    onClick={() => setLanguage("fr")}
                  >
                    Français
                  </button>
                </div>
              </div>
              <button
                type="button"
                className={s.button}
                style={{ marginTop: 24 }}
                disabled={!!busy}
                onClick={() => void generate()}
              >
                {busy === "generate" ? (
                  <Loader2 size={15} className={s.spin} />
                ) : (
                  <Sparkles size={15} />
                )}
                {busy === "generate"
                  ? "Preparing your draft…"
                  : "Generate application materials"}
              </button>
              {busy === "generate" && (
                <div
                  className={s.progress}
                  role="progressbar"
                  aria-label="Preparing application materials"
                />
              )}
            </div>
            <div className={s.note} style={{ marginTop: 20 }}>
              <ShieldCheck size={16} />
              <span>
                A verified CV and configured Gemini service are required.
                Recruiter email addresses are never guessed. Portal applications
                receive prepared materials for you to submit.
              </span>
            </div>
          </>
        ) : (
          <>
            {draft.status === "sent" && (
              <div
                className={`${s.note} ${s.success}`}
                style={{ marginBottom: 20 }}
                role="status"
              >
                <CheckCheck size={18} />
                <div>
                  <strong>Application sent.</strong>
                  <br />
                  This approved application was sent through Gmail. Keep an eye
                  on your inbox for a response.
                </div>
              </div>
            )}
            {draft.status === "uncertain" && (
              <div
                className={`${s.note} ${s.warning}`}
                style={{ marginBottom: 20 }}
                role="alert"
              >
                <Mail size={17} />
                <span>
                  Delivery could not be confirmed. Check Gmail before preparing
                  another send. This application will not be retried
                  automatically.
                </span>
              </div>
            )}
            <div className={s.grid} style={{ gap: 17 }}>
              <div>
                <label className={s.label} htmlFor="application-recipient">
                  Recipient email
                </label>
                <input
                  id="application-recipient"
                  className={s.input}
                  type="email"
                  value={draft.recipient}
                  placeholder="Enter a verified recruiter address"
                  onChange={(e) => edit("recipient", e.target.value)}
                  disabled={locked}
                  autoComplete="off"
                />
                <span className={s.helper}>
                  Leave blank for a portal-only application.
                </span>
              </div>
              <div>
                <label
                  className={s.label}
                  htmlFor="application-recipient-source"
                >
                  Where is this address verified?
                </label>
                <input
                  id="application-recipient-source"
                  className={s.input}
                  value={draft.recipientSource}
                  placeholder="Source URL or your verification explanation"
                  onChange={(e) => edit("recipientSource", e.target.value)}
                  disabled={locked}
                />
                <span className={s.helper}>
                  A traceable source is required before approval.
                </span>
              </div>
            </div>
            <div className={s.field}>
              <label className={s.label} htmlFor="application-subject">
                Subject
              </label>
              <input
                id="application-subject"
                className={s.input}
                value={draft.subject}
                onChange={(e) => edit("subject", e.target.value)}
                disabled={locked}
              />
            </div>
            <div className={s.field}>
              <label className={s.label} htmlFor="application-body">
                Email body
              </label>
              <textarea
                id="application-body"
                className={s.textarea}
                style={{ minHeight: 180 }}
                value={draft.body}
                onChange={(e) => edit("body", e.target.value)}
                disabled={locked}
              />
              <span className={s.helper}>
                This exact text will appear in the email.
              </span>
            </div>
            <div className={s.field}>
              <div className={`${s.row} ${s.between}`}>
                <label className={s.label} htmlFor="application-letter">
                  Cover letter ·{" "}
                  {draft.language === "fr" ? "Français" : "English"}
                </label>
                <button
                  type="button"
                  className={`${s.button} ${s.ghost}`}
                  style={{ padding: "6px 9px", marginBottom: 8 }}
                  onClick={downloadLetter}
                  disabled={!draft.coverLetter}
                >
                  <Download size={12} />
                  Download .txt
                </button>
              </div>
              <textarea
                id="application-letter"
                className={s.textarea}
                style={{ minHeight: 250 }}
                value={draft.coverLetter}
                onChange={(e) => edit("coverLetter", e.target.value)}
                disabled={locked}
              />
              <span className={s.helper}>
                Download this letter for Gmail web compose or an external portal.
                Direct Gmail API sending attaches it as a text document.
              </span>
            </div>
            <div className={s.field}>
              <span className={s.label}>
                Reviewed documents for this application
              </span>
              <div className={s.row}>
                {draft.attachmentPaths.map((path) => (
                  <a
                    className={s.attachment}
                    key={path}
                    href={`/api/cv/download?path=${encodeURIComponent(path)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    referrerPolicy="no-referrer"
                    style={{ textDecoration: "none" }}
                  >
                    <Paperclip size={13} />
                    {path.split("/").pop() || "Verified CV"}
                    <Download size={11} />
                  </a>
                ))}
                {draft.coverLetter.trim() && (
                  <button type="button" className={s.attachment} onClick={downloadLetter} aria-label="Download reviewed cover letter">
                    <FileText size={13} />
                    Cover_Letter.txt
                    <Download size={11} />
                  </button>
                )}
              </div>
              {!draft.attachmentPaths.length && (
                <p className={s.inlineError}>
                  No CV attachment selected. A verified, privately stored CV is
                  required for email approval.
                </p>
              )}
              <span className={s.helper}>
                The original CV stays unchanged. Check that its version and the
                letter are correct before approval.
              </span>
            </div>
            {dirty && (
              <div
                className={`${s.note} ${s.warning}`}
                style={{ marginTop: 22 }}
              >
                <Save size={15} />
                <span>
                  You have unsaved edits. Save your draft before reviewing and
                  approving it.
                </span>
              </div>
            )}
            {approvalToken && (
              <div
                className={`${s.note} ${s.success}`}
                style={{ marginTop: 22 }}
              >
                <BadgeCheck size={17} />
                <span>
                  These exact contents have your approval. Approval is
                  short-lived and single-use. Any change requires a new review.
                </span>
              </div>
            )}
            {draft.status !== "sent" && (
              <label className={s.checkbox}>
                <input
                  type="checkbox"
                  checked={reviewed}
                  disabled={locked || dirty}
                  onChange={(e) => {
                    setReviewed(e.target.checked);
                    if (!e.target.checked) { setApprovalToken(null); setGmailWebApproval(null); setGmailWebOpened(false); }
                  }}
                />
                <span>
                  I have reviewed the recipient and its source, subject, email
                  body, cover letter and every attachment. I approve this exact
                  application. I will check the sending account and attachments before the final Send.
                </span>
              </label>
            )}
            {draft.status !== "sent" && (
              <div className={s.card} style={{ marginTop: 22 }}>
                <div className={s.row}><Mail size={18} /><h3 style={{ marginBottom: 0 }}>Continue in your Gmail account</h3></div>
                <p>Open the reviewed recipient, subject and body in Gmail, then perform the final review and Send there.</p>
                <div className={`${s.note} ${s.warning}`} style={{ marginTop: 16 }}>
                  <Paperclip size={16} />
                  <span><strong>Manually attach your downloaded CV and cover letter in Gmail.</strong> Compose links cannot add files. Check your Gmail sending account before Send.</span>
                </div>
                <div className={s.row} style={{ marginTop: 18 }}>
                  {!gmailWebReady ? (
                    <button type="button" className={`${s.button} ${s.secondary}`} disabled={demo || locked || dirty || !reviewed || !canApprove} onClick={approveGmailWeb}>
                      <Check size={14} />Approve for Gmail draft
                    </button>
                  ) : (
                    <a className={s.button} href={gmailWebApproval!.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" onClick={() => setGmailWebOpened(true)}>
                      <Mail size={14} />Open reviewed draft in Gmail<ArrowUpRight size={13} />
                    </a>
                  )}
                </div>
                {!draft.recipient && <span className={s.helper}>No verified recruiter address? Use the original application portal below. Email addresses are never invented.</span>}
                {gmailWebOpened && <div className={s.note} role="status" style={{ marginTop: 16 }}><ShieldCheck size={16} /><span>Finish the final review and Send in Gmail. Opening a draft leaves application tracking unchanged; update its status yourself after submission.</span></div>}
              </div>
            )}
            <div className={s.footer}>
              <div className={s.small}>
                <ShieldCheck
                  size={13}
                  style={{ verticalAlign: "middle", marginRight: 6 }}
                />
                Never sent by the search scheduler.
              </div>
              <div className={s.row}>
                <button
                  type="button"
                  className={`${s.button} ${s.secondary}`}
                  disabled={!dirty || locked}
                  onClick={() => void save()}
                >
                  {busy === "save" ? (
                    <Loader2 size={14} className={s.spin} />
                  ) : (
                    <Save size={14} />
                  )}
                  Save draft
                </button>
                {gmailConnection === "connected" && (!approvalToken ? (
                  <button
                    type="button"
                    className={`${s.button} ${s.secondary}`}
                    disabled={
                      demo || locked || dirty || !reviewed || !canApprove
                    }
                    onClick={() => void approve()}
                  >
                    {busy === "approve" ? (
                      <Loader2 size={14} className={s.spin} />
                    ) : (
                      <Check size={14} />
                    )}
                    Approve contents
                  </button>
                ) : (
                  <button
                    type="button"
                    className={s.button}
                    disabled={demo || locked || dirty || !reviewed}
                    onClick={() => void send()}
                  >
                    {busy === "send" ? (
                      <Loader2 size={14} className={s.spin} />
                    ) : (
                      <Send size={14} />
                    )}
                    Send approved application
                  </button>
                ))}
              </div>
            </div>
            {gmailConnection === "checking" && <span className={s.helper}>Checking whether direct Gmail API sending is connected…</span>}
            {gmailConnection === "connected" && <span className={s.helper}>Direct Gmail API sending is also connected. Its approval button grants a separate, short-lived permission for the exact saved contents.</span>}
          </>
        )}
        {applicationUrl && (
          <div className={s.note} style={{ marginTop: draft ? 56 : 20 }}>
            <ExternalLink size={15} />
            <div>
              <strong>Applying through a portal?</strong>
              <br />
              Submit your prepared materials yourself on the original site.{" "}
              <a
                href={applicationUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "#b0f1cf", textDecoration: "underline" }}
              >
                Open application page{" "}
                <ArrowUpRight size={11} style={{ verticalAlign: "middle" }} />
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
