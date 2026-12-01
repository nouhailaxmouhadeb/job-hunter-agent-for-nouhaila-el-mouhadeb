"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, KeyRound, Loader2, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import s from "./panels.module.css";

type AIStatus = {
  hasOwnerKey?: boolean;
  configured?: boolean;
  provider?: "google" | "vercel";
  model?: string;
  liveChecked?: boolean;
  notice?: string;
};

export default function AIConnectionPanel({ enabled, personalOnly = false, onConfiguredChange }: {
  enabled: boolean;
  personalOnly?: boolean;
  onConfiguredChange?: (configured: boolean) => void;
}) {
  const [configuration, setConfiguration] = useState<AIStatus | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState<"save" | "delete" | "test" | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let current = true;
    fetch("/api/ai/status", { cache: "no-store" }).then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "AI settings could not be loaded.");
      if (current) setConfiguration(result);
    }).catch(() => {
      if (current) setStatus({ ok: false, message: "AI settings could not be loaded. Check the private database setup and reopen Settings." });
    });
    return () => { current = false; };
  }, [enabled]);

  async function refreshConfiguration() {
    const response = await fetch("/api/ai/status", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error("The connection was changed, but its status could not be refreshed. Reopen Settings before continuing.");
    setConfiguration(result);
    onConfiguredChange?.(Boolean(result.configured));
  }

  async function saveKey(event: React.FormEvent) {
    event.preventDefault();
    if (!enabled || busy) return;
    const submittedKey = apiKey.trim();
    // Clear the visible credential before the request and after every outcome.
    setApiKey("");
    setBusy("save");
    setStatus(null);
    try {
      const response = await fetch("/api/ai/credentials", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: submittedKey }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The AI key could not be saved.");
      await refreshConfiguration();
      setStatus({ ok: true, message: result.message || "Your key was saved privately. Test the connection before using your CV." });
    } catch (cause) {
      setStatus({ ok: false, message: cause instanceof Error ? cause.message : "The AI key could not be saved." });
    } finally { setBusy(null); }
  }

  async function removeKey() {
    if (!enabled || busy) return;
    setApiKey("");
    setBusy("delete");
    setStatus(null);
    try {
      const response = await fetch("/api/ai/credentials", { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The AI key could not be removed.");
      await refreshConfiguration();
      setStatus({ ok: true, message: result.message || "Your private key was removed." });
    } catch (cause) {
      setStatus({ ok: false, message: cause instanceof Error ? cause.message : "The AI key could not be removed." });
    } finally { setBusy(null); }
  }

  async function testConnection() {
    if (!enabled || busy) return;
    setBusy("test");
    setStatus(null);
    try {
      const response = await fetch("/api/ai/status", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Model access could not be confirmed.");
      setConfiguration(result);
      setStatus({ ok: result.liveChecked === true, message: result.notice || "A synthetic model request succeeded. No CV content was sent." });
      onConfiguredChange?.(Boolean(result.configured));
    } catch (cause) {
      setStatus({ ok: false, message: cause instanceof Error ? cause.message : "Model access could not be confirmed." });
    } finally { setBusy(null); }
  }

  return <section aria-label="Private AI connection" style={{ marginTop: 22 }}>
    <h4 style={{ marginBottom: 8 }}>Connect your evaluations</h4>
    <p>{personalOnly ? "Add your own Google AI Studio key for Gemini evaluations and letters. This space never uses Nouhaila’s AI connection." : "Use the configured Vercel connection, or save your own Google AI Studio key to select direct Gemini."}</p>
    {enabled && <>
      <span className={s.helper} style={{ marginTop: 10 }}>
        {configuration?.hasOwnerKey ? "Private Google key saved · Direct Gemini selected." : "No private Google key saved."}
        {configuration?.model ? ` Model: ${configuration.model}.` : ""}
      </span>
      <form onSubmit={saveKey} style={{ marginTop: 16 }}>
        <label className={s.label} htmlFor="gemini-api-key">Google AI Studio API key</label>
        <input id="gemini-api-key" type="password" value={apiKey} onChange={event => setApiKey(event.target.value)}
          className={s.input} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={200}
          disabled={Boolean(busy)} required placeholder="Paste your private key here" />
        <span className={s.helper}>The key is encrypted in your private workspace and is never displayed again. Paste it here, never in chat or Trello.</span>
        <a href="https://aistudio.google.com/api-keys" target="_blank" rel="noreferrer noopener" className={s.helper} style={{ display: "inline-flex", alignItems: "center", gap: 5, marginTop: 10 }}>
          Create a key in Google AI Studio <ArrowUpRight size={12} />
        </a>
        <span className={s.helper}>Review Google&apos;s usage, pricing and data-processing terms before evaluating your CV. Saving a key selects direct Google requests; the Vercel budget does not cover them.</span>
        <div className={s.row} style={{ marginTop: 12, flexWrap: "wrap" }}>
          <button type="submit" className={`${s.button} ${s.secondary}`} disabled={Boolean(busy) || !apiKey.trim()}>
            {busy === "save" ? <Loader2 size={14} className={s.spin} /> : <KeyRound size={14} />} Save private key
          </button>
          {configuration?.hasOwnerKey && <button type="button" className={`${s.button} ${s.secondary}`} disabled={Boolean(busy)} onClick={() => void removeKey()}>
            {busy === "delete" ? <Loader2 size={14} className={s.spin} /> : <Trash2 size={14} />} Remove private key
          </button>}
        </div>
      </form>
    </>}
    <div className={s.row} style={{ marginTop: 20 }}>
      <button type="button" className={`${s.button} ${s.secondary}`} disabled={!enabled || Boolean(busy)} onClick={() => void testConnection()}>
        {busy === "test" ? <Loader2 size={14} className={s.spin} /> : <Sparkles size={14} />}
        {busy === "test" ? "Checking AI access…" : "Test AI connection"}
      </button>
    </div>
    <span className={s.helper}>Checks model access with a small synthetic request. Your CV is not sent.</span>
    {status && <div className={`${s.note} ${status.ok ? "" : s.error}`} role="status" style={{ marginTop: 14 }}><ShieldCheck size={16} /><span>{status.message}</span></div>}
  </section>;
}
