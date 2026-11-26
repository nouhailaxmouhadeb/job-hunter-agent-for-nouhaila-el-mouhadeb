"use client";

import { useEffect, useState } from "react";
import {
  ArrowDownUp,
  ArrowUpRight,
  CalendarDays,
  Check,
  Clock3,
  Database,
  Globe2,
  Loader2,
  LockKeyhole,
  Mail,
  MapPin,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import type { Preferences } from "@/lib/types";
import s from "./panels.module.css";

type Props = {
  preferences: Preferences;
  onChange: (preferences: Preferences) => void;
  demo: boolean;
  readOnly?: boolean;
  onNotice: (message: string) => void;
};
type Config = {
  demo: boolean;
  services: {
    database: boolean;
    gemini: boolean;
    gmail: boolean;
    collector: boolean;
  };
};
const roles = [
  "CRM",
  "Lifecycle marketing",
  "Email marketing",
  "Customer analytics",
  "Digital marketing",
  "Paid media",
  "UX",
];
const sectors = ["Luxury", "Hospitality", "Beauty", "Premium retail"];

export default function PreferencesPanel({
  preferences,
  onChange,
  demo,
  readOnly = false,
  onNotice,
}: Props) {
  const [draft, setDraft] = useState(preferences);
  const [config, setConfig] = useState<Config | null>(null);
  const [email, setEmail] = useState("");
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [gmailConnected, setGmailConnected] = useState<boolean | null>(null);
  const [gmailBusy, setGmailBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiStatus, setAiStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState<"save" | "login" | "logout" | null>(null);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [loginMessage, setLoginMessage] = useState("");
  useEffect(() => setDraft(preferences), [preferences]);
  useEffect(() => {
    let mounted = true;
    fetch("/api/config")
      .then((r) => r.json())
      .then((data) => {
        if (mounted) setConfig(data);
      })
      .catch(() => {});
    fetch("/api/session")
      .then((r) => r.json())
      .then((data) => {
        if (mounted) setSessionEmail(data.user?.email || null);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!sessionEmail) return;
    let mounted = true;
    fetch("/api/gmail/status")
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json();
        if (mounted) setGmailConnected(Boolean(data.connected));
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [sessionEmail]);

  async function testAI() {
    if (demo || !sessionEmail || aiBusy) return;
    setAiBusy(true);
    setAiStatus(null);
    try {
      const response = await fetch("/api/ai/status", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Model access could not be confirmed.");
      setAiStatus({ ok: result.liveChecked === true, message: result.notice || "A synthetic model request succeeded. No CV content was sent." });
    } catch (cause) {
      setAiStatus({ ok: false, message: cause instanceof Error ? cause.message : "Model access could not be confirmed." });
    } finally { setAiBusy(false); }
  }

  async function disconnectGmail() {
    setGmailBusy(true);
    setError("");
    try {
      const response = await fetch("/api/gmail/disconnect", { method: "POST" });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Gmail could not be disconnected.");
      setGmailConnected(false);
      onNotice(
        result.message || "Gmail disconnected. Sending is no longer available.",
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Gmail could not be disconnected.",
      );
    } finally {
      setGmailBusy(false);
    }
  }

  function toggle(key: "roles" | "sectors", value: string) {
    setDraft((current) => ({
      ...current,
      [key]: current[key].includes(value)
        ? current[key].filter((item) => item !== value)
        : [...current[key], value],
    }));
  }
  async function save() {
    if (readOnly) return;
    setError("");
    setWarning("");
    if (!draft.roles.length || !draft.sectors.length) {
      setError("Choose at least one role and one sector.");
      return;
    }
    if (
      !draft.startDate ||
      draft.durationMonths < 1 ||
      draft.durationMonths > 24
    ) {
      setError("Choose a start date and a duration between 1 and 24 months.");
      return;
    }
    setBusy("save");
    try {
      if (!demo) {
        const response = await fetch("/api/preferences", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ preferences: draft }),
        });
        const result = await response.json();
        if (!response.ok)
          throw new Error(
            result.error || "Your preferences could not be saved.",
          );
        onChange(result.preferences);
        if (result.warning) setWarning(result.warning);
        onNotice(`Search preferences saved. ${result.queuedEvaluations || 0} job evaluations queued with your updated criteria.`);
      } else onChange(draft);
      if (demo) onNotice("Demo preferences updated in this browser. Live searches are not enabled.");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Your preferences could not be saved.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function login(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setLoginMessage("");
    setBusy("login");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "The sign-in link could not be sent.");
      setLoginMessage(
        result.message || "Check your inbox for your private sign-in link.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in is unavailable.");
    } finally {
      setBusy(null);
    }
  }

  async function logout() {
    setError("");
    setBusy("logout");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || "Sign-out failed.");
      }
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-out failed.");
      setBusy(null);
    }
  }

  return (
    <section className={s.section} aria-label="Search preferences and settings">
      <div className={s.intro}>
        <div>
          <p className={s.eyebrow}>MAKE IT YOURS</p>
          <h2 className={s.title}>A search with direction.</h2>
          <p className={s.lead}>
            Tell your agent what your next chapter should look like. Your
            preferences guide discovery and keep every evaluation consistent.
          </p>
        </div>
        <span className={`${s.badge} ${demo ? s.mutedBadge : ""}`}>
          <SlidersHorizontal size={13} />
          {demo ? "Demo preferences" : readOnly ? "Sign in to edit" : "Your preferences"}
        </span>
      </div>
      {readOnly && <div className={s.note}><LockKeyhole size={16} /><span>Owner sign-in below unlocks private search preferences. Public posting details remain available in Discover jobs.</span></div>}
      <fieldset disabled={readOnly} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }} aria-label="Editable search preferences">
      <div className={s.grid}>
        <div className={s.card}>
          <p className={s.eyebrow}>01 / WHERE</p>
          <h3>Your cities, in order</h3>
          <p>
            {draft.locations[0] || "Dubai"} takes priority.{" "}
            {draft.locations[1] || "Paris"} remains your second destination.
          </p>
          <div className={s.row} style={{ marginTop: 22, gap: 14 }}>
            <div className={s.field} style={{ margin: 0, flex: 1 }}>
              <label className={s.label} htmlFor="city-first">
                First choice
              </label>
              <select
                id="city-first"
                className={s.select}
                value={draft.locations[0] || "Dubai"}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    locations: [
                      e.target.value,
                      e.target.value === "Dubai" ? "Paris" : "Dubai",
                    ],
                  })
                }
              >
                <option>Dubai</option>
                <option>Paris</option>
              </select>
            </div>
            <button
              type="button"
              className={`${s.button} ${s.secondary}`}
              style={{ marginTop: 20, padding: 10 }}
              aria-label="Swap location priority"
              onClick={() =>
                setDraft({
                  ...draft,
                  locations: [...draft.locations].reverse(),
                })
              }
            >
              <ArrowDownUp size={16} />
            </button>
            <div className={s.field} style={{ margin: 0, flex: 1 }}>
              <label className={s.label} htmlFor="city-second">
                Second choice
              </label>
              <input
                id="city-second"
                className={s.input}
                value={draft.locations[1] || ""}
                readOnly
              />
            </div>
          </div>
          <span className={s.helper}>
            Location fit is assessed separately from work authorization. Unknown
            visa requirements remain unknown.
          </span>
        </div>
        <div className={s.card}>
          <p className={s.eyebrow}>02 / WHEN</p>
          <h3>Your internship window</h3>
          <p>Set your available start date and target internship duration.</p>
          <div className={s.grid} style={{ gap: 14, marginTop: 22 }}>
            <div>
              <label className={s.label} htmlFor="start-date">
                Available from
              </label>
              <input
                id="start-date"
                className={s.input}
                type="date"
                value={draft.startDate}
                onChange={(e) =>
                  setDraft({ ...draft, startDate: e.target.value })
                }
              />
            </div>
            <div>
              <label className={s.label} htmlFor="duration">
                Duration in months
              </label>
              <input
                id="duration"
                className={s.input}
                type="number"
                min={1}
                max={24}
                value={draft.durationMonths}
                onChange={(e) =>
                  setDraft({ ...draft, durationMonths: Number(e.target.value) })
                }
              />
            </div>
          </div>
          <span className={s.helper}>
            Missing start dates or durations are flagged, not treated as
            confirmed incompatibilities.
          </span>
        </div>
        <div className={s.card}>
          <p className={s.eyebrow}>03 / WHAT</p>
          <h3>Roles that move you forward</h3>
          <p>Prioritize analytical and technical marketing skills.</p>
          <div className={s.chips}>
            {roles.map((role) => (
              <button
                type="button"
                key={role}
                className={`${s.chip} ${draft.roles.includes(role) ? s.chipSelected : ""}`}
                aria-pressed={draft.roles.includes(role)}
                onClick={() => toggle("roles", role)}
              >
                {draft.roles.includes(role) && <Check size={11} />}
                {role}
              </button>
            ))}
          </div>
          <div className={s.note} style={{ marginTop: 22 }}>
            <Sparkles size={15} />
            <span>
              Content-only and community-management-only positions receive a
              lower role fit. Mixed roles are evaluated on their actual
              responsibilities.
            </span>
          </div>
        </div>
        <div className={s.card}>
          <p className={s.eyebrow}>04 / WHICH WORLD</p>
          <h3>Sectors you care about</h3>
          <p>Build your experience in brands and experiences with ambition.</p>
          <div className={s.chips}>
            {sectors.map((sector) => (
              <button
                type="button"
                key={sector}
                className={`${s.chip} ${draft.sectors.includes(sector) ? s.chipSelected : ""}`}
                aria-pressed={draft.sectors.includes(sector)}
                onClick={() => toggle("sectors", sector)}
              >
                {draft.sectors.includes(sector) && <Check size={11} />}
                {sector}
              </button>
            ))}
          </div>
          <div className={s.field}>
            <label className={s.label} htmlFor="minimum-score">
              Preferred compatibility · {draft.minScore}/10
            </label>
            <input
              id="minimum-score"
              className={s.range}
              type="range"
              min={1}
              max={10}
              step={1}
              value={draft.minScore}
              onChange={(e) =>
                setDraft({ ...draft, minScore: Number(e.target.value) })
              }
            />
            <span className={s.helper}>
              A discovery preference. You can still inspect lower-scoring
              opportunities using the job filters.
            </span>
          </div>
        </div>
      </div>
      <div className={s.card}>
        <div className={`${s.row} ${s.between}`}>
          <div>
            <h3>Application language</h3>
            <p>
              Choose your default. You can switch languages for each cover
              letter.
            </p>
            <div className={s.toggle} aria-label="Default application language">
              <button
                type="button"
                aria-pressed={draft.language === "en"}
                onClick={() => setDraft({ ...draft, language: "en" })}
              >
                English
              </button>
              <button
                type="button"
                aria-pressed={draft.language === "fr"}
                onClick={() => setDraft({ ...draft, language: "fr" })}
              >
                Français
              </button>
            </div>
          </div>
          <button
            type="button"
            className={s.button}
            disabled={!!busy}
            onClick={() => void save()}
          >
            {busy === "save" ? (
              <Loader2 size={15} className={s.spin} />
            ) : (
              <Save size={15} />
            )}
            Save preferences
          </button>
        </div>
        {demo && (
          <span className={s.helper} style={{ marginTop: 15 }}>
            Demo changes affect this browser only. No live source or schedule is
            activated.
          </span>
        )}
      </div>
      </fieldset>
      {warning && <div className={s.note} role="status"><Clock3 size={16} /><span>{warning}</span></div>}
      {error && (
        <div className={`${s.note} ${s.error}`} role="alert">
          {error}
        </div>
      )}
      <div className={s.grid}>
        <div className={s.card}>
          <p className={s.eyebrow}>PRIVATE WORKSPACE</p>
          <h3>
            {sessionEmail ? "You are signed in" : "Connect your workspace"}
          </h3>
          <p>
            {sessionEmail
              ? "Your CV, saved jobs and drafts belong to this authenticated account."
              : "Use the owner email configured for this private application. You will receive a secure sign-in link."}
          </p>
          {sessionEmail ? (
            <>
              <div className={s.note}>
                <ShieldCheck size={16} />
                <span>{sessionEmail}</span>
              </div>
              <button
                type="button"
                className={`${s.button} ${s.secondary}`}
                style={{ marginTop: 18 }}
                disabled={!!busy}
                onClick={() => void logout()}
              >
                {busy === "logout" && <Loader2 size={14} className={s.spin} />}
                Sign out
              </button>
            </>
          ) : (
            <form onSubmit={login}>
              <label className={s.label} htmlFor="owner-email">
                Your email address
              </label>
              <input
                id="owner-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={s.input}
                placeholder="you@example.com"
                autoComplete="email"
                disabled={!config?.services.database || !!busy}
              />
              <button
                type="submit"
                className={`${s.button} ${s.secondary}`}
                style={{ marginTop: 14 }}
                disabled={!config?.services.database || !!busy}
              >
                {busy === "login" ? (
                  <Loader2 size={14} className={s.spin} />
                ) : (
                  <Mail size={14} />
                )}
                Email me a sign-in link
              </button>
              {!config?.services.database && (
                <span className={s.helper}>
                  Database setup is required before sign-in becomes available.
                  See the deployment guide in the repository.
                </span>
              )}
            </form>
          )}
          {loginMessage && (
            <div
              className={`${s.note} ${s.success}`}
              style={{ marginTop: 15 }}
              role="status"
            >
              <Check size={14} />
              {loginMessage}
            </div>
          )}
        </div>
        <div className={s.card}>
          <p className={s.eyebrow}>CONNECTED SERVICES</p>
          <h3>Your agent&apos;s toolkit</h3>
          <p>
            Configuration status is shown below. Credentials remain on the
            server. Gemini configuration is separate from a successful model-access check.
          </p>
          {[
            {
              key: "database" as const,
              label: "Private database",
              detail: "CV versions, saved jobs and application drafts",
            },
            {
              key: "gemini" as const,
              label: "Gemini",
              detail: "CV-grounded evaluations and application writing",
            },
            {
              key: "collector" as const,
              label: "Job collection",
              detail: "Authorized API and scheduler configuration",
            },
            {
              key: "gmail" as const,
              label: "Gmail sending",
              detail: "OAuth credentials; account consent is separate",
            },
          ].map((service) => (
            <div className={s.configRow} key={service.key}>
              <div>
                <div className={s.configLabel}>{service.label}</div>
                <div className={s.small}>{service.detail}</div>
              </div>
              <span
                className={`${s.badge} ${!config?.services[service.key] ? s.mutedBadge : ""}`}
              >
                <span
                  className={`${s.dot} ${!config?.services[service.key] ? s.offDot : ""}`}
                />
                {config
                  ? config.services[service.key]
                    ? "Configured"
                    : "Not configured"
                  : "Checking"}
              </span>
            </div>
          ))}
          <div className={s.row} style={{ marginTop: 20 }}>
            <button type="button" className={`${s.button} ${s.secondary}`} disabled={demo || !sessionEmail || !config?.services.gemini || aiBusy} onClick={() => void testAI()}>
              {aiBusy ? <Loader2 size={14} className={s.spin} /> : <Sparkles size={14} />}
              {aiBusy ? "Checking AI access…" : "Test AI connection"}
            </button>
          </div>
          <span className={s.helper}>Checks model access with a synthetic request. Your CV is not sent.</span>
          {aiStatus && <div className={`${s.note} ${aiStatus.ok ? "" : s.error}`} role="status" style={{ marginTop: 14 }}><ShieldCheck size={16} /><span>{aiStatus.message}</span></div>}
          <div className={s.row} style={{ marginTop: 20 }}>
            {gmailConnected ? (
              <>
                <span className={s.badge}>
                  <Check size={13} /> Gmail account connected
                </span>
                <button
                  type="button"
                  className={`${s.button} ${s.ghost}`}
                  disabled={gmailBusy}
                  onClick={() => void disconnectGmail()}
                >
                  {gmailBusy && <Loader2 size={13} className={s.spin} />}
                  Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                className={`${s.button} ${s.secondary}`}
                disabled={!sessionEmail || !config?.services.gmail}
                onClick={() => {
                  window.location.href = "/api/gmail/connect";
                }}
              >
                <Mail size={14} />
                Connect Gmail
                <ArrowUpRight size={13} />
              </button>
            )}
          </div>
          <span className={s.helper}>
            Send-only access. No inbox reading. Each application still requires
            your explicit approval.
          </span>
        </div>
      </div>
      <div className={s.note}>
        <Clock3 size={16} />
        <div>
          <strong>
            Collection times: 08:00, 12:00, 16:00 and 20:00 · Europe/Paris.
          </strong>
          <br />
          The server schedule is configured during deployment. Checking native
          alerts cannot accelerate a job site&apos;s delivery. Source health and
          actual run history are shown in Search activity.
        </div>
      </div>
    </section>
  );
}
