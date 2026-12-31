"use client";

import { SeriesCoreStage } from "@/components/fx/series-core-stage";
import { NewYearBurst } from "@/components/fx/newyear-burst";

import { useCallback, useEffect, useState } from "react";
import { ApiClientError, apiFetch, apiPost } from "@/lib/api-client";
import { useAppRoute } from "@/hooks/use-app-route";
import { Panel, StatTile, ConfidenceBadge, EvidenceChip, FixtureBadge, EmptyState, SkeletonBlock, ErrorState } from "@/components/common/primitives";
import { DashboardCardSkeleton } from "@/components/common/skeletons";
import { useWorkspaceStore, haptic } from "@/store/workspace";
import { useAuthStore } from "@/store/auth";
import { formatPct } from "@/domain/analytics/stats";
import type { DraftSession, IngestionJob, Insight } from "@/domain/types";
import { RadarGlyph, PickGlyph, SeriesGlyph, ImportGlyph, RiskGlyph } from "@/components/icons/seriesight-icons";

interface DashboardData {
  dataset: {
    provider: "fixture" | "grid";
    label: string;
    seriesCount: number;
    gameCount: number;
    opponents: number;
    championCoverage: number;
    freshness: string;
    datasetId: string;
    patch: string | null;
    evidenceIds: { seriesCount: string; gameCount: string; opponents: string; championCoverage: string; freshness: string };
  };
  opponentTeams: { id: string; name: string; shortName: string }[];
  upcoming: { id: string; opponent: string; tournament: string; date: string; format: string; fearless: string }[];
  priorityInsights: (Insight & { opponentName: string })[];
  recentAnalyses: { id: string; opponentName: string; insightCount: number; evidenceCount: number; generatedAt: string }[];
  recentSessions: DraftSession[];
  recentImports: IngestionJob[];
}

export function CommandCenter() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<ApiClientError | null>(null);
  const setSelectedOpponent = useWorkspaceStore((s) => s.setSelectedOpponent);
  const user = useAuthStore((s) => s.user);
  const [, navigate] = useAppRoute();
  const setActiveSession = useWorkspaceStore((s) => s.setActiveSession);
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const hapticsEnabled = useWorkspaceStore((s) => s.hapticsEnabled);
  const [preparing, setPreparing] = useState(false);
  const [prepOpponent, setPrepOpponent] = useState("");
  const [prepFormat, setPrepFormat] = useState<"BO1" | "BO3" | "BO5">("BO3");
  const [prepMode, setPrepMode] = useState<"none" | "hard" | "soft">("none");
  const [prepSide, setPrepSide] = useState<"BLUE" | "RED">("BLUE");
  const activeSession = data?.recentSessions.find((s) => s.status === "active") ?? null;

  const load = useCallback(() => {
    setError(null);
    setData(null);
    apiFetch<DashboardData>("/api/dashboard")
      .then((d) => {
        setData(d);
        setPrepOpponent((current) => current || d.priorityInsights[0]?.opponentTeamId || d.opponentTeams[0]?.id || "");
        if (d.priorityInsights[0]) setSelectedOpponent(d.priorityInsights[0].opponentTeamId);
      })
      .catch((e: ApiClientError) => setError(e));
  }, [setSelectedOpponent]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const prepare = async (opponent: string, format: "BO1" | "BO3" | "BO5", rulesetId: string, mode: "none" | "hard" | "soft", side: "BLUE" | "RED") => {
    if (!opponent) {
      pushToast("Choose an opponent for the series.", "warn");
      return;
    }
    if (data?.dataset.provider === "grid") {
      navigate("draft");
      pushToast("Choose our team and opponent from the imported GRID teams.");
      return;
    }
    setPreparing(true);
    haptic("pick", hapticsEnabled);
    try {
      const session = await apiPost<DraftSession>("/api/draft/sessions", {
        opponentTeamId: opponent,
        format,
        rulesetId,
        modeOverride: mode,
        ourSide: side,
      });
      setActiveSession(session);
      haptic("complete", hapticsEnabled);
      pushToast(`Draft session ready vs ${opponent} (${format}, ${mode === "none" ? "standard" : `${mode} fearless`}). Opening the Draft Room…`);
      navigate("draft");
    } catch (e) {
      pushToast(
        e instanceof ApiClientError
          ? `Could not create the draft session — ${e.message} (${e.code}). Check the connection in Data Sources and try again.`
          : "Could not create the draft session. Check your connection and try again.",
        "error",
      );
    } finally {
      setPreparing(false);
    }
  };

  if (error) {
    return <ErrorState code={error.code} message={error.message} recovery={error.recovery} retryable={error.retryable} onRetry={load} />;
  }

  return (
    <div className="flex flex-col gap-6">
      {/* A. Header */}
      <section className="game-panel relative overflow-hidden px-6 py-6 sm:px-8 sm:py-8">
        <div aria-hidden="true" className="grid-floor pointer-events-none absolute inset-0" />
        <NewYearBurst className="pointer-events-none absolute -right-20 -top-20 h-[340px] w-[340px] opacity-35" />
        <div className="pointer-events-none absolute -right-10 -top-10 opacity-40">
          <SeriesCoreStage size={200} />
        </div>
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="editorial-title text-3xl leading-tight text-[var(--text-primary)] sm:text-4xl">
                Prepare with the series in view.
              </h1>
              {data?.dataset.provider === "fixture" && <FixtureBadge />}
            </div>
            <p className="mt-1 font-mono text-[11px] text-[var(--accent-cyan)]">
              Welcome back, {user?.name ?? "coach"} · workspace {user?.workspaceId?.slice(0, 8) ?? "demo"} · {user?.kind === "coach" ? "private coach workspace" : "isolated fixture sandbox"}
            </p>
            <p className="mt-1.5 max-w-xl text-sm text-[var(--text-secondary)]">
              Upcoming preparation:{" "}
              {data?.upcoming[0] ? (
                <span className="text-[var(--text-primary)]">
                  {data.upcoming[0].opponent} · {data.upcoming[0].tournament} · {data.upcoming[0].date} ({data.upcoming[0].format}, {data.upcoming[0].fearless})
                </span>
              ) : (
                data ? "no scheduled series — start a practice draft below" : "loading schedule…"
              )}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="rounded-full border border-[var(--border-active)] bg-[var(--surface-2)] px-2.5 py-1 font-mono text-[var(--text-secondary)]">dataset {data?.dataset.datasetId ?? "…"}</span>
              <span className="rounded-full border border-[var(--accent-green)]/40 bg-[var(--accent-green)]/10 px-2.5 py-1 text-[var(--accent-green)]">{data?.dataset.label ?? "Loading data source…"}</span>
              <span className="rounded-full border border-[var(--accent-cyan)]/40 bg-[var(--accent-cyan)]/10 px-2.5 py-1 font-mono text-[var(--accent-cyan)]">current patch {data?.dataset.patch ?? "unavailable"}</span>
            </div>
          </div>
          <div className="max-w-60 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)] p-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--text-muted)]">Match-day sequence</p>
            <p className="editorial-title mt-3 text-xl">Scout. Draft. Review.</p>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">Move from opponent tendencies to a versioned series plan.</p>
          </div>
        </div>
      </section>

      {/* B. Intelligence overview — verified values only */}
      <section aria-label="Intelligence overview" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {data ? (
          <>
            <StatTile label="Series processed" value={data.dataset.seriesCount} detail={data.dataset.provider === "grid" ? "completed GRID series" : "completed fixture series"} evidenceId={data.dataset.evidenceIds.seriesCount} />
            <StatTile label="Games analyzed" value={data.dataset.gameCount} detail="with draft + result coverage" tone="accent" evidenceId={data.dataset.evidenceIds.gameCount} />
            <StatTile label="Opponents available" value={data.dataset.opponents} detail={data.dataset.provider === "grid" ? "GRID team profiles" : "fixture roster profiles"} tone="violet" evidenceId={data.dataset.evidenceIds.opponents} />
            <StatTile label="Champion coverage" value={data.dataset.championCoverage} detail="distinct champions picked" evidenceId={data.dataset.evidenceIds.championCoverage} />
            <StatTile label="Dataset freshness" value={data.dataset.freshness ?? "unavailable"} detail={data.dataset.provider === "grid" ? "latest covered GRID game" : "latest covered fixture game"} evidenceId={data.dataset.evidenceIds.freshness} />
          </>
        ) : (
          <DashboardCardSkeleton />
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* C. Priority intelligence */}
        <Panel
          title="Priority intelligence"
          subtitle="Three most relevant opponent tendencies, each traceable to evidence"
          className="xl:col-span-2"
          actions={<button type="button" onClick={() => navigate("scouting")} className="min-h-[36px] px-1 text-xs font-medium text-[var(--accent-cyan)] hover:underline">Open Opponent Intelligence →</button>}
        >
          {data ? (
            data.priorityInsights.length ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {data.priorityInsights.map((insight) => (
                  <article key={insight.id} className="game-card flex flex-col gap-2.5 rounded-lg p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent-violet)]">{insight.insightType.replace("-", " ")}</span>
                      <ConfidenceBadge strength={insight.metric.strength} sampleSize={insight.metric.sampleSize} />
                    </div>
                    <h3 className="text-sm font-medium leading-snug text-[var(--text-primary)]">{insight.title}</h3>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{insight.summary}</p>
                    <p className="tnum font-mono text-[10px] text-[var(--text-muted)]">
                      {formatPct(insight.metric.value)} · {insight.metric.numerator}/{insight.metric.denominator} · sample {insight.metric.sampleSize}
                    </p>
                    <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">
                        vs {insight.opponentName} · {insight.side} · {insight.patchContext}
                      </span>
                      <span className="flex items-center gap-2">
                        <button type="button" onClick={() => { setSelectedOpponent(insight.opponentTeamId); navigate("scouting"); }} className="min-h-[32px] text-[10px] font-medium text-[var(--accent-cyan)] hover:underline">Open analysis →</button>
                        <EvidenceChip evidenceId={insight.evidenceId} compact />
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState title="No priority findings" message="There are no qualifying tendencies in the selected dataset yet. Open scouting to inspect available opponent profiles." action={<button type="button" onClick={() => navigate("scouting")} className="min-h-[44px] rounded-md border border-[var(--border-active)] px-3 text-xs font-medium">Open scouting</button>} />
            )
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <SkeletonBlock key={i} className="h-40" />
              ))}
            </div>
          )}
        </Panel>

        {/* D. Series preparation */}
        <Panel title="Series preparation" subtitle="Configure opponent, format, Fearless ruleset and side, then open a draft">
          {data ? (
            <div className="flex flex-col gap-3">
              {data.upcoming.length > 0 ? (
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Scheduled</p>
                  {data.upcoming.map((u) => (
                    <p key={u.id} className="mt-1 text-sm text-[var(--text-primary)]">
                      vs <span className="font-semibold">{u.opponent}</span> — {u.tournament} ({u.format}, {u.fearless} fearless)
                    </p>
                  ))}
                </div>
              ) : null}
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  Opponent
                  <select value={prepOpponent} onChange={(e) => setPrepOpponent(e.target.value)} aria-label="Preparation opponent" className="cfg-select">
                    {data.opponentTeams.map((team) => (
                      <option key={team.id} value={team.id}>{team.shortName} — {team.name}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  Format
                  <select value={prepFormat} onChange={(e) => setPrepFormat(e.target.value as "BO1" | "BO3" | "BO5")} aria-label="Preparation format" className="cfg-select">
                    <option value="BO1">BO1</option>
                    <option value="BO3">BO3</option>
                    <option value="BO5">BO5</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  Fearless
                  <select value={prepMode} onChange={(e) => setPrepMode(e.target.value as "none" | "hard" | "soft")} aria-label="Preparation fearless mode" className="cfg-select">
                    <option value="none">Standard draft</option>
                    <option value="hard">Hard Fearless</option>
                    <option value="soft">Soft Fearless</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  Our side
                  <select value={prepSide} onChange={(e) => setPrepSide(e.target.value as "BLUE" | "RED")} aria-label="Preparation side" className="cfg-select">
                    <option value="BLUE">Blue side</option>
                    <option value="RED">Red side</option>
                  </select>
                </label>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-[var(--text-muted)]" role="status">
                <span className={`rounded-full px-2 py-0.5 ${data ? "bg-[var(--accent-green)]/10 text-[var(--accent-green)]" : "bg-[var(--surface-2)]"}`}>1 · Dataset ready</span>
                <span className={`rounded-full px-2 py-0.5 ${prepOpponent ? "bg-[var(--accent-green)]/10 text-[var(--accent-green)]" : "bg-[var(--surface-2)]"}`}>2 · Opponent selected</span>
                <span className={`rounded-full px-2 py-0.5 ${activeSession ? "bg-[var(--accent-green)]/10 text-[var(--accent-green)]" : "bg-[var(--surface-2)]"}`}>3 · Draft {activeSession ? "active" : "pending"}</span>
              </div>
              <button
                type="button"
                disabled={preparing || !prepOpponent}
                onClick={() => prepare(prepOpponent, prepFormat, prepMode === "none" ? `std-${prepFormat.toLowerCase()}` : `ff-${prepMode}-${prepFormat.toLowerCase()}`, prepMode, prepSide)}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[var(--accent-cyan)]/50 bg-[var(--accent-cyan)]/10 px-3 py-2.5 text-xs font-medium text-[var(--accent-cyan)] transition-colors hover:bg-[var(--accent-cyan)]/20 disabled:opacity-50"
              >
                <PickGlyph size={14} /> {preparing ? "Preparing draft…" : `Start ${prepFormat} ${prepMode === "none" ? "Standard" : `${prepMode} Fearless`} vs ${prepOpponent || "opponent"}`}
              </button>
              {activeSession && (
                <div className="rounded-lg border border-[var(--accent-cyan)]/40 bg-[var(--accent-cyan)]/5 px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                  Active session: <span className="font-medium text-[var(--text-primary)]">{activeSession.format} vs {activeSession.opponentTeamId}</span> · game {activeSession.currentGame} · {activeSession.games.filter((g) => g.status === "finalized").length}/{activeSession.games.length || 1} finalized
                  <button type="button" onClick={() => { setActiveSession(activeSession); navigate("draft"); }} className="ml-2 text-[var(--accent-cyan)] hover:underline">Continue in Draft Room →</button>
                </div>
              )}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => navigate("series-lab")}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[var(--border-active)] bg-[var(--surface-2)] px-3 py-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-violet)]"
                >
                  <RadarGlyph size={14} /> Open Fearless Lab
                </button>
                <button
                  type="button"
                  onClick={() => navigate("data-sources")}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--border-subtle)] px-3 py-2 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-cyan)]"
                >
                  <ImportGlyph size={14} /> Inspect the data source
                </button>
              </div>
            </div>
          ) : (
            <SkeletonBlock className="h-52" />
          )}
        </Panel>
      </div>

      {/* E. Signal activity */}
      <Panel title="Signal activity" subtitle="Most recent completed imports, analyses and draft sessions">
        {data ? (
          data.recentSessions.length > 0 || data.recentImports.length > 0 || data.recentAnalyses.length > 0 ? (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {[
                ...data.recentAnalyses.map((analysis) => ({
                  key: `analysis-${analysis.id}`,
                  time: analysis.generatedAt,
                  badge: "analysis",
                  tone: "live",
                  label: `Opponent analysis · ${analysis.opponentName} · ${analysis.insightCount} insights`,
                  meta: `${analysis.evidenceCount} evidence records`,
                })),
                ...data.recentSessions.map((s) => ({
                  key: `session-${s.id}`,
                  time: s.updatedAt,
                  badge: s.status,
                  tone: s.status === "completed" ? "done" : s.status === "active" ? "live" : "idle",
                  label: `${s.format} draft vs ${s.opponentTeamId} · ${s.mode === "none" ? "standard" : `${s.mode} fearless`}`,
                  meta: `game ${s.currentGame} · v${s.stateVersion}`,
                })),
                ...data.recentImports.map((j) => ({
                  key: `import-${j.id}`,
                  time: j.completedAt ?? j.createdAt,
                  badge: j.status,
                  tone: j.status === "succeeded" ? "done" : j.status === "running" ? "live" : "idle",
                  label: `${j.provider} series import · ${j.seriesCount} series / ${j.gameCount} games`,
                  meta: `${j.stage}${j.lastError ? ` · ${j.lastError.slice(0, 64)}` : ""}`,
                })),
              ]
                .sort((a, b) => b.time.localeCompare(a.time))
                .slice(0, 8)
                .map((row) => (
                  <li key={row.key} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                    <div className="flex items-center gap-3">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${row.tone === "done" ? "bg-[var(--accent-green)]/10 text-[var(--accent-green)]" : row.tone === "live" ? "bg-[var(--accent-cyan)]/10 text-[var(--accent-cyan)]" : "bg-[var(--surface-2)] text-[var(--text-muted)]"}`}>
                        {row.badge}
                      </span>
                      <span className="text-sm text-[var(--text-primary)]">{row.label}</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-[11px] text-[var(--text-muted)]">
                      <span>{row.meta}</span>
                      <span>{new Date(row.time).toLocaleTimeString()}</span>
                    </div>
                  </li>
                ))}
            </ul>
          ) : (
            <EmptyState
              title="No draft sessions yet"
              message="Create your first draft session from Series preparation, or start one directly in the Draft Room."
              action={
                <button type="button" onClick={() => prepare(prepOpponent || "NVX", "BO3", "std-bo3", "none", "BLUE")} className="rounded-md border border-[var(--accent-cyan)]/50 px-3 py-1.5 text-xs text-[var(--accent-cyan)]">
                  Create a BO3 vs {prepOpponent || "NVX"}
                </button>
              }
            />
          )
        ) : (
          <SkeletonBlock className="h-40" />
        )}
      </Panel>

      {/* F. Quick start */}
      <Panel title="Quick start" subtitle="Four actions that cover the full preparation loop">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Scout an opponent", route: "scouting" as const, glyph: RadarGlyph },
            { label: "Start a draft", route: "draft" as const, glyph: PickGlyph },
            { label: "Open the Fearless Lab", route: "series-lab" as const, glyph: SeriesGlyph },
            { label: "Inspect the data source", route: "data-sources" as const, glyph: ImportGlyph },
          ].map((q) => (
            <button
              key={q.route}
              type="button"
              onClick={() => navigate(q.route)}
              className="flex min-h-[44px] items-center gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 px-4 py-3 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-cyan)]"
            >
              <span className="text-[var(--accent-cyan)]"><q.glyph size={16} /></span>
              {q.label}
            </button>
          ))}
        </div>
        <p className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--accent-amber)]/30 bg-[var(--accent-amber)]/5 px-3 py-2 text-[11px] leading-relaxed text-[var(--accent-amber)]">
          <RiskGlyph size={13} />
          Each statistic opens its evidence record. Fixture data is illustrative, not a live feed or official competition result.
        </p>
      </Panel>
    </div>
  );
}
