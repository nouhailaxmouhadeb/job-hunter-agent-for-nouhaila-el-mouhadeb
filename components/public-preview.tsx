"use client";

import { ArrowRight, Clock3, LoaderCircle, LockKeyhole, ShieldCheck } from "lucide-react";
import styles from "./public-preview.module.css";

type ProtectedArea = "profile" | "saved" | "applications";
const copy: Record<ProtectedArea, { title: string; description: string }> = {
  profile: {
    title: "Your CV. Your own job search.",
    description: "Open a private guest workspace, upload your CV and explore the same Dubai–Paris opportunities with your own preferences and evaluations. Your documents stay separate from the creator’s workspace.",
  },
  saved: {
    title: "A shortlist, just for you.",
    description: "Start your own private workspace to save opportunities and track your progress. You can browse the live public job feed before adding your CV.",
  },
  applications: {
    title: "Applications need a private workspace.",
    description: "Keep your cover letters and application drafts in your own private workspace. Review every detail before opening a draft in your Gmail account or submitting on an employer’s portal.",
  },
};

export default function PublicWorkspaceGate({ section, onStartGuest, onSignIn, onDiscover }: { section: ProtectedArea; onStartGuest: () => void; onSignIn: () => void; onDiscover: () => void }) {
  const content = copy[section];
  return <section className={styles.gate} aria-label="Private workspace sign-in required">
    <span className={styles.lock}><LockKeyhole size={27} strokeWidth={1.4} /></span>
    <p className={styles.eyebrow}>PRIVATE BY DESIGN</p>
    <h2>{content.title}</h2>
    <p>{content.description}</p>
    <div className={styles.actions}>
      <button type="button" className="button primary" onClick={onStartGuest}>Use my CV <ArrowRight size={15} /></button>
      <button type="button" className="button secondary" onClick={onDiscover}>Browse live opportunities</button>
      <button type="button" className="text-button" onClick={onSignIn}>Owner sign-in</button>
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
