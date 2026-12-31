"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiClientError, apiFetch, apiPost } from "@/lib/api-client";
import { Panel, EmptyState, ErrorState, SkeletonBlock, EvidenceChip } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";
import { useWorkspaceStore } from "@/store/workspace";

type ReportType =
  | "opponent-scouting"
  | "macro-analysis"
  | "draft-preparation"
  | "series-strategy"
  | "self-scout"
  | "player-profile"
  | "post-match-review";

const REPORT_TYPES: ReportType[] = [
  "opponent-scouting",
  "macro-analysis",
  "draft-preparation",
  "series-strategy",
  "self-scout",
  "player-profile",
  "post-match-review",
];

const TYPE_LABEL: Record<ReportType, string> = {
  "opponent-scouting": "Opponent scouting",
  "macro-analysis": "Macro analysis",
  "draft-preparation": "Draft preparation",
  "series-strategy": "Series strategy",
  "self-scout": "Self-scout",
  "player-profile": "Player profile",
  "post-match-review": "Post-match review",
};

interface ReportFact {
  label: string;
  value: string;
  evidenceId?: string;
}

interface ReportSection {
  heading: string;
  summary: string;
  facts: ReportFact[];
  bullets: string[];
  evidenceIds: string[];
}

interface ReportContent {
  generatedAt: string;
  type: ReportType;
  title: string;
  subject: { id: string; label: string } | null;
  provenance: { provider: "fixture" | "grid"; label: string; warnings: string[] };
  sections: ReportSection[];
  limitations: string[];
}

interface Report {
  id: string;
  type: ReportType;
  title: string;
  subjectId: string | null;
  status: "draft" | "approved";
  version: number;
  content: ReportContent;
  createdAt: string;
  updatedAt: string;
}

interface SubjectOption {
  id: string;
  label: string;
}

interface BacktestSlice {
  evaluated: number;
  hits: number;
  hitRate: number | null;
  confidence: { lower: number; upper: number } | null;
}
interface BacktestResult {
  datasetLabel: string;
  topK: number;
  minPriorDraftGames: number;
  samples: { teamGames: number; skippedInsufficientHistory: number };
  pickRecommendation: BacktestSlice;
  banRecommendation: BacktestSlice;
  method: string;
  limitations: string[];
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiClientError ? error.message : fallback;
}

export function ReportStudio() {
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const [reports, setReports] = useState<Report[] | null>(null);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const [backtest, setBacktest] = useState<BacktestResult | null>(null);
  const [backtestLoading, setBacktestLoading] = useState(false);
  const [teams, setTeams] = useState<SubjectOption[]>([]);
  const [sessions, setSessions] = useState<SubjectOption[]>([]);
  const [players, setPlayers] = useState<SubjectOption[]>([]);
  const [vodReviews, setVodReviews] = useState<SubjectOption[]>([]);

  const [form, setForm] = useState<{ type: ReportType; title: string; subjectId: string }>({
    type: "opponent-scouting",
    title: "",
    subjectId: "",
  });

  const runBacktest = async () => {
    setBacktestLoading(true);
    try {
      const result = await apiFetch<BacktestResult>("/api/draft/backtest?topK=3&minPriorDraftGames=4");
      setBacktest(result);
    } catch (e) {
      pushToast(errorMessage(e, "Could not run the recommendation backtest."), "error");
    } finally {
      setBacktestLoading(false);
    }
  };

  const load = useCallback(() => {
    setError(null);
    setReports(null);
    apiFetch<{ reports: Report[] }>("/api/reports")
      .then((data) => {
        setReports(data.reports);
        setSelectedId((current) =>
          data.reports.some((report) => report.id === current) ? current : data.reports[0]?.id ?? "",
        );
      })
      .catch((e: ApiClientError) => setError(e));
  }, []);

  useEffect(() => {
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    apiFetch<{ id: string; name: string; shortName: string }[]>("/api/teams")
      .then((rows) => setTeams(rows.map((row) => ({ id: row.id, label: `${row.name} (${row.shortName})` }))))
      .catch(() => setTeams([]));
    apiFetch<{ id: string; opponentTeamId: string; format: string }[]>("/api/draft/sessions")
      .then((rows) =>
        setSessions(rows.map((row) => ({ id: row.id, label: `${row.format} vs ${row.opponentTeamId} · ${row.id.slice(0, 8)}` }))),
      )
      .catch(() => setSessions([]));
    apiFetch<{ players: { id: string; playerKey: string; handle: string }[] }>("/api/players")
      .then((data) => setPlayers(data.players.map((p) => ({ id: p.playerKey, label: `${p.handle} (${p.playerKey})` }))))
      .catch(() => setPlayers([]));
    apiFetch<{ reviews: { id: string; title: string }[] }>("/api/vod/reviews")
      .then((data) => setVodReviews(data.reviews.map((r) => ({ id: r.id, label: r.title }))))
      .catch(() => setVodReviews([]));
  }, []);

  const effectiveSelectedId = selectedId || reports?.[0]?.id || "";
  const selectedReport = reports?.find((report) => report.id === effectiveSelectedId) ?? null;

  const subjectOptions = useMemo<SubjectOption[] | null>(() => {
    switch (form.type) {
      case "opponent-scouting":
      case "macro-analysis":
        return teams;
      case "draft-preparation":
      case "series-strategy":
        return sessions;
      case "player-profile":
        return players;
      case "post-match-review":
        return vodReviews;
      case "self-scout":
        return null;
    }
  }, [form.type, teams, sessions, players, vodReviews]);

  const subjectRequired = form.type !== "self-scout" && form.type !== "draft-preparation" && form.type !== "series-strategy";

  const updateType = (type: ReportType) => {
    const nextOptions =
      type === "opponent-scouting" || type === "macro-analysis"
        ? teams
        : type === "player-profile"
          ? players
          : type === "post-match-review"
            ? vodReviews
            : type === "draft-preparation" || type === "series-strategy"
              ? sessions
              : [];
    setForm({ type, title: form.title, subjectId: nextOptions[0]?.id ?? "" });
  };

  const createReport = async () => {
    if (form.title.trim().length < 2) {
      pushToast("Give the report a title of at least 2 characters.", "warn");
      return;
    }
    if (subjectRequired && !form.subjectId) {
      pushToast("Choose a subject for this report type.", "warn");
      return;
    }
    if ((form.type === "draft-preparation" || form.type === "series-strategy") && !form.subjectId && sessions.length === 0) {
      pushToast("Create a draft session in Draft Room first — there is no session to report on.", "warn");
      return;
    }
    setBusy(true);
    try {
      const created = await apiPost<{ report: Report }>("/api/reports", {
        type: form.type,
        title: form.title.trim(),
        ...(form.subjectId ? { subjectId: form.subjectId } : {}),
      });
      setReports((prev) => [created.report, ...(prev ?? [])]);
      setSelectedId(created.report.id);
      setForm({ ...form, title: "" });
      pushToast("Report generated with evidence references.", "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not generate the report."), "error");
    } finally {
      setBusy(false);
    }
  };

  const regenerate = async (report: Report) => {
    setBusy(true);
    try {
      const updated = await apiPost<{ report: Report }>(`/api/reports/${report.id}/regenerate`, {});
      setReports((prev) => (prev ?? []).map((row) => (row.id === report.id ? updated.report : row)));
      pushToast(`Report regenerated (v${updated.report.version}).`, "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not regenerate the report."), "error");
    } finally {
      setBusy(false);
    }
  };

  const toggleStatus = async (report: Report) => {
    const next = report.status === "approved" ? "draft" : "approved";
    try {
      const updated = await apiFetch<{ report: Report }>(`/api/reports/${report.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      setReports((prev) => (prev ?? []).map((row) => (row.id === report.id ? updated.report : row)));
      pushToast(next === "approved" ? "Report approved." : "Report moved back to draft.", "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not update the report."), "error");
    }
  };

  const deleteReport = async (report: Report) => {
    try {
      await apiFetch<{ removed: boolean }>(`/api/reports/${report.id}`, { method: "DELETE" });
      const remaining = (reports ?? []).filter((row) => row.id !== report.id);
      setReports(remaining);
      setConfirmDelete(null);
      if (effectiveSelectedId === report.id) setSelectedId(remaining[0]?.id ?? "");
      pushToast("Report deleted.", "warn");
    } catch (e) {
      pushToast(errorMessage(e, "Could not delete the report."), "error");
    }
  };

  const downloadJson = (report: Report) => {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${report.title.replace(/[^a-z0-9-_]+/gi, "-").toLowerCase()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (error) {
    return <ErrorState code={error.code} message={error.message} recovery={error.recovery} retryable={error.retryable} onRetry={load} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Report Studio</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Professional coaching reports built deterministically from workspace data with evidence attachments, version history and printable layouts.
        </p>
      </header>

      <Panel title="Generate report" subtitle="Reports are built from verified workspace data and persist per workspace">
        <div className="grid gap-3 md:grid-cols-3">
          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
            Report type
            <select value={form.type} onChange={(e) => updateType(e.target.value as ReportType)} aria-label="Report type" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
              {REPORT_TYPES.map((type) => <option key={type} value={type}>{TYPE_LABEL[type]}</option>)}
            </select>
          </label>
          {subjectOptions === null ? (
            <div className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
              Subject
              <span className="rounded-md border border-dashed border-[var(--border-subtle)] px-3 py-2 text-sm text-[var(--text-secondary)]">Own team workspace</span>
            </div>
          ) : (
            <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
              Subject{subjectRequired ? "" : " (optional)"}
              <select value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} aria-label="Report subject" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
                {!subjectRequired && <option value="">Latest session</option>}
                {subjectRequired && <option value="">Select…</option>}
                {subjectOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
              {subjectOptions.length === 0 && (
                <span className="text-[10px] text-[var(--accent-amber)]">
                  {form.type === "player-profile"
                    ? "Add roster players in Player Hub first."
                    : form.type === "post-match-review"
                      ? "Create a VOD review first."
                      : form.type === "draft-preparation" || form.type === "series-strategy"
                        ? "No draft sessions yet — create one in Draft Room."
                        : "No teams available in the active dataset."}
                </span>
              )}
            </label>
          )}
          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
            Title
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Nova Vanguard scouting brief" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          </label>
        </div>
        <button type="button" onClick={() => void createReport()} disabled={busy} className="signal-gradient mt-4 min-h-[44px] rounded-lg px-5 text-[13px] font-bold text-[var(--bg-void)] disabled:opacity-50">
          {busy ? "Generating…" : "Generate report"}
        </button>
      </Panel>

      <Panel title="Historical recommendation backtest" subtitle="Chronological hold-out of the pick/ban priority heuristic — no future-game leakage">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void runBacktest()} disabled={backtestLoading} className="ctrl-btn">
            {backtestLoading ? "Running backtest…" : "Run recommendation backtest"}
          </button>
          <span className="text-[11px] text-[var(--text-muted)]">
            Top-3 pick/ban priority evaluated against actual games using only strictly earlier games (minimum 4 prior draft-covered games).
          </span>
        </div>
        {backtest && (
          <div className="mt-4 flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 p-3">
                <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Pick heuristic hit rate</p>
                <p className="tnum mt-1 text-2xl font-semibold text-[var(--accent-cyan)]">
                  {backtest.pickRecommendation.hitRate === null ? "—" : `${(backtest.pickRecommendation.hitRate * 100).toFixed(1)}%`}
                </p>
                <p className="tnum mt-1 text-[11px] text-[var(--text-muted)]">
                  {backtest.pickRecommendation.hits}/{backtest.pickRecommendation.evaluated} team-games
                  {backtest.pickRecommendation.confidence ? ` · Wilson 95% ${(backtest.pickRecommendation.confidence.lower * 100).toFixed(0)}–${(backtest.pickRecommendation.confidence.upper * 100).toFixed(0)}%` : ""}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 p-3">
                <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Ban heuristic hit rate</p>
                <p className="tnum mt-1 text-2xl font-semibold text-[var(--accent-coral)]">
                  {backtest.banRecommendation.hitRate === null ? "—" : `${(backtest.banRecommendation.hitRate * 100).toFixed(1)}%`}
                </p>
                <p className="tnum mt-1 text-[11px] text-[var(--text-muted)]">
                  {backtest.banRecommendation.hits}/{backtest.banRecommendation.evaluated} team-games
                  {backtest.banRecommendation.confidence ? ` · Wilson 95% ${(backtest.banRecommendation.confidence.lower * 100).toFixed(0)}–${(backtest.banRecommendation.confidence.upper * 100).toFixed(0)}%` : ""}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 p-3">
                <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Sample coverage</p>
                <p className="tnum mt-1 text-2xl font-semibold text-[var(--text-primary)]">{backtest.samples.teamGames}</p>
                <p className="tnum mt-1 text-[11px] text-[var(--text-muted)]">
                  team-games · {backtest.samples.skippedInsufficientHistory} skipped for insufficient prior history
                </p>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">{backtest.method}</p>
            <ul className="list-disc space-y-0.5 pl-4 text-[10px] text-[var(--text-muted)]">
              {backtest.limitations.map((l) => <li key={l}>{l}</li>)}
            </ul>
          </div>
        )}
      </Panel>

      {reports === null ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 3 }).map((_, i) => <SkeletonBlock key={i} className="h-28" />)}
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
          <Panel title="Saved reports" subtitle={`${reports.length} stored`}>
            {reports.length === 0 ? (
              <EmptyState title="No reports yet" message="Generate a report with the form above." />
            ) : (
              <ul className="space-y-2">
                {reports.map((report) => {
                  const selected = report.id === effectiveSelectedId;
                  return (
                    <li key={report.id} className={`rounded-lg border p-3 ${selected ? "border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan)]/5" : "border-[var(--border-subtle)]"}`}>
                      <button type="button" onClick={() => setSelectedId(report.id)} aria-pressed={selected} className="w-full text-left">
                        <p className="text-sm font-semibold text-[var(--text-primary)]">{report.title}</p>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          {TYPE_LABEL[report.type]} · v{report.version} · {report.status}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          {selectedReport ? (
            <div className="print-report flex min-w-0 flex-col gap-4">
              <Panel
                title={selectedReport.title}
                subtitle={`${TYPE_LABEL[selectedReport.type]} · version ${selectedReport.version} · generated ${new Date(selectedReport.content.generatedAt).toLocaleString()}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    selectedReport.status === "approved"
                      ? "border-[var(--accent-green)]/40 bg-[var(--accent-green)]/10 text-[var(--accent-green)]"
                      : "border-[var(--accent-amber)]/40 bg-[var(--accent-amber)]/10 text-[var(--accent-amber)]"
                  }`}>
                    {selectedReport.status}
                  </span>
                  <span className="rounded-full border border-[var(--border-subtle)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                    {selectedReport.content.provenance.provider === "fixture" ? "fixture dataset" : "GRID workspace"}
                  </span>
                  <span className="text-[11px] text-[var(--text-secondary)]">{selectedReport.content.provenance.label}</span>
                </div>
                {selectedReport.content.provenance.warnings.length > 0 && (
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-[11px] text-[var(--accent-amber)]">
                    {selectedReport.content.provenance.warnings.map((warning, index) => <li key={index}>{warning}</li>)}
                  </ul>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" onClick={() => void regenerate(selectedReport)} disabled={busy} className="press-fx min-h-[38px] rounded-lg border border-[var(--accent-cyan)]/50 bg-[var(--accent-cyan)]/10 px-3 text-[12px] font-semibold text-[var(--accent-cyan)] disabled:opacity-50">
                    Regenerate
                  </button>
                  <button type="button" onClick={() => void toggleStatus(selectedReport)} className="press-fx min-h-[38px] rounded-lg border border-[var(--border-active)] px-3 text-[12px] text-[var(--text-primary)]">
                    {selectedReport.status === "approved" ? "Move to draft" : "Approve"}
                  </button>
                  <button type="button" onClick={() => window.print()} className="press-fx min-h-[38px] rounded-lg border border-[var(--border-subtle)] px-3 text-[12px] text-[var(--text-secondary)]">
                    Print
                  </button>
                  <button type="button" onClick={() => downloadJson(selectedReport)} className="press-fx min-h-[38px] rounded-lg border border-[var(--border-subtle)] px-3 text-[12px] text-[var(--text-secondary)]">
                    Download JSON
                  </button>
                  {confirmDelete === selectedReport.id ? (
                    <>
                      <button type="button" onClick={() => void deleteReport(selectedReport)} className="press-fx min-h-[38px] rounded-lg border border-[var(--accent-coral)]/60 bg-[var(--accent-coral)]/10 px-3 text-[12px] font-semibold text-[var(--accent-coral)]">Confirm delete</button>
                      <button type="button" onClick={() => setConfirmDelete(null)} className="press-fx min-h-[38px] rounded-lg border border-[var(--border-subtle)] px-3 text-[12px] text-[var(--text-secondary)]">Keep</button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setConfirmDelete(selectedReport.id)} className="press-fx ml-auto min-h-[38px] rounded-lg px-3 text-[12px] text-[var(--text-muted)] hover:text-[var(--accent-coral)]">
                      Delete report
                    </button>
                  )}
                </div>
              </Panel>

              {selectedReport.content.sections.map((section, index) => (
                <section key={index} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-1)]/80 p-5">
                  <h2 className="text-lg font-semibold text-[var(--text-primary)]">{section.heading}</h2>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">{section.summary}</p>
                  {section.facts.length > 0 && (
                    <dl className="mt-4 grid gap-2 md:grid-cols-2">
                      {section.facts.map((fact, factIndex) => (
                        <div key={factIndex} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/50 px-3 py-2">
                          <dt className="text-[11px] font-medium text-[var(--text-secondary)]">{fact.label}</dt>
                          <dd className="mt-0.5 text-xs text-[var(--text-primary)]">{fact.value}</dd>
                          {fact.evidenceId && <div className="mt-1.5"><EvidenceChip evidenceId={fact.evidenceId} compact /></div>}
                        </div>
                      ))}
                    </dl>
                  )}
                  {section.bullets.length > 0 && (
                    <ul className="mt-4 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {section.bullets.map((bullet, bulletIndex) => <li key={bulletIndex}>{bullet}</li>)}
                    </ul>
                  )}
                  {section.evidenceIds.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {section.evidenceIds.map((evidenceId) => (
                        <EvidenceChip key={evidenceId} evidenceId={evidenceId} compact />
                      ))}
                    </div>
                  )}
                </section>
              ))}

              {selectedReport.content.limitations.length > 0 && (
                <section className="rounded-xl border border-[var(--accent-amber)]/30 bg-[var(--accent-amber)]/5 p-5">
                  <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--accent-amber)]">Limitations and provenance</h2>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {selectedReport.content.limitations.map((limitation, index) => <li key={index}>{limitation}</li>)}
                  </ul>
                </section>
              )}
            </div>
          ) : (
            <EmptyState title="No report selected" message="Generate a report to see its evidence-linked sections here." />
          )}
        </div>
      )}
    </div>
  );
}
