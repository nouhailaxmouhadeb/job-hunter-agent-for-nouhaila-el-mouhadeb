"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowUpRight,
  BadgeCheck,
  Check,
  ChevronDown,
  FileText,
  GraduationCap,
  Languages,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  BriefcaseBusiness,
  Wrench,
  Trash2,
  Download,
} from "lucide-react";
import type { CVProfile } from "@/lib/types";
import s from "./panels.module.css";

type Props = {
  cv: CVProfile | null;
  demo: boolean;
  guest?: boolean;
  onConfigureAI?: () => void;
  onChange: (cv: CVProfile | null) => void;
  onNotice: (message: string) => void;
};
type Suggestion = {
  section: string;
  currentText: string;
  proposedText: string;
  reason: string;
  evidence: string;
  approved?: boolean;
};
type OriginalCV = { id: string; fileName: string; uploadedAt: string };
const fields = [
  {
    key: "education",
    label: "Education",
    icon: GraduationCap,
    hint: "Qualifications and institutions, exactly as listed.",
  },
  {
    key: "experience",
    label: "Experience",
    icon: BriefcaseBusiness,
    hint: "Roles, employers, responsibilities and verified results.",
  },
  {
    key: "skills",
    label: "Skills",
    icon: Wrench,
    hint: "Only skills supported by the original document.",
  },
  {
    key: "languages",
    label: "Languages",
    icon: Languages,
    hint: "Keep the exact proficiency levels from your CV.",
  },
] as const;

async function getJson(response: Response) {
  const result = await response.json();
  if (!response.ok)
    throw new Error(
      result.error || "The request could not be completed. Please try again.",
    );
  return result;
}

export default function ProfilePanel({ cv, demo, guest = false, onConfigureAI, onChange, onNotice }: Props) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<
    "upload" | "verify" | "suggest" | "delete" | null
  >(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [facts, setFacts] = useState<CVProfile["facts"]>({
    education: [],
    experience: [],
    skills: [],
    languages: [],
  });
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [originals, setOriginals] = useState<OriginalCV[]>([]);
  const [originalsError, setOriginalsError] = useState("");
  useEffect(() => {
    if (!guest || demo) return;
    let active = true;
    fetch("/api/cv", { cache: "no-store" }).then(getJson).then(result => {
      if (active) { setOriginals(result.originals || []); setOriginalsError(""); }
    }).catch(() => {
      if (active) setOriginalsError("Your stored original files could not be listed. Reopen this profile to retry.");
    });
    return () => { active = false; };
  }, [guest, demo, cv?.id]);
  useEffect(() => {
    setFacts(
      cv?.facts || { education: [], experience: [], skills: [], languages: [] },
    );
    setReviewed(false);
    setSuggestions(null);
  }, [cv]);

  async function upload(file: File | undefined) {
    if (!file || busy || demo) return;
    setError("");
    setWarning("");
    if (!/\.(pdf|docx)$/i.test(file.name)) {
      setError(
        "Please choose a PDF or DOCX file. Convert older .doc documents to .docx first.",
      );
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError(
        "This file exceeds the 4 MB upload limit. Please export a smaller PDF or DOCX.",
      );
      return;
    }
    setBusy("upload");
    try {
      const form = new FormData();
      form.append("file", file);
      const result = await getJson(
        await fetch("/api/cv", { method: "POST", body: form }),
      );
      onChange(result.cv);
      onNotice(
        "CV extracted. Review the facts before using it for evaluations.",
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The CV could not be extracted.",
      );
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  async function verify() {
    if (!cv || !reviewed || busy || demo) return;
    setError("");
    setWarning("");
    setBusy("verify");
    try {
      const result = await getJson(
        await fetch("/api/cv", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: cv.id,
            facts: Object.fromEntries(
              Object.entries(facts).map(([key, values]) => [
                key,
                values.map((value) => value.trim()).filter(Boolean),
              ]),
            ),
            verified: true,
          }),
        }),
      );
      onChange(result.cv);
      if (result.warning) setWarning(result.warning);
      onNotice(`CV facts approved. ${result.queuedEvaluations || 0} job evaluations queued. Your original file has been preserved.`);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Your review could not be saved.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function deleteCV(original: Pick<OriginalCV, "id" | "fileName"> | null = cv) {
    if (!original || busy || demo) return;
    const confirmed = window.confirm(
      `Permanently delete "${original.fileName}" and all of its extracted and verified versions? The original file will be removed from your private workspace. Files referenced by an application cannot be deleted. This action cannot be undone.`,
    );
    if (!confirmed) return;
    setError("");
    setWarning("");
    setBusy("delete");
    try {
      const result = await getJson(
        await fetch("/api/cv", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: original.id, confirmation: "DELETE" }),
        }),
      );
      setOriginals(current => current.filter(item => item.id !== original.id));
      onChange(result.cv ?? null);
      onNotice("CV original and all of its profile versions were deleted.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "The CV could not be deleted.");
    } finally {
      setBusy(null);
    }
  }

  async function suggest() {
    if (!cv?.verified || busy || demo) return;
    setError("");
    setBusy("suggest");
    try {
      const result = await getJson(
        await fetch("/api/cv/suggestions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cvId: cv.id }),
        }),
      );
      setSuggestions(
        (result.suggestions || []).map((item: Suggestion) => ({
          ...item,
          approved: false,
        })),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Suggestions are unavailable.");
    } finally {
      setBusy(null);
    }
  }

  function updateSuggestedWording(index: number, value: string) {
    setSuggestions(
      (current) =>
        current?.map((item, itemIndex) =>
          itemIndex === index
            ? { ...item, proposedText: value, approved: false }
            : item,
        ) ?? null,
    );
  }

  function approveSuggestedWording(index: number) {
    const suggestion = suggestions?.[index];
    if (!suggestion?.proposedText.trim() || demo || !cv?.verified) return;
    setSuggestions(
      (current) =>
        current?.map((item, itemIndex) =>
          itemIndex === index ? { ...item, approved: true } : item,
        ) ?? null,
    );
    onNotice(
      "Wording proposal approved in this view. Download approved proposals to keep them; your CV and application attachments are unchanged.",
    );
  }

  function downloadApprovedWording() {
    const approved = suggestions?.filter((item) => item.approved);
    if (!approved?.length || demo || !cv?.verified) return;
    const text = [
      "Job Hunter Agent for Nouhaila El Mouhadeb",
      "APPROVED WORDING PROPOSALS — SEPARATE REVIEW DOCUMENT",
      `Source CV: ${cv.fileName}`,
      `Source profile version: ${cv.id}`,
      `Exported: ${new Date().toISOString()}`,
      "This file contains user-approved wording proposals, not a rewritten CV. It does not replace or change the original CV, verified facts, or application attachments.",
      ...approved.map((item, index) =>
        [
          `\n${index + 1}. ${item.section}`,
          `Original excerpt: ${item.currentText}`,
          `Approved wording: ${item.proposedText.trim()}`,
          `Supporting CV evidence: ${item.evidence}`,
          `Reason for suggestion: ${item.reason}`,
        ].join("\n"),
      ),
    ].join("\n\n");
    const url = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "Approved_CV_Wording_Proposals.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotice(
      "Approved wording proposals downloaded as a separate text document. Your original CV is unchanged.",
    );
  }

  const approvedSuggestionCount =
    suggestions?.filter((item) => item.approved).length || 0;

  return (
    <section className={s.section} aria-label="My CV and profile">
      <div className={s.intro}>
        <div>
          <p className={s.eyebrow}>THE SOURCE OF TRUTH</p>
          <h2 className={s.title}>Your experience. Clearly represented.</h2>
          <p className={s.lead}>
            Give your agent the facts it needs to find a better fit. Your CV
            stays private, and every recommendation starts with verified
            information.
          </p>
        </div>
        <span className={s.badge}>
          <ShieldCheck size={13} /> Private by design
        </span>
      </div>
      {demo && (
        <div className={`${s.note} ${s.warning}`}>
          <LockKeyhole size={16} />
          <div>
            <strong>Connect your private workspace to upload a CV.</strong>
            <br />
            Demo mode does not accept or store personal documents. Sign in from
            Settings after the database has been configured.
          </div>
        </div>
      )}
      {guest && <div className={s.note}>
        <ShieldCheck size={17} />
        <div><strong>Your CV stays in your own workspace.</strong><br />Upload, review and approve the extracted facts, then add your own Gemini key in Settings for personal evaluations. The same shared job catalogue is available to every visitor.
          {onConfigureAI && <button type="button" className={`${s.button} ${s.ghost}`} style={{ marginTop: 10 }} onClick={onConfigureAI}>Set up my Gemini key <ArrowUpRight size={13} /></button>}
        </div>
      </div>}
      <div className={s.grid}>
        <div className={s.card}>
          <div
            className={`${s.upload} ${dragging ? s.uploadActive : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              if (!demo) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void upload(e.dataTransfer.files[0]);
            }}
          >
            <div className={s.uploadIcon}>
              <UploadCloud size={25} strokeWidth={1.5} />
            </div>
            <h3>
              {busy === "upload"
                ? "Reading your CV…"
                : cv
                  ? "Upload a new CV version"
                  : "Start with your CV"}
            </h3>
            <p>
              Drag a file here, or choose one below.
              <br />
              <span className={s.small}>PDF or DOCX · up to 4 MB</span>
            </p>
            <input
              ref={input}
              id={inputId}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className={s.srOnly}
              disabled={demo || !!busy}
              onChange={(e) => void upload(e.target.files?.[0])}
            />
            <button
              type="button"
              className={s.button}
              disabled={demo || !!busy}
              onClick={() => input.current?.click()}
            >
              {busy === "upload" ? (
                <Loader2 size={15} className={s.spin} />
              ) : (
                <UploadCloud size={15} />
              )}
              {busy === "upload" ? "Extracting text" : "Choose a file"}
            </button>
          </div>
          <p className={s.small}>
            Uploading creates a separate version. Your original document is
            never overwritten. Scans need readable text; convert legacy .doc
            files to DOCX.
            {guest && " Guest spaces can keep up to 2 original CV files. Delete an unused CV before uploading another; files attached to an application are protected."}
          </p>
          {guest && originals.length > 0 && <div style={{ borderTop: "1px solid #304537", paddingTop: 16, marginTop: 18 }}>
            <h4 style={{ fontSize: 13, margin: "0 0 12px" }}>Your stored originals · {originals.length}/2</h4>
            <p className={s.small}>Remove an unused original here to free an upload slot. All reviewed versions of that file are removed together.</p>
            {originals.map(original => <div key={original.id} style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10, padding: "12px 0" }}>
              <FileText size={17} />
              <div style={{ flex: "1 1 150px", minWidth: 0 }}><strong className={s.fileName}>{original.fileName}</strong><span className={s.helper}>{new Date(original.uploadedAt).toLocaleDateString("en-GB")}</span></div>
              <a className={`${s.button} ${s.ghost}`} href={`/api/cv/download?id=${encodeURIComponent(original.id)}`} target="_blank" rel="noopener noreferrer" aria-label={`Review original ${original.fileName}`}><Download size={13} /></a>
              <button type="button" className={`${s.button} ${s.danger}`} disabled={!!busy} onClick={() => void deleteCV(original)} aria-label={`Delete original ${original.fileName}`}><Trash2 size={13} />Delete</button>
            </div>)}
          </div>}
          {guest && originalsError && <p className={s.small} role="status">{originalsError}</p>}
          {busy === "upload" && (
            <div
              className={s.progress}
              role="progressbar"
              aria-label="Extracting CV text"
            />
          )}
        </div>
        <div className={s.card}>
          <p className={s.eyebrow}>PROFILE STATUS</p>
          {cv ? (
            <>
              <div className={s.fileRow}>
                <div className={s.fileIcon}>
                  <FileText size={22} />
                </div>
                <div>
                  <div className={s.fileName}>{cv.fileName}</div>
                  <div className={s.small}>
                    Uploaded{" "}
                    {new Date(cv.uploadedAt).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </div>
                </div>
              </div>
              <a
                className={`${s.button} ${s.ghost}`}
                style={{ marginTop: 18 }}
                href={`/api/cv/download?id=${encodeURIComponent(cv.id)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <FileText size={13} />
                Review original file
                <ArrowUpRight size={12} />
              </a>
              <button
                type="button"
                className={`${s.button} ${s.danger}`}
                style={{ marginTop: 12, marginLeft: 8 }}
                disabled={demo || !!busy}
                onClick={() => void deleteCV()}
              >
                {busy === "delete" ? (
                  <Loader2 size={13} className={s.spin} />
                ) : (
                  <Trash2 size={13} />
                )}
                Delete CV
              </button>
              <span className={s.helper}>
                Deletion removes the original and all profile versions. Files
                used by an application are protected.
              </span>
              <div className={s.divider} />
              <span
                className={`${s.badge} ${!cv.verified ? s.mutedBadge : ""}`}
              >
                {cv.verified ? (
                  <BadgeCheck size={13} />
                ) : (
                  <FileText size={13} />
                )}
                {cv.verified
                  ? "Facts reviewed and approved"
                  : "Review required"}
              </span>
              <p>
                {cv.verified
                  ? "Your verified profile can now be used for compatibility evaluations and tailored application materials."
                  : "Check the extracted facts against your original CV below. The agent will wait for your approval before using this information."}
              </p>
            </>
          ) : (
            <>
              <h3>No CV uploaded yet</h3>
              <p>
                Your education, experience, languages and skills will appear
                here after extraction. We will never fill the gaps with invented
                qualifications.
              </p>
              <div className={s.divider} />
              <div className={s.note}>
                <ShieldCheck size={16} />
                <span>
                  Job evaluations and cover letters require a verified CV.
                  Nothing is inferred from your name or search preferences.
                </span>
              </div>
            </>
          )}
        </div>
      </div>
      {error && (
        <div className={`${s.note} ${s.error}`} role="alert">
          {error}
        </div>
      )}
      {warning && <div className={s.note} role="status"><Sparkles size={16} /><span>{warning}</span></div>}
      {cv && (
        <div className={s.card}>
          <div className={`${s.row} ${s.between}`}>
            <div>
              <h3>Review your extracted facts</h3>
              <p>
                One fact per line. Correct extraction errors using only
                information present in your CV.
              </p>
            </div>
            <span className={s.badge}>
              <FileText size={12} /> Version {cv.id.slice(0, 8)}
            </span>
          </div>
          <div className={s.factGrid}>
            {fields.map(({ key, label, icon: Icon, hint }) => (
              <div className={s.field} key={key}>
                <label className={s.factLabel} htmlFor={`fact-${key}`}>
                  <Icon size={14} />
                  {label}
                </label>
                <textarea
                  id={`fact-${key}`}
                  className={s.textarea}
                  value={facts[key].join("\n")}
                  onChange={(e) => {
                    setFacts({ ...facts, [key]: e.target.value.split("\n") });
                    setReviewed(false);
                  }}
                  placeholder={`No ${label.toLowerCase()} extracted. Review the original CV.`}
                  disabled={demo || !!busy}
                />
                <span className={s.helper}>{hint}</span>
              </div>
            ))}
          </div>
          <details style={{ marginTop: 22 }}>
            <summary className={s.rawToggle}>
              View extracted source text
            </summary>
            <pre
              className={s.textBlock}
              style={{ fontFamily: "inherit", marginTop: 12 }}
            >
              {cv.text}
            </pre>
          </details>
          <label className={s.checkbox}>
            <input
              type="checkbox"
              checked={reviewed}
              onChange={(e) => setReviewed(e.target.checked)}
              disabled={demo || !!busy}
            />
            <span>
              I checked these facts against my CV. Every qualification,
              experience and skill listed above is supported by the original
              document.
            </span>
          </label>
          <div className={s.row} style={{ marginTop: 20 }}>
            <button
              type="button"
              className={s.button}
              disabled={demo || !!busy || !reviewed}
              onClick={() => void verify()}
            >
              {busy === "verify" ? (
                <Loader2 className={s.spin} size={15} />
              ) : (
                <Check size={15} />
              )}
              Approve verified facts
            </button>
            <span className={s.small}>Your source file stays unchanged.</span>
          </div>
        </div>
      )}
      <div className={s.card}>
        <div className={`${s.row} ${s.between}`}>
          <div>
            <p className={s.eyebrow}>A LITTLE MORE CLARITY</p>
            <h3>CV improvements, with evidence</h3>
            <p>
              Explore clearer wording for verified experience. Suggestions are
              separate from your CV and never add unsupported achievements.
            </p>
          </div>
          <button
            type="button"
            className={`${s.button} ${s.secondary}`}
            disabled={demo || !cv?.verified || !!busy}
            onClick={() => void suggest()}
          >
            {busy === "suggest" ? (
              <Loader2 size={14} className={s.spin} />
            ) : (
              <Sparkles size={14} />
            )}
            Suggest improvements
          </button>
        </div>
        {!cv?.verified && (
          <span className={s.helper}>
            Upload and verify your CV to unlock suggestions.
          </span>
        )}
        {suggestions && suggestions.length > 0 && (
          <div className={s.note} style={{ marginTop: 20 }}>
            <FileText size={16} />
            <div>
              <strong>Review, edit, then approve each proposal.</strong>
              <br />
              Proposals stay only in this view. Download your approved wording
              to keep it. This separate text file never changes your original
              CV, verified facts, or attachments.
            </div>
          </div>
        )}
        {suggestions &&
          (suggestions.length ? (
            suggestions.map((item, index) => (
              <div className={s.suggestion} key={index}>
                <div className={s.eyebrow}>{item.section}</div>
                <div className={s.small}>Original: {item.currentText}</div>
                <label
                  className={s.label}
                  style={{ marginTop: 14 }}
                  htmlFor={`suggested-wording-${index}`}
                >
                  Review and edit proposed wording
                </label>
                <textarea
                  id={`suggested-wording-${index}`}
                  className={s.textarea}
                  value={item.proposedText}
                  disabled={demo || !!busy}
                  onChange={(event) =>
                    updateSuggestedWording(index, event.target.value)
                  }
                />
                <div className={s.small} style={{ marginTop: 10 }}>
                  {item.reason}
                </div>
                <div className={s.small}>CV evidence: {item.evidence}</div>
                <span className={s.helper}>
                  Check that your edited wording preserves only facts supported
                  by this evidence. Editing invalidates this proposal&apos;s
                  approval.
                </span>
                <div className={s.row} style={{ marginTop: 14 }}>
                  <button
                    type="button"
                    className={`${s.button} ${item.approved ? s.secondary : ""}`}
                    disabled={
                      demo ||
                      !!busy ||
                      item.approved ||
                      !item.proposedText.trim()
                    }
                    onClick={() => approveSuggestedWording(index)}
                  >
                    <Check size={13} />
                    {item.approved ? "Wording approved" : "Approve wording"}
                  </button>
                  <button
                    type="button"
                    className={`${s.button} ${s.ghost}`}
                    disabled={!item.proposedText.trim()}
                    onClick={() => {
                      navigator.clipboard
                        .writeText(item.proposedText)
                        .then(() =>
                          onNotice(
                            "Suggested wording copied. Your original CV is unchanged.",
                          ),
                        )
                        .catch(() =>
                          onNotice(
                            "Select and copy the wording above. Clipboard access is unavailable.",
                          ),
                        );
                    }}
                  >
                    Copy wording <ArrowUpRight size={13} />
                  </button>
                </div>
              </div>
            ))
          ) : (
            <p>
              No evidence-based wording improvements were returned for this CV.
            </p>
          ))}
        {suggestions && suggestions.length > 0 && (
          <div className={`${s.row} ${s.between}`} style={{ marginTop: 20 }}>
            <span className={s.small}>
              {approvedSuggestionCount} of {suggestions.length} wording
              proposals approved
            </span>
            <button
              type="button"
              className={s.button}
              disabled={demo || !approvedSuggestionCount || !!busy}
              onClick={downloadApprovedWording}
            >
              <Download size={14} />
              Download approved proposals (.txt)
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
