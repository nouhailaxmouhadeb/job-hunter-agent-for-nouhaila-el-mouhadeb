"use client";

import { ArrowRight, Clock3, LoaderCircle, LockKeyhole, ShieldCheck } from "lucide-react";
import styles from "./public-preview.module.css";

type ProtectedArea = "profile" | "saved" | "applications";
const copy: Record<ProtectedArea, { title: string; description: string }> = {
  profile: {
    title: "Her experience stays private.",
    description: "The CV, verified qualifications and personal profile belong to Nouhaila's authenticated workspace. Public visitors can browse current job postings without accessing her documents.",
  },
  saved: {
    title: "A shortlist, just for Nouhaila.",
    description: "Saved opportunities and personal tracking statuses are visible only after owner sign-in. You can still explore the live public job feed.",
  },
  applications: {
    title: "Applications need a private workspace.",
    description: "Cover letters, recipients, email drafts and approval records are private. Every application requires Nouhaila's explicit approval before Gmail can send it.",
  },
};

export default function PublicWorkspaceGate({ section, onSignIn, onDiscover }: { section: ProtectedArea; onSignIn: () => void; onDiscover: () => void }) {
  const content = copy[section];
  return <section className={styles.gate} aria-label="Private workspace sign-in required">
    <span className={styles.lock}><LockKeyhole size={27} strokeWidth={1.4} /></span>
    <p className={styles.eyebrow}>PRIVATE BY DESIGN</p>
    <h2>{content.title}</h2>
    <p>{content.description}</p>
    <div className={styles.actions}>
      <button type="button" className="button primary" onClick={onSignIn}>Owner sign-in <ArrowRight size={15} /></button>
      <button type="button" className="button secondary" onClick={onDiscover}>Browse live opportunities</button>
    </div>
    <span className={styles.note}><ShieldCheck size={13} /> Public postings. Private decisions.</span>
  </section>;
}

export function EvaluationQueuePanel({ counts, error, blockedReason, resuming, onResume }: {
  counts: Record<string, number>;
  error: string;
  blockedReason: string | null;
  resuming: boolean;
  onResume: () => void;
}) {
  const pending = counts.pending || 0;
  const running = counts.running || 0;
  const blocked = counts.blocked || 0;
  const failed = counts.failed || 0;
  if (!error && !pending && !running && !blocked && !failed) return null;
  return <section className={styles.queue} aria-label="Automatic evaluation status" aria-live="polite">
    <Clock3 size={18} />
    <div>
      <strong>Automatic Gemini evaluations</strong>
      {error ? <p role="alert">{error}</p> : <>
        <p>{pending} waiting · {running} in progress · {blocked} blocked · {failed} failed</p>
        <small>{blockedReason || "A verified CV and model access are required. The server worker continues when this dashboard is closed; completed scores refresh here automatically."}</small>
        {failed > 0 && <small>Some evaluations could not finish after bounded retries. Open a posting to review it and retry its evaluation.</small>}
      </>}
    </div>
    {blocked > 0 && <button type="button" className="button secondary" disabled={resuming} onClick={onResume}>
      {resuming && <LoaderCircle size={14} className="spin" />}Resume blocked evaluations
    </button>}
  </section>;
}
