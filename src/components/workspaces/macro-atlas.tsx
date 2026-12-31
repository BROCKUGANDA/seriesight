"use client";

/**
 * Macro Atlas workspace (PRD D4): objective modules with explicit unavailable
 * states, configurable interval breakdowns and a horizontal match timeline.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { Panel, StatTile, ConfidenceBadge, EmptyState, SkeletonBlock, ErrorState } from "@/components/common/primitives";
import { DragonGlyph, HeraldGlyph, BaronGlyph, TimelineGlyph, ObjectiveGlyph, RiskGlyph, PickGlyph } from "@/components/icons/seriesight-icons";
import { formatPct } from "@/domain/analytics/stats";
import { useWorkspaceStore } from "@/store/workspace";

interface MacroModule {
  id: string;
  title: string;
  description: string;
  status: "available" | "unavailable";
  unavailableReason?: string;
  stat: { definition: string; numerator: number; denominator: number; value: number | null; unit?: string; confidence: { lower: number; upper: number } | null; strength: "low" | "moderate" | "high" } | null;
  supportingStat?: { numerator: number; denominator: number; value: number | null; definition: string } | null;
  supportingLabel?: string;
  gameIds: string[];
  patchDistribution: Record<string, number>;
}
interface MacroAggregateTeam {
  teamId: string;
  kills: number | null;
  structuresDestroyed: number | null;
  netWorth: number | null;
  firstKill: boolean | null;
  dragons: number;
  heralds: number;
  barons: number;
  turrets: number;
  firstDragon: boolean;
  firstHerald: boolean;
  firstBaron: boolean;
  firstTurret: boolean;
}
interface MacroAggregateGame {
  gameId: string;
  gameNumber: number;
  seriesId: string;
  patch: string;
  durationSec: number | null;
  blueTeamId: string;
  redTeamId: string;
  winnerTeamId: string | null;
  teams: MacroAggregateTeam[];
}
interface MacroAnalysis {
  teamId: string;
  provider: "fixture" | "grid";
  label: string;
  warnings: string[];
  gamesAnalyzed: number;
  objectiveCoverage: number;
  excludedGames: string[];
  modules: MacroModule[];
  intervals: { label: string; dragons: number; heralds: number; barons: number; turrets: number; kills: number; gamesContributing: number }[];
  sequences?: { pattern: string[]; occurrences: number; gameIds: string[] }[];
  timelineMode?: "timed" | "aggregate" | "none";
  aggregateTimeline?: MacroAggregateGame[];
  timeline: { gameId: string; gameNumber: number; seriesId: string; patch: string; durationSec: number; blueTeamId: string; redTeamId: string; events: { id: string; type: string; timestampSec: number; teamId: string | null; value?: number }[] }[];
  scope: { tournamentId: string | null; patch: string | null; side: string; fromDate: string | null; toDate: string | null; gameNumber: number | null };
}
interface TeamRow { id: string; shortName: string; name: string }

const EVENT_META: Record<string, { label: string; color: string; Glyph: (p: { size?: number }) => React.ReactNode }> = {
  dragon: { label: "Dragon", color: "var(--accent-green)", Glyph: DragonGlyph },
  herald: { label: "Herald", color: "var(--accent-violet)", Glyph: HeraldGlyph },
  baron: { label: "Baron", color: "var(--accent-amber)", Glyph: BaronGlyph },
  turret: { label: "Turret", color: "var(--accent-cyan)", Glyph: ObjectiveGlyph },
  kill: { label: "Kill", color: "var(--accent-coral)", Glyph: PickGlyph },
  game_start: { label: "Game start", color: "var(--accent-cyan)", Glyph: TimelineGlyph },
  game_end: { label: "Game end", color: "var(--text-muted)", Glyph: TimelineGlyph },
};

interface TournamentRow { id: string; title: string }
interface MacroFilters {
  tournamentId?: string;
  patch?: string;
  side?: "BLUE" | "RED" | "both";
  fromDate?: string;
  toDate?: string;
  gameNumber?: number;
}

export function MacroAtlas() {
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [tournaments, setTournaments] = useState<TournamentRow[]>([]);
  const [patches, setPatches] = useState<string[]>([]);
  const [teamId, setTeamId] = useState("NVX");
  const [filters, setFilters] = useState<MacroFilters>({ side: "both" });
  const [intervalMin, setIntervalMin] = useState(10);
  const [analysis, setAnalysis] = useState<MacroAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<{ id?: string; gameId: string; type: string; timestampSec: number; teamId: string | null; value?: number } | null>(null);
  const setSelectedOpponent = useWorkspaceStore((s) => s.setSelectedOpponent);

  useEffect(() => {
    apiFetch<TeamRow[]>("/api/teams").then((ts) => {
      const options = ts.filter((t) => t.id !== "SGT");
      setTeams(options);
      setTeamId((current) => options.some((team) => team.id === current) ? current : (options[0]?.id ?? ""));
    }).catch(() => setTeams([]));
    apiFetch<TournamentRow[]>("/api/tournaments").then(setTournaments).catch(() => setTournaments([]));
    apiFetch<{ patch: string }[]>("/api/series").then((rows) => {
      setPatches([...new Set(rows.map((s) => s.patch).filter((p) => p && p !== "unknown"))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
    }).catch(() => setPatches([]));
  }, []);

  const load = useCallback(() => {
    if (!teamId) {
      setLoading(false);
      return;
    }
    const params = new URLSearchParams();
    if (filters.tournamentId) params.set("tournamentId", filters.tournamentId);
    if (filters.patch) params.set("patch", filters.patch);
    if (filters.side && filters.side !== "both") params.set("side", filters.side);
    if (filters.fromDate) params.set("fromDate", filters.fromDate);
    if (filters.toDate) params.set("toDate", filters.toDate);
    if (filters.gameNumber) params.set("gameNumber", String(filters.gameNumber));
    setLoading(true);
    setError(null);
    apiFetch<MacroAnalysis>(`/api/macro/teams/${teamId}?${params.toString()}`)
      .then(setAnalysis)
      .catch((e: ApiClientError) => setError(e))
      .finally(() => setLoading(false));
  }, [teamId, filters]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  // Intervals are re-bucketed client-side from module gameIds? No — the API supplies
  // the default 10-min buckets; when the coach changes the boundary the UI recomputes
  // from timeline data (timestamps are present) and marks the source of truth.
  const customIntervals = useMemo(() => {
    if (!analysis) return [];
    const buckets: { label: string; from: number; to: number }[] = [];
    for (let i = 0; i < 4; i++) {
      buckets.push({ label: `${i * intervalMin}–${(i + 1) * intervalMin} min`, from: i * intervalMin * 60, to: (i + 1) * intervalMin * 60 });
    }
    buckets.push({ label: `${4 * intervalMin}+ min`, from: 4 * intervalMin * 60, to: Number.POSITIVE_INFINITY });
    return buckets.map((b) => {
      const agg = { dragons: 0, heralds: 0, barons: 0, turrets: 0, kills: 0, gamesContributing: 0 };
      const perGame = new Set<string>();
      for (const t of analysis.timeline) {
        let contributed = false;
        for (const e of t.events) {
          if (e.timestampSec < b.from || e.timestampSec >= b.to || e.teamId !== teamId) continue;
          contributed = true;
          if (e.type === "dragon") agg.dragons++;
          else if (e.type === "herald") agg.heralds++;
          else if (e.type === "baron") agg.barons++;
          else if (e.type === "turret") agg.turrets++;
          else if (e.type === "kill") agg.kills++;
        }
        if (contributed) perGame.add(t.gameId);
      }
      return { label: b.label, ...agg, gamesContributing: perGame.size };
    });
  }, [analysis, intervalMin, teamId]);

  const aggregateMode = analysis?.timelineMode === "aggregate" && (analysis.aggregateTimeline?.length ?? 0) > 0;
  const timedMode = analysis?.timelineMode === "timed" && analysis.timeline.some((game) => game.events.length > 0);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">Macro Atlas</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Strategic patterns behind the opponent&apos;s gameplay. Modules degrade independently when data is missing.</p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="macro-team" className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Team</label>
          <select
            id="macro-team"
            value={teamId}
            onChange={(e) => {
              setTeamId(e.target.value);
              setSelectedOpponent(e.target.value);
              setSelectedEvent(null);
            }}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text-primary)]"
          >
            {teams.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
      </header>

      <Panel title="Filters" subtitle="Denominators and timeline adapt to the filtered tournament, patch, side, date range and game number">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
            Tournament
            <select value={filters.tournamentId ?? ""} onChange={(e) => setFilters((f) => ({ ...f, tournamentId: e.target.value || undefined }))} className="cfg-select" aria-label="Tournament filter">
              <option value="">All tournaments</option>
              {tournaments.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
            Patch
            <select value={filters.patch ?? ""} onChange={(e) => setFilters((f) => ({ ...f, patch: e.target.value || undefined }))} className="cfg-select" aria-label="Patch filter">
              <option value="">All patches</option>
              {patches.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
            Side
            <select value={filters.side ?? "both"} onChange={(e) => setFilters((f) => ({ ...f, side: e.target.value as MacroFilters["side"] }))} className="cfg-select" aria-label="Side filter">
              <option value="both">Both sides</option>
              <option value="BLUE">Blue side</option>
              <option value="RED">Red side</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
            Game #
            <select value={filters.gameNumber ? String(filters.gameNumber) : ""} onChange={(e) => setFilters((f) => ({ ...f, gameNumber: e.target.value ? Number(e.target.value) : undefined }))} className="cfg-select" aria-label="Game number filter">
              <option value="">Any</option>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>Game {n}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
            From
            <input type="date" value={filters.fromDate ?? ""} onChange={(e) => setFilters((f) => ({ ...f, fromDate: e.target.value || undefined }))} className="cfg-select" aria-label="From date" />
          </label>
          <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
            To
            <input type="date" value={filters.toDate ?? ""} onChange={(e) => setFilters((f) => ({ ...f, toDate: e.target.value || undefined }))} className="cfg-select" aria-label="To date" />
          </label>
          {(filters.tournamentId || filters.patch || (filters.side && filters.side !== "both") || filters.fromDate || filters.toDate || filters.gameNumber) && (
            <button type="button" onClick={() => setFilters({ side: "both" })} className="min-h-[40px] px-2 text-xs font-medium text-[var(--accent-cyan)] hover:underline">
              Clear filters
            </button>
          )}
        </div>
      </Panel>

      {error ? (
        <ErrorState code={error.code} message={error.message} recovery={error.recovery} retryable={error.retryable} onRetry={load} />
      ) : loading || !analysis ? (
        <div className="grid gap-3 md:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <SkeletonBlock key={i} className="h-36" />)}</div>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatTile label="Games analyzed" value={analysis.gamesAnalyzed} detail={`${analysis.objectiveCoverage} with objective coverage`} />
            <StatTile label="Excluded games" value={analysis.excludedGames.length} detail="missing event coverage — shown, never estimated" tone="warn" />
            <StatTile label="Modules available" value={analysis.modules.filter((m) => m.status === "available").length} detail={`of ${analysis.modules.length} analytics modules`} tone="accent" />
            <StatTile label="Partial coverage" value={analysis.excludedGames.length > 0 ? "partial" : "complete"} detail={analysis.excludedGames.length > 0 ? "draft stats complete, macro partial" : "all metrics fully covered"} tone="violet" />
          </section>
          <p className="font-mono text-[10px] text-[var(--text-muted)]">
            Scope: {analysis.scope.tournamentId ?? "all tournaments"} · patch {analysis.scope.patch ?? "all patches"} · side {analysis.scope.side} · dates {analysis.scope.fromDate ?? "any"} → {analysis.scope.toDate ?? "any"} · game {analysis.scope.gameNumber ?? "any"} · {analysis.label}
          </p>

          {/* Objective modules */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {analysis.modules.map((m) => (
              <article key={m.id} className={`rounded-xl border p-4 ${m.status === "available" ? "border-[var(--border-subtle)] bg-[var(--surface-1)]/80" : "border-dashed border-[var(--border-subtle)] bg-transparent"}`}>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-medium text-[var(--text-primary)]">{m.title}</h3>
                  {m.status === "available" && m.stat ? (
                    <ConfidenceBadge strength={m.stat.strength} sampleSize={m.stat.denominator} />
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--text-disabled)] px-2 py-0.5 text-[10px] text-[var(--text-muted)]">
                      <RiskGlyph size={11} /> Unavailable
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">{m.description}</p>
                {m.status === "available" && m.stat ? (
                  <div className="mt-3">
                    <div className="flex items-end justify-between">
                      <span className="tnum text-3xl font-semibold text-[var(--accent-cyan)]">
                        {m.stat.unit === "seconds"
                          ? `${Math.round(m.stat.value ?? 0)}s`
                          : m.stat.unit === "count"
                            ? String(m.stat.value ?? 0)
                            : formatPct(m.stat.value)}
                      </span>
                      <span className="tnum text-[11px] text-[var(--text-muted)]">{m.stat.numerator}/{m.stat.denominator}</span>
                    </div>
                    {m.stat.confidence && (
                      <div className="mt-2">
                        <div className="relative h-1.5 rounded-full bg-[var(--surface-3)]">
                          <div
                            className="absolute h-1.5 rounded-full signal-gradient"
                            style={{ left: `${m.stat.confidence.lower * 100}%`, width: `${(m.stat.confidence.upper - m.stat.confidence.lower) * 100}%` }}
                          />
                        </div>
                        <p className="tnum mt-1 text-[10px] text-[var(--text-muted)]">Wilson 95%: {formatPct(m.stat.confidence.lower)} – {formatPct(m.stat.confidence.upper)}</p>
                      </div>
                    )}
                    {m.supportingStat && (
                      <p className="tnum mt-2 text-[11px] text-[var(--text-secondary)]">
                        {m.supportingLabel ?? "Supporting"}: {m.supportingStat.numerator}/{m.supportingStat.denominator} ({formatPct(m.supportingStat.value)})
                      </p>
                    )}
                    {Object.keys(m.patchDistribution).length > 0 && (
                      <p className="mt-1.5 font-mono text-[10px] text-[var(--text-muted)]">
                        Patch split: {Object.entries(m.patchDistribution).sort(([a], [b]) => a.localeCompare(b)).map(([patch, count]) => `${patch} ×${count}`).join(" · ")}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="mt-3 rounded-md border border-[var(--accent-amber)]/30 bg-[var(--accent-amber)]/5 px-3 py-2 text-[11px] leading-relaxed text-[var(--accent-amber)]">
                    {m.unavailableReason}
                  </p>
                )}
              </article>
            ))}
          </div>

          {/* Interval breakdown (configurable) */}
          {aggregateMode ? (
            <Panel
              title="Objective breakdown by game"
              subtitle="Per-game aggregate objectives from the GRID snapshot — time-window buckets require event timestamps the provider does not supply"
            >
              <div className="scroll-x overflow-x-auto" role="region" aria-label="Objective breakdown by game, scrollable horizontally" tabIndex={0}>
                <table className="w-full min-w-[720px] text-left text-xs">
                  <thead className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    <tr>
                      <th className="pb-2 pr-4 font-medium">Game</th>
                      <th className="pb-2 pr-4 font-medium">Team</th>
                      <th className="pb-2 pr-4 text-right font-medium">Kills</th>
                      <th className="pb-2 pr-4 text-right font-medium">Gold</th>
                      <th className="pb-2 pr-4 text-right font-medium">Dragons</th>
                      <th className="pb-2 pr-4 text-right font-medium">Heralds</th>
                      <th className="pb-2 pr-4 text-right font-medium">Barons</th>
                      <th className="pb-2 pr-4 text-right font-medium">Turrets</th>
                      <th className="pb-2 text-right font-medium">First objectives</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] font-mono">
                    {(analysis.aggregateTimeline ?? []).flatMap((game) =>
                      game.teams.map((team) => {
                        const firsts = [
                          team.firstDragon ? "Drake" : null,
                          team.firstHerald ? "Herald" : null,
                          team.firstBaron ? "Baron" : null,
                          team.firstTurret ? "Turret" : null,
                        ].filter(Boolean).join(" · ") || "—";
                        return (
                          <tr key={`${game.gameId}:${team.teamId}`}>
                            <td className="py-2 pr-4 text-[var(--text-primary)]">G{game.gameNumber} · {game.patch !== "unknown" ? game.patch : "—"} · {game.durationSec !== null ? `${Math.round(game.durationSec / 60)}m` : "—"}</td>
                            <td className="py-2 pr-4 text-[var(--text-secondary)]">
                              {team.teamId} <span className="text-[var(--text-muted)]">{team.teamId === game.blueTeamId ? "blue" : "red"}{team.teamId === game.winnerTeamId ? " · win" : ""}</span>
                            </td>
                            <td className="tnum py-2 pr-4 text-right text-[var(--accent-coral)]">{team.kills ?? "—"}</td>
                            <td className="tnum py-2 pr-4 text-right text-[var(--text-secondary)]">{team.netWorth !== null ? team.netWorth.toLocaleString() : "—"}</td>
                            <td className="tnum py-2 pr-4 text-right text-[var(--accent-green)]">{team.dragons}</td>
                            <td className="tnum py-2 pr-4 text-right text-[var(--accent-violet)]">{team.heralds}</td>
                            <td className="tnum py-2 pr-4 text-right text-[var(--accent-amber)]">{team.barons}</td>
                            <td className="tnum py-2 pr-4 text-right text-[var(--accent-cyan)]">{team.turrets}</td>
                            <td className="py-2 text-right text-[10px] text-[var(--text-muted)]">{firsts}</td>
                          </tr>
                        );
                      }),
                    )}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                First-objective flags come from GRID <code className="font-mono">completedFirst</code>. Older series without that field show counts without first flags; no timestamps were invented.
              </p>
            </Panel>
          ) : (
          <Panel
            title="Interval breakdown"
            subtitle="Configurable boundaries; calculations respect actual game timestamps"
            actions={
              <label className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                Interval
                <select
                  value={intervalMin}
                  onChange={(e) => setIntervalMin(Number(e.target.value))}
                  className="min-h-[44px] rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text-primary)]"
                  aria-label="Interval length"
                >
                  {[5, 10, 15].map((v) => (
                    <option key={v} value={v}>{v} min</option>
                  ))}
                </select>
              </label>
            }
          >
            <div className="scroll-x overflow-x-auto" role="region" aria-label="Objective breakdown, scrollable horizontally" tabIndex={0}>
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  <tr>
                    <th className="pb-2 pr-4 font-medium">Window</th>
                    <th className="pb-2 pr-4 text-right font-medium">Dragons</th>
                    <th className="pb-2 pr-4 text-right font-medium">Heralds</th>
                    <th className="pb-2 pr-4 text-right font-medium">Barons</th>
                    <th className="pb-2 pr-4 text-right font-medium">Turrets</th>
                    <th className="pb-2 pr-4 text-right font-medium">Kills</th>
                    <th className="pb-2 text-right font-medium">Games</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] font-mono">
                  {customIntervals.map((b) => (
                    <tr key={b.label}>
                      <td className="py-2 pr-4 text-[var(--text-primary)]">{b.label}</td>
                      <td className="tnum py-2 pr-4 text-right text-[var(--accent-green)]">{b.dragons}</td>
                      <td className="tnum py-2 pr-4 text-right text-[var(--accent-violet)]">{b.heralds}</td>
                      <td className="tnum py-2 pr-4 text-right text-[var(--accent-amber)]">{b.barons}</td>
                      <td className="tnum py-2 pr-4 text-right text-[var(--accent-cyan)]">{b.turrets}</td>
                      <td className="tnum py-2 pr-4 text-right text-[var(--accent-coral)]">{b.kills}</td>
                      <td className="tnum py-2 text-right text-[var(--text-muted)]">{b.gamesContributing}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          )}

          {/* Strategic sequences */}
          <Panel
            title="Strategic sequences"
            subtitle="Recurring ordered event patterns from recorded team events — correlation only, never causation"
          >
            {!analysis.sequences || analysis.sequences.length === 0 ? (
              <EmptyState
                title="No sequences detected"
                message="No documented event pattern occurred in at least two eligible games for this team under the current filters."
              />
            ) : (
              <div className="scroll-x overflow-x-auto rounded-lg border border-[var(--border-subtle)]" role="region" aria-label="Strategic sequences, scrollable horizontally" tabIndex={0}>
                <table className="w-full min-w-[520px] text-left text-xs">
                  <thead className="bg-[var(--surface-2)] text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    <tr>
                      <th className="px-3 py-2 font-medium">Pattern</th>
                      <th className="px-3 py-2 text-right font-medium">Occurrences</th>
                      <th className="px-3 py-2 font-medium">Games</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {analysis.sequences.map((sequence) => (
                      <tr key={sequence.pattern.join(">")}>
                        <td className="px-3 py-2 font-mono text-[var(--text-primary)]">{sequence.pattern.join(" → ")}</td>
                        <td className="tnum px-3 py-2 text-right text-[var(--text-primary)]">{sequence.occurrences}</td>
                        <td className="px-3 py-2 font-mono text-[10px] text-[var(--text-muted)]">{sequence.gameIds.join(", ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-2 text-[11px] text-[var(--text-muted)]">
              Minimum observation threshold: 2 games. Sequences describe recorded order only — they do not imply causation or predict outcomes.
            </p>
          </Panel>

          {/* Macro timeline */}
          <Panel
            title="Macro timeline"
            subtitle={aggregateMode
              ? "Provider aggregate objective snapshot per game — first-objective flags and counts, without fabricated timestamps"
              : "Recorded objective events per game. Click any glyph for the detail panel."}
          >
            {aggregateMode ? (
              <div className="flex flex-col gap-3">
                {(analysis.aggregateTimeline ?? []).map((g) => (
                  <div key={g.gameId} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/40 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-[11px] text-[var(--text-secondary)]">
                        Game {g.gameNumber} · {g.patch !== "unknown" ? `patch ${g.patch}` : "patch unknown"} · {g.durationSec !== null ? `${Math.round(g.durationSec / 60)} min` : "duration unknown"}
                      </p>
                      <p className="font-mono text-[10px] text-[var(--text-muted)]">
                        {g.blueTeamId} (blue) vs {g.redTeamId} (red)
                      </p>
                    </div>
                    <div className="mt-2 grid gap-2 md:grid-cols-2">
                      {g.teams.map((team) => {
                        const chips = [
                          { label: "Dragons", value: team.dragons, first: team.firstDragon, color: "var(--accent-green)", glyph: <DragonGlyph size={12} /> },
                          { label: "Heralds", value: team.heralds, first: team.firstHerald, color: "var(--accent-violet)", glyph: <HeraldGlyph size={12} /> },
                          { label: "Barons", value: team.barons, first: team.firstBaron, color: "var(--accent-amber)", glyph: <BaronGlyph size={12} /> },
                          { label: "Turrets", value: team.turrets, first: team.firstTurret, color: "var(--accent-cyan)", glyph: <ObjectiveGlyph size={12} /> },
                        ];
                        return (
                          <div key={team.teamId} className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)]/60 px-3 py-2">
                            <p className="text-[11px] font-medium text-[var(--text-primary)]">
                              {team.teamId}{" "}
                              <span className="font-normal text-[var(--text-muted)]">
                                {team.teamId === g.blueTeamId ? "blue" : "red"}{team.teamId === g.winnerTeamId ? " · winner" : ""}
                              </span>
                            </p>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {chips.map((chip) => (
                                <span
                                  key={chip.label}
                                  title={`${chip.label}: ${chip.value}${chip.first ? " — first in game" : ""}`}
                                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] ${chip.first ? "border-current" : "border-[var(--border-subtle)]"}`}
                                  style={{ color: chip.value > 0 || chip.first ? chip.color : "var(--text-disabled)" }}
                                >
                                  {chip.glyph}{chip.label} {chip.value}{chip.first ? " · 1st" : ""}
                                </span>
                              ))}
                            </div>
                            <p className="tnum mt-1.5 font-mono text-[10px] text-[var(--text-muted)]">
                              Kills {team.kills ?? "—"} · Gold {team.netWorth !== null ? team.netWorth.toLocaleString() : "—"} · Structures {team.structuresDestroyed ?? "—"}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : !timedMode ? (
              <EmptyState
                title="No timed macro events"
                message="No games with timestamped objective events match the current filters."
                action={<button type="button" onClick={() => setFilters({ side: "both" })} className="min-h-[44px] rounded-md border border-[var(--border-active)] px-3 text-xs font-medium text-[var(--text-primary)]">Clear filters</button>}
              />
            ) : analysis.timeline.length === 0 ? (
              <EmptyState
                title="No macro events"
                message="No games with objective coverage match the current filters."
                action={<button type="button" onClick={() => setFilters({ side: "both" })} className="min-h-[44px] rounded-md border border-[var(--border-active)] px-3 text-xs font-medium text-[var(--text-primary)]">Clear filters</button>}
              />
            ) : (
              <div className="flex flex-col gap-5">
                {analysis.timeline.map((g) => {
                  const events = g.events;
                  return (
                    <div key={g.gameId}>
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <p className="font-mono text-[11px] text-[var(--text-secondary)]">
                          {g.gameId} · patch {g.patch} · {Math.round(g.durationSec / 60)} min
                        </p>
                        <p className="font-mono text-[10px] text-[var(--text-muted)]">
                          {g.blueTeamId} (blue) vs {g.redTeamId} (red)
                        </p>
                      </div>
                      <div className="relative h-14 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/50 sm:h-12">
                        <div className="absolute inset-x-3 top-1/2 h-px bg-[var(--border-active)]" />
                        {events.map((e) => {
                          const meta = EVENT_META[e.type];
                          if (!meta) return null;
                          // Clamp to the bar: some recorded events sit past the
                          // game clock; they must never push the page wider.
                          const ratio = Math.min(Math.max(e.timestampSec / g.durationSec, 0), 1);
                          const left = 2 + ratio * 96;
                          return (
                            <button
                              key={e.id}
                              type="button"
                              onClick={() => setSelectedEvent({ id: e.id, gameId: g.gameId, type: e.type, timestampSec: e.timestampSec, teamId: e.teamId, value: e.value })}
                              title={`${meta.label} · ${Math.floor(e.timestampSec / 60)}:${String(e.timestampSec % 60).padStart(2, "0")}`}
                              aria-label={`${meta.label} at ${Math.floor(e.timestampSec / 60)} minutes in ${g.gameId}`}
                              className="absolute top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border border-transparent bg-[var(--bg-void)] p-1.5 transition-transform hover:scale-125 focus-visible:scale-125"
                              style={{ left: `${left}%`, color: meta.color }}
                            >
                              <meta.Glyph size={15} />
                            </button>
                          );
                        })}
                        {[0, 5, 10, 15, 20, 25, 30, 35].filter((m) => m * 60 < g.durationSec).map((m) => (
                          <span key={m} className="tnum absolute bottom-0 -translate-x-1/2 font-mono text-[8px] text-[var(--text-muted)]" style={{ left: `${2 + ((m * 60) / g.durationSec) * 96}%` }}>
                            {m}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          {/* Event detail panel */}
          {selectedEvent && (
            <Panel title="Event detail" actions={<button type="button" onClick={() => setSelectedEvent(null)} className="min-h-[36px] px-2 text-xs font-medium text-[var(--accent-cyan)] hover:underline">Close</button>}>
              <dl className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
                {(() => {
                  const meta = EVENT_META[selectedEvent.type];
                  const game = analysis.timeline.find((t) => t.gameId === selectedEvent.gameId);
                  const sec = selectedEvent.timestampSec;
                  const mmss = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
                  return (
                    <>
                      <Detail k="Event" v={<span className="inline-flex items-center gap-1.5" style={{ color: meta?.color }}>{meta && <meta.Glyph size={14} />}{meta?.label ?? selectedEvent.type}</span>} />
                      <Detail k="Timestamp" v={<span className="tnum font-mono">{mmss} ({sec}s)</span>} />
                      <Detail k="Game" v={<span className="font-mono">{selectedEvent.gameId}</span>} />
                      <Detail k="Series" v={<span className="font-mono">{game?.seriesId ?? "—"}</span>} />
                      <Detail k="Teams involved" v={game ? `${game.blueTeamId} vs ${game.redTeamId}` : "—"} />
                      <Detail k="Securing side" v={selectedEvent.teamId ?? "neutral"} />
                      <Detail
                        k="Supporting values"
                        v={
                          selectedEvent.type === "turret" && selectedEvent.value
                            ? `turret tier ${selectedEvent.value}`
                            : selectedEvent.type === "kill"
                              ? `${selectedEvent.value ?? 1} recorded kill${(selectedEvent.value ?? 1) === 1 ? "" : "s"}`
                              : selectedEvent.type === "game_start" || selectedEvent.type === "game_end"
                                ? "match clock boundary"
                                : selectedEvent.value
                                  ? `recorded value ${selectedEvent.value}`
                                  : "event recorded"
                        }
                      />
                      <Detail k="Source" v={analysis.provider === "fixture" ? "Fixture event timeline (labelled synthetic)" : "GRID historical series — normalized provider adapter"} />
                      <Detail k="Data availability" v={game && game.events.length > 0 ? `Objective events recorded for ${game.gameId}` : "No objective events recorded for this game"} />
                    </>
                  );
                })()}
              </dl>
              <p className="mt-3 flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                <TimelineGlyph size={13} />
                Objective conclusions derive from event sequences, never from the final match winner alone.
              </p>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}

function Detail({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">{k}</dt>
      <dd className="mt-0.5 text-xs text-[var(--text-secondary)]">{v}</dd>
    </div>
  );
}
