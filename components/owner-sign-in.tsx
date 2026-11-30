"use client";

import { useState, type FormEvent } from "react";
import { Check, Loader2, LockKeyhole, Mail } from "lucide-react";
import s from "./panels.module.css";

export default function OwnerSignIn({ enabled, disabled = false }: { enabled: boolean; disabled?: boolean }) {
  const [email, setEmail] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<"email" | "verify" | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const unavailable = !enabled || disabled || Boolean(busy);

  async function requestEmail(event: FormEvent) {
    event.preventDefault();
    if (unavailable) return;
    setError(""); setMessage(""); setBusy("email");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The sign-in link could not be sent.");
      setMessage(result.message || "Check your inbox for your private sign-in link.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Sign-in is unavailable."); }
    finally { setBusy(null); }
  }

  async function useEmailLink(event: FormEvent) {
    event.preventDefault();
    if (unavailable) return;
    const proof = link;
    setLink(""); setError(""); setMessage(""); setBusy("verify");
    try {
      const response = await fetch("/api/auth/verify-link", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ link: proof }),
      });
      const result = await response.json();
      if (!response.ok || result.authenticated !== true) throw new Error(result.error || "This sign-in link could not be verified.");
      window.location.assign("/");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "This sign-in link could not be verified."); setBusy(null); }
  }

  return <>
    <form onSubmit={requestEmail}>
      <label className={s.label} htmlFor="owner-email">Your email address</label>
      <input id="owner-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)}
        className={s.input} placeholder="you@example.com" autoComplete="email" disabled={unavailable} />
      <button type="submit" className={`${s.button} ${s.secondary}`} style={{ marginTop: 14 }} disabled={unavailable}>
        {busy === "email" ? <Loader2 size={14} className={s.spin} /> : <Mail size={14} />}
        Email me a sign-in link
      </button>
      {!enabled && <span className={s.helper}>Private workspace setup is required before sign-in becomes available.</span>}
    </form>
    <details style={{ marginTop: 20 }}>
      <summary style={{ cursor: "pointer", fontSize: 13 }}>Use the sign-in link from your email</summary>
      <p className={s.helper}>Copy the sign-in button link from the email and paste it here before opening it. Use a fresh, unused link.</p>
      <form onSubmit={useEmailLink}>
        <label className={s.label} htmlFor="owner-email-link">Sign-in link from your email</label>
        <input id="owner-email-link" type="password" required maxLength={2048} value={link} onChange={(event) => setLink(event.target.value)}
          className={s.input} placeholder="Paste the original email link" autoComplete="off" autoCapitalize="none" spellCheck={false}
          disabled={unavailable} />
        <button type="submit" className={`${s.button} ${s.secondary}`} style={{ marginTop: 14 }} disabled={unavailable || !link.trim()}>
          {busy === "verify" ? <Loader2 size={14} className={s.spin} /> : <LockKeyhole size={14} />}
          Sign in with this link
        </button>
      </form>
    </details>
    {message && <div className={`${s.note} ${s.success}`} style={{ marginTop: 15 }} role="status"><Check size={14} />{message}</div>}
    {error && <div className={`${s.note} ${s.error}`} style={{ marginTop: 15 }} role="alert">{error}</div>}
  </>;
}
