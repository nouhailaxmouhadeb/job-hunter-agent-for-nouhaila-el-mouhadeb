"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, KeyRound, LoaderCircle, ShieldCheck, Trash2, Upload, X } from "lucide-react";
import styles from "./guest-workspace.module.css";

export default function GuestWorkspaceStart({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { element?.close(); document.body.style.overflow = before; };
  }, []);

  async function start() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/workspace/start", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Your private workspace could not be opened. Please try again.");
      if (!result.user?.id) throw new Error("Your session could not be confirmed. Please try again.");
      window.location.assign("/?section=profile");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your workspace could not be opened.");
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className={styles.dialog} aria-labelledby="guest-start-title" onCancel={event => {
    event.preventDefault(); if (!busy) onClose();
  }}>
    <button className={`icon-button ${styles.close}`} type="button" aria-label="Close private workspace setup" disabled={busy} onClick={onClose}><X size={19} /></button>
    <span className={styles.icon}><Upload size={24} strokeWidth={1.5} /></span>
    <p className={styles.eyebrow}>YOUR CV. YOUR OWN SPACE.</p>
    <h2 id="guest-start-title">Make the search personal.</h2>
    <p>Upload your CV, explore the same Dubai–Paris job catalogue, and keep your own shortlist and application drafts.</p>
    <div className={styles.facts}>
      <div><ShieldCheck size={18} /><p><strong>A private guest workspace</strong>Your CV and saved work are separate from Nouhaila’s and other visitors’ data. No email signup.</p></div>
      <div><KeyRound size={18} /><p><strong>Your own Gemini key for AI</strong>Add your Google AI Studio key in Settings for tailored scores and letters. Nouhaila’s key and Gmail are never shared. Browsing and CV upload do not require a key.</p></div>
    </div>
    <p className={styles.retention}>Your workspace is kept for <strong>7 days of inactivity</strong> and is tied to this browser’s cookies. Losing those cookies loses access. You can delete the workspace and its data in Settings.</p>
    {error && <p className={styles.error} role="alert">{error}</p>}
    <button className="button primary" type="button" disabled={busy} onClick={() => void start()}>
      {busy ? <LoaderCircle size={16} className="spin" /> : <Upload size={16} />}
      {busy ? "Opening your private space…" : "Start private workspace"}<ArrowRight size={15} />
    </button>
  </dialog>;
}

export function DeleteGuestWorkspace() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function remove() {
    if (busy || !window.confirm("Permanently delete your guest workspace, uploaded CVs, private AI key, saved jobs and application drafts? This cannot be undone.")) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/workspace", {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmation: "DELETE" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Your workspace could not be deleted.");
      window.location.assign("/");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Your workspace could not be deleted."); setBusy(false); }
  }
  return <div className={styles.delete}>
    <p>Keep this browser’s cookies to return to your space. After 7 days without activity, its private data expires. You can remove it now.</p>
    <button className="button secondary" type="button" disabled={busy} onClick={() => void remove()}>{busy ? <LoaderCircle size={15} className="spin" /> : <Trash2 size={15} />}Delete my workspace</button>
    {error && <p className={styles.error} role="alert">{error}</p>}
  </div>;
}
