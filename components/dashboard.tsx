"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Bookmark,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  ExternalLink,
  FileText,
  Globe2,
  History,
  LayoutDashboard,
  LockKeyhole,
  LoaderCircle,
  MapPin,
  Menu,
  Plus,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trash2,
  Upload,
  UserRound,
  X,
} from "lucide-react";
import {
  DEFAULT_PREFERENCES,
  type Job,
  type CVProfile,
  type Preferences,
  type ApplicationStatus,
  type SearchRun,
  type ApplicationDraft,
} from "@/lib/types";
import { DEMO_JOBS } from "@/lib/demo";
import { getSourceDefinitions, type SourceDefinition } from "@/lib/sources";
import ProfilePanel from "./profile-panel";
import PreferencesPanel from "./preferences-panel";
import ApplicationComposer from "./application-composer";
import GuestWorkspaceStart from "./guest-workspace";
import PublicWorkspaceGate, { EvaluationQueuePanel } from "./public-preview";

type View =
  | "overview"
  | "discover"
  | "saved"
  | "applications"
  | "profile"
  | "activity"
  | "settings";
const views = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "discover", label: "Discover jobs", icon: Search },
  { id: "saved", label: "Saved jobs", icon: Bookmark },
  { id: "applications", label: "Applications", icon: BriefcaseBusiness },
  { id: "profile", label: "My profile & CV", icon: UserRound },
  { id: "activity", label: "Search activity", icon: History },
] as const;
const sourceNames = getSourceDefinitions().map(source => source.name);
type WorkspaceMode = "loading" | "owner" | "guest" | "public" | "demo" | "unavailable";
type EvaluationQueue = { items: { job_id: string; status: string; attempts: number; last_error: string | null; next_attempt_at: string; updated_at: string }[]; counts: Record<string, number>; boundedTo: number };
const statusLabels: Record<ApplicationStatus, string> = {
  saved: "Saved",
  preparing: "Preparing",
  applied: "Applied",
  interviewing: "Interviewing",
  rejected: "Rejected",
  offer: "Offer",
};
const prettyDate = (date: string | null) =>
  date
    ? new Date(date).toLocaleDateString("en-GB", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "Europe/Paris",
      })
    : "Not specified";
const shortDate = (date: string | null) =>
  date
    ? new Date(date).toLocaleDateString("en-GB", {
        month: "short",
        year: "numeric",
        timeZone: "Europe/Paris",
      })
    : "Start date unknown";
async function api(path: string, init?: RequestInit) {
  const response = await fetch(path, {
    cache: "no-store",
    ...init,
    headers: {
      ...(init?.body && typeof init.body === "string"
        ? { "Content-Type": "application/json" }
        : {}),
      ...init?.headers,
    },
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      typeof data.error === "string"
        ? data.error
        : data.error?.message || "Something went wrong. Please try again.",
    );
  return data;
}
function safeExternal(value: string | null) {
  try {
    const url = new URL(value || "");
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
function useModalFocus() {
  const modalRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusable = () =>
      Array.from(
        modalRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex="0"]',
        ) || [],
      ).filter((el) => el.offsetParent !== null);
    focusable()[0]?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const elements = focusable(),
        first = elements[0],
        last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", trap);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", trap);
      before?.focus();
    };
  }, []);
  return modalRef;
}

export default function Dashboard() {
  const [view, setView] = useState<View>("overview");
  const [mode, setMode] = useState<WorkspaceMode>("loading");
  const demo = mode === "demo";
  const owner = mode === "owner";
  const guest = mode === "guest";
  const authenticated = owner || guest;
  const publicPreview = mode === "public";
  const privateLocked = !authenticated && !demo;
  const [guestSetup, setGuestSetup] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [sources, setSources] = useState<SourceDefinition[]>(getSourceDefinitions());
  const [lastSearchAt, setLastSearchAt] = useState<string | null>(null);
  const [evaluationQueue, setEvaluationQueue] = useState<EvaluationQueue | null>(null);
  const [queueError, setQueueError] = useState("");
  const [resumingQueue, setResumingQueue] = useState(false);
  const loadGeneration = useRef(0);
  const [saved, setSaved] = useState<Record<string, ApplicationStatus>>({});
  const [preferences, setPreferences] =
    useState<Preferences>(DEFAULT_PREFERENCES);
  const [cv, setCV] = useState<CVProfile | null>(null);
  const [runs, setRuns] = useState<SearchRun[]>([]);
  const [drafts, setDrafts] = useState<ApplicationDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("All locations");
  const [role, setRole] = useState("All roles");
  const [source, setSource] = useState("All sources");
  const [minScore, setMinScore] = useState(0);
  const [sort, setSort] = useState("match");
  const [filters, setFilters] = useState(false);
  const [detail, setDetail] = useState<Job | null>(null);
  const [composing, setComposing] = useState<Job | null>(null);
  const [notice, setNotice] = useState("");
  const [running, setRunning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [today, setToday] = useState("Your workspace");
  const searchRef = useRef<HTMLInputElement>(null);
  const notify = useCallback((text: string) => setNotice(text), []);
  const navigate = useCallback((next: View) => {
    setView(next);
    setMobileNav(false);
    window.history.replaceState(null, "", `#${next}`);
  }, []);

  const openGuestWorkspace = useCallback(() => {
    setDetail(null); setComposing(null); setImporting(false); setMobileNav(false);
    setGuestSetup(true);
  }, []);

  const load = useCallback(async () => {
    const generation = ++loadGeneration.current;
    setLoading(true);
    setError("");
    try {
      const explicitDemo = new URLSearchParams(window.location.search).get("demo") === "1";
      const session = explicitDemo ? { user: null, configured: false } : await api("/api/session");
      if (generation !== loadGeneration.current) return;
      if (session.user) {
        const results = await Promise.allSettled([
          api("/api/jobs"), api("/api/saved"), api("/api/preferences"),
          api("/api/cv"), api("/api/search/history"), api("/api/applications"),
          api("/api/evaluate/pending"), api("/api/search/sources"),
        ]);
        if (generation !== loadGeneration.current) return;
        setMode(session.user.kind === "guest" ? "guest" : "owner");
        const [j, savedResult, preferencesResult, cvResult, historyResult, applicationsResult, queueResult, sourcesResult] = results;
        setJobs(j.status === "fulfilled" ? j.value.jobs : []);
        setSaved(savedResult.status === "fulfilled" ? savedResult.value.saved || {} : {});
        if (preferencesResult.status === "fulfilled" && preferencesResult.value.preferences) setPreferences(preferencesResult.value.preferences);
        setCV(cvResult.status === "fulfilled" ? cvResult.value.cv : null);
        const history: SearchRun[] = historyResult.status === "fulfilled" ? historyResult.value.runs || [] : [];
        setRuns(history);
        setLastSearchAt(history.filter(run => run.completedAt && (run.status === "completed" || run.status === "partial")).map(run => run.completedAt!).sort().at(-1) || null);
        setDrafts(applicationsResult.status === "fulfilled" ? applicationsResult.value.drafts || [] : []);
        setEvaluationQueue(queueResult.status === "fulfilled" ? queueResult.value : null);
        setQueueError(queueResult.status === "rejected" ? queueResult.reason.message : "");
        if (sourcesResult.status === "fulfilled") setSources(sourcesResult.value.sources);
        const failures = results.slice(0, 6).filter(result => result.status === "rejected");
        if (failures.length) setError(`Some workspace data could not load. ${failures.map(result => result.status === "rejected" ? String(result.reason.message) : "").join(" ")}`);
      } else if (session.configured && !explicitDemo) {
        // A configured app never substitutes fictional listings for a signed-out visitor.
        setMode("public");
        setJobs([]); setSaved({}); setCV(null); setDrafts([]); setRuns([]);
        setPreferences(DEFAULT_PREFERENCES); setEvaluationQueue(null); setQueueError("");
        setSort("newest"); setMinScore(0);
        const discovery = await api("/api/discovery");
        if (generation !== loadGeneration.current) return;
        setJobs((discovery.jobs || []).map((job: Job) => { const { evaluation: _privateEvaluation, ...posting } = job; return { ...posting, demo: false }; }));
        setRuns(discovery.runs || []);
        setSources(discovery.sources || getSourceDefinitions());
        setLastSearchAt(discovery.lastSearchAt || null);
      } else {
        setMode("demo"); setJobs(DEMO_JOBS); setCV(null); setRuns([]); setDrafts([]); setSaved({});
        setLastSearchAt(null); setEvaluationQueue(null); setQueueError("");
        setPreferences(DEFAULT_PREFERENCES);
        try {
          const stored = JSON.parse(localStorage.getItem("nouhaila-demo-workspace") || "{}");
          if (stored.saved && typeof stored.saved === "object") setSaved(stored.saved);
          if (stored.preferences?.locations?.length) setPreferences(stored.preferences);
        } catch { /* A damaged sample workspace must not block opening the app. */ }
      }
    } catch (cause) {
      if (generation !== loadGeneration.current) return;
      setJobs([]); setSaved({}); setCV(null); setDrafts([]); setRuns([]); setLastSearchAt(null); setEvaluationQueue(null);
      // Connection failures must never fall back to sample jobs in a live workspace.
      setMode(current => current === "public" ? "public" : "unavailable");
      setError(cause instanceof Error ? cause.message : "The workspace connection could not be checked. No sample data has been substituted.");
    } finally {
      if (generation === loadGeneration.current) setLoading(false);
    }
  }, []);

  const refreshQueue = useCallback(async () => {
    try { setEvaluationQueue(await api("/api/evaluate/pending")); setQueueError(""); }
    catch (cause) { setQueueError(cause instanceof Error ? cause.message : "Evaluation status is unavailable."); }
  }, []);
  useEffect(() => {
    if (!authenticated) return;
    let active = true;
    const refresh = async () => {
      const [queue, listings] = await Promise.allSettled([api("/api/evaluate/pending"), api("/api/jobs")]);
      if (!active) return;
      if (queue.status === "fulfilled") { setEvaluationQueue(queue.value); setQueueError(""); }
      else setQueueError(queue.reason instanceof Error ? queue.reason.message : "Evaluation status is unavailable.");
      if (listings.status === "fulfilled") {
        const updated: Job[] = listings.value.jobs || [];
        setJobs(updated);
        setDetail(current => current ? updated.find(job => job.id === current.id) || current : null);
      }
    };
    const timer = setInterval(() => void refresh(), 30_000);
    return () => { active = false; clearInterval(timer); };
  }, [authenticated, cv?.id, refreshQueue]);
  const signIn = useCallback(() => {
    setDetail(null); setComposing(null); setImporting(false);
    notify("Sign in as the owner to use your private CV, scores and application tools.");
    navigate("settings");
  }, [navigate, notify]);
  const resumeEvaluations = async () => {
    if (!authenticated) { openGuestWorkspace(); return; }
    setResumingQueue(true);
    try { const result = await api("/api/evaluate/pending", { method: "POST", body: "{}" }); notify(result.message || `${result.resumed} evaluations resumed.`); await refreshQueue(); }
    catch (cause) { notify(cause instanceof Error ? cause.message : "The queue could not be resumed."); }
    finally { setResumingQueue(false); }
  };

  useEffect(() => {
    void load();
    const initial = window.location.hash.slice(1) || new URLSearchParams(window.location.search).get("section");
    if ([...views.map((v) => v.id), "settings"].includes(initial as View))
      setView(initial as View);
    setToday(
      new Intl.DateTimeFormat("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "long",
        timeZone: "Europe/Paris",
      }).format(new Date()),
    );
    const key = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape") {
        setDetail(null);
        setImporting(false);
        setMobileNav(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [load]);
  useEffect(() => {
    if (!loading && demo)
      localStorage.setItem(
        "nouhaila-demo-workspace",
        JSON.stringify({ saved, preferences }),
      );
  }, [saved, preferences, demo, loading]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6500);
    return () => clearTimeout(timer);
  }, [notice]);

  const updateSaved = async (job: Job, status: ApplicationStatus | null) => {
    if (privateLocked) { openGuestWorkspace(); return; }
    const previous = saved;
    setSaved((current) => {
      const next = { ...current };
      if (status) next[job.id] = status;
      else delete next[job.id];
      return next;
    });
    try {
      if (!demo)
        await api("/api/saved", {
          method: "PUT",
          body: JSON.stringify({ jobId: job.id, status }),
        });
      notify(
        status
          ? `${statusLabels[status]}${demo ? " in your sample workspace" : ""}.`
          : "Job removed from saved jobs.",
      );
    } catch (e) {
      setSaved(previous);
      notify((e as Error).message);
    }
  };
  const runSearch = async () => {
    if (publicPreview) { await load(); return; }
    if (privateLocked) { openGuestWorkspace(); return; }
    if (demo) {
      notify(
        "Connect your account and an authorized job source in Settings to run a real search.",
      );
      navigate("settings");
      return;
    }
    setRunning(true);
    try {
      const result = await api("/api/search/run", {
        method: "POST",
        body: "{}",
      });
      notify(
        result.message ||
          "Search completed. Check Search activity for source details.",
      );
      await load();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setRunning(false);
    }
  };
  const evaluate = async (job: Job) => {
    if (privateLocked) { openGuestWorkspace(); return; }
    if (demo) {
      notify(
        "Sample scores are illustrative. Upload and verify your CV in the connected workspace for a real evaluation.",
      );
      return;
    }
    notify("Evaluating the posting against your verified CV…");
    try {
      const { evaluation } = await api("/api/evaluate", {
        method: "POST",
        body: JSON.stringify({ jobId: job.id }),
      });
      const updated = { ...job, evaluation };
      setJobs((current) => current.map((x) => (x.id === job.id ? updated : x)));
      setDetail(updated);
      notify("Evaluation ready. Review the supporting evidence and unknowns.");
    } catch (e) {
      notify((e as Error).message);
    }
  };

  const visibleJobs = jobs
    .filter((job) => {
      if (view === "saved" && !saved[job.id]) return false;
      if (
        view === "applications" &&
        (!saved[job.id] || saved[job.id] === "saved") &&
        !drafts.some((d) => d.jobId === job.id)
      )
        return false;
      const text =
        `${job.title} ${job.company} ${job.role} ${job.sector}`.toLowerCase();
      return (
        text.includes(query.toLowerCase()) &&
        (location === "All locations" || job.location === location) &&
        (role === "All roles" || job.role === role) &&
        (source === "All sources" || job.source === source) &&
        (minScore === 0 ||
          (job.evaluation?.score != null && job.evaluation.score >= minScore))
      );
    })
    .sort((a, b) =>
      sort === "match"
        ? (b.evaluation?.score || 0) - (a.evaluation?.score || 0)
        : Date.parse(b.discoveredAt) - Date.parse(a.discoveredAt),
    );
  const highMatch = jobs.filter(
    (job) => (job.evaluation?.score || 0) >= 8,
  ).length;
  const savedCount = Object.keys(saved).length;
  const applicationCount = Object.values(saved).filter((s) =>
    ["applied", "interviewing", "offer"].includes(s),
  ).length;
  const currentLabel = views.find((x) => x.id === view)?.label || "Settings";

  return (
    <div className="app-shell">
      {mobileNav && (
        <div className="nav-scrim" onClick={() => setMobileNav(false)} />
      )}
      <aside
        className={`sidebar ${mobileNav ? "is-open" : ""}`}
        aria-label="Main navigation"
      >
        <a
          className="brand"
          href="#overview"
          onClick={() => navigate("overview")}
          aria-label="Job Hunter home"
        >
          <span className="brand-icon">
            n<span>↗</span>
          </span>
          <span>
            job hunter<span className="brand-sub">NOUHAILA EL MOUHADEB</span>
          </span>
        </a>
        <div className="workspace-label">
          PERSONAL WORKSPACE <span>01</span>
        </div>
        <nav>
          {views.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${view === item.id ? "selected" : ""}`}
              onClick={() => navigate(item.id)}
              aria-current={view === item.id ? "page" : undefined}
            >
              <item.icon size={18} strokeWidth={1.6} />
              <span>{item.label}</span>
              {item.id === "saved" && savedCount > 0 && (
                <span className="nav-count">{savedCount}</span>
              )}
              {view === item.id && <span className="nav-active" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="personal-note">
            <Sparkles size={18} />
            <p>
              A little more focus.
              <br />
              <strong>A lot more possibility.</strong>
            </p>
            <span>Your next chapter is taking shape.</span>
          </div>
          <button
            className={`nav-item ${view === "settings" ? "selected" : ""}`}
            onClick={() => navigate("settings")}
          >
            <Settings2 size={18} strokeWidth={1.6} />
            Settings & connections
          </button>
          <button className="owner-card" onClick={() => navigate("profile")}>
            <span className="avatar">{owner || demo ? "NE" : <UserRound size={20} />}</span>
            <span>
              <strong>{guest ? "Your private workspace" : owner || demo ? "Nouhaila El Mouhadeb" : "Your next opportunity"}</strong>
              <small>{guest ? "Guest access · this browser" : owner || demo ? "My personal agent" : "Start with your own CV"}</small>
            </span>
            <ChevronDown size={15} />
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="mobile-menu icon-button"
              aria-label="Open navigation"
              onClick={() => setMobileNav(true)}
            >
              <Menu size={21} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>{currentLabel}</strong>
          </div>
          <div className="topbar-actions">
            <span className="today">{today}</span>
            {publicPreview && <button className="button primary" onClick={() => openGuestWorkspace()}><Upload size={15} />Use my CV</button>}
            <span className="topbar-divider" />
            <div className="notification-wrapper">
              <button
                className="icon-button notification-button"
                aria-label="Notifications"
                aria-expanded={notifications}
                onClick={() => setNotifications(!notifications)}
              >
                <Bell size={18} />
              </button>
              {notifications && (
                <div className="notification-popover">
                  <strong>You’re up to date</strong>
                  <p>
                    {demo
                      ? "Connect your workspace to receive real search updates. Sample jobs never trigger notifications."
                      : "Search results and any source errors appear in Search activity."}
                  </p>
                  <button
                    className="text-button"
                    onClick={() => {
                      navigate("activity");
                      setNotifications(false);
                    }}
                  >
                    View activity <ArrowRight size={14} />
                  </button>
                </div>
              )}
            </div>
            <button
              className="avatar small"
              aria-label="Open my profile"
              onClick={() => navigate("profile")}
            >
              {owner || demo ? "NE" : <UserRound size={17} />}
            </button>
          </div>
        </header>
        <main id="main-content">
          <div className="mode-banner">
            <span className="mode-dot" />
            {demo ? (
              <>
                <strong>Demo workspace</strong>
                <span>
                  Fictional jobs & illustrative scores. No searches or emails
                  are running.
                </span>
                <button onClick={() => navigate("settings")}>
                  Connect workspace <ArrowUpRight size={13} />
                </button>
              </>
            ) : authenticated ? (
              <>
                <strong>{guest ? "Your private guest workspace" : "Private workspace"}</strong>
                <span>{guest ? "Your CV, scores and saved jobs stay separate. Kept for 7 days of inactivity." : "Your CV and applications are visible only to you."}</span>
                <ShieldCheck size={15} />
              </>
            ) : publicPreview ? (
              <>
                <strong>Live job feed</strong>
                <span>Real public postings. CV, compatibility scores and applications stay private.</span>
                <button onClick={signIn}>Owner sign-in <LockKeyhole size={13} /></button>
              </>
            ) : (
              <><strong>{loading ? "Opening workspace…" : "Workspace unavailable"}</strong><span>Checking the private connection and public job feed.</span></>
            )}
          </div>
          {error && (
            <div className="error-banner" role="alert">
              {error}
              <button onClick={() => void load()}>Retry</button>
            </div>
          )}
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                <span />
                YOUR NEXT CHAPTER, INTENTIONALLY.
              </div>
              <h1>
                {view === "overview" ? (
                  <>
                    A new opportunity.
                    <br className="mobile-break" />{" "}
                    <em>Your kind of future.</em>
                  </>
                ) : view === "discover" ? (
                  <>
                    Find your <em>next chapter.</em>
                  </>
                ) : view === "saved" ? (
                  <>
                    Good finds, <em>kept close.</em>
                  </>
                ) : view === "applications" ? (
                  <>
                    Make your <em>next move.</em>
                  </>
                ) : view === "profile" ? (
                  <>
                    The story <em>only you can tell.</em>
                  </>
                ) : view === "activity" ? (
                  <>
                    Every search, <em>in the open.</em>
                  </>
                ) : (
                  <>
                    A workspace <em>that fits you.</em>
                  </>
                )}
              </h1>
              <p>
                {view === "overview"
                  ? publicPreview ? "Explore current Dubai–Paris opportunities. Add your own CV for a personal match." : guest ? "Welcome to your own workspace. Start with your CV, then make the search yours." : owner || demo ? "Welcome back, Nouhaila. Let’s get you closer to the right internship." : "A focused job search, with a private space for your CV and applications."
                  : view === "discover"
                    ? "Focused on the roles, places and skills that move you forward."
                    : view === "saved"
                      ? "Your shortlist of opportunities worth a closer look."
                      : view === "applications"
                        ? "Prepare thoughtfully. Review everything. Apply on your terms."
                        : view === "profile"
                          ? "Your verified experience is the foundation of every recommendation."
                          : view === "activity"
                            ? "Source health, collection history and transparent scheduling."
                            : "Your preferences, connections and privacy controls."}
              </p>
            </div>
            {["overview", "discover"].includes(view) && (
              <button
                className="button primary search-run-button"
                onClick={() => void runSearch()}
                disabled={running || loading}
              >
                {running ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <Sparkles size={16} />
                )}{" "}
                {running ? "Searching…" : publicPreview ? "Refresh job feed" : "Run a search"}
                <ArrowUpRight size={16} />
              </button>
            )}
          </div>

          {authenticated && ["overview", "discover", "profile", "settings"].includes(view) && (
            <EvaluationQueuePanel counts={evaluationQueue?.counts || {}} error={queueError} blockedReason={evaluationQueue?.items.find(item => item.status === "blocked")?.last_error || null} resuming={resumingQueue} onResume={() => void resumeEvaluations()} />
          )}

          {loading && (view === "profile" || view === "settings") ? (
            <section className="empty-state" role="status" aria-label={view === "profile" ? "Loading private profile" : "Loading private preferences"}>
              <LoaderCircle size={24} className="spin" />
              <h2>Loading your private workspace…</h2>
              <p>Your CV and preferences will be ready in a moment.</p>
            </section>
          ) : privateLocked && (view === "profile" || view === "saved" || view === "applications") ? (
            <PublicWorkspaceGate section={view} onStartGuest={() => openGuestWorkspace()} onSignIn={signIn} onDiscover={() => navigate("discover")} />
          ) : view === "profile" ? (
            <ProfilePanel
              cv={cv}
              demo={demo}
              guest={guest}
              onConfigureAI={() => navigate("settings")}
              onChange={(next) => { setCV(next); setJobs(current => current.map(job => ({ ...job, evaluation: undefined }))); if (authenticated) void refreshQueue(); }}
              onNotice={notify}
            />
          ) : view === "settings" ? (
            <PreferencesPanel
              preferences={preferences}
              onChange={(next) => { setPreferences(next); if (authenticated) { setJobs(current => current.map(job => ({ ...job, evaluation: undefined }))); void refreshQueue(); } }}
              demo={demo}
              readOnly={privateLocked}
              workspaceKind={guest ? "guest" : owner ? "owner" : undefined}
              onStartGuest={() => openGuestWorkspace()}
              onNotice={notify}
            />
          ) : view === "activity" ? (
            <Activity
              runs={runs}
              demo={demo}
              onSetup={() => navigate("settings")}
            />
          ) : (
            <>
              {view === "applications" && drafts.length > 0 && (
                <div className="drafts-list side-panel">
                  <h2>Prepared materials</h2>
                  <p className="muted">
                    Resume your exact saved draft. No new letter is generated.
                  </p>
                  {drafts.map((draft) => {
                    const job = jobs.find((j) => j.id === draft.jobId);
                    return (
                      <div className="draft-row" key={draft.id}>
                        <FileText size={17} />
                        <div>
                          <strong>{job?.title || draft.subject}</strong>
                          <small>
                            {draft.language.toUpperCase()} · {draft.status} ·{" "}
                            {prettyDate(draft.createdAt)}
                          </small>
                        </div>
                        <button
                          className="text-button"
                          disabled={!job}
                          onClick={() => {
                            if (job) {
                              setDrafts((ds) => [
                                draft,
                                ...ds.filter((d) => d.id !== draft.id),
                              ]);
                              setComposing(job);
                            }
                          }}
                        >
                          Resume draft
                          <ArrowRight size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              {view === "overview" && (
                <div className="stats-grid">
                  <Stat
                    label={demo ? "SAMPLE OPPORTUNITIES" : "OPPORTUNITIES"}
                    value={jobs.length}
                    icon={BriefcaseBusiness}
                    note={
                      demo
                        ? "Explore your future workspace"
                        : "Across connected sources"
                    }
                  />
                  <Stat
                    label={publicPreview ? "PRIVATE CV MATCHES" : demo ? "SAMPLE STRONG MATCHES" : "STRONG MATCHES"}
                    value={publicPreview ? "—" : highMatch}
                    icon={Target}
                    note={publicPreview ? "Start your private workspace" : "Compatibility score of 8+"}
                    accent={!publicPreview}
                  />
                  <Stat
                    label="SAVED FOR LATER"
                    value={publicPreview ? "—" : savedCount}
                    icon={Bookmark}
                    note={publicPreview ? "Use your own private workspace" : "Your considered shortlist"}
                  />
                  <Stat
                    label="APPLICATIONS TRACKED"
                    value={publicPreview ? "—" : demo ? 0 : applicationCount}
                    icon={Send}
                    note={
                      publicPreview ? "Use your own private workspace" : demo
                        ? "No emails sent in demo mode"
                        : "Includes manually tracked applications"
                    }
                  />
                </div>
              )}
              <div
                className={`content-columns ${view === "overview" ? "" : "wide"}`}
              >
                <section className="job-section" aria-label="Job opportunities">
                  <div className="section-title">
                    <div>
                      <h2>
                        {view === "saved"
                          ? "Your saved opportunities"
                          : view === "applications"
                            ? "Your application pipeline"
                            : "Curated for your ambitions"}
                        <span className="count-pill">{visibleJobs.length}</span>
                      </h2>
                      <p>
                        {view === "overview" || view === "discover"
                          ? "A little less searching. A little more finding the right fit."
                          : "Every opportunity has its own next step."}
                      </p>
                    </div>
                    <button
                      className="text-button import-button"
                      onClick={() => privateLocked ? openGuestWorkspace() : setImporting(true)}
                    >
                      <Plus size={15} />
                      Import a job
                    </button>
                  </div>
                  <div className="search-filter-row">
                    <div className="search-input">
                      <Search size={17} />
                      <input
                        ref={searchRef}
                        aria-label="Search jobs or companies"
                        placeholder="Search roles, companies, keywords…"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                      <kbd>⌘ K</kbd>
                    </div>
                    <button
                      className={`button secondary filter-button ${filters ? "active" : ""}`}
                      onClick={() => setFilters(!filters)}
                      aria-expanded={filters}
                    >
                      <SlidersHorizontal size={16} />
                      Filters
                      {(role !== "All roles" ||
                        source !== "All sources" ||
                        minScore > 0) && <span className="filter-indicator" />}
                    </button>
                  </div>
                  {filters && (
                    <div className="expanded-filters">
                      <label>
                        Role
                        <select
                          value={role}
                          onChange={(e) => setRole(e.target.value)}
                        >
                          <option>All roles</option>
                          {[
                            ...new Set([
                              ...preferences.roles,
                              ...jobs.map((j) => j.role),
                            ]),
                          ].map((r) => (
                            <option key={r}>{r}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Source
                        <select
                          value={source}
                          onChange={(e) => setSource(e.target.value)}
                        >
                          <option>All sources</option>
                          {sources.map((item) => (
                            <option key={item.id}>{item.name}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        {publicPreview ? "Compatibility scores are private" : `Minimum score: ${minScore || "Any"}`}
                        <input
                          type="range"
                          min="0"
                          max="10"
                          step="1"
                          value={minScore}
                          disabled={privateLocked}
                          onChange={(e) => setMinScore(Number(e.target.value))}
                        />
                      </label>
                      <button
                        className="text-button"
                        onClick={() => {
                          setRole("All roles");
                          setSource("All sources");
                          setMinScore(0);
                          setLocation("All locations");
                          setQuery("");
                        }}
                      >
                        Reset
                      </button>
                    </div>
                  )}
                  <div className="list-controls">
                    <div
                      className="location-tabs"
                      aria-label="Filter by location"
                    >
                      {[
                        "All locations",
                        ...new Set([
                          ...preferences.locations,
                          ...jobs.map((j) => j.location),
                        ]),
                      ].map((l) => (
                        <button
                          key={l}
                          className={location === l ? "active" : ""}
                          onClick={() => setLocation(l)}
                        >
                          {l !== "All locations" && <MapPin size={12} />}
                          {l}
                        </button>
                      ))}
                    </div>
                    <label className="sort-control">
                      <span>Sort:</span>
                      <select
                        aria-label="Sort jobs"
                        value={sort}
                        onChange={(e) => setSort(e.target.value)}
                      >
                        <option value="match" disabled={privateLocked}>Best match</option>
                        <option value="newest">Newest first</option>
                      </select>
                      <ArrowDown size={12} />
                    </label>
                  </div>
                  {loading ? (
                    <div className="job-grid">
                      {[1, 2, 3, 4].map((i) => (
                        <div className="skeleton-card" key={i}>
                          <div />
                          <div />
                          <div />
                        </div>
                      ))}
                    </div>
                  ) : visibleJobs.length === 0 ? (
                    <div className="empty-state">
                      <span className="empty-icon">
                        {view === "saved" ? (
                          <Bookmark size={25} />
                        ) : view === "applications" ? (
                          <BriefcaseBusiness size={25} />
                        ) : (
                          <Search size={25} />
                        )}
                      </span>
                      <h3>
                        {view === "saved"
                          ? "A good find deserves a bookmark."
                          : view === "applications"
                            ? "Your next move starts here."
                            : jobs.length
                              ? "No opportunities with these filters."
                              : "Your search starts here."}
                      </h3>
                      <p>
                        {view === "saved"
                          ? "Save an opportunity to build your personal shortlist."
                          : view === "applications"
                            ? "Open a job, then prepare your materials or update its status."
                            : jobs.length
                              ? "Try a broader role, location or compatibility score."
                              : publicPreview ? "No collected postings are available yet. Search activity shows the latest source checks." : "Connect an authorized source or import a posting you’re allowed to use."}
                      </p>
                      <button
                        className="button secondary"
                        onClick={() => {
                          if (view === "saved" || view === "applications")
                            navigate("discover");
                          else {
                            setQuery("");
                            setLocation("All locations");
                            setRole("All roles");
                            setSource("All sources");
                            setMinScore(0);
                          }
                        }}
                      >
                        {view === "saved" || view === "applications"
                          ? "Discover opportunities"
                          : "Reset filters"}
                        <ArrowRight size={15} />
                      </button>
                    </div>
                  ) : (
                    <div className="job-grid">
                      {visibleJobs.map((job) => (
                        <JobCard
                          key={job.id}
                          job={job}
                          saved={saved[job.id]}
                          onSave={() =>
                            void updateSaved(
                              job,
                              saved[job.id] ? null : "saved",
                            )
                          }
                          onOpen={() => setDetail(job)}
                          onStatus={(status) => void updateSaved(job, status)}
                          pipeline={view === "applications"}
                          privateLocked={privateLocked}
                        />
                      ))}
                    </div>
                  )}
                  {visibleJobs.length > 0 && (
                    <div className="list-footer">
                      <ShieldCheck size={14} />
                      <span>
                        {demo
                          ? "Every listing above is fictional. Real opportunities appear after you connect a source."
                          : publicPreview ? "Public posting details only. Start your own workspace for CV evaluations. Always review the original posting." : "Scores support your judgment. Always review the original posting."}
                      </span>
                    </div>
                  )}
                </section>
                {view === "overview" && (
                  <aside
                    className="insights-column"
                    aria-label="Search overview"
                  >
                    <div className="destination-card">
                      <div className="destination-top">
                        <span className="tiny-label">
                          FIRST STOP. BIG POSSIBILITIES.
                        </span>
                        <ArrowUpRight size={18} />
                      </div>
                      <h3>
                        Dubai, <em>on the horizon.</em>
                      </h3>
                      <p>
                        New perspectives. A six-month
                        <br />
                        chapter in the making.
                      </p>
                      <DubaiArt />
                      <div className="destination-caption">
                        <span>
                          <MapPin size={12} />
                          Dubai, UAE
                        </span>
                        <span>{new Date(`${preferences.startDate}T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "Europe/Paris" }).toUpperCase()}</span>
                      </div>
                    </div>
                    <div className="side-panel search-focus">
                      <div className="side-heading">
                        <Target size={16} />
                        <h3>Your search, in focus</h3>
                        <button
                          className="icon-button"
                          aria-label="Edit search preferences"
                          onClick={() => navigate("settings")}
                        >
                          <Settings2 size={14} />
                        </button>
                      </div>
                      <dl>
                        <div>
                          <dt>Where</dt>
                          <dd>{preferences.locations.join(" → ")}</dd>
                        </div>
                        <div>
                          <dt>When</dt>
                          <dd>
                            {shortDate(preferences.startDate)}{" "}
                            <span>· {preferences.durationMonths} months</span>
                          </dd>
                        </div>
                        <div>
                          <dt>What</dt>
                          <dd>
                            Analytical & technical
                            <br />
                            marketing experience
                          </dd>
                        </div>
                      </dl>
                      <div className="focus-tags">
                        {preferences.sectors.slice(0, 4).map((s) => (
                          <span key={s}>{s}</span>
                        ))}
                      </div>
                    </div>
                    <div className="side-panel cv-nudge">
                      <div className="cv-icon">
                        <FileText size={20} />
                        <span>
                          {cv?.verified ? (
                            <Check size={10} />
                          ) : (
                            <Plus size={10} />
                          )}
                        </span>
                      </div>
                      <h3>
                        {privateLocked ? "A private foundation." : cv?.verified
                          ? "Your experience, verified."
                          : "Better matches start with you."}
                      </h3>
                      <p>
                        {privateLocked ? "Add your own CV in a separate guest workspace to get personal evaluations of these opportunities." : cv?.verified
                          ? `${cv.fileName} is ready for evidence-based evaluations.`
                          : "Add your CV to turn possibilities into personal recommendations."}
                      </p>
                      <button
                        className="text-button"
                        onClick={() => privateLocked ? openGuestWorkspace() : navigate("profile")}
                      >
                        {privateLocked ? "Use my CV" : cv ? "Review my profile" : "Add my CV"}
                        <ArrowRight size={14} />
                      </button>
                    </div>
                    <div className="schedule-mini">
                      <Clock3 size={15} />
                      <div>
                        <strong>Four times a day. Paris time.</strong>
                        <span>08:00 · 12:00 · 16:00 · 20:00</span>
                        {!demo && <span>Last search: {lastSearchAt ? new Date(lastSearchAt).toLocaleString("en-GB", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }) : "No completed search yet"}</span>}
                        <button onClick={() => navigate("activity")}>
                          {demo ? "Setup required" : "View scheduling status"}
                          <ArrowUpRight size={11} />
                        </button>
                      </div>
                    </div>
                  </aside>
                )}
              </div>
            </>
          )}
          <footer className="workspace-footer">
            <span>Made for Nouhaila. Built for what’s next.</span>
            <span>
              <ShieldCheck size={12} />
              Your approval. Every application.
            </span>
          </footer>
        </main>
      </div>
      {guestSetup && <GuestWorkspaceStart onClose={() => setGuestSetup(false)} />}
      {notice && (
        <div className="toast" role="status">
          <span>
            <Sparkles size={17} />
          </span>
          <p>{notice}</p>
          <button
            className="icon-button"
            onClick={() => setNotice("")}
            aria-label="Dismiss notification"
          >
            <X size={15} />
          </button>
        </div>
      )}
      {detail && (
        <JobDetails
          job={detail}
          saved={saved[detail.id]}
          onClose={() => setDetail(null)}
          onSave={() =>
            void updateSaved(detail, saved[detail.id] ? null : "saved")
          }
          onPrepare={() => {
            if (privateLocked) { openGuestWorkspace(); return; }
            setComposing(detail);
            setDetail(null);
          }}
          onEvaluate={() => void evaluate(detail)}
          onStatus={(status) => void updateSaved(detail, status)}
          privateLocked={privateLocked}
        />
      )}
      {composing && !privateLocked && (
        <ApplicationComposer
          job={composing}
          initialDraft={drafts.find((d) => d.jobId === composing.id)}
          demo={demo}
          allowDirectGmail={owner}
          onClose={() => {
            setComposing(null);
            if (!demo) void load();
          }}
          onNotice={notify}
        />
      )}
      {importing && !privateLocked && (
        <ImportDialog
          demo={demo}
          onClose={() => setImporting(false)}
          onNotice={notify}
          onImported={() => void load()}
        />
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  icon: Icon,
  note,
  accent,
}: {
  label: string;
  value: number | string;
  icon: typeof Search;
  note: string;
  accent?: boolean;
}) {
  return (
    <div className={`stat-card ${accent ? "accent" : ""}`}>
      <div className="stat-top">
        <span>{label}</span>
        <Icon size={16} strokeWidth={1.5} />
      </div>
      <div className="stat-value">
        {typeof value === "number" ? String(value).padStart(2, "0") : value}
        {accent && (
          <span className="stat-tag">
            <Sparkles size={11} />
            8+ score
          </span>
        )}
      </div>
      <p>{note}</p>
    </div>
  );
}
function JobCard({
  job,
  saved,
  onSave,
  onOpen,
  onStatus,
  pipeline,
  privateLocked = false,
}: {
  job: Job;
  saved?: ApplicationStatus;
  onSave: () => void;
  onOpen: () => void;
  onStatus: (status: ApplicationStatus) => void;
  pipeline?: boolean;
  privateLocked?: boolean;
}) {
  const score = job.evaluation?.score;
  return (
    <article className="job-card">
      <div className="job-top">
        <div
          className={`company-logo ${job.color}`}
          style={
            /^#[0-9a-f]{6}$/i.test(job.color)
              ? { background: job.color, color: "#183126" }
              : undefined
          }
        >
          {job.companyInitials}
        </div>
        <div className="company-meta">
          <span>{job.company}</span>
          <small>{job.sector}</small>
        </div>
        <button
          className={`icon-button bookmark-button ${saved ? "is-saved" : ""}`}
          aria-label={`${saved ? "Unsave" : "Save"} ${job.title}`}
          aria-pressed={Boolean(saved)}
          onClick={onSave}
        >
          <Bookmark
            size={18}
            fill={saved ? "currentColor" : "none"}
            strokeWidth={1.5}
          />
        </button>
      </div>
      <button className="job-title-button" onClick={onOpen}>
        <h3>{job.title}</h3>
      </button>
      <div className="job-meta">
        <span>
          <MapPin size={13} />
          {job.location}
        </span>
        <span>
          <BriefcaseBusiness size={13} />
          {job.contract}
        </span>
      </div>
      <div className="job-tags">
        <span>
          <CalendarDays size={12} />
          {shortDate(job.startDate)}
        </span>
        <span>
          {job.durationMonths
            ? `${job.durationMonths} months`
            : "Duration unknown"}
        </span>
        {job.evaluation?.conflicts.length ? (
          <span className="conflict-tag">Conflict</span>
        ) : null}
      </div>
      <div className="job-score-row">
        <span
          className={`score-pill ${score != null && score < 5 ? "low" : ""}`}
        >
          <Sparkles size={12} />
          {score != null ? (
            <>
              <strong>{score.toFixed(1)}</strong>
              <small>/10</small>
            </>
          ) : (
            <strong>{privateLocked ? "Private" : "Unscored"}</strong>
          )}
        </span>
        <span className="score-caption">
          {privateLocked ? "Private workspace for CV matches" : job.demo
            ? "Sample match"
            : score != null
              ? `${job.evaluation?.confidence === "low" || job.evaluation?.unknowns.length ? "Provisional" : "Compatibility"} score`
              : "CV evaluation pending"}
        </span>
        <button
          className="job-detail-link"
          onClick={onOpen}
          aria-label={`View details for ${job.title}`}
        >
          <ArrowUpRight size={16} />
        </button>
      </div>
      {pipeline && (
        <label className="pipeline-status">
          Application status
          <select
            value={saved}
            onChange={(e) => onStatus(e.target.value as ApplicationStatus)}
          >
            {Object.entries(statusLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="job-source">
        <span>
          {job.source === "Adzuna" && !job.demo ? (
            <a
              className="adzuna-attribution"
              href="https://www.adzuna.fr"
              target="_blank"
              rel="noopener noreferrer"
            >
              Adzuna
            </a>
          ) : (
            <>
              <span className="source-dot" />
              {job.source}
            </>
          )}
        </span>
        <span>
          {job.demo
            ? "FICTIONAL SAMPLE"
            : job.status === "expired"
              ? "CLOSED"
              : job.status === "unknown"
                ? "STATUS UNVERIFIED"
                : "SOURCE VERIFIED"}
        </span>
      </div>
    </article>
  );
}
function DubaiArt() {
  return (
    <svg
      className="dubai-art"
      viewBox="0 0 300 150"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id="sky"
          x1="150"
          y1="0"
          x2="150"
          y2="150"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#86d7b0" stopOpacity=".15" />
          <stop offset="1" stopColor="#86d7b0" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle cx="166" cy="67" r="52" stroke="#87cba6" strokeOpacity=".18" />
      <circle cx="166" cy="67" r="40" fill="url(#sky)" />
      <path
        d="M0 134H300M24 134V101H48V134M31 101V93H42V101M56 134V83H79V134M64 83V72H72V83M90 134V94H113V134M97 94V86H106V94M131 134V64H142V46H146V31H150V11H152V31H156V46H160V64H171V134M136 64H166M142 79H160M142 92H160M142 106H160M142 120H160M182 134V99H197V88H210V134M221 134V80H238V134M228 80V69H233V80M248 134V108H273V134"
        stroke="#b1e6c7"
        strokeOpacity=".55"
        strokeWidth="1.3"
      />
      <path
        d="M0 140C63 129 98 143 150 142C206 141 231 130 300 139"
        stroke="#b1e6c7"
        strokeOpacity=".2"
      />
      <path
        d="M185 44L205 34M205 34L200 46M205 34L193 31"
        stroke="#b1e6c7"
        strokeOpacity=".7"
      />
    </svg>
  );
}

function JobDetails({
  job,
  saved,
  onClose,
  onSave,
  onPrepare,
  onEvaluate,
  onStatus,
  privateLocked = false,
}: {
  job: Job;
  saved?: ApplicationStatus;
  onClose: () => void;
  onSave: () => void;
  onPrepare: () => void;
  onEvaluate: () => void;
  onStatus: (status: ApplicationStatus) => void;
  privateLocked?: boolean;
}) {
  const evaluation = job.evaluation;
  const modalRef = useModalFocus();
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        ref={modalRef}
        className="detail-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-title"
      >
        <div className="modal-top">
          <span className="eyebrow">OPPORTUNITY DETAILS</span>
          <button
            autoFocus
            className="icon-button"
            aria-label="Close job details"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>
        {job.demo && (
          <div className="sample-notice">
            <Sparkles size={15} />
            Fictional company and posting. Score and skills are illustrative,
            not based on your CV.
          </div>
        )}
        <div className="detail-company">
          <span
            className={`company-logo ${job.color}`}
            style={
              /^#[0-9a-f]{6}$/i.test(job.color)
                ? { background: job.color, color: "#183126" }
                : undefined
            }
          >
            {job.companyInitials}
          </span>
          <span>
            {job.company}
            <small>
              {job.sector} · {job.source}
            </small>
          </span>
        </div>
        <h2 id="detail-title">{job.title}</h2>
        <div className="detail-facts">
          <span>
            <MapPin size={15} />
            {job.location}, {job.country}
          </span>
          <span>
            <BriefcaseBusiness size={15} />
            {job.contract}
          </span>
          <span>
            <CalendarDays size={15} />
            {shortDate(job.startDate)}
          </span>
          <span>
            <Clock3 size={15} />
            {job.durationMonths
              ? `${job.durationMonths} months`
              : "Duration unknown"}
          </span>
        </div>
        <div className="detail-actions">
          <button className="button primary" onClick={onPrepare}>
            <FileText size={15} />
            {privateLocked ? "Use my CV to prepare" : "Prepare application"}
          </button>
          <button className="button secondary" onClick={onSave}>
            <Bookmark size={15} fill={saved ? "currentColor" : "none"} />
            {saved ? "Saved" : "Save job"}
          </button>
          {!job.demo && (
            <button className="button secondary" onClick={onEvaluate}>
              <Sparkles size={15} />
              {privateLocked ? "Use my CV for evaluation" : evaluation ? "Re-evaluate" : "Evaluate with my CV"}
            </button>
          )}
        </div>
        {!job.demo && job.sourceUrl && (
          <a
            className="source-external"
            href={safeExternal(job.sourceUrl) || "#"}
            target="_blank"
            rel="noopener noreferrer"
          >
            Original posting <ExternalLink size={13} />
          </a>
        )}
        {!job.demo && job.sourceLinks && job.sourceLinks.length > 1 && (
          <div className="extra-source-links">
            {job.sourceLinks
              .filter((link) => safeExternal(link.url))
              .map((link) => (
                <a
                  key={link.source + link.url}
                  className="source-external"
                  href={safeExternal(link.url)!}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {link.source}
                  <ExternalLink size={12} />
                </a>
              ))}
          </div>
        )}
        {privateLocked && <div className="sample-notice"><LockKeyhole size={15} />Start your own private workspace to upload your CV, see personal compatibility scores and track applications.</div>}
        <div className="detail-section">
          <h3>About the opportunity</h3>
          <p className="posting-text">{job.description}</p>
          {Boolean(job.detailsEvidence?.length) && (
            <details className="rubric">
              <summary>
                Source evidence for dates and contract <ChevronDown size={15} />
              </summary>
              {job.detailsEvidence?.map((quote, i) => (
                <p key={i}>“{quote}”</p>
              ))}
              {job.startDatePrecision === "month" && (
                <p>
                  The posting specifies a month; the exact starting day is
                  unknown.
                </p>
              )}
            </details>
          )}
        </div>
        {evaluation && (
          <>
            <div className="evaluation-heading">
              <div>
                <span className="eyebrow">
                  {job.demo ? "ILLUSTRATIVE EVALUATION" : "YOUR COMPATIBILITY"}
                </span>
                <h3>Look beyond the score.</h3>
              </div>
              <span className="large-score">
                {evaluation.score?.toFixed(1) ?? "—"}
                <small>/10</small>
              </span>
            </div>
            <p className="evaluation-summary">{evaluation.summary}</p>
            <div className="evidence-grid">
              <Evidence
                title={
                  job.demo
                    ? "Sample matching requirements"
                    : "Evidenced matches"
                }
                items={evaluation.matchingSkills}
                icon="match"
              />
              <Evidence
                title="Not evidenced in the CV"
                items={evaluation.missingSkills}
                icon="missing"
              />
              <Evidence
                title="Information still unknown"
                items={evaluation.unknowns}
                icon="unknown"
              />
              <Evidence
                title="Confirmed conflicts"
                items={evaluation.conflicts}
                icon="conflict"
              />
            </div>
            <details className="rubric">
              <summary>
                Transparent scoring rubric <ChevronDown size={15} />
              </summary>
              {evaluation.breakdown.map((d) => (
                <div className="rubric-row" key={d.key}>
                  <div>
                    <strong>{d.label}</strong>
                    <span>{d.weight}% weight</span>
                  </div>
                  <p>{d.evidence}</p>
                  <span>
                    {d.earned == null
                      ? "Unknown"
                      : `${Math.round(d.earned * d.weight * 10) / 10}/${d.weight}`}
                  </span>
                </div>
              ))}
              <p>
                Unknown dimensions make the score provisional. Confirmed hard
                conflicts cap the score at 3/10. A skill absent from the CV is
                not proof that you lack it.
              </p>
            </details>
          </>
        )}
        {!privateLocked && <div className="detail-section">
          <h3>Keep your next step visible</h3>
          <label className="pipeline-status">
            Tracking status
            <select
              value={saved || ""}
              onChange={(e) => onStatus(e.target.value as ApplicationStatus)}
            >
              <option value="" disabled>
                Choose a status
              </option>
              {Object.entries(statusLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>}
        <small className="verification-note">
          {job.demo
            ? "Sample listing — never searched or verified."
            : `Discovered ${prettyDate(job.discoveredAt)} · Last verified: ${job.lastVerifiedAt ? prettyDate(job.lastVerifiedAt) : "Not verified"}`}
        </small>
      </section>
    </div>
  );
}
function Evidence({
  title,
  items,
  icon,
}: {
  title: string;
  items: string[];
  icon: string;
}) {
  return (
    <div className={`evidence-block ${icon}`}>
      <h4>
        {icon === "match" ? (
          <CheckCheck size={15} />
        ) : icon === "conflict" ? (
          <X size={15} />
        ) : (
          <CircleHelp size={15} />
        )}
        {title}
      </h4>
      {items.length ? (
        <ul>
          {items.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      ) : (
        <p>
          {icon === "conflict"
            ? "No confirmed conflicts identified."
            : "No evidence recorded yet."}
        </p>
      )}
    </div>
  );
}

function Activity({
  runs,
  demo,
  onSetup,
}: {
  runs: SearchRun[];
  demo: boolean;
  onSetup: () => void;
}) {
  const [sources, setSources] = useState<SourceDefinition[]>([]);
  const [schedule, setSchedule] = useState<{
    configured: boolean;
    nextScheduledAt: string;
    note: string;
  } | null>(null);
  const [sourceError, setSourceError] = useState("");
  useEffect(() => {
    let active = true;
    api("/api/search/sources")
      .then((data) => {
        if (active) {
          setSources(data.sources);
          setSchedule(data.schedule);
        }
      })
      .catch(() => {
        if (active)
          setSourceError(
            "Source status could not be loaded. Retry by reopening this page.",
          );
      });
    return () => {
      active = false;
    };
  }, []);
  const stateLabel = {
    ready: "API ready",
    not_configured: "Needs setup",
    manual_only: "Manual import",
    permission_required: "Restricted",
  };
  return (
    <div className="activity-layout">
      <div className="side-panel schedule-panel">
        <div className="section-title">
          <div>
            <h2>A rhythm that works for you.</h2>
            <p>
              Collection targets in Europe/Paris, with seasonal clock changes.
            </p>
          </div>
          <span className="status-chip">
            {schedule?.configured
              ? "Configured · verify runs"
              : "Not configured"}
          </span>
        </div>
        <div className="schedule-slots">
          {["08:00", "12:00", "16:00", "20:00"].map((time, i) => (
            <div key={time}>
              <span>0{i + 1}</span>
              <strong>{time}</strong>
              <small>PARIS TIME</small>
            </div>
          ))}
        </div>
        <p className="activity-caveat">
          Only authorized API sources are searched automatically. Native alerts
          require manual import; no mailbox is read. A configured server
          schedule runs while this dashboard is closed.
        </p>
        {schedule && (
          <p className="activity-caveat schedule-target">
            Next target:{" "}
            {new Date(schedule.nextScheduledAt).toLocaleString("en-GB", {
              timeZone: "Europe/Paris",
              dateStyle: "medium",
              timeStyle: "short",
            })}{" "}
            Paris time. {schedule.note}
          </p>
        )}
      </div>
      <div className="side-panel">
        <div className="section-title">
          <div>
            <h2>Five automatic sources. Clear expectations.</h2>
            <p>{sources.filter(source => source.automatic).length || 5} public employer feeds, plus optional imports. Coverage is limited to selected employers.</p>
          </div>
        </div>
        {sourceError && (
          <p className="inline-error" role="alert">
            {sourceError}
          </p>
        )}
        <div className="source-table">
          {sources.map((source, i) => (
            <div key={source.id}>
              <span className="source-number">0{i + 1}</span>
              <div>
                <strong>{source.name}</strong>
                <small>{source.description}</small>
                <a
                  className="source-terms"
                  href={source.termsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Access terms <ExternalLink size={10} />
                </a>
              </div>
              <span
                className={`source-state ${source.status === "permission_required" ? "restricted" : ""}`}
              >
                {stateLabel[source.status]}
              </span>
            </div>
          ))}
        </div>
        <button className="text-button" onClick={onSetup}>
          Manage connections
          <ArrowRight size={14} />
        </button>
      </div>
      <div className="side-panel">
        <div className="section-title">
          <div>
            <h2>Collection history</h2>
            <p>
              Actual attempts, results and failures. Sample jobs do not create
              search history.
            </p>
          </div>
        </div>
        {runs.length ? (
          <div className="history-table">
            {runs.map((run) => (
              <div key={run.id}>
                <Clock3 size={16} />
                <div>
                  <strong>{run.source}</strong>
                  <small>
                    {new Date(run.startedAt).toLocaleString("en-GB", {
                      timeZone: "Europe/Paris",
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}{" "}
                    Paris · {run.message}
                  </small>
                  <small>
                    {run.completedAt
                      ? `Completed ${new Date(run.completedAt).toLocaleTimeString("en-GB", { timeZone: "Europe/Paris" })} Paris time`
                      : "No completion recorded"}
                  </small>
                </div>
                <span>{run.added} added</span>
                <span className="status-chip">{run.status}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-state compact">
            <History size={28} />
            <h3>No searches have run yet.</h3>
            <p>
              Connect your account and an authorized source to start collecting
              real opportunities.
            </p>
            <button className="button secondary" onClick={onSetup}>
              Set up connections
              <ArrowRight size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ImportDialog({
  demo,
  onClose,
  onNotice,
  onImported,
}: {
  demo: boolean;
  onClose: () => void;
  onNotice: (text: string) => void;
  onImported: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const modalRef = useModalFocus();
  const [permission, setPermission] = useState(false);
  const [source, setSource] = useState("Welcome to the Jungle");
  const [error, setError] = useState("");
  return (
    <div className="modal-backdrop">
      <section
        ref={modalRef}
        className="detail-modal import-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
      >
        <div className="modal-top">
          <span className="eyebrow">BRING AN OPPORTUNITY IN</span>
          <button
            autoFocus
            className="icon-button"
            aria-label="Close import"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>
        <h2 id="import-title">Found something promising?</h2>
        <p className="muted">
          Import posting text you’re permitted to use. The application will not
          scrape the URL.
        </p>
        {demo && (
          <div className="sample-notice">
            Connect your private workspace in Settings before importing real
            posting data.
          </div>
        )}
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (demo) return;
            setBusy(true);
            setError("");
            const form = new FormData(event.currentTarget);
            try {
              await api("/api/search/import", {
                method: "POST",
                body: JSON.stringify({
                  source,
                  url: form.get("url"),
                  title: form.get("title"),
                  company: form.get("company"),
                  location: form.get("location"),
                  text: form.get("text"),
                  permissionConfirmed: permission,
                }),
              });
              onNotice(
                "Posting imported. Verify your CV to generate its evaluation.",
              );
              onImported();
              onClose();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Source
            <select value={source} onChange={(e) => setSource(e.target.value)}>
              {sourceNames.map((name) => (
                <option key={name} disabled={name === "APEC"}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Original posting URL
            <input required name="url" type="url" placeholder="https://…" />
          </label>
          <div className="form-two">
            <label>
              Job title
              <input name="title" required placeholder="CRM Intern" />
            </label>
            <label>
              Company
              <input name="company" required placeholder="Company name" />
            </label>
          </div>
          <label>
            Location
            <input name="location" required placeholder="Dubai or Paris" />
          </label>
          <label>
            Original posting text
            <textarea
              name="text"
              minLength={50}
              required
              rows={7}
              placeholder="Paste the available job description, including dates, contract and requirements…"
            />
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={permission}
              onChange={(e) => setPermission(e.target.checked)}
              required
            />
            I confirm I’m allowed to store and process this content for my
            personal search.
          </label>
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
          <button
            className="button primary"
            disabled={demo || busy || !permission}
            type="submit"
          >
            {busy ? (
              <LoaderCircle className="spin" size={16} />
            ) : (
              <Plus size={16} />
            )}
            Import opportunity
          </button>
        </form>
      </section>
    </div>
  );
}
