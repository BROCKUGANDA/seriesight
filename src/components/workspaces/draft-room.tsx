"use client";

/**
 * Draft Room (PRD D5) — the primary interactive product demonstration.
 * Board state is validated locally (same engine semantics) and every mutation is
 * applied through the API with optimistic-concurrency version checks; the server
 * response is the single source of truth for the board.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiClientError, apiFetch, apiPost } from "@/lib/api-client";
import { Panel, EmptyState, SkeletonBlock, ErrorState, EvidenceChip } from "@/components/common/primitives";
import { ChampionGridSkeleton } from "@/components/common/skeletons";
import { ROLE_GLYPHS, PickGlyph, BanGlyph, HardFearlessGlyph, SoftFearlessGlyph, CompositionGlyph, ConfidenceGlyph, SeriesGlyph } from "@/components/icons/seriesight-icons";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useWorkspaceStore, haptic } from "@/store/workspace";
import type { Champion, DraftGameState, DraftRulesetAction, DraftSession, Recommendation, CompositionProfile, Role, Side } from "@/domain/types";
import { ALL_ROLES } from "@/domain/types";
import { getChampion } from "@/fixtures/champions";
import { formatPct } from "@/domain/analytics/stats";
import { compositionProfile, compositionScore } from "@/domain/analytics/composition";
import { WinProbability } from "@/components/workspaces/win-probability";
import { STANDARD_SEQUENCE, buildCustomRuleset } from "@/domain/draft/rulesets";
import { ChampionPoolPicker, DraftSequenceEditor } from "@/components/workspaces/draft-config-extras";

interface ChampionCatalogue { champions: Champion[]; metadataVersion: string; metadataSource: string; warnings: string[] }
interface RecommendationsPayload { picks: Recommendation[]; bans: Recommendation[]; alternatives: CompositionProfile[] }
interface ActionResult { session: DraftSession; availability: Record<string, { available: boolean; reasons: { kind: string; detail: string }[] }>; progress: { applied: number; total: number; pct: number } }
interface TeamRow { id: string; shortName: string; name: string; isOurTeam: boolean }
interface Relationships {
  synergies: { championIds: [string, string]; displayNames: [string, string]; games: number; wins: number; winRate: number | null }[];
  matchups: { championIds: [string, string]; displayNames: [string, string]; games: number; wins: number; winRate: number | null }[];
  flexOptions: { championId: string; displayName: string; primaryRole: Role; flexRoles: Role[] }[];
  roleAlternatives: { role: Role; available: number; topChampions: string[] }[];
  limitations: string[];
}


export function DraftRoom() {
  const activeSession = useWorkspaceStore((s) => s.activeSession);
  const setActiveSession = useWorkspaceStore((s) => s.setActiveSession);
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const hapticsEnabled = useWorkspaceStore((s) => s.hapticsEnabled);

  // catalogue
  const [catalogue, setCatalogue] = useState<ChampionCatalogue | null>(null);
  const [catalogueError, setCatalogueError] = useState(false);
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [teamsError, setTeamsError] = useState(false);
  // config
  const [cfgOpponent, setCfgOpponent] = useState("");
  const [cfgOurTeam, setCfgOurTeam] = useState("");
  const [cfgFormat, setCfgFormat] = useState<"BO1" | "BO3" | "BO5">("BO3");
  const [cfgMode, setCfgMode] = useState<"none" | "hard" | "soft">("hard");
  const [cfgScope, setCfgScope] = useState<"both" | "own">("both");
  const [cfgSide, setCfgSide] = useState<Side>("BLUE");
  const [cfgCustom, setCfgCustom] = useState(false);
  const [cfgSequence, setCfgSequence] = useState<DraftRulesetAction[]>(() => STANDARD_SEQUENCE.map((slot) => ({ ...slot })));
  const [cfgRestrictPicks, setCfgRestrictPicks] = useState(true);
  const [cfgRestrictBans, setCfgRestrictBans] = useState(false);
  const [cfgReset, setCfgReset] = useState<"per_series" | "per_game">("per_series");
  const [cfgPool, setCfgPool] = useState<string[] | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [tournaments, setTournaments] = useState<{ id: string; title: string }[]>([]);
  const [patches, setPatches] = useState<string[]>([]);
  const [cfgTournament, setCfgTournament] = useState("");
  const [cfgPatch, setCfgPatch] = useState("");
  const [players, setPlayers] = useState<{ id: string; playerKey: string; handle: string }[]>([]);
  const [recentSessions, setRecentSessions] = useState<DraftSession[]>([]);
  // board
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<Role | "all">("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [recs, setRecs] = useState<RecommendationsPayload | null>(null);

  const [recsError, setRecsError] = useState(false);
  const [expandedRec, setExpandedRec] = useState<string | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [relationships, setRelationships] = useState<Relationships | null>(null);
  const [champHistory, setChampHistory] = useState<{
    usage: { picks: number; bans: number; eligibleGames: number; pickRate: { value: number | null }; banRate: { value: number | null }; winRate: { value: number | null } | null; firstRotationPicks: number; bySide: { BLUE: { picks: number; games: number }; RED: { picks: number; games: number } } } | null;
    sideDependence: { delta: number; blue: { value: number | null }; red: { value: number | null }; intervalsDisjoint: boolean } | null;
    patchDistribution: Record<string, { games: number; picks: number; bans: number }>;
    recentGames: { gameId: string; patch: string; startedAt: string; picks: { teamId: string; side: Side; role: Role | null; order: number }[]; bans: { teamId: string; side: Side; order: number }[] }[];
  } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const loadCatalogue = useCallback(async () => {
    try {
      const data = await apiFetch<ChampionCatalogue>("/api/champions");
      setCatalogue(data);
      setCatalogueError(false);
    } catch {
      setCatalogue(null);
      setCatalogueError(true);
    }
  }, []);

  const loadTeams = useCallback(async () => {
    try {
      const rows = await apiFetch<TeamRow[]>("/api/teams");
      const ourTeam = rows.find((team) => team.isOurTeam)?.id ?? rows[0]?.id ?? "";
      const opponents = rows.filter((team) => team.id !== ourTeam);
      setCfgOurTeam(ourTeam);
      setTeams(rows);
      setCfgOpponent((current) => opponents.some((team) => team.id === current) ? current : opponents[0]?.id ?? "");
      setTeamsError(false);
    } catch {
      setTeams([]);
      setTeamsError(true);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadCatalogue();
      void loadTeams();
    });
    apiFetch<{ id: string; title: string }[]>("/api/tournaments").then(setTournaments).catch(() => setTournaments([]));
    apiFetch<{ patch: string }[]>("/api/series").then((rows) => setPatches([...new Set(rows.map((s) => s.patch).filter((p) => p && p !== "unknown"))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })))).catch(() => setPatches([]));
    apiFetch<{ players: { id: string; playerKey: string; handle: string }[] }>("/api/players").then((res) => setPlayers(res.players)).catch(() => setPlayers([]));
    apiFetch<DraftSession[]>("/api/draft/sessions").then(setRecentSessions).catch(() => setRecentSessions([]));
  }, [loadCatalogue, loadTeams]);

  const session = activeSession;
  const game = session?.games.find((g) => g.gameNumber === session.currentGame) ?? null;
  const sequence = session?.ruleset?.actionSequence ?? STANDARD_SEQUENCE;
  const recsLoading = Boolean(session && !recs && !recsError);
  const opponentTeams = teams.filter((team) => team.id !== cfgOurTeam);
  const effectivePool = cfgPool ?? (catalogue?.champions.map((champion) => champion.id) ?? []);
  const builtInId = cfgMode === "none" ? `std-${cfgFormat.toLowerCase()}` : `ff-${cfgMode}-${cfgFormat.toLowerCase()}`;
  const customSequenceValid = (() => {
    if (!cfgCustom) return true;
    try {
      buildCustomRuleset({
        format: cfgFormat,
        mode: cfgMode,
        scope: cfgMode === "none" ? "own" : cfgScope,
        sequence: cfgSequence,
        restrictPicks: cfgRestrictPicks,
        restrictBans: cfgRestrictBans,
        restrictionsReset: cfgReset,
      });
      return true;
    } catch {
      return false;
    }
  })();
  const poolTooSmall = Boolean(catalogue && effectivePool.length < 20);
  const poolReady = Boolean(catalogue && effectivePool.length >= 20);
  const missingRoleCount = game ? [...game.blue.picks, ...game.red.picks].filter((pick) => !pick.role).length : 0;
  const finalizeBlocker = game && game.actions.length < sequence.length
    ? `Lock all ${sequence.length} actions first.`
    : missingRoleCount > 0
      ? `Assign roles to ${missingRoleCount} remaining pick${missingRoleCount === 1 ? "" : "s"}.`
      : null;

  const refreshRecs = useCallback(async (sessionId: string) => {
    try {
      const payload = await apiPost<RecommendationsPayload>("/api/draft/recommendations", { sessionId });
      setRecs(payload);
      setRecsError(false);
    } catch {
      setRecs(null);
      setRecsError(true);
    }
  }, []);

  useEffect(() => {
    const sessionId = session?.id;
    if (sessionId) queueMicrotask(() => void refreshRecs(sessionId));
  }, [session, refreshRecs]);

  const sessionIdForRelationships = session?.id;
  const sessionVersionForRelationships = session?.stateVersion;
  useEffect(() => {
    if (!sessionIdForRelationships) {
      queueMicrotask(() => setRelationships(null));
      return;
    }
    let cancelled = false;
    apiFetch<Relationships>(`/api/draft/sessions/${encodeURIComponent(sessionIdForRelationships)}/relationships`)
      .then((data) => { if (!cancelled) setRelationships(data); })
      .catch(() => { if (!cancelled) setRelationships(null); });
    return () => { cancelled = true; };
  }, [sessionIdForRelationships, sessionVersionForRelationships]);

  useEffect(() => {
    if (!selected || !session) {
      queueMicrotask(() => setChampHistory(null));
      return;
    }
    let cancelled = false;
    apiFetch<NonNullable<typeof champHistory>>(`/api/champions/${encodeURIComponent(selected)}/history?teamId=${encodeURIComponent(session.opponentTeamId)}`)
      .then((data) => { if (!cancelled) setChampHistory(data); })
      .catch(() => { if (!cancelled) setChampHistory(null); });
    return () => { cancelled = true; };
  }, [selected, session]);

  const createSession = async () => {
    setBusy(true);
    setError(null);
    try {
      const s = await apiPost<DraftSession>("/api/draft/sessions", {
        opponentTeamId: cfgOpponent,
        ourTeamId: cfgOurTeam,
        format: cfgFormat,
        rulesetId: cfgCustom ? "custom" : builtInId,
        customSequence: cfgCustom ? cfgSequence : undefined,
        rulesetName: cfgCustom ? "Custom tournament rules" : undefined,
        restrictPicks: cfgCustom ? cfgRestrictPicks : undefined,
        restrictBans: cfgCustom ? cfgRestrictBans : undefined,
        restrictionsReset: cfgCustom ? cfgReset : undefined,
        pool: catalogue && effectivePool.length === catalogue.champions.length ? undefined : effectivePool,
        modeOverride: cfgMode,
        scopeOverride: cfgMode === "none" ? undefined : cfgScope,
        ourSide: cfgSide,
        tournamentId: cfgTournament || null,
        patch: cfgPatch || undefined,
      });
      setActiveSession(s);
      setRecentSessions((prev) => [s, ...prev.filter((item) => item.id !== s.id)].slice(0, 8));
      setSavedAt(new Date().toISOString());
      setSelected(null);
      pushToast(`Session created — ${cfgFormat} vs ${cfgOpponent} (${cfgMode === "none" ? "standard" : `${cfgMode} fearless`}).`);
    } catch (e) {
      setError(e instanceof ApiClientError ? e : new ApiClientError({ code: "INTERNAL_ERROR", message: "Failed to create session.", retryable: true, recovery: "Retry." }));
    } finally {
      setBusy(false);
    }
  };

  const mutate = useCallback(
    async (fn: (id: string, version: number) => Promise<ActionResult>, successMsg?: string) => {
      if (!session) return;
      setBusy(true);
      setError(null);
      try {
        const result = await fn(session.id, session.stateVersion);
        setActiveSession(result.session);
        setSavedAt(new Date().toISOString());
        setSelected(null);
        if (successMsg) pushToast(successMsg);
        haptic("pick", hapticsEnabled);
      } catch (e) {
        if (e instanceof ApiClientError) {
          setError(e);
          haptic("invalid", hapticsEnabled);
          if (e.code === "DRAFT_STALE_VERSION") {
            const fresh = await apiFetch<DraftSession>(`/api/draft/sessions/${session.id}`).catch(() => null);
            if (fresh) setActiveSession(fresh);
            pushToast("Board was stale — reloaded the latest state. No corruption occurred.", "warn");
          }
        }
      } finally {
        setBusy(false);
      }
    },
    [session, setActiveSession, pushToast, hapticsEnabled],
  );

  const applyAction = (type: "ban" | "pick", championId: string) =>
    mutate(
      (id, v) => apiPost<ActionResult>(`/api/draft/sessions/${id}/actions`, { type, championId, expectedStateVersion: v }),
      `${type === "ban" ? "Ban" : "Pick"} locked: ${getChampion(championId)?.displayName ?? championId}`,
    );

  const currentTurn = (() => {
    if (!game) return null;
    const idx = game.actions.length;
    const slot = sequence[idx];
    if (game.status !== "drafting" || !slot) return null;
    return { index: idx, type: slot.type, side: slot.side };
  })();

  const availability = (() => {
    // Client-side mirror for instant visual feedback; the server remains
    // authoritative on lock. Fearless restriction is turn-aware in soft/own mode.
    if (!game || !session || !catalogue) return null;
    const map: Record<string, { available: boolean; reasons: string[] }> = {};
    const banned = new Set([...game.blue.bans.filter(Boolean), ...game.red.bans.filter(Boolean)] as string[]);
    const picked = [...game.blue.picks, ...game.red.picks].map((p) => p.championId);
    const priorByTeam: Record<string, Set<string>> = {};
    const priorBansByTeam: Record<string, Set<string>> = {};
    for (const g of session.games) {
      if (g.status !== "finalized") continue;
      for (const [teamId, picks] of Object.entries({
        [g.blueTeamId]: g.blue.picks.map((p) => p.championId),
        [g.redTeamId]: g.red.picks.map((p) => p.championId),
      })) {
        const set = priorByTeam[teamId] ?? new Set<string>();
        picks.forEach((p) => set.add(p));
        priorByTeam[teamId] = set;
      }
      for (const [teamId, bans] of Object.entries({
        [g.blueTeamId]: g.blue.bans.filter((b): b is string => b !== null),
        [g.redTeamId]: g.red.bans.filter((b): b is string => b !== null),
      })) {
        const set = priorBansByTeam[teamId] ?? new Set<string>();
        bans.forEach((b) => set.add(b));
        priorBansByTeam[teamId] = set;
      }
    }
    const idx = game.actions.length;
    const actingSide = sequence[idx]?.side ?? null;
    const actingTeamId = actingSide === "BLUE" ? game.blueTeamId : actingSide === "RED" ? game.redTeamId : null;
    const ruleset = session.ruleset;
    const resetPerGame = ruleset?.restrictionsReset === "per_game" || (session.mode === "none" && !ruleset);
    const restrictPicks = ruleset?.restrictPicks !== false;
    const restrictBans = ruleset?.restrictBans === true;
    const sharedScope = session.mode === "hard" || session.restrictionsScope === "both";
    const restrictedFor = (championId: string): string | null => {
      if (session.mode === "none" || resetPerGame) return null;
      const scattered = (source: Record<string, Set<string>>) => {
        if (sharedScope) {
          return [...new Set([...(source[game.blueTeamId] ?? []), ...(source[game.redTeamId] ?? [])])].includes(championId);
        }
        return Boolean(source[actingTeamId ?? ""]?.has(championId));
      };
      if (restrictPicks && scattered(priorByTeam)) {
        return session.mode === "hard" ? "Hard Fearless — locked from an earlier pick" : "Soft Fearless — locked via our earlier pick";
      }
      if (restrictBans && scattered(priorBansByTeam)) {
        return "Series restriction — locked via an earlier ban";
      }
      return null;
    };
    const poolIds = session.pool.length > 0 ? session.pool : catalogue.champions.map((c) => c.id);
    for (const c of catalogue.champions) {
      if (!poolIds.includes(c.id)) continue;
      const reasons: string[] = [];
      if (banned.has(c.id)) reasons.push(`banned this game (${game.blue.bans.includes(c.id) ? "blue" : "red"})`);
      if (picked.includes(c.id)) reasons.push("picked this game");
      if (!picked.includes(c.id)) {
        const fr = restrictedFor(c.id);
        if (fr) reasons.push(fr);
      }
      map[c.id] = { available: reasons.length === 0, reasons };
    }
    return map;
  })();

  const filteredChampions = useMemo(() => {
    if (!catalogue) return [];
    const q = search.trim().toLowerCase();
    const poolIds = session?.pool.length ? new Set(session.pool) : null;
    return catalogue.champions.filter(
      (c) => (!poolIds || poolIds.has(c.id)) && (roleFilter === "all" || [c.primaryRole, ...c.flexRoles].includes(roleFilter)) && (!q || c.displayName.toLowerCase().includes(q) || c.id.includes(q)),
    );
  }, [catalogue, search, roleFilter, session]);

  // Shared composition analysis (same maths as the server and recommendations).
  const compProfile = (() => {
    if (!game || !session) return null;
    const ourPicks = game.blueTeamId === session.ourTeamId ? game.blue.picks : game.red.picks;
    const profile = compositionProfile(ourPicks.map((pick) => pick.championId));
    return { ...profile, score: compositionScore(profile) };
  })();

  const ourSideInGame: Side | null = game ? ((game.blueTeamId === session?.ourTeamId ? "BLUE" : "RED")) : null;
  const weAct = currentTurn && ourSideInGame === currentTurn.side;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">Draft Room</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Interactive pick/ban workspace. Every action is validated by the deterministic engine and persisted with a version stamp.</p>
        </div>
        {session && (
          <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--text-muted)]">
            <span className="rounded border border-[var(--border-subtle)] px-2 py-1">session {session.id.slice(0, 8)}</span>
            <span className="rounded border border-[var(--border-subtle)] px-2 py-1">persisted v{session.stateVersion}</span>
          </div>
        )}
      </header>

      {!session && recentSessions.length > 0 && (
        <Panel title="Resume a persisted session" subtitle="Saved boards from this workspace — reload the exact state and version stamp">
          <div className="flex flex-wrap gap-2">
            {recentSessions.slice(0, 6).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSession(item);
                  setSavedAt(item.updatedAt);
                  setError(null);
                }}
                className="min-h-[40px] rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 py-2 text-left text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-cyan)]"
                aria-label={`Resume session ${item.id.slice(0, 8)}`}
              >
                <span className="block font-mono text-[10px] text-[var(--text-muted)]">{item.format} · {item.opponentTeamId} · v{item.stateVersion}</span>
                <span className="block text-[var(--text-primary)]">Game {item.currentGame} · {item.mode === "none" ? "standard" : `${item.mode} fearless`} · {item.status}</span>
              </button>
            ))}
          </div>
        </Panel>
      )}

      {/* Configuration */}
      {!session && (
        <Panel title="Draft configuration" subtitle="Opponent, format, tournament sequence, Fearless ruleset, sides">
          {error && <ErrorState code={error.code} message={error.message} recovery={error.recovery} />}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            <Field label="Our team">
              <select value={cfgOurTeam} onChange={(e) => {
                const id = e.target.value;
                setCfgOurTeam(id);
                if (cfgOpponent === id) setCfgOpponent(teams.find((team) => team.id !== id)?.id ?? "");
              }} className="cfg-select" aria-label="Our team">
                {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
              </select>
            </Field>
            <Field label="Opponent">
              <select value={cfgOpponent} onChange={(e) => setCfgOpponent(e.target.value)} className="cfg-select" aria-label="Opponent">
                {opponentTeams.length === 0 && <option value="">{teamsError ? "Opponent list unavailable" : teams.length ? "No opponents available" : "Loading opponents…"}</option>}
                {opponentTeams.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </Field>
            {teamsError && (
              <p className="flex items-center gap-2 text-xs text-[var(--accent-coral)]" role="alert">
                Opponent list unavailable.
                <button type="button" onClick={loadTeams} className="min-h-[36px] underline underline-offset-2">Retry</button>
              </p>
            )}
            <Field label="Format">
              <select value={cfgFormat} onChange={(e) => setCfgFormat(e.target.value as "BO1" | "BO3" | "BO5")} className="cfg-select" aria-label="Series format">
                {["BO1", "BO3", "BO5"].map((f) => <option key={f}>{f}</option>)}
              </select>
            </Field>
            <Field label="Fearless ruleset">
              <select value={cfgMode} onChange={(e) => setCfgMode(e.target.value as "none" | "hard" | "soft")} className="cfg-select" aria-label="Fearless mode">
                <option value="none">Standard draft</option>
                <option value="hard">Hard / Full Fearless</option>
                <option value="soft">Soft Fearless</option>
              </select>
            </Field>
            {cfgMode !== "none" && (
              <Field label="Restriction scope">
                <select value={cfgScope} onChange={(e) => setCfgScope(e.target.value as "both" | "own")} className="cfg-select" aria-label="Restriction scope">
                  <option value="both">Both teams</option>
                  <option value="own">Own picks only</option>
                </select>
              </Field>
            )}
            <Field label="Our side (Game 1)">
              <select value={cfgSide} onChange={(e) => setCfgSide(e.target.value as Side)} className="cfg-select" aria-label="Our side">
                <option value="BLUE">Blue side (first pick)</option>
                <option value="RED">Red side</option>
              </select>
            </Field>
            <Field label="Tournament">
              <select value={cfgTournament} onChange={(e) => setCfgTournament(e.target.value)} className="cfg-select" aria-label="Tournament">
                <option value="">Unscoped / practice</option>
                {tournaments.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
            </Field>
            <Field label="Patch">
              <select value={cfgPatch} onChange={(e) => setCfgPatch(e.target.value)} className="cfg-select" aria-label="Patch">
                <option value="">Current dataset patch</option>
                {patches.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </Field>
          </div>
          <label className="mt-4 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <input type="checkbox" checked={cfgCustom} onChange={(event) => setCfgCustom(event.target.checked)} aria-label="Custom tournament rules" />
            Custom tournament rules
          </label>
          {cfgCustom && <DraftSequenceEditor value={cfgSequence} onChange={setCfgSequence} disabled={busy} />}
          {cfgCustom && (
            <div className="mt-4 grid gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)]/50 p-3 sm:grid-cols-3" role="group" aria-label="Custom restriction rules">
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input type="checkbox" checked={cfgRestrictPicks} onChange={(event) => setCfgRestrictPicks(event.target.checked)} aria-label="Restrict champions picked in earlier games" />
                Restrict prior-game picks
              </label>
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input type="checkbox" checked={cfgRestrictBans} onChange={(event) => setCfgRestrictBans(event.target.checked)} aria-label="Restrict champions banned in earlier games" />
                Restrict prior-game bans
              </label>
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                Reset restrictions
                <select value={cfgReset} onChange={(event) => setCfgReset(event.target.value as "per_series" | "per_game")} aria-label="Restriction reset timing" className="cfg-select">
                  <option value="per_series">Per series</option>
                  <option value="per_game">Every game</option>
                </select>
              </label>
            </div>
          )}
          {catalogue && <ChampionPoolPicker champions={catalogue.champions} value={cfgPool} onChange={setCfgPool} />}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-2xl text-[11px] leading-relaxed text-[var(--text-muted)]">
              Tournament sequence: 6 bans → 4 picks → 4 bans → 6 picks, or a custom sequence. Bans, picks and Fearless-restricted champions are tracked as separate states — bans never count as completed picks.
            </p>
            <div className="flex flex-col items-end gap-1">
              {!customSequenceValid && <p className="text-xs text-[var(--accent-coral)]" role="status">Custom sequence needs at least one BLUE pick and one RED pick.</p>}
              {poolTooSmall && <p className="text-xs text-[var(--accent-amber)]" role="status">Select at least 20 champions in the pool.</p>}
              <button
                type="button"
                onClick={createSession}
                disabled={busy || opponentTeams.length === 0 || !customSequenceValid || !poolReady}
                className="rounded-lg border border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan)]/10 px-5 py-2.5 text-sm font-semibold text-[var(--accent-cyan)] transition-colors hover:bg-[var(--accent-cyan)]/20 disabled:opacity-50"
              >
                {busy ? "Creating…" : teamsError ? "Retry opponent list above" : opponentTeams.length === 0 ? "No opponents available" : "Create draft session"}
              </button>
            </div>
          </div>
        </Panel>
      )}

      {session && game && (
        <>
          {/* Session strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-1)]/70 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-[var(--text-primary)]">{session.format} vs {session.opponentTeamId}</span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-active)] px-2.5 py-0.5 text-[var(--accent-cyan)]">
                {session.mode === "none" ? <><PickGlyph size={12} /> Standard</> : session.mode === "hard" ? <><HardFearlessGlyph size={12} /> Hard Fearless</> : <><SoftFearlessGlyph size={12} /> Soft Fearless</>}
                {session.mode !== "none" && <span className="text-[var(--text-muted)]">· {session.restrictionsScope}</span>}
              </span>
              <span className="font-mono text-[var(--text-muted)]">Game {game.gameNumber} · our side {ourSideInGame}</span>
              {game.status === "finalized" && <span className="rounded-full bg-[var(--accent-green)]/10 px-2 py-0.5 text-[var(--accent-green)]">finalized</span>}
              <span className="font-mono text-[10px] text-[var(--text-muted)]" aria-live="polite">
                {savedAt ? `Saved v${session.stateVersion} · ${new Date(savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Auto-save active"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy || saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    const confirmed = await apiFetch<DraftSession>(`/api/draft/sessions/${encodeURIComponent(session.id)}`);
                    setActiveSession(confirmed);
                    setSavedAt(new Date().toISOString());
                    pushToast(`Session saved at v${confirmed.stateVersion}.`, "ok");
                  } catch (e) {
                    pushToast(e instanceof Error ? `Save confirmation failed — ${e.message}` : "Save confirmation failed.", "error");
                  } finally {
                    setSaving(false);
                  }
                }}
                className="ctrl-btn"
                aria-label="Save draft session"
              >
                {saving ? "Saving…" : "Save"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const blob = new Blob([JSON.stringify(session, null, 2)], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = `seriesight-session-${session.id.slice(0, 8)}.json`;
                  link.click();
                  URL.revokeObjectURL(url);
                }}
                className="ctrl-btn"
              >
                Export JSON
              </button>
              <button type="button" disabled={busy || game.actions.length === 0 || game.status !== "drafting"} onClick={() => mutate((id, v) => apiPost(`/api/draft/sessions/${id}/undo`, { expectedStateVersion: v }))} className="ctrl-btn">Undo</button>
              <button type="button" disabled={busy || game.redoStack.length === 0 || game.status !== "drafting"} onClick={() => mutate((id, v) => apiPost(`/api/draft/sessions/${id}/redo`, { expectedStateVersion: v }))} className="ctrl-btn">Redo</button>
              <button type="button" disabled={busy || session.status !== "active"} onClick={() => setCancelConfirmOpen(true)} className="ctrl-btn text-[var(--accent-coral)]">Cancel series</button>
              <button type="button" disabled={busy || session.status !== "active" || game.status !== "drafting"} onClick={() => setResetConfirmOpen(true)} className="ctrl-btn">Reset</button>
              <button
                type="button"
                disabled={busy || game.status !== "drafting" || Boolean(finalizeBlocker)}
                onClick={() => mutate((id, v) => apiPost(`/api/draft/sessions/${id}/finalize`, { expectedStateVersion: v }), "Game finalized — Fearless restrictions propagate to the next game.")}
                className="rounded-md border border-[var(--accent-green)]/60 bg-[var(--accent-green)]/10 px-3 py-1.5 text-xs font-medium text-[var(--accent-green)] disabled:opacity-40"
                title={finalizeBlocker ?? "All picks are assigned; finalize to lock this game"}
              >
                {finalizeBlocker ? "Complete draft to finalize" : "Finalize game"}
              </button>
              {game.status === "finalized" && session.currentGame < (session.format === "BO1" ? 1 : session.format === "BO3" ? 3 : 5) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => mutate((id, v) => apiPost(`/api/draft/sessions/${id}/next-game`, { expectedStateVersion: v }), "Next game started — restricted champions updated.")}
                  className="rounded-md border border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan)]/10 px-3 py-1.5 text-xs font-medium text-[var(--accent-cyan)]"
                >
                  <span className="inline-flex items-center gap-1.5"><SeriesGlyph size={13} /> Start Game {game.gameNumber + 1}</span>
                </button>
              )}
            </div>
          </div>

          {error && <ErrorState code={error.code} message={error.message} recovery={error.recovery} />}

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[240px_1fr_320px]">
            {/* Left: opponent profile */}
            <div className="order-2 flex flex-col gap-4 xl:order-1">
              <WinProbability key={`${session.id}:${session.stateVersion}`} session={session} />
              <Panel title="Opponent profile" subtitle="Selected-dataset scouting priorities">
                <OpponentMini teamId={session.opponentTeamId} />
              </Panel>
            </div>

            {/* Center: draft board + champion grid */}
            <div className="order-1 flex min-w-0 flex-col gap-4 xl:order-2">
              {/* Turn indicator */}
              <div className={`rounded-xl border px-4 py-3 ${weAct ? "active-trace border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan)]/5" : "border-[var(--border-subtle)] bg-[var(--surface-1)]/70"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm">
                    {game.status === "cancelled" || session.status === "cancelled" ? (
                      <span className="text-[var(--accent-coral)]">Series cancelled — this board is locked. Reset the series in Series Lab to start again.</span>
                    ) : game.status !== "drafting" ? (
                      <span className="text-[var(--accent-green)]">Draft completed — restrictions recorded.</span>
                    ) : currentTurn ? (
                      <>
                        <span className="font-semibold text-[var(--text-primary)]">{currentTurn.side} side {currentTurn.type}</span>
                        <span className="ml-2 text-[var(--text-secondary)]">
                          {weAct ? "Our turn — select a champion below and lock." : `Waiting on ${currentTurn.side === "BLUE" ? game.blueTeamId : game.redTeamId}.`}
                        </span>
                      </>
                    ) : (
                      "Sequence complete — assign roles and finalize."
                    )}
                  </p>
                  <span className="tnum font-mono text-[11px] text-[var(--text-muted)]">{game.actions.length}/{sequence.length} actions · phase {game.phase.replace("_", " ")}</span>
                </div>
                <div className="mt-2 flex gap-1" role="progressbar" aria-label="Draft actions completed" aria-valuemin={0} aria-valuemax={sequence.length} aria-valuenow={game.actions.length}>
                  {sequence.map((slot, i) => (
                    <div
                      key={i}
                      className={`h-1.5 flex-1 rounded-full ${i < game.actions.length ? (slot.type === "ban" ? "bg-[var(--accent-coral)]/70" : "bg-[var(--accent-cyan)]/70") : i === game.actions.length ? "bg-[var(--accent-white)]/80" : "bg-[var(--surface-3)]"}`}
                    />
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-[var(--text-secondary)]" role="status">
                  {game.status === "finalized" ? "Ready — this game is locked and its restrictions carry forward." : finalizeBlocker ?? "Ready to finalize when you are."}
                </p>
              </div>

              {/* Draft board */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <SideBoard game={game} side="BLUE" label={game.blueTeamId} isOur={ourSideInGame === "BLUE"} players={players} onAssignRole={(pickIndex, role, playerId) => mutate((id, v) => apiPost(`/api/draft/sessions/${id}/roles`, { side: "BLUE", pickIndex, role, playerId, expectedStateVersion: v }))} />
                <SideBoard game={game} side="RED" label={game.redTeamId} isOur={ourSideInGame === "RED"} players={players} onAssignRole={(pickIndex, role, playerId) => mutate((id, v) => apiPost(`/api/draft/sessions/${id}/roles`, { side: "RED", pickIndex, role, playerId, expectedStateVersion: v }))} />
              </div>

              {/* Champion grid */}
              <Panel
                title="Champion availability"
                subtitle={catalogue ? `Pool of ${session.pool.length} · metadata ${catalogue.metadataVersion} (${catalogue.metadataSource})` : "Loading catalogue…"}
                actions={
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search champions…"
                      aria-label="Search champions"
                      className="min-h-[44px] w-36 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 py-2 text-sm sm:w-40"
                    />
                    <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as Role | "all")} aria-label="Filter by role" className="min-h-[44px] rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 py-2 text-sm">
                      <option value="all">All roles</option>
                      {ALL_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </div>
                }
              >
                {!catalogue ? (
                  catalogueError ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-[var(--accent-coral)]/40 p-4" role="alert">
                      <p className="text-sm text-[var(--text-secondary)]">Champion catalogue could not be loaded.</p>
                      <button type="button" onClick={loadCatalogue} className="min-h-[44px] rounded-md border border-[var(--border-active)] px-3 text-xs font-medium text-[var(--text-primary)]">Retry catalogue</button>
                    </div>
                  ) : <ChampionGridSkeleton />
                ) : (
                  <div ref={gridRef} className="scroll-x grid max-h-[340px] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-4 lg:grid-cols-8" role="group" aria-label="Champion availability">
                    {filteredChampions.length === 0 && (
                      <div className="col-span-full flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-[var(--border-subtle)] p-4">
                        <p className="text-sm text-[var(--text-secondary)]">No champions match the current filters.</p>
                        <button type="button" onClick={() => { setSearch(""); setRoleFilter("all"); }} className="min-h-[44px] rounded-md border border-[var(--border-active)] px-3 text-xs font-medium text-[var(--text-primary)]">Clear filters</button>
                      </div>
                    )}
                    {filteredChampions.map((c) => {
                      const av = availability?.[c.id] ?? { available: true, reasons: [] };
                      const isTurnTypeOk = currentTurn?.type;
                      const actionable = av.available && isTurnTypeOk && game.status === "drafting";
                      const RoleGlyph = ROLE_GLYPHS[c.primaryRole];
                      return (
                        <button
                          key={c.id}
                          type="button"
                          disabled={!actionable}
                          onClick={() => setSelected(selected === c.id ? null : c.id)}
                          title={av.available ? `${c.displayName} — available (${c.primaryRole}${c.flexRoles.length ? ` / ${c.flexRoles.join("/")}` : ""})` : `Unavailable: ${av.reasons.join("; ")}`}
                          aria-label={`${c.displayName}, ${av.available ? "available" : `unavailable: ${av.reasons.join("; ")}`}`}
                          className={`champ-tile flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2 text-center ${
                            !av.available
                              ? "border-[var(--border-subtle)] bg-[var(--surface-1)]/40 opacity-45"
                              : selected === c.id
                                ? "border-[var(--accent-cyan)] bg-[var(--accent-cyan)]/10"
                                : "border-[var(--border-subtle)] bg-[var(--surface-2)]/60"
                          }`}
                        >
                          <span className={`text-lg font-semibold ${av.available ? "text-[var(--text-primary)]" : "text-[var(--text-disabled)] line-through decoration-[var(--accent-coral)]/60"}`}>
                            {c.displayName.slice(0, 2).toUpperCase()}
                          </span>
                          <span className="w-full truncate text-[10px] leading-tight text-[var(--text-secondary)]">{c.displayName}</span>
                          <span className={`inline-flex items-center gap-0.5 text-[9px] ${av.available ? "text-[var(--text-muted)]" : "text-[var(--accent-coral)]"}`}>
                            {!av.available ? <BanGlyph size={10} /> : <RoleGlyph size={10} />}
                            {c.primaryRole}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Selection strip */}
                {selected && currentTurn && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--accent-cyan)]/50 bg-[var(--accent-cyan)]/5 px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">{getChampion(selected)?.displayName}</span>
                      <span className="text-xs text-[var(--text-secondary)]">
                        Lock as {currentTurn.type} for {currentTurn.side} side?
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setSelected(null)} className="rounded-md border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)]">Cancel</button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => applyAction(currentTurn.type, selected)}
                        className={`inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold ${
                          currentTurn.type === "ban"
                            ? "border border-[var(--accent-coral)]/60 bg-[var(--accent-coral)]/10 text-[var(--accent-coral)]"
                            : "border border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan)]/15 text-[var(--accent-cyan)]"
                        }`}
                      >
                        {currentTurn.type === "ban" ? <BanGlyph size={13} /> : <PickGlyph size={13} />} Lock {currentTurn.type}
                      </button>
                    </div>
                  </div>
                )}
              </Panel>

              {/* Event history */}
              <Panel title="Draft event history" subtitle="Every action carries id, timestamp, actor, phase and prior version">
                <ol className="flex max-h-40 flex-col gap-1 overflow-y-auto font-mono text-[11px]">
                  {game.actions.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-3 rounded bg-[var(--surface-2)]/50 px-2.5 py-1.5">
                      <span className="text-[var(--text-secondary)]">
                        <span className="tnum">{String(a.order).padStart(2, "0")}</span> · {a.type.toUpperCase()} · {a.side} · <span className="text-[var(--text-primary)]">{getChampion(a.championId)?.displayName}</span>
                      </span>
                      <span className="text-[var(--text-muted)]">{a.phase.replace("_", " ").toLowerCase()} · v{a.priorStateVersion}→v{a.priorStateVersion + 1}</span>
                    </li>
                  ))}
                  {game.actions.length === 0 && <li className="text-[var(--text-muted)]">No actions yet — the board is empty and validated.</li>}
                </ol>
              </Panel>
            </div>

            {/* Right: recommendations + composition */}
            <div className="order-3 flex flex-col gap-4">
              <Panel title="Recommended picks" subtitle={recsLoading ? "Refreshing…" : "Transparent 0–100 suitability score — not a win probability"}>
                {!recs ? (
                  recsLoading ? <SkeletonBlock className="h-44" /> : recsError ? (
                    <EmptyState title="Recommendations unavailable" message="The recommendation service did not respond. Retry it without changing the draft board." action={<button type="button" onClick={() => session && refreshRecs(session.id)} className="min-h-[44px] rounded-md border border-[var(--border-active)] px-3 text-xs font-medium">Retry recommendations</button>} />
                  ) : <EmptyState title="No recommendations yet" message="Make the first draft action to refresh the recommendation engine." action={<button type="button" onClick={() => session && refreshRecs(session.id)} className="min-h-[44px] rounded-md border border-[var(--border-active)] px-3 text-xs font-medium text-[var(--text-primary)]">Refresh recommendations</button>} />
                ) : (
                  <div className="flex flex-col gap-2">
                    {recs.picks.map((r) => (
                      <RecCard key={r.championId} rec={r} expanded={expandedRec === r.championId} onToggle={() => setExpandedRec(expandedRec === r.championId ? null : r.championId)} />
                    ))}
                  </div>
                )}
              </Panel>

              <Panel title="Candidate bans" subtitle="Deny value from observed opponent usage">
                {!recs ? (
                  recsLoading ? <SkeletonBlock className="h-36" /> : recsError ? (
                    <button type="button" onClick={() => session && refreshRecs(session.id)} className="min-h-[44px] w-full rounded-md border border-[var(--border-active)] px-3 text-xs font-medium text-[var(--text-secondary)]">Retry recommendation service</button>
                  ) : <p className="text-xs text-[var(--text-muted)]">Recommendations appear after the first draft action.</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {recs.bans.map((r) => (
                      <RecCard key={r.championId} rec={r} expanded={expandedRec === `b-${r.championId}`} onToggle={() => setExpandedRec(expandedRec === `b-${r.championId}` ? null : `b-${r.championId}`)} />
                    ))}
                  </div>
                )}
              </Panel>

              <Panel title="Champion relationships" subtitle="Observed synergy, matchup, flex and role-alt samples for the current game">
                {!relationships ? (
                  <SkeletonBlock className="h-32" />
                ) : (
                  <div className="flex flex-col gap-3 text-[11px] text-[var(--text-secondary)]">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-cyan)]">Historical synergies (current picks)</p>
                      {relationships.synergies.length === 0 ? (
                        <p className="mt-1 text-[var(--text-muted)]">No observed co-occurrence sample among our picks yet.</p>
                      ) : (
                        <ul className="mt-1 space-y-1">
                          {relationships.synergies.slice(0, 5).map((s) => (
                            <li key={s.championIds.join("-")} className="flex justify-between gap-2">
                              <span>{s.displayNames.join(" + ")}</span>
                              <span className="tnum font-mono text-[var(--text-muted)]">{s.wins}/{s.games} wins ({formatPct(s.winRate)})</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-violet)]">Opponent matchups</p>
                      {relationships.matchups.length === 0 ? (
                        <p className="mt-1 text-[var(--text-muted)]">No observed matchup sample for these champions.</p>
                      ) : (
                        <ul className="mt-1 space-y-1">
                          {relationships.matchups.slice(0, 5).map((m) => (
                            <li key={m.championIds.join("-")} className="flex justify-between gap-2">
                              <span>{m.displayNames[0]} vs {m.displayNames[1]}</span>
                              <span className="tnum font-mono text-[var(--text-muted)]">{m.wins}/{m.games} ({formatPct(m.winRate)})</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-green)]">Flex-pick possibilities (available pool)</p>
                      <p className="mt-1 flex flex-wrap gap-1.5">
                        {relationships.flexOptions.length === 0 ? (
                          <span className="text-[var(--text-muted)]">No flex champions available.</span>
                        ) : relationships.flexOptions.slice(0, 8).map((f) => (
                          <span key={f.championId} className="rounded bg-[var(--surface-3)] px-1.5 py-0.5 text-[10px]">
                            {f.displayName} <span className="text-[var(--text-muted)]">{f.primaryRole}/{f.flexRoles.join("/")}</span>
                          </span>
                        ))}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-amber)]">Role alternatives (available pool)</p>
                      <ul className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono text-[10px]">
                        {relationships.roleAlternatives.map((r) => (
                          <li key={r.role} className="flex justify-between gap-2">
                            <span>{r.role}</span>
                            <span className="text-[var(--text-muted)]">{r.available} · {r.topChampions.slice(0, 2).join(", ") || "—"}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <p className="text-[10px] leading-relaxed text-[var(--text-muted)]">{relationships.limitations[0]}</p>
                  </div>
                )}
              </Panel>

              <Panel title="Composition balance" subtitle="Our picks so far — coach-curated trait vectors">
                {!compProfile ? (
                  <SkeletonBlock className="h-40" />
                ) : (
                  <div className="flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 px-3 py-2 text-[11px]">
                      <span className="text-[var(--text-secondary)]">
                        Score <span className="tnum font-semibold text-[var(--text-primary)]">{compProfile.score === null ? "—" : compProfile.score}</span>
                      </span>
                      <span className="text-[var(--text-secondary)]">Physical {compProfile.physicalShare === null ? "unknown" : formatPct(compProfile.physicalShare)}</span>
                      <span className="text-[var(--text-secondary)]">Magic {compProfile.magicShare === null ? "unknown" : formatPct(compProfile.magicShare)}</span>
                    </div>
                    <div className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-[10px]">
                      <p className="text-[var(--text-muted)]">
                        Role coverage: {compProfile.roleCoverage.length > 0 ? compProfile.roleCoverage.join(" · ") : "none yet"}
                      </p>
                      <p className={compProfile.missingRoles.length > 0 ? "mt-1 text-[var(--accent-amber)]" : "mt-1 text-[var(--accent-green)]"}>
                        {compProfile.missingRoles.length > 0 ? `Missing roles: ${compProfile.missingRoles.join(" · ")}` : "All five roles covered"}
                      </p>
                    </div>
                    {Object.entries(compProfile.dimensions).map(([dim, v]) => (
                      <div key={dim}>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[var(--text-secondary)]">{dim.replace(/([A-Z])/g, " $1").toLowerCase()}</span>
                          <span className="tnum text-[var(--text-muted)]">{v === null ? "unknown" : v}</span>
                        </div>
                        <div className="mt-1 h-1.5 rounded-full bg-[var(--surface-3)]">
                          <div className={`h-1.5 rounded-full ${v === null ? "bg-[var(--surface-3)]" : "signal-gradient"}`} style={{ width: v === null ? "6px" : `${v}%` }} />
                        </div>
                      </div>
                    ))}
                    <p className="flex items-start gap-1.5 pt-1 text-[10px] text-[var(--text-muted)]">
                      <ConfidenceGlyph size={12} /> Unknown dimensions stay unknown — they are excluded from scores, never invented.
                    </p>
                  </div>
                )}
              </Panel>

              {selected && (
                <Panel title="Champion history" subtitle={`${getChampion(selected)?.displayName ?? selected} · vs ${session.opponentTeamId} in this dataset`}>
                  {!champHistory ? (
                    <p className="text-xs text-[var(--text-muted)]">No recorded pick/ban history for this champion in the current dataset.</p>
                  ) : (
                    <div className="flex flex-col gap-2 text-[11px] text-[var(--text-secondary)]">
                      {champHistory.usage ? (
                        <p className="tnum">
                          {champHistory.usage.picks} picks / {champHistory.usage.bans} bans in {champHistory.usage.eligibleGames} draft-covered games · first rotation {champHistory.usage.firstRotationPicks} · pick rate {formatPct(champHistory.usage.pickRate.value)} · ban rate {formatPct(champHistory.usage.banRate.value)}
                        </p>
                      ) : (
                        <p>No picks or bans recorded for this team under the dataset.</p>
                      )}
                      {champHistory.usage && (
                        <p className="tnum font-mono text-[10px] text-[var(--text-muted)]">
                          Blue {champHistory.usage.bySide.BLUE.picks}/{champHistory.usage.bySide.BLUE.games} · Red {champHistory.usage.bySide.RED.picks}/{champHistory.usage.bySide.RED.games}{champHistory.sideDependence ? ` · delta ${formatPct(champHistory.sideDependence.delta)}${champHistory.sideDependence.intervalsDisjoint ? " (CIs disjoint)" : ""}` : ""}
                        </p>
                      )}
                      {Object.keys(champHistory.patchDistribution).length > 0 && (
                        <p className="font-mono text-[10px] text-[var(--text-muted)]">
                          Patch split: {Object.entries(champHistory.patchDistribution).map(([p, v]) => `${p} ×${v.games} (${v.picks}p/${v.bans}b)`).join(" · ")}
                        </p>
                      )}
                      {champHistory.recentGames.length > 0 && (
                        <ul className="flex max-h-32 flex-col gap-1 overflow-y-auto font-mono text-[10px]">
                          {champHistory.recentGames.slice(0, 5).map((g) => (
                            <li key={g.gameId} className="flex items-center justify-between gap-2 rounded bg-[var(--surface-2)]/60 px-2 py-1">
                              <span>{g.gameId}</span>
                              <span className="text-[var(--text-muted)]">patch {g.patch} · {g.picks.length ? `pick ×${g.picks.length}` : `ban ×${g.bans.length}`}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </Panel>
              )}

              {recs && recs.alternatives.length > 0 && (
                <Panel title="Alternative compositions" subtitle="Greedy builds from the available pool">
                  <div className="flex flex-col gap-2">
                    {recs.alternatives.map((a, i) => (
                      <div key={i} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 p-3">
                        <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--accent-violet)]"><CompositionGlyph size={13} /> Variant {i + 1} {a.score !== null && <span className="tnum text-[var(--text-muted)]">· comp score {a.score}</span>}</p>
                        <p className="mt-1.5 flex flex-wrap gap-1.5">
                          {a.championIds.map((id) => (
                            <span key={id} className="rounded bg-[var(--surface-3)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]">{getChampion(id)?.displayName ?? id}</span>
                          ))}
                        </p>
                      </div>
                    ))}
                  </div>
                </Panel>
              )}
            </div>
          </div>
        </>
      )}

      <AlertDialog open={cancelConfirmOpen} onOpenChange={setCancelConfirmOpen}>
        <AlertDialogContent className="border-[var(--border-subtle)] bg-[var(--bg-primary)]">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[var(--text-primary)]">Cancel this series?</AlertDialogTitle>
            <AlertDialogDescription className="text-[var(--text-secondary)]">
              The active session moves to the cancelled state and its current drafting board is locked. Finalized games and the audit trail remain intact. You can still reset the series explicitly from Series Lab if you want to start again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-[var(--border-subtle)] bg-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]">
              Keep series active
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-[var(--accent-coral)] text-[var(--bg-void)] hover:bg-[var(--accent-coral)]/90"
              onClick={() => {
                setCancelConfirmOpen(false);
                void mutate((id, v) => apiPost(`/api/draft/sessions/${id}/cancel`, { expectedStateVersion: v }), "Series cancelled — board locked.");
              }}
            >
              Cancel series
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Reset confirmation — destructive action requires an explicit decision */}
      <AlertDialog open={resetConfirmOpen} onOpenChange={setResetConfirmOpen}>
        <AlertDialogContent className="border-[var(--border-subtle)] bg-[var(--bg-primary)]">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[var(--text-primary)]">Reset this game board?</AlertDialogTitle>
            <AlertDialogDescription className="text-[var(--text-secondary)]">
              This clears all bans, picks and role assignments for the current game and returns the board to an empty,
              validated state. Undo history is also cleared. Previous games and the Fearless restriction ledger are
              untouched. You can rebuild the draft immediately afterwards.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-[var(--border-subtle)] bg-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]">
              Keep the board
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-[var(--accent-coral)] text-[var(--bg-void)] hover:bg-[var(--accent-coral)]/90"
              onClick={() => {
                setResetConfirmOpen(false);
                mutate((id, v) => apiPost(`/api/draft/sessions/${id}/reset`, { expectedStateVersion: v }), "Board reset — all slots are empty again.");
              }}
            >
              Reset board
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* ------------------------------ subcomponents ----------------------------- */

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
      {label}
      <span className="cfg-select-wrap">{children}</span>
    </label>
  );
}

function SideBoard({
  game,
  side,
  label,
  isOur,
  players,
  onAssignRole,
}: {
  game: DraftGameState;
  side: Side;
  label: string;
  isOur: boolean;
  players: { id: string; playerKey: string; handle: string }[];
  onAssignRole: (pickIndex: number, role: Role, playerId?: string | null) => void;
}) {
  const bucket = side === "BLUE" ? game.blue : game.red;
  return (
    <div className={`rounded-xl border p-3.5 ${isOur ? "border-[var(--accent-cyan)]/40 bg-[var(--accent-cyan)]/[0.04]" : "border-[var(--border-subtle)] bg-[var(--surface-1)]/70"}`}>
      <div className="mb-2.5 flex items-center justify-between">
        <p className="text-xs font-semibold text-[var(--text-primary)]">
          {side === "BLUE" ? "■" : "□"} {label} <span className="font-normal text-[var(--text-muted)]">({side.toLowerCase()}{isOur ? " · us" : ""})</span>
        </p>
        <span className="font-mono text-[10px] text-[var(--text-muted)]">{bucket.bans.filter(Boolean).length} bans / {bucket.picks.length} picks</span>
      </div>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {bucket.bans.map((b, i) => {
          const champ = b ? getChampion(b) : null;
          return (
            <div key={i} className={`flex h-9 min-w-[42px] flex-1 items-center justify-center rounded border ${b ? "ban-eliminate border-[var(--accent-coral)]/50 bg-[var(--accent-coral)]/10" : "border-dashed border-[var(--border-subtle)]"}`}>
              <span className={`truncate px-1 text-[10px] ${b ? "font-mono text-[var(--accent-coral)]" : "text-[var(--text-disabled)]"}`}>{champ ? champ.displayName : "empty"}</span>
            </div>
          );
        })}
      </div>
      <div className="flex flex-col gap-1.5">
        {bucket.picks.length === 0 && (
          <p className="rounded border border-dashed border-[var(--border-subtle)] px-2 py-2 text-center text-[10px] text-[var(--text-disabled)]">No picks yet</p>
        )}
        {bucket.picks.map((p, i) => {
          const champ = getChampion(p.championId);
          const RoleGlyph = p.role ? ROLE_GLYPHS[p.role] : null;
          return (
            <div key={`${p.championId}-${i}`} className="pick-confirm flex items-center justify-between gap-2 rounded border border-[var(--accent-cyan)]/40 bg-[var(--accent-cyan)]/10 px-2.5 py-1.5">
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate text-xs font-medium text-[var(--text-primary)]">{champ?.displayName}</span>
                {RoleGlyph && <span className="text-[var(--text-muted)]"><RoleGlyph size={12} /></span>}
              </span>
              {game.status === "drafting" ? (
                <select
                  value={p.role ?? ""}
                  onChange={(e) => e.target.value && onAssignRole(i, e.target.value as Role, p.playerId)}
                  aria-label={`Assign role to ${champ?.displayName}`}
                  className="min-h-[36px] rounded border border-[var(--border-subtle)] bg-[var(--surface-2)] px-2 py-1 text-xs text-[var(--text-secondary)]"
                >
                  <option value="">role…</option>
                  {[champ?.primaryRole, ...(champ?.flexRoles ?? [])].filter(Boolean).map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              ) : (
                <span className="font-mono text-[10px] text-[var(--text-muted)]">{p.role ?? "unassigned"}</span>
              )}
              {isOur && game.status === "drafting" && p.role && (
                <select
                  value={p.playerId ?? ""}
                  onChange={(e) => onAssignRole(i, p.role as Role, e.target.value || null)}
                  aria-label={`Assign player to ${champ?.displayName}`}
                  className="max-w-[86px] rounded border border-[var(--border-subtle)] bg-[var(--surface-2)] px-1 py-1 text-[9px] text-[var(--text-secondary)]"
                >
                  <option value="">player…</option>
                  {players.map((pl) => (
                    <option key={pl.id} value={pl.playerKey}>{pl.handle}</option>
                  ))}
                </select>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RecCard({ rec, expanded, onToggle }: { rec: Recommendation; expanded: boolean; onToggle: () => void }) {
  const isBan = rec.recommendationType === "ban";
  return (
    <div className={`rounded-lg border p-3 ${isBan ? "border-[var(--accent-coral)]/30 bg-[var(--accent-coral)]/[0.04]" : "border-[var(--accent-cyan)]/30 bg-[var(--accent-cyan)]/[0.04]"}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
          {isBan ? <span className="text-[var(--accent-coral)]"><BanGlyph size={14} /></span> : <span className="text-[var(--accent-cyan)]"><PickGlyph size={14} /></span>}
          {rec.candidateName}
        </p>
        <span className="tnum rounded bg-[var(--surface-3)] px-2 py-0.5 text-xs font-semibold text-[var(--text-primary)]">{rec.score}</span>
      </div>
      <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">{rec.explanation}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {rec.supportingEvidence[0] && <EvidenceChip evidenceId={rec.supportingEvidence[0].id} compact />}
        <button type="button" onClick={onToggle} aria-expanded={expanded} className="inline-flex min-h-[36px] items-center rounded px-2 text-[11px] font-medium text-[var(--accent-cyan)] hover:underline">
          {expanded ? "Hide breakdown" : "Score breakdown"}
        </button>
        {rec.confidenceInterval && (
          <span className="tnum text-[10px] text-[var(--text-muted)]">CI {formatPct(rec.confidenceInterval.lower)}–{formatPct(rec.confidenceInterval.upper)}</span>
        )}
      </div>
      {expanded && (
        <div className="mt-2.5 space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5">
          {rec.scoreBreakdown.map((b) => (
            <div key={b.component} className="flex items-center justify-between gap-2 text-[10px]">
              <span className="text-[var(--text-secondary)]">{b.component} <span className="text-[var(--text-muted)]">(w {b.weight})</span></span>
              <span className="tnum text-[var(--text-muted)]">{b.weighted === null ? "excluded" : b.weighted.toFixed(1)} · {b.note}</span>
            </div>
          ))}
          {rec.positiveFactors.map((f) => (
            <p key={f} className="text-[10px] text-[var(--accent-green)]">+ {f}</p>
          ))}
          {rec.riskFactors.map((f) => (
            <p key={f} className="text-[10px] text-[var(--accent-amber)]">⚠ {f}</p>
          ))}
          <p className="text-[10px] text-[var(--text-muted)]">Alternatives: {rec.alternatives.join(", ") || "none in pool"}</p>
        </div>
      )}
    </div>
  );
}

function OpponentMini({ teamId }: { teamId: string }) {
  const [data, setData] = useState<{ usage: { championId: string; displayName: string; picks: number; bans: number; pickRate: { value: number | null }; primaryRole: string }[] } | null>(null);
  useEffect(() => {
    apiFetch<{ usage: { championId: string; displayName: string; picks: number; bans: number; pickRate: { value: number | null }; primaryRole: string }[] }>(`/api/scouting/opponents/${teamId}`)
      .then((p) => setData({ usage: p.usage.slice(0, 8) }))
      .catch(() => setData(null));
  }, [teamId]);
  if (!data) return <SkeletonBlock className="h-48" />;
  return (
    <ul className="flex flex-col gap-1.5 text-xs">
      {data.usage.map((u) => (
        <li key={u.championId} className="flex items-center justify-between gap-2 rounded bg-[var(--surface-2)]/60 px-2.5 py-1.5">
          <span className="min-w-0 truncate text-[var(--text-primary)]">{u.displayName}</span>
          <span className="tnum shrink-0 font-mono text-[10px] text-[var(--text-muted)]">{u.picks}p/{u.bans}b · {formatPct(u.pickRate.value)}</span>
        </li>
      ))}
    </ul>
  );
}
