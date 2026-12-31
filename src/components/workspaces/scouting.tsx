"use client";

/**
 * Opponent Intelligence workspace (PRD D3): team directory, filters, profiles,
 * signature tendencies with evidence, and observed-fact vs interpretation briefs.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useWorkspaceStore } from "@/store/workspace";
import { Panel, StatTile, ConfidenceBadge, EvidenceChip, EmptyState, SkeletonBlock, ErrorState } from "@/components/common/primitives";
import { ROLE_GLYPHS, RadarGlyph, BanGlyph, PickGlyph, RiskGlyph } from "@/components/icons/seriesight-icons";
import type { ChampionUsage, OpponentSummary } from "@/domain/analytics/scouting-context";
import type { Insight, Player, Series } from "@/domain/types";
import { formatPct } from "@/domain/analytics/stats";
import { OpponentProfileSkeleton } from "@/components/common/skeletons";

export interface ScoutingFiltersLike {
  tournamentId?: string;
  patch?: string;
  side?: "BLUE" | "RED" | "both";
  gameNumber?: number;
  fromDate?: string;
  toDate?: string;
  role?: "TOP" | "JUNGLE" | "MID" | "BOT" | "SUPPORT" | "all";
  championId?: string;
}

interface TeamRow { id: string; name: string; shortName: string; region: string; isOurTeam: boolean }
interface Profile {
  provider: "fixture" | "grid";
  label: string;
  team: { id: string; name: string; shortName: string; region: string; roster: Player[] };
  isOurTeam: boolean;
  summary: OpponentSummary;
  usage: ChampionUsage[];
  insights: Insight[];
  briefing?: { mostImportant: Insight[]; alternativeResponses: string[]; insufficientEvidence: string[] };
  players: { playerId: string; handle: string; role: string; flexRoles: string[]; games: number; champions: { championId: string; displayName: string; picks: number; pickRate: number | null }[] }[];
  sideSplit: { BLUE: number; RED: number };
  evidenceCount: number;
}
interface TournamentRow { id: string; title: string }
interface ChampionRow { id: string; displayName: string }
interface Trends {
  crossGame: { gameNumber: number; games: number; topChampions: { championId: string; picks: number }[] }[];
  repeatedCompositions: { championIds: string[]; occurrences: number; gameIds: string[] }[];
  macro: { objectiveCoverage: number; excludedGames: number };
}
interface Fingerprint {
  sample: { games: number; drafts: number };
  signatureChampions: { championId: string; displayName: string; picks: number; bans: number; eligibleGames: number; pickRate: number | null; banRate: number | null }[];
  firstRotationPriority: { championId: string; displayName: string; firstRotationPicks: number; eligibleGames: number } | null;
  banPriority: { championId: string; displayName: string; bans: number; eligibleGames: number } | null;
  sideTendency: { blueGames: number; redGames: number; blueShare: number | null };
  limitations: string[];
}
interface PatchComparison {
  basePatch: string;
  targetPatch: string;
  baseGames: number;
  targetGames: number;
  changes: {
    championId: string;
    displayName: string;
    base: { picks: number; bans: number; pickRate: number | null; banRate: number | null };
    target: { picks: number; bans: number; pickRate: number | null; banRate: number | null };
    pickRateDelta: number | null;
    banRateDelta: number | null;
  }[];
}
interface WatchItem { id: string; teamId: string; label: string; createdAt: string }

const CHAMPION_USAGE_LIMIT = 10;

export function OpponentIntelligence() {
  const [teams, setTeams] = useState<TeamRow[] | null>(null);
  const [tournaments, setTournaments] = useState<TournamentRow[] | null>(null);
  const [series, setSeries] = useState<Series[] | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [filters, setFilters] = useState<ScoutingFiltersLike>({ side: "both" });
  const [profile, setProfile] = useState<Profile | null>(null);
  const [trends, setTrends] = useState<Trends | null>(null);
  const [fingerprint, setFingerprint] = useState<Fingerprint | null>(null);
  const [champions, setChampions] = useState<ChampionRow[]>([]);
  const [cmpBase, setCmpBase] = useState("");
  const [cmpTarget, setCmpTarget] = useState("");
  const [comparison, setComparison] = useState<PatchComparison | null>(null);
  const [cmpLoading, setCmpLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [openInsight, setOpenInsight] = useState<Insight | null>(null);
  const [watchlist, setWatchlist] = useState<WatchItem[]>([]);
  const [watchOnly, setWatchOnly] = useState(false);
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  useEffect(() => {
    apiFetch<TeamRow[]>("/api/teams").then((rows) => {
      setTeams(rows);
      setSelected((current) => rows.some((team) => team.id === current) ? current : rows[0]?.id ?? "");
    }).catch(() => setTeams([]));
    apiFetch<TournamentRow[]>("/api/tournaments").then(setTournaments).catch(() => setTournaments([]));
    apiFetch<Series[]>("/api/series").then(setSeries).catch(() => setSeries([]));
    apiFetch<{ watchlist: WatchItem[] }>("/api/watchlist").then((data) => setWatchlist(data.watchlist)).catch(() => setWatchlist([]));
    apiFetch<{ champions: ChampionRow[] }>("/api/champions").then((data) => setChampions(data.champions)).catch(() => setChampions([]));
  }, []);

  const loadProfile = useCallback(() => {
    if (!selected) return;
    const params = new URLSearchParams();
    if (filters.tournamentId) params.set("tournamentId", filters.tournamentId);
    if (filters.patch) params.set("patch", filters.patch);
    if (filters.side && filters.side !== "both") params.set("side", filters.side);
    if (filters.gameNumber) params.set("gameNumber", String(filters.gameNumber));
    if (filters.fromDate) params.set("fromDate", filters.fromDate);
    if (filters.toDate) params.set("toDate", filters.toDate);
    if (filters.role && filters.role !== "all") params.set("role", filters.role);
    if (filters.championId) params.set("championId", filters.championId);
    setLoading(true);
    setError(null);
    Promise.all([
      apiFetch<Profile>(`/api/scouting/opponents/${selected}?${params.toString()}`),
      apiFetch<Omit<Trends, "macro"> & { macro: Trends["macro"] }>(`/api/scouting/opponents/${selected}/trends?${params.toString()}`).catch(() => null),
      apiFetch<Fingerprint>(`/api/scouting/opponents/${selected}/fingerprint?${params.toString()}`).catch(() => null),
    ])
      .then(([p, t, f]) => {
        setProfile(p);
        setTrends(t);
        setFingerprint(f);
        setComparison(null);
        setOpenInsight(p.insights[0] ?? null);
      })
      .catch((e: ApiClientError) => setError(e))
      .finally(() => setLoading(false));
  }, [selected, filters]);

  useEffect(() => {
    const t = setTimeout(loadProfile, 0);
    return () => clearTimeout(t);
  }, [loadProfile]);

  const watchedIds = useMemo(() => new Set(watchlist.map((w) => w.teamId)), [watchlist]);
  const filteredTeams = useMemo(() => {
    if (!teams) return [];
    const q = query.trim().toLowerCase();
    return teams.filter(
      (t) =>
        (!watchOnly || watchedIds.has(t.id)) &&
        (!q || t.name.toLowerCase().includes(q) || t.shortName.toLowerCase().includes(q)),
    );
  }, [teams, query, watchOnly, watchedIds]);

  const toggleWatch = async (team: TeamRow) => {
    const existing = watchlist.find((w) => w.teamId === team.id);
    try {
      if (existing) {
        await apiFetch<{ removed: boolean }>(`/api/watchlist/${existing.id}`, { method: "DELETE" });
        setWatchlist((prev) => prev.filter((w) => w.id !== existing.id));
        pushToast(`${team.name} removed from the watchlist.`);
      } else {
        const result = await apiFetch<{ item: WatchItem }>("/api/watchlist", {
          method: "POST",
          body: JSON.stringify({ teamId: team.id, label: team.name }),
        });
        setWatchlist((prev) => [...prev.filter((w) => w.teamId !== team.id), result.item]);
        pushToast(`${team.name} added to the watchlist.`);
      }
    } catch (e) {
      pushToast(e instanceof ApiClientError ? e.message : "Could not update the watchlist.", "error");
    }
  };

  // Patches derive from the dataset — no hardcoded values on this screen.
  const patches = useMemo(() => Array.from(new Set((series ?? []).map((s) => s.patch).filter((p) => p && p !== "unknown"))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [series]);

  const comparePatches = async () => {
    if (!cmpBase || !cmpTarget) {
      pushToast("Choose both a base patch and a target patch.", "warn");
      return;
    }
    setCmpLoading(true);
    try {
      const params = new URLSearchParams({ basePatch: cmpBase, targetPatch: cmpTarget });
      if (filters.tournamentId) params.set("tournamentId", filters.tournamentId);
      if (filters.side && filters.side !== "both") params.set("side", filters.side);
      const result = await apiFetch<PatchComparison>(`/api/scouting/opponents/${selected}/patch-compare?${params.toString()}`);
      setComparison(result);
    } catch (e) {
      pushToast(e instanceof ApiClientError ? e.message : "Could not compare patches.", "error");
    } finally {
      setCmpLoading(false);
    }
  };
  const filteredSeries = useMemo(() => {
    if (!series) return [];
    return series.filter((s) => (s.teamAId === selected || s.teamBId === selected) && (!filters.tournamentId || s.tournamentId === filters.tournamentId));
  }, [series, selected, filters.tournamentId]);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">Opponent Intelligence</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Turn tournament history into structured opponent profiles. Every tendency links to its evidence.</p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="team-search" className="sr-only">Search team directory</label>
          <input
            id="team-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search teams…"
            className="min-h-[44px] w-full rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] sm:w-48"
          />
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_1fr]">
        {/* Team directory */}
        <Panel title="Team directory" subtitle={`${filteredTeams.length} teams`}>
          {watchlist.length > 0 && (
            <button
              type="button"
              onClick={() => setWatchOnly((v) => !v)}
              aria-pressed={watchOnly}
              className={`mb-2 min-h-[36px] w-full rounded-md border px-3 text-[11px] font-medium transition-colors ${
                watchOnly
                  ? "border-[var(--accent-cyan)] bg-[var(--accent-cyan)]/10 text-[var(--accent-cyan)]"
                  : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {watchOnly ? `Showing watchlist only (${watchlist.length})` : `Watchlist only (${watchlist.length})`}
            </button>
          )}
          <ul className="flex max-h-[420px] flex-col gap-1 overflow-y-auto" role="listbox" aria-label="Teams">
            {filteredTeams.map((t) => {
              const watched = watchedIds.has(t.id);
              return (
                <li key={t.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected === t.id}
                    onClick={() => setSelected(t.id)}
                    className={`flex min-w-0 flex-1 items-center justify-between rounded-md px-3 py-2 text-left transition-colors ${
                      selected === t.id ? "bg-[var(--surface-3)] text-[var(--text-primary)]" : "text-[var(--text-secondary)] hover:bg-[var(--surface-2)]"
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{t.name}</span>
                      <span className="block font-mono text-[10px] text-[var(--text-muted)]">{t.shortName} · {t.region}{t.isOurTeam ? " · our squad" : ""}</span>
                    </span>
                    <RadarGlyph size={14} />
                  </button>
                  {!t.isOurTeam && (
                    <button
                      type="button"
                      onClick={() => void toggleWatch(t)}
                      aria-pressed={watched}
                      aria-label={watched ? `Unwatch ${t.name}` : `Watch ${t.name}`}
                      className={`shrink-0 rounded-md border px-2 py-1.5 text-[10px] font-medium transition-colors ${
                        watched
                          ? "border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan)]/10 text-[var(--accent-cyan)]"
                          : "border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {watched ? "Watching" : "Watch"}
                    </button>
                  )}
                </li>
              );
            })}
            {filteredTeams.length === 0 && (
              <li className="flex flex-wrap items-center gap-2 px-3 py-4 text-xs text-[var(--text-muted)]">
                {watchOnly ? "No watched opponents yet — add one from the team directory." : `No opponents match “${query}”.`}
                <button type="button" onClick={() => { setQuery(""); setWatchOnly(false); }} className="rounded border border-[var(--border-active)] px-2 py-1 text-[var(--text-primary)]">Clear search & watch filter</button>
              </li>
            )}
          </ul>
        </Panel>

        <div className="flex min-w-0 flex-col gap-6">
          {/* Filters */}
          <Panel title="Match history filters" subtitle="Denominators adapt to the filtered eligible games">
            <div className="flex flex-wrap items-center gap-3">
              <FilterSelect
                label="Tournament"
                value={filters.tournamentId ?? ""}
                onChange={(v) => setFilters((f) => ({ ...f, tournamentId: v || undefined }))}
                options={[["", "All tournaments"], ...(tournaments ?? []).map((t) => [t.id, t.title] as [string, string])]}
              />
              <FilterSelect
                label="Patch"
                value={filters.patch ?? ""}
                onChange={(v) => setFilters((f) => ({ ...f, patch: v || undefined }))}
                options={[["", "All patches"], ...patches.map((p) => [p, p] as [string, string])]}
              />
              <FilterSelect
                label="Side"
                value={filters.side ?? "both"}
                onChange={(v) => setFilters((f) => ({ ...f, side: v as "BLUE" | "RED" | "both" }))}
                options={[["both", "Both sides"], ["BLUE", "Blue side"], ["RED", "Red side"]]}
              />
              <FilterSelect
                label="Game #"
                value={filters.gameNumber ? String(filters.gameNumber) : ""}
                onChange={(v) => setFilters((f) => ({ ...f, gameNumber: v ? Number(v) : undefined }))}
                options={[["", "Any"], ["1", "Game 1"], ["2", "Game 2"], ["3", "Game 3"], ["4", "Game 4"], ["5", "Game 5"]]}
              />
              <FilterSelect
                label="Role"
                value={filters.role ?? "all"}
                onChange={(v) => setFilters((f) => ({ ...f, role: v as ScoutingFiltersLike["role"] }))}
                options={[["all", "All roles"], ["TOP", "TOP"], ["JUNGLE", "JUNGLE"], ["MID", "MID"], ["BOT", "BOT"], ["SUPPORT", "SUPPORT"]]}
              />
              <FilterSelect
                label="Champion"
                value={filters.championId ?? ""}
                onChange={(v) => setFilters((f) => ({ ...f, championId: v || undefined }))}
                options={[["", "All champions"], ...champions.map((c) => [c.id, c.displayName] as [string, string])]}
              />
              <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                From
                <input
                  type="date"
                  value={filters.fromDate ?? ""}
                  onChange={(e) => setFilters((f) => ({ ...f, fromDate: e.target.value || undefined }))}
                  className="min-h-[40px] rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                To
                <input
                  type="date"
                  value={filters.toDate ?? ""}
                  onChange={(e) => setFilters((f) => ({ ...f, toDate: e.target.value || undefined }))}
                  className="min-h-[40px] rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </label>
              {(filters.tournamentId || filters.patch || (filters.side && filters.side !== "both") || filters.gameNumber || filters.fromDate || filters.toDate || (filters.role && filters.role !== "all") || filters.championId) && (
                <button type="button" onClick={() => setFilters({ side: "both" })} className="min-h-[44px] px-2 text-xs font-medium text-[var(--accent-cyan)] hover:underline">
                  Clear filters
                </button>
              )}
            </div>
          </Panel>

          {error ? (
            <ErrorState code={error.code} message={error.message} recovery={error.recovery} retryable={error.retryable} onRetry={loadProfile} />
          ) : loading || !profile ? (
            <OpponentProfileSkeleton />
          ) : (
            <>
              {/* Team profile */}
              <section aria-label="Team profile" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
                <StatTile label="Series record" value={`${profile.summary.record.wins}–${profile.summary.record.losses}`} detail="within selected dataset" />
                <StatTile label="Games analyzed" value={profile.summary.gamesAnalyzed} detail={`${profile.summary.eligibleGames} draft-eligible`} tone="accent" />
                <StatTile label="Blue side" value={profile.sideSplit.BLUE} detail={`${Math.round((profile.sideSplit.BLUE / Math.max(1, profile.summary.gamesAnalyzed)) * 100)}% of games`} />
                <StatTile label="Red side" value={profile.sideSplit.RED} detail={`${Math.round((profile.sideSplit.RED / Math.max(1, profile.summary.gamesAnalyzed)) * 100)}% of games`} />
                <StatTile label="Objective coverage" value={profile.summary.coverage.objectives} detail="games with event timelines" tone="violet" />
                <StatTile label="Evidence records" value={profile.evidenceCount} detail="behind this profile" />
              </section>

              <p className="font-mono text-[10px] text-[var(--text-muted)]">
                Team profile: {profile.team.name} ({profile.team.shortName}) · region {profile.team.region || "unknown"} · roster {profile.team.roster.length > 0 ? profile.team.roster.map((p) => p.handle).join(", ") : "not attributed"}
              </p>

              {profile.briefing && (
                <Panel title="Strategic briefing" subtitle="Automatically organized from filtered observations — observed facts, alternative responses and insufficient-evidence areas">
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-cyan)]">Most important tendencies</p>
                      {profile.briefing.mostImportant.length === 0 ? (
                        <p className="mt-2 text-xs text-[var(--text-muted)]">No qualifying tendency reached the reporting threshold.</p>
                      ) : (
                        <ul className="mt-2 space-y-2">
                          {profile.briefing.mostImportant.map((item) => (
                            <li key={item.id} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 p-2.5">
                              <p className="text-xs font-medium text-[var(--text-primary)]">{item.title}</p>
                              <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">{item.observation}</p>
                              <div className="mt-1.5 flex items-center justify-between gap-2">
                                <span className="font-mono text-[10px] text-[var(--text-muted)]">{item.side} · {item.patchContext} · sample {item.metric.sampleSize}</span>
                                <EvidenceChip evidenceId={item.evidenceId} compact />
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-violet)]">Alternative responses</p>
                      <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {profile.briefing.alternativeResponses.map((item) => <li key={item}>{item}</li>)}
                      </ul>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-amber)]">Insufficient evidence areas</p>
                      <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {profile.briefing.insufficientEvidence.map((item) => (
                          <li key={item} className="flex items-start gap-1.5"><RiskGlyph size={13} /> {item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </Panel>
              )}

              {/* Series history */}
              <Panel title="Series in dataset" subtitle={`Click a series to see its games against ${profile.team.shortName}`}>
                <ul className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                  {filteredSeries.map((s) => (
                    <li key={s.id} className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 py-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
                      {s.id} · {s.format} · patch {s.patch}
                      {s.fearless !== "none" && <span className="ml-1.5 text-[var(--accent-violet)]">{s.fearless}</span>}
                    </li>
                  ))}
                  {filteredSeries.length === 0 && (
                    <li className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                      No series for this opponent under the current tournament filter.
                      <button type="button" onClick={() => setFilters({ side: "both" })} className="rounded border border-[var(--border-active)] px-2 py-1 text-[var(--text-primary)]">Clear filters</button>
                    </li>
                  )}
                </ul>
              </Panel>

              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                {/* Champion selection frequency */}
                <Panel title="Champion selection frequency" subtitle={`Top ${CHAMPION_USAGE_LIMIT} by combined pick+ban weight · denominator = eligible games`}>
                  <div className="scroll-x overflow-x-auto rounded-lg border border-[var(--border-subtle)]" role="region" aria-label="Pick frequency table, scrollable horizontally" tabIndex={0}>
                    <table className="w-full min-w-[560px] text-left text-xs">
                      <thead className="bg-[var(--surface-2)] text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        <tr>
                          <th className="px-3 py-2 font-medium">Champion</th>
                          <th className="px-3 py-2 font-medium">Role</th>
                          <th className="px-3 py-2 text-right font-medium">Picks</th>
                          <th className="px-3 py-2 text-right font-medium">Pick rate</th>
                          <th className="px-3 py-2 text-right font-medium">Bans</th>
                          <th className="px-3 py-2 text-right font-medium">1st rot.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {profile.usage.slice(0, CHAMPION_USAGE_LIMIT).map((u) => {
                          const RoleGlyph = ROLE_GLYPHS[u.primaryRole as keyof typeof ROLE_GLYPHS] ?? PickGlyph;
                          return (
                            <tr key={u.championId} className="hover:bg-[var(--surface-2)]/60">
                              <td className="px-3 py-2 font-medium text-[var(--text-primary)]">{u.displayName}</td>
                              <td className="px-3 py-2 text-[var(--text-muted)]"><span className="inline-flex items-center gap-1"><RoleGlyph size={13} />{u.primaryRole}</span></td>
                              <td className="tnum px-3 py-2 text-right text-[var(--text-secondary)]">{u.picks}</td>
                              <td className="tnum px-3 py-2 text-right text-[var(--text-primary)]">{formatPct(u.pickRate.value)}</td>
                              <td className="tnum px-3 py-2 text-right text-[var(--text-secondary)]">{u.bans}</td>
                              <td className="tnum px-3 py-2 text-right text-[var(--text-secondary)]">{u.firstRotationPicks}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-2 text-[11px] text-[var(--text-muted)]">Pick rate = picks / draft-eligible games ({profile.summary.eligibleGames}). Wilson 95% intervals shown in evidence records.</p>
                </Panel>

                {/* Signature tendencies */}
                <Panel title="Signature tendencies" subtitle="Engine-detected, each backed by an evidence record">
                  {profile.insights.length === 0 ? (
                    <EmptyState title="No tendencies detected" message="The current filter has too few observations. Widen the filters or import more series." />
                  ) : (
                    <ul className="flex max-h-[380px] flex-col gap-2.5 overflow-y-auto pr-1">
                      {profile.insights.map((insight) => (
                        <li key={insight.id}>
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => setOpenInsight(insight)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setOpenInsight(insight);
                              }
                            }}
                            aria-expanded={openInsight?.id === insight.id}
                            className={`w-full cursor-pointer rounded-lg border p-3.5 text-left transition-colors ${
                              openInsight?.id === insight.id
                                ? "border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan)]/5"
                                : "border-[var(--border-subtle)] bg-[var(--surface-2)]/50 hover:border-[var(--border-active)]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent-violet)]">{insight.insightType.replace("-", " ")}</span>
                              <ConfidenceBadge strength={insight.metric.strength} sampleSize={insight.metric.sampleSize} />
                            </div>
                            <p className="mt-1.5 text-sm font-medium text-[var(--text-primary)]">{insight.title}</p>
                            <p className="mt-1 text-xs text-[var(--text-secondary)]">{insight.summary}</p>
                            <div className="mt-2 flex items-center justify-between">
                              <EvidenceChip evidenceId={insight.evidenceId} />
                              <span className="font-mono text-[10px] text-[var(--text-muted)]">{insight.side} · {insight.patchContext}</span>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>

              {/* Cross-game adaptation and repeated compositions (trends API) */}
              <Panel title="Cross-game adaptation & repeated compositions" subtitle="Pick-priority shifts by game number and repeated comps under the active filters">
                {!trends ? (
                  <p className="text-xs text-[var(--text-muted)]">Trend analysis unavailable for the current filter.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-cyan)]">Pick priority by game number</p>
                      {trends.crossGame.length === 0 ? (
                        <p className="mt-2 text-xs text-[var(--text-muted)]">No drafted games in the current filter.</p>
                      ) : (
                        <ul className="mt-2 space-y-1.5 text-xs">
                          {trends.crossGame.map((g) => (
                            <li key={g.gameNumber} className="flex flex-wrap items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)]/50 px-2.5 py-2">
                              <span className="font-mono text-[10px] text-[var(--text-muted)]">G{g.gameNumber} · {g.games} games</span>
                              {g.topChampions.length === 0 && <span className="text-[var(--text-disabled)]">no picks</span>}
                              {g.topChampions.map((c) => {
                                const champion = champions.find((x) => x.id === c.championId);
                                return (
                                  <span key={c.championId} className="rounded bg-[var(--surface-3)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                                    {champion?.displayName ?? c.championId} <span className="tnum text-[var(--text-muted)]">×{c.picks}</span>
                                  </span>
                                );
                              })}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-violet)]">Repeated compositions</p>
                      {trends.repeatedCompositions.length === 0 ? (
                        <p className="mt-2 text-xs text-[var(--text-muted)]">No repeated five-champion composition has appeared in at least two games of this filter.</p>
                      ) : (
                        <ul className="mt-2 space-y-1.5 text-xs">
                          {trends.repeatedCompositions.map((comp) => (
                            <li key={comp.championIds.join("-")} className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)]/50 px-2.5 py-2">
                              <span className="font-mono text-[10px] text-[var(--accent-violet)]">{comp.occurrences}× across {comp.gameIds.length} games</span>
                              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                                {comp.championIds.map((id) => champions.find((c) => c.id === id)?.displayName ?? id).join(" · ")}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <p className="text-[10px] text-[var(--text-muted)] lg:col-span-2">
                      Objective coverage in this filter: {trends.macro.objectiveCoverage} games; excluded for missing timelines: {trends.macro.excludedGames}.
                    </p>
                  </div>
                )}
              </Panel>

              {/* Strategy fingerprint */}
              {fingerprint && (
                <Panel title="Opponent strategy fingerprint" subtitle={`Derived from ${fingerprint.sample.drafts} draft-covered games (${fingerprint.sample.games} total) under the current filters`}>
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-cyan)]">Signature champions</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {fingerprint.signatureChampions.map((c) => (
                          <span key={c.championId} className="rounded bg-[var(--surface-3)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]">
                            {c.displayName} <span className="tnum text-[var(--text-muted)]">{c.picks}p/{c.bans}b · {formatPct(c.pickRate)}</span>
                          </span>
                        ))}
                        {fingerprint.signatureChampions.length === 0 && <span className="text-xs text-[var(--text-muted)]">No champion activity in filter.</span>}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-violet)]">First-rotation priority</p>
                      <p className="mt-2 text-xs text-[var(--text-secondary)]">
                        {fingerprint.firstRotationPriority
                          ? `${fingerprint.firstRotationPriority.displayName} — ${fingerprint.firstRotationPriority.firstRotationPicks} first-rotation picks across ${fingerprint.firstRotationPriority.eligibleGames} games`
                          : "No first-rotation sample."}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-amber)]">Ban priority</p>
                      <p className="mt-2 text-xs text-[var(--text-secondary)]">
                        {fingerprint.banPriority
                          ? `${fingerprint.banPriority.displayName} — banned ${fingerprint.banPriority.bans} times across ${fingerprint.banPriority.eligibleGames} games`
                          : "No ban sample."}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-green)]">Side tendency</p>
                      <p className="tnum mt-2 text-xs text-[var(--text-secondary)]">
                        Blue {fingerprint.sideTendency.blueGames} games · Red {fingerprint.sideTendency.redGames} games
                        {fingerprint.sideTendency.blueShare !== null ? ` · blue share ${formatPct(fingerprint.sideTendency.blueShare)}` : ""}
                      </p>
                    </div>
                  </div>
                  <ul className="mt-3 space-y-1 text-[10px] text-[var(--text-muted)]">
                    {fingerprint.limitations.map((l) => <li key={l}>· {l}</li>)}
                  </ul>
                </Panel>
              )}

              {/* Patch transition comparison */}
              <Panel title="Patch transition comparison" subtitle="Compare observed pick/ban priority for this opponent between two dataset patches">
                <div className="flex flex-wrap items-end gap-3">
                  <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    Base patch
                    <select value={cmpBase} onChange={(e) => setCmpBase(e.target.value)} className="cfg-select" aria-label="Base patch">
                      <option value="">Select patch</option>
                      {patches.map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    Target patch
                    <select value={cmpTarget} onChange={(e) => setCmpTarget(e.target.value)} className="cfg-select" aria-label="Target patch">
                      <option value="">Select patch</option>
                      {patches.map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </label>
                  <button type="button" onClick={() => void comparePatches()} disabled={cmpLoading || !cmpBase || !cmpTarget} className="ctrl-btn">
                    {cmpLoading ? "Comparing…" : "Compare patches"}
                  </button>
                </div>
                {comparison && (
                  <div className="scroll-x mt-4 overflow-x-auto">
                    <p className="mb-2 text-[11px] text-[var(--text-muted)]">
                      {comparison.basePatch} ({comparison.baseGames} draft-covered games) → {comparison.targetPatch} ({comparison.targetGames} draft-covered games). Deltas are percentage points of draft-covered games; missing samples stay “—”.
                    </p>
                    <table className="w-full min-w-[520px] text-left text-xs">
                      <thead className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        <tr>
                          <th className="pb-2 pr-3 font-medium">Champion</th>
                          <th className="pb-2 pr-3 text-right font-medium">{comparison.basePatch} pick / ban</th>
                          <th className="pb-2 pr-3 text-right font-medium">{comparison.targetPatch} pick / ban</th>
                          <th className="pb-2 text-right font-medium">Delta</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {comparison.changes.map((c) => (
                          <tr key={c.championId}>
                            <td className="py-2 pr-3 text-[var(--text-primary)]">{c.displayName}</td>
                            <td className="tnum py-2 pr-3 text-right text-[var(--text-secondary)]">{formatPct(c.base.pickRate)} / {formatPct(c.base.banRate)}</td>
                            <td className="tnum py-2 pr-3 text-right text-[var(--text-secondary)]">{formatPct(c.target.pickRate)} / {formatPct(c.target.banRate)}</td>
                            <td className="tnum py-2 text-right text-[var(--accent-cyan)]">
                              {c.pickRateDelta !== null ? `${c.pickRateDelta >= 0 ? "+" : ""}${(c.pickRateDelta * 100).toFixed(1)}pp pick` : "—"}
                              {c.banRateDelta !== null ? ` · ${c.banRateDelta >= 0 ? "+" : ""}${(c.banRateDelta * 100).toFixed(1)}pp ban` : ""}
                            </td>
                          </tr>
                        ))}
                        {comparison.changes.length === 0 && (
                          <tr><td colSpan={4} className="py-4 text-center text-[var(--text-muted)]">No observed champion changes between these patches.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>

              {/* Strategic interpretation */}
              {openInsight && (
                <Panel title="Strategic interpretation" subtitle="Observed fact separated from interpretation, with alternative responses">
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 p-4">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-cyan)]">Observed fact</p>
                      <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">{openInsight.observation}</p>
                      <div className="mt-3 flex items-center justify-between">
                        <span className="tnum text-lg font-semibold text-[var(--text-primary)]">{formatPct(openInsight.metric.value)}</span>
                        <EvidenceChip evidenceId={openInsight.evidenceId} />
                      </div>
                    </div>
                    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 p-4">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-violet)]">Interpretation</p>
                      <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">{openInsight.interpretation ?? "No interpretation offered — insufficient evidence to support one."}</p>
                    </div>
                    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 p-4">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-amber)]">Insufficient evidence areas</p>
                      <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {(profile.briefing?.insufficientEvidence ?? [
                          `Player-role attribution is partial in ${Math.max(0, profile.summary.gamesAnalyzed - profile.summary.coverage.players)} games.`,
                          "Matchup-specific conclusions need more head-to-head series.",
                        ]).map((item) => (
                          <li key={item} className="flex items-start gap-1.5"><BanGlyph size={13} /> {item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </Panel>
              )}

              {/* Player profiles */}
              <Panel title="Player profiles" subtitle="Observed roles and champion pools from attributed picks (never inferred from static mappings)">
                {profile.players.length > 0 && (
                  <p className="mb-3 flex items-start gap-1.5 text-[11px] text-[var(--text-muted)]">
                    <RiskGlyph size={13} /> Aggregate per-player KDA, damage and objective statistics are unavailable in this provider dataset and are not estimated; observed role, games and champion pool only.
                  </p>
                )}
                {profile.players.length === 0 ? (
                  <EmptyState title="No attributed player data" message="The filtered games lack player attribution. Player pools remain unavailable rather than estimated." />
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {profile.players.map((p) => {
                      const total = p.games;
                      const RoleGlyph = ROLE_GLYPHS[p.role as keyof typeof ROLE_GLYPHS] ?? PickGlyph;
                      return (
                        <article key={p.playerId} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 p-4">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="text-[var(--accent-cyan)]"><RoleGlyph size={15} /></span>
                              <span className="text-sm font-semibold text-[var(--text-primary)]">{p.handle}</span>
                            </div>
                            <span className="font-mono text-[10px] text-[var(--text-muted)]">{total} games</span>
                          </div>
                          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                            Observed role {p.role}{p.flexRoles.length > 0 ? ` · flex ${p.flexRoles.join("/")}` : ""}
                          </p>
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            {p.champions.slice(0, 6).map((c) => (
                              <span key={c.championId} className="rounded bg-[var(--surface-3)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]">
                                {c.displayName} <span className="tnum text-[var(--text-muted)]">×{c.picks}</span>
                                {c.pickRate !== null && <span className="tnum ml-1 text-[var(--accent-cyan)]">{formatPct(c.pickRate)}</span>}
                              </span>
                            ))}
                          </div>
                          {total < 5 && (
                            <p className="mt-2 flex items-center gap-1.5 text-[10px] text-[var(--accent-amber)]"><RiskGlyph size={12} /> Small sample — role conclusions are provisional</p>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </Panel>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <label className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-[44px] rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text-primary)]"
      >
        {options.map(([v, l]) => (
          <option key={v} value={v}>{l}</option>
        ))}
      </select>
    </label>
  );
}
