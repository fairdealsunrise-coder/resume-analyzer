"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import axios from "axios";

/* ─── Types ──────────────────────────────────────────────────────────────── */
interface Candidate {
  name: string;
  email?: string | null;
  phone?: string | null;
  github?: string | null;
  score: number;
  classification: "Excellent" | "Strong" | "Partial" | "Weak";
  summary: string;
  matched_keywords?: string[];
  jd_keywords?: string[];
  match_ratio?: number;
}
type Status = "checking" | "online" | "offline";
type SortKey = "score" | "name";
type FilterClass = "All" | Candidate["classification"];

/* ─── Constants ──────────────────────────────────────────────────────────── */
const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");
const MAX_JD = 5000;

/* ─── Helpers ────────────────────────────────────────────────────────────── */
const fmtBytes = (b: number) =>
  b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`;

const avg = (arr: number[]) => (arr.length ? Math.round(arr.reduce((s, v) => s + v, 0) / arr.length) : 0);

function relativeTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

const scoreColor = (s: number) =>
  s >= 80 ? "var(--color-success)" : s >= 60 ? "var(--color-info)" : s >= 40 ? "var(--color-warning)" : "var(--color-destructive)";

const scoreTextClass = (s: number) =>
  s >= 80 ? "text-success" : s >= 60 ? "text-info" : s >= 40 ? "text-warning" : "text-destructive";

const classConfig = (c: string) => {
  switch (c) {
    case "Excellent": return { badge: "bg-success/10 text-success border-success/25", dot: "bg-success" };
    case "Strong": return { badge: "bg-info/10 text-info border-info/25", dot: "bg-info" };
    case "Partial": return { badge: "bg-warning/10 text-warning border-warning/25", dot: "bg-warning" };
    default: return { badge: "bg-destructive/10 text-destructive border-destructive/25", dot: "bg-destructive" };
  }
};

/* ─── Score Ring ─────────────────────────────────────────────────────────── */
function ScoreRing({ score, size = 72 }: { score: number; size?: number }) {
  const sw = 5, r = (size - sw * 2) / 2;
  const circ = 2 * Math.PI * r;
  const dash = circ - (Math.min(100, Math.round(score)) / 100) * circ;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }} className="absolute inset-0">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={sw} stroke="currentColor" className="text-border" />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={sw}
          stroke={scoreColor(score)}
          strokeDasharray={`${circ} ${circ}`}
          strokeDashoffset={dash}
          strokeLinecap="round"
          style={{ transition: "stroke-dashoffset 1.2s cubic-bezier(0.16,1,0.3,1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className={`font-bold tabular-nums ${scoreTextClass(score)}`} style={{ fontSize: size * 0.24 }}>
          {Math.round(score)}
        </span>
      </div>
    </div>
  );
}

/* ─── Stat Card ──────────────────────────────────────────────────────────── */
function StatCard({ label, value, sub, color }: { label: string; value: string | number; sub?: string; color?: string }) {
  return (
    <div className="flex flex-col rounded-xl border border-border bg-card px-4 py-3 gap-0.5 min-w-0">
      <p className="text-xs text-muted-foreground truncate">{label}</p>
      <p className={`text-xl font-bold tabular-nums ${color ?? ""} animate-count-in`}>{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

/* ─── Candidate Card ─────────────────────────────────────────────────────── */
function CandidateCard({
  cand, rank, expanded, onToggle, onCopy, copiedField,
}: {
  cand: Candidate; rank: number; expanded: boolean;
  onToggle: () => void; onCopy: (val: string, key: string) => void; copiedField: string | null;
}) {
  const cfg = classConfig(cand.classification);
  const hasContact = cand.email || cand.phone || cand.github;
  const hasKeywords = (cand.matched_keywords?.length ?? 0) > 0 || (cand.jd_keywords?.length ?? 0) > 0;

  return (
    <article
      className="group rounded-xl border border-border bg-card overflow-hidden hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5 transition-all duration-300 animate-fade-up"
      style={{ animationDelay: `${(rank - 1) * 40}ms` }}
    >
      {/* Header row */}
      <div className="flex items-start gap-4 p-4 cursor-pointer" onClick={onToggle}>
        {/* Rank + Ring */}
        <div className="relative shrink-0">
          <ScoreRing score={cand.score} size={70} />
          <span className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px] font-bold text-muted-foreground border border-border">
            {rank}
          </span>
        </div>

        {/* Name + Classification */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-semibold truncate">{cand.name}</p>
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide shrink-0 ${cfg.badge}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
              {cand.classification}
            </span>
          </div>
          {cand.summary && (
            <p className={`mt-1 text-xs text-muted-foreground leading-relaxed line-clamp-${expanded ? "none" : "2"}`}>
              {cand.summary}
            </p>
          )}
        </div>

        {/* Expand chevron */}
        <button className="ml-auto shrink-0 mt-1 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
            style={{ transition: "transform 0.25s ease", transform: expanded ? "rotate(180deg)" : "rotate(0deg)" }}>
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
      </div>

      {/* Contact row */}
      {hasContact && (
        <div className="flex flex-wrap gap-1.5 px-4 pb-3">
          {cand.email && (
            <button
              onClick={() => onCopy(cand.email!, `email-${rank}`)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Copy email"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect width="20" height="16" x="2" y="4" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" /></svg>
              {copiedField === `email-${rank}` ? <span className="text-success">Copied!</span> : cand.email}
            </button>
          )}
          {cand.phone && (
            <button
              onClick={() => onCopy(cand.phone!, `phone-${rank}`)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title="Copy phone"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.11 12 19.79 19.79 0 0 1 1.04 3.38 2 2 0 0 1 3 1h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.09 8.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" /></svg>
              {copiedField === `phone-${rank}` ? <span className="text-success">Copied!</span> : cand.phone}
            </button>
          )}
          {cand.github && (
            <a href={cand.github} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.37 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.6.113.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0 1 12 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z" /></svg>
              {cand.github.replace("https://github.com/", "@")}
            </a>
          )}
        </div>
      )}

      {/* Expanded: keyword matches */}
      {expanded && hasKeywords && (
        <div className="border-t border-border px-4 py-3 space-y-3 animate-fade-down">
          {/* Match ratio bar */}
          {cand.match_ratio !== undefined && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Keyword match</span>
                <span className="tabular-nums font-medium">{Math.round(cand.match_ratio * 100)}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-700"
                  style={{ width: `${Math.round(cand.match_ratio * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Matched keywords */}
          {cand.matched_keywords && cand.matched_keywords.length > 0 && (
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground mb-1.5">Matched</p>
              <div className="flex flex-wrap gap-1">
                {cand.matched_keywords.slice(0, 12).map((kw, i) => (
                  <span key={i} className="inline-flex items-center gap-0.5 rounded-full bg-success/10 border border-success/20 text-success px-2 py-0.5 text-[11px]">
                    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg>
                    {kw}
                  </span>
                ))}
                {cand.matched_keywords.length > 12 && (
                  <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">+{cand.matched_keywords.length - 12}</span>
                )}
              </div>
            </div>
          )}

          {/* Missing JD keywords */}
          {cand.jd_keywords && cand.jd_keywords.length > 0 && (
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground mb-1.5">JD Keywords</p>
              <div className="flex flex-wrap gap-1">
                {cand.jd_keywords.slice(0, 8).map((kw, i) => {
                  const hit = cand.matched_keywords?.includes(kw);
                  return (
                    <span key={i} className={`rounded-full border px-2 py-0.5 text-[11px] ${hit ? "border-success/20 bg-success/8 text-success" : "border-border text-muted-foreground"}`}>
                      {kw}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

/* ─── Empty State ────────────────────────────────────────────────────────── */
function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center h-full min-h-[460px] gap-8 px-8 py-16 animate-fade-in">
      {/* Icon */}
      <div className="relative">
        <div className="absolute inset-0 rounded-full bg-primary/10 blur-2xl scale-150" />
        <div className="relative flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/20 to-primary/5 border border-primary/20">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-primary">
            <path d="M9 12h6M9 16h6M9 8h6M5 20a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h8l5 5v9a2 2 0 0 1-2 2H5z" />
          </svg>
        </div>
      </div>

      <div className="text-center max-w-sm">
        <h2 className="text-xl font-semibold mb-2">Analyze your candidates</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Paste a job description, upload PDF or DOCX resumes, and get AI-powered rankings with keyword breakdowns.
        </p>
      </div>

      {/* Steps */}
      <div className="grid grid-cols-3 gap-4 w-full max-w-sm">
        {[
          { n: "1", label: "Job Description", icon: "M9 12h6M9 16h6M9 8h6M5 20a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h8l5 5v9a2 2 0 0 1-2 2H5z" },
          { n: "2", label: "Upload Resumes", icon: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" },
          { n: "3", label: "Get Rankings", icon: "M3 3h18v18H3zM3 9h18M9 21V9" },
        ].map(({ n, label, icon }) => (
          <div key={n} className="flex flex-col items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted border border-border text-sm font-bold text-primary">{n}</div>
            <p className="text-xs text-muted-foreground text-center leading-snug">{label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── Processing State ───────────────────────────────────────────────────── */
function ProcessingState({ processed, total, progress }: { processed: number; total: number; progress: number }) {
  return (
    <div className="flex flex-col gap-4 p-6 animate-fade-up">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <svg className="animate-spin text-primary" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
          </svg>
          <span className="text-sm font-medium">Analyzing resumes…</span>
        </div>
        <span className="text-xs tabular-nums text-muted-foreground">{processed} / {total}</span>
      </div>
      <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-primary to-info transition-all duration-700 ease-out"
          style={{ width: `${progress > 0 ? progress : 4}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground">Results stream in as each resume finishes</p>
    </div>
  );
}

/* ─── Main Component ─────────────────────────────────────────────────────── */
export default function Home() {
  /* — Input state — */
  const [jd, setJd] = useState("");
  const [fileList, setFileList] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);

  /* — Job state — */
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [processed, setProcessed] = useState(0);
  const [total, setTotal] = useState(0);

  /* — Results state — */
  const [results, setResults] = useState<Candidate[]>([]);
  const [expandedCards, setExpandedCards] = useState<Set<number>>(new Set());
  const [filterClass, setFilterClass] = useState<FilterClass>("All");
  const [sortKey, setSortKey] = useState<SortKey>("score");
  const [sortDesc, setSortDesc] = useState(true);
  const [search, setSearch] = useState("");
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  /* — UI state — */
  const [serverStatus, setServerStatus] = useState<Status>("checking");
  const [darkMode, setDarkMode] = useState(false);
  const [leftOpen, setLeftOpen] = useState(true);

  /* — Refs — */
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /* ── Theme init ────────────────────────────────────────────────────────── */
  useEffect(() => {
    const saved = localStorage.getItem("theme");
    const dark = saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    setDarkMode(dark);
    document.documentElement.classList.toggle("dark", dark);
  }, []);

  const toggleDark = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("theme", next ? "dark" : "light");
  };

  /* ── Session restore ────────────────────────────────────────────────────── */
  useEffect(() => {
    try {
      const raw = localStorage.getItem("ra_results");
      const time = localStorage.getItem("ra_time");
      const jdRaw = localStorage.getItem("ra_jd");
      if (raw && time) {
        const parsed: Candidate[] = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setResults(parsed);
          setSavedAt(time);
          if (jdRaw) setJd(jdRaw);
        }
      }
    } catch { /* ignore */ }
  }, []);

  /* ── Persist results ─────────────────────────────────────────────────────── */
  useEffect(() => {
    if (results.length > 0) {
      const now = new Date().toISOString();
      localStorage.setItem("ra_results", JSON.stringify(results));
      localStorage.setItem("ra_time", now);
      localStorage.setItem("ra_jd", jd);
      setSavedAt(now);
    }
  }, [results, jd]);

  /* ── Cleanup ─────────────────────────────────────────────────────────────── */
  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  /* ── Server health ───────────────────────────────────────────────────────── */
  useEffect(() => {
    const check = async () => {
      try {
        const r = await axios.get(`${API_URL}/`, { timeout: 3000 });
        setServerStatus(r.status === 200 ? "online" : "offline");
      } catch { setServerStatus("offline"); }
    };
    check();
    const id = setInterval(check, 30_000);
    return () => clearInterval(id);
  }, []);

  /* ── File management ─────────────────────────────────────────────────────── */
  const addFiles = (incoming: FileList | File[]) => {
    const arr = Array.from(incoming);
    const valid = arr.filter(f => f.name.toLowerCase().endsWith(".pdf") || f.name.toLowerCase().endsWith(".docx"));
    setFileList(prev => {
      const names = new Set(prev.map(f => f.name));
      return [...prev, ...valid.filter(f => !names.has(f.name))];
    });
  };
  const removeFile = (idx: number) => setFileList(prev => prev.filter((_, i) => i !== idx));

  const onDrag = (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setDragActive(e.type !== "dragleave" && e.type !== "drop"); };
  const onDrop = (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setDragActive(false); if (e.dataTransfer.files) addFiles(e.dataTransfer.files); };

  /* ── Polling ─────────────────────────────────────────────────────────────── */
  const pollJobStatus = useCallback((jobId: number, totalFiles: number) => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const { data } = await axios.get(`${API_URL}/job-status/${jobId}`, { timeout: 5_000 });
        const pct = totalFiles > 0 ? Math.round((data.processed / totalFiles) * 100) : 0;
        setProgress(pct);
        setProcessed(data.processed ?? 0);
        if (Array.isArray(data.candidates) && data.candidates.length > 0) setResults(data.candidates);
        if (["completed", "failed", "completed_with_errors"].includes(data.status)) {
          clearInterval(pollRef.current!);
          setLoading(false);
          setProgress(100);
          if (data.status === "failed") setError("All resumes failed to process. Check the server logs.");
        }
      } catch {
        clearInterval(pollRef.current!);
        setLoading(false);
        setError("Lost connection to server. Your partial results (if any) are shown below.");
      }
    }, 2_000);
  }, []);

  /* ── Start job ───────────────────────────────────────────────────────────── */
  const startJob = async () => {
    if (!jd.trim() || fileList.length === 0) {
      setError("Add a job description and at least one resume to get started.");
      return;
    }
    setLoading(true);
    setError(null);
    setResults([]);
    setProgress(0);
    setProcessed(0);
    setTotal(0);
    setExpandedCards(new Set());
    setFilterClass("All");
    setSearch("");

    const fd = new FormData();
    fd.append("jd", jd);
    fileList.forEach(f => fd.append("files", f));

    try {
      const { data } = await axios.post(`${API_URL}/start-job`, fd, { timeout: 30_000 });
      const tf: number = data.total_files ?? 0;
      setTotal(tf);
      if (!leftOpen) setLeftOpen(false);
      pollJobStatus(data.job_id, tf);
    } catch (err) {
      setLoading(false);
      if (axios.isAxiosError(err)) {
        if (err.code === "ECONNREFUSED" || err.code === "ERR_NETWORK") setError("Cannot connect to the backend. Is the server running?");
        else if (err.response?.status === 400) setError(err.response.data?.detail ?? "Invalid request.");
        else if (err.code === "ECONNABORTED") setError("Request timed out. Try again.");
        else setError(err.response?.data?.detail ?? "Something went wrong.");
      } else { setError("An unexpected error occurred."); }
    }
  };

  /* ── Copy to clipboard ───────────────────────────────────────────────────── */
  const handleCopy = useCallback((val: string, key: string) => {
    navigator.clipboard.writeText(val).then(() => {
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 2000);
    });
  }, []);

  /* ── Toggle card ─────────────────────────────────────────────────────────── */
  const toggleCard = useCallback((idx: number) => {
    setExpandedCards(prev => {
      const next = new Set(prev);
      if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
  }, []);

  /* ── Clear session ───────────────────────────────────────────────────────── */
  const clearSession = () => {
    setResults([]);
    setSavedAt(null);
    localStorage.removeItem("ra_results");
    localStorage.removeItem("ra_time");
    localStorage.removeItem("ra_jd");
  };

  /* ── Export CSV ──────────────────────────────────────────────────────────── */
  const exportCSV = () => {
    const headers = ["Rank", "Name", "Score", "Classification", "Email", "Phone", "GitHub", "Match %", "Summary"];

    const rows = results.map((r, i) => [
      i + 1,
      r.name,
      Math.round(r.score),
      r.classification,
      r.email ?? "",
      r.phone ?? "",
      r.github ?? "",
      r.match_ratio !== undefined ? Math.round(r.match_ratio * 100) + "%" : "",
      `"${(r.summary ?? "").replace(/"/g, '""')}"`,
    ]);

    const csv = [headers, ...rows].map(row => row.join(",")).join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = `candidates-${new Date().toISOString().split("T")[0]}.csv`;

    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    URL.revokeObjectURL(url);
  };

  /* ── Derived / filtered results ─────────────────────────────────────────── */
  const filtered = results
    .filter(r => filterClass === "All" || r.classification === filterClass)
    .filter(r => !search || r.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => {
      const av = sortKey === "score" ? a.score : a.name.toLowerCase();
      const bv = sortKey === "score" ? b.score : b.name.toLowerCase();
      return sortDesc ? (av > bv ? -1 : av < bv ? 1 : 0) : (av < bv ? -1 : av > bv ? 1 : 0);
    });

  const scores = results.map(r => r.score);
  const topScore = scores.length ? Math.max(...scores) : 0;
  const excellentCount = results.filter(r => r.classification === "Excellent").length;

  /* ─── Render ─────────────────────────────────────────────────────────────── */
  return (
    <div className="flex flex-col min-h-screen bg-background">

      {/* ══ HEADER ══════════════════════════════════════════════════════════ */}
      <header className="sticky top-0 z-50 border-b border-border bg-background/90 backdrop-blur-md">
        <div className="flex h-14 items-center gap-4 px-5">
          {/* Logo */}
          <div className="flex items-center gap-2.5 mr-auto">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm shadow-primary/30">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
              </svg>
            </div>
            <div>
              <p className="text-sm font-semibold leading-tight">Resume Analyzer</p>
              <p className="text-[10px] text-muted-foreground">AI-powered candidate screening</p>
            </div>
          </div>

          {/* Server status */}
          <div className={`hidden sm:flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full border ${serverStatus === "online" ? "border-success/30 text-success bg-success/5"
            : serverStatus === "offline" ? "border-destructive/30 text-destructive bg-destructive/5"
              : "border-border text-muted-foreground"
            }`}>
            <span className={`h-1.5 w-1.5 rounded-full ${serverStatus === "online" ? "bg-success" : serverStatus === "offline" ? "bg-destructive" : "bg-muted-foreground animate-pulse-dot"
              }`} />
            {serverStatus === "online" ? "Server online" : serverStatus === "offline" ? "Server offline" : "Checking…"}
          </div>

          {/* New Analysis button (when results exist) */}
          {results.length > 0 && !loading && (
            <button
              onClick={clearSession}
              className="hidden sm:flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg>
              New Analysis
            </button>
          )}

          {/* Dark mode toggle */}
          <button
            onClick={toggleDark}
            aria-label="Toggle dark mode"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            {darkMode
              ? <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" /></svg>
              : <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>
            }
          </button>

          {/* Mobile sidebar toggle */}
          <button
            onClick={() => setLeftOpen(v => !v)}
            className="flex sm:hidden h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors"
            aria-label="Toggle sidebar"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /></svg>
          </button>
        </div>
      </header>

      {/* ══ BODY ════════════════════════════════════════════════════════════ */}
      <div className="flex flex-1 overflow-hidden">

        {/* ── LEFT PANEL ─────────────────────────────────────────────────── */}
        <aside className={`${leftOpen ? "flex" : "hidden"} sm:flex flex-col w-full sm:w-[360px] shrink-0 border-r border-border overflow-y-auto bg-background`}>
          <div className="flex flex-col gap-4 p-4 flex-1">

            {/* ── Job Description ── */}
            <section>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Job Description</label>
                <span className={`text-[10px] tabular-nums ${jd.length > MAX_JD * 0.9 ? "text-warning" : "text-muted-foreground"}`}>
                  {jd.length}/{MAX_JD}
                </span>
              </div>
              <textarea
                rows={7}
                placeholder="Paste the role requirements, required skills, and qualifications…"
                value={jd}
                onChange={e => setJd(e.target.value.slice(0, MAX_JD + 200))}
                className="w-full resize-none rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 text-sm placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary/50 transition-all"
              />
              {jd.length > MAX_JD && (
                <p className="text-[11px] text-warning mt-1">
                  First {MAX_JD} chars sent to AI — the rest may be truncated
                </p>
              )}
            </section>

            {/* ── File Upload ── */}
            <section>
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2 block">
                Resumes <span className="font-normal normal-case tracking-normal">({fileList.length}/20 selected)</span>
              </label>

              {/* Dropzone */}
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragEnter={onDrag} onDragOver={onDrag} onDragLeave={onDrag} onDrop={onDrop}
                className={`relative flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-all duration-200 ${dragActive ? "border-primary bg-primary/5 scale-[1.02]" : "border-border hover:border-primary/40 hover:bg-muted/30"
                  }`}
              >
                <input ref={fileInputRef} type="file" multiple accept=".pdf,.docx" className="hidden"
                  onChange={e => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
                <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-muted border border-border text-muted-foreground">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />
                  </svg>
                </div>
                <p className="text-sm font-medium">{dragActive ? "Drop to add" : "Drop files or browse"}</p>
                <p className="text-xs text-muted-foreground mt-0.5">PDF, DOCX · up to 20 files</p>
              </div>

              {/* File list */}
              {fileList.length > 0 && (
                <ul className="mt-2 space-y-1.5 animate-fade-in">
                  {fileList.map((f, i) => (
                    <li key={i} className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs group">
                      <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${f.name.endsWith(".pdf") ? "bg-destructive/10 text-destructive" : "bg-info/10 text-info"
                        }`}>
                        {f.name.endsWith(".pdf") ? "PDF" : "DOCX"}
                      </span>
                      <span className="flex-1 truncate text-foreground">{f.name.replace(/\.[^.]+$/, "")}</span>
                      <span className="text-muted-foreground shrink-0">{fmtBytes(f.size)}</span>
                      <button onClick={() => removeFile(i)}
                        className="shrink-0 ml-1 opacity-0 group-hover:opacity-100 transition-opacity rounded p-0.5 hover:bg-destructive/10 hover:text-destructive text-muted-foreground">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* ── Error ── */}
            {error && (
              <div className="flex gap-2.5 rounded-xl border border-destructive/25 bg-destructive/8 px-3.5 py-3 text-xs text-destructive animate-fade-in">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mt-0.5 shrink-0"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
                <span>{error}</span>
              </div>
            )}

            {/* ── Server offline warning ── */}
            {serverStatus === "offline" && !error && (
              <div className="flex gap-2.5 rounded-xl border border-warning/25 bg-warning/8 px-3.5 py-3 text-xs text-warning animate-fade-in">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mt-0.5 shrink-0"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
                <span>Backend offline — AI scoring unavailable. Start the server.</span>
              </div>
            )}

            {/* ── Analyze button ── */}
            <button
              onClick={startJob}
              disabled={loading || !jd.trim() || fileList.length === 0}
              className="btn-glow w-full flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition-all duration-200 hover:opacity-90 active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none shadow-lg shadow-primary/20"
            >
              {loading ? (
                <>
                  <svg className="animate-spin" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg>
                  Analyzing…
                </>
              ) : (
                <>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" /></svg>
                  Start AI Analysis
                </>
              )}
            </button>

            {/* ── Session notice ── */}
            {savedAt && results.length > 0 && !loading && (
              <div className="flex items-center justify-between text-xs text-muted-foreground border border-border rounded-lg px-3 py-2 bg-muted/20">
                <span>💾 Session from {relativeTime(savedAt)}</span>
                <button onClick={clearSession} className="text-destructive hover:underline ml-2">Clear</button>
              </div>
            )}

          </div>
        </aside>

        {/* ── RIGHT PANEL ─────────────────────────────────────────────────── */}
        <main className="flex-1 flex flex-col overflow-y-auto">

          {/* Processing progress bar (when loading) */}
          {loading && (
            <div className="border-b border-border bg-background/80">
              <ProcessingState processed={processed} total={total} progress={progress} />
            </div>
          )}

          {/* Empty state */}
          {!loading && results.length === 0 && <EmptyState />}

          {/* Results */}
          {results.length > 0 && (
            <div className="flex flex-col gap-0 flex-1">

              {/* ── Stats bar ── */}
              <div className="border-b border-border px-5 py-4 bg-background/60 backdrop-blur-sm">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <StatCard label="Candidates" value={results.length} sub={loading ? "and counting…" : "analyzed"} />
                  <StatCard label="Average Score" value={avg(scores)} sub="/100" color={scoreTextClass(avg(scores))} />
                  <StatCard label="Top Score" value={Math.round(topScore)} sub={results[0]?.name.split(" ")[0]} color={scoreTextClass(topScore)} />
                  <StatCard label="Excellent" value={excellentCount} sub={`${results.length > 0 ? Math.round(excellentCount / results.length * 100) : 0}% of total`} color="text-success" />
                </div>
              </div>

              {/* ── Toolbar ── */}
              <div className="sticky top-14 z-30 border-b border-border px-5 py-2.5 bg-background/95 backdrop-blur-md">
                <div className="flex items-center gap-2 flex-wrap">
                  {/* Search */}
                  <div className="relative flex-1 min-w-[140px]">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                      <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
                    </svg>
                    <input
                      type="text" placeholder="Search name…" value={search}
                      onChange={e => setSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-border bg-muted/30 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary/40 transition-all"
                    />
                  </div>

                  {/* Filter by classification */}
                  <div className="flex gap-1">
                    {(["All", "Excellent", "Strong", "Partial", "Weak"] as FilterClass[]).map(c => (
                      <button key={c} onClick={() => setFilterClass(c)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${filterClass === c
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "border border-border text-muted-foreground hover:text-foreground hover:bg-muted"
                          }`}>
                        {c}
                      </button>
                    ))}
                  </div>

                  {/* Sort */}
                  <div className="flex gap-1 ml-auto">
                    <button
                      onClick={() => { setSortKey("score"); setSortDesc(sortKey !== "score" ? true : !sortDesc); }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs border transition-all ${sortKey === "score" ? "border-primary/40 text-primary bg-primary/8" : "border-border text-muted-foreground hover:bg-muted"}`}
                    >
                      Score {sortKey === "score" && (sortDesc ? "↓" : "↑")}
                    </button>
                    <button
                      onClick={() => { setSortKey("name"); setSortDesc(sortKey !== "name" ? false : !sortDesc); }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs border transition-all ${sortKey === "name" ? "border-primary/40 text-primary bg-primary/8" : "border-border text-muted-foreground hover:bg-muted"}`}
                    >
                      Name {sortKey === "name" && (sortDesc ? "↓" : "↑")}
                    </button>

                    {/* Export CSV */}
                    <button
                      onClick={exportCSV}
                      title="Export results as CSV"
                      className="px-2.5 py-1.5 rounded-lg text-xs border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-all flex items-center gap-1"
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>
                      CSV
                    </button>
                  </div>
                </div>

                {/* Result count */}
                {(search || filterClass !== "All") && (
                  <p className="text-[11px] text-muted-foreground mt-2">
                    Showing {filtered.length} of {results.length} candidates
                    {filterClass !== "All" && ` · ${filterClass}`}
                    {search && ` · "${search}"`}
                  </p>
                )}
              </div>

              {/* ── Candidate list ── */}
              <div className="flex flex-col gap-3 p-5">
                {filtered.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-16 text-center animate-fade-in">
                    <p className="text-muted-foreground text-sm">No candidates match your filters.</p>
                    <button onClick={() => { setFilterClass("All"); setSearch(""); }} className="mt-2 text-xs text-primary hover:underline">Clear filters</button>
                  </div>
                )}
                {filtered.map((cand, i) => {
                  const origIdx = results.findIndex(r => r.name === cand.name && r.score === cand.score);
                  return (
                    <CandidateCard
                      key={`${cand.name}-${cand.score}-${i}`}
                      cand={cand}
                      rank={i + 1}
                      expanded={expandedCards.has(origIdx)}
                      onToggle={() => toggleCard(origIdx)}
                      onCopy={handleCopy}
                      copiedField={copiedField}
                    />
                  );
                })}
              </div>

              {/* ── Processing live indicator at bottom of results ── */}
              {loading && (
                <div className="flex items-center gap-2 px-5 pb-5 text-xs text-muted-foreground">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse-dot" />
                  Processing remaining files…
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
