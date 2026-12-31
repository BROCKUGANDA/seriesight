"use client";

import { SeriesCoreStage } from "@/components/fx/series-core-stage";

/**
 * Series Lab (PRD D6) — the signature feature. Five-game interactive series board
 * with progressive Fearless availability, counterfactual cloning and the series
 * strategy map (Game 1 choices → restrictions → next-game pool).
 */
import { useCallback, useEffect, useState } from "react";
import { ApiClientError, apiFetch, apiPost } from "@/lib/api-client";
import { useAppRoute } from "@/hooks/use-app-route";
import { Panel, EmptyState, SkeletonBlock, StatTile, ConfidenceBadge } from "@/components/common/primitives";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { SeriesGlyph, HardFearlessGlyph, SoftFearlessGlyph, CounterfactualGlyph, RiskGlyph, PickGlyph, BanGlyph } from "@/components/icons/seriesight-icons";
import { useWorkspaceStore, haptic } from "@/store/workspace";
import type { DraftSession, FearlessMode, Recommendation, SeriesFormat, Side } from "@/domain/types";
import { formatPct } from "@/domain/analytics/stats";
import { getChampion } from "@/fixtures/champions";
import { compositionProfile, compositionScore } from "@/domain/analytics/composition";
import { SeriesDecisionTree } from "@/components/workspaces/series-decision-tree";

interface RestrictionsPayload {
  sessionId: string;
  mode: FearlessMode;
  scope: string;
  restrictions: {
    gameNumber: number;
    introducedByTeam: Record<string, string[]>;
    introducedBansByTeam?: Record<string, string[]>;
    restrictedNextByTeam?: Record<string, string[]>;
    poolRemaining: number;
    restrictedNext: string[];
  }[];
  nextGamePreview: {
    nextGameNumber: number;
    ourSide: Side;
    ourRestricted: string[];
    opponentRestricted: string[];
    poolRemaining: { ours: number; opponent: number };
    rolePools: { ours: RolePoolSummary; opponent: RolePoolSummary };
    picks: Recommendation[];
    bans: Recommendation[];
    alternatives: { championIds: string[]; score: number | null }[];
    opponentTendencies: { championId: string; displayName: string; picks: number; pickRate: number | null; available: boolean }[];
  } | null;
}
interface RolePoolSummary {
  availableCount: number;
  flexCount: number;
  byRole: Record<string, number>;
}
interface CounterfactualPayload {
  base: { gameNumber: number; picks: string[]; restrictedForNext: string[]; poolRemaining: number; rolePools: { ours: RolePoolSummary; opponent: RolePoolSummary } };
  variant: { gameNumber: number; picks: string[]; restrictedForNext: string[]; poolRemaining: number; rolePools: { ours: RolePoolSummary; opponent: RolePoolSummary } };
  delta: { newlyAvailable: string[]; newlyRestricted: string[] };
}
interface TeamRow { id: string; shortName: string; name?: string; isOurTeam: boolean }

export function SeriesLab() {
  const activeSession = useWorkspaceStore((s) => s.activeSession);
  const setActiveSession = useWorkspaceStore((s) => s.setActiveSession);
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const hapticsEnabled = useWorkspaceStore((s) => s.hapticsEnabled);
  const [, navigate] = useAppRoute();

  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [cfgOpponent, setCfgOpponent] = useState("NVX");
  const [cfgMode, setCfgMode] = useState<"hard" | "soft" | "none">("hard");
  const [cfgFormat, setCfgFormat] = useState<SeriesFormat>("BO5");
  const [cfgSide, setCfgSide] = useState<Side>("BLUE");
  const [cfgTournament, setCfgTournament] = useState("");
  const [cfgPatch, setCfgPatch] = useState("");
  const [tournaments, setTournaments] = useState<{ id: string; title: string }[]>([]);
  const [patches, setPatches] = useState<string[]>([]);
  const [resetOpen, setResetOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [restrictionsState, setRestrictionsState] = useState<{ sessionId: string; payload: RestrictionsPayload } | null>(null);
  const [cf, setCf] = useState<CounterfactualPayload | null>(null);
  const [cfSource, setCfSource] = useState<{ gameNumber: number; remove: string } | null>(null);
  const [cfAdd, setCfAdd] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
  const [savingNote, setSavingNote] = useState<number | null>(null);
  const [progressHelpOpen, setProgressHelpOpen] = useState(false);
  const [viewTab, setViewTab] = useState<"board" | "tree">("board");

  useEffect(() => {
    apiFetch<TeamRow[]>("/api/teams").then((rows) => {
      setTeams(rows);
      const opponents = rows.filter((team) => !team.isOurTeam);
      setCfgOpponent((current) => opponents.some((team) => team.id === current) ? current : (opponents[0]?.id ?? rows[0]?.id ?? ""));
    }).catch(() => setTeams([]));
    apiFetch<{ id: string; title: string }[]>("/api/tournaments").then(setTournaments).catch(() => setTournaments([]));
    apiFetch<{ patch: string }[]>("/api/series").then((rows) => setPatches([...new Set(rows.map((s) => s.patch).filter((p) => p && p !== "unknown"))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })))).catch(() => setPatches([]));
  }, []);

  const loadRestrictions = useCallback(async (sessionId: string) => {
    try {
      const payload = await apiFetch<RestrictionsPayload>(`/api/draft/sessions/${sessionId}/restrictions`);
      setRestrictionsState({ sessionId, payload });
    } catch {
      setRestrictionsState(null);
    }
  }, []);

  useEffect(() => {
    const sessionId = activeSession?.id;
    if (sessionId) queueMicrotask(() => void loadRestrictions(sessionId));
  }, [activeSession, loadRestrictions]);

  useEffect(() => {
    queueMicrotask(() => setNoteDrafts({}));
  }, [activeSession?.id]);

  const saveGameNote = async (gameNumber: number) => {
    if (!activeSession) return;
    const draft = noteDrafts[gameNumber];
    if (draft === undefined) return;
    setSavingNote(gameNumber);
    try {
      const result = await apiFetch<{ session: DraftSession }>(
        `/api/draft/sessions/${encodeURIComponent(activeSession.id)}/games/${gameNumber}`,
        {
          method: "PATCH",
          body: JSON.stringify({ notes: draft, expectedStateVersion: activeSession.stateVersion }),
        },
      );
      setActiveSession(result.session);
      setNoteDrafts((prev) => {
        const next = { ...prev };
        delete next[gameNumber];
        return next;
      });
      pushToast(`Game ${gameNumber} strategy notes saved.`, "ok");
    } catch (e) {
      pushToast(
        e instanceof ApiClientError
          ? `Notes could not be saved — ${e.message} (${e.code}).`
          : "Notes could not be saved. Check your connection and try again.",
        "error",
      );
    } finally {
      setSavingNote(null);
    }
  };

  const createSeries = async () => {
    setBusy(true);
    setError(null);
    try {
      const rulesetId = cfgMode === "none" ? `std-${cfgFormat.toLowerCase()}` : `ff-${cfgMode}-${cfgFormat.toLowerCase()}`;
      const s = await apiPost<DraftSession>("/api/draft/sessions", {
        opponentTeamId: cfgOpponent,
        format: cfgFormat,
        rulesetId,
        modeOverride: cfgMode,
        ourSide: cfgSide,
        tournamentId: cfgTournament || null,
        patch: cfgPatch || undefined,
      });
      setActiveSession(s);
      setCf(null);
      setCfSource(null);
      setCfAdd(s.pool.find((id) => getChampion(id)) ?? "");
      setViewTab("board");
      pushToast(`Series Lab ready — ${cfgFormat} vs ${cfgOpponent}.`);
      haptic("pick", hapticsEnabled);
    } catch (e) {
      setError(e instanceof ApiClientError ? e : new ApiClientError({ code: "INTERNAL_ERROR", message: "Failed to create series.", retryable: true, recovery: "Retry." }));
    } finally {
      setBusy(false);
    }
  };

  const advance = async () => {
    if (!activeSession) return;
    setBusy(true);
    setError(null);
    try {
      const result = await apiPost<{ session: DraftSession }>(`/api/draft/sessions/${activeSession.id}/next-game`, {
        expectedStateVersion: activeSession.stateVersion,
      });
      setActiveSession(result.session);
      pushToast(`Game ${result.session.currentGame} opened — availability recalculated.`);
      haptic("complete", hapticsEnabled);
    } catch (e) {
      if (e instanceof ApiClientError) {
        setError(e);
        if (e.code === "DRAFT_STALE_VERSION") {
          const fresh = await apiFetch<DraftSession>(`/api/draft/sessions/${activeSession.id}`).catch(() => null);
          if (fresh) {
            setActiveSession(fresh);
            setError(null);
            pushToast("Series was stale — reloaded the latest state. No corruption occurred.", "warn");
          }
        }
      } else {
        setError(new ApiClientError({ code: "INTERNAL_ERROR", message: "Failed to advance the series.", retryable: true, recovery: "Retry." }));
      }
    } finally {
      setBusy(false);
    }
  };

  const resetSeries = async () => {
    if (!activeSession) return;
    setBusy(true);
    setError(null);
    try {
      const result = await apiPost<{ session: DraftSession }>(`/api/draft/sessions/${activeSession.id}/reset`, {
        expectedStateVersion: activeSession.stateVersion,
        scope: "series",
      });
      setActiveSession(result.session);
      setCf(null);
      setCfSource(null);
      setRestrictionsState(null);
      setResetOpen(false);
      pushToast("Series board reset to an empty Game 1.", "ok");
    } catch (e) {
      setError(e instanceof ApiClientError ? e : new ApiClientError({ code: "INTERNAL_ERROR", message: "Failed to reset the series.", retryable: true, recovery: "Retry." }));
      setResetOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const cancelSeries = async () => {
    if (!activeSession) return;
    setBusy(true);
    setError(null);
    try {
      const result = await apiPost<{ session: DraftSession }>(`/api/draft/sessions/${activeSession.id}/cancel`, {
        expectedStateVersion: activeSession.stateVersion,
      });
      setActiveSession(result.session);
      setCancelOpen(false);
      pushToast("Series cancelled — board locked. Reset series to start again.", "warn");
    } catch (e) {
      setError(e instanceof ApiClientError ? e : new ApiClientError({ code: "INTERNAL_ERROR", message: "Failed to cancel the series.", retryable: true, recovery: "Retry." }));
      setCancelOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const runCounterfactual = async (gameNumber: number, remove: string) => {
    if (!activeSession) return;
    setBusy(true);
    try {
      const result = await apiPost<CounterfactualPayload>("/api/series-lab/counterfactual", {
        sessionId: activeSession.id,
        baseGameNumber: gameNumber,
        removeChampionId: remove,
        addChampionId: cfAddValue,
      });
      setCf(result);
      setCfSource({ gameNumber, remove });
    } catch (e) {
      pushToast(
        e instanceof ApiClientError
          ? `The simulation could not run — ${e.message} (${e.code}). ${e.recovery ?? "Finalize the game first, then retry."}`
          : "The simulation could not run. Check your connection and try again.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const session = activeSession;
  const restrictions = session && restrictionsState?.sessionId === session.id ? restrictionsState.payload : null;
  const maxGames = session ? (session.format === "BO1" ? 1 : session.format === "BO3" ? 3 : 5) : 5;
  const cfPool = session ? session.pool.filter((id) => getChampion(id)) : [];
  const cfAddValue = cfPool.includes(cfAdd) && cfAdd !== cfSource?.remove
    ? cfAdd
    : (cfPool.find((id) => id !== cfSource?.remove) ?? "");

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="pointer-events-none motion-reduce:hidden" aria-hidden="true"><SeriesCoreStage size={72} /></div>
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">Series Lab</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--text-secondary)]">
            Simulate strategy evolution across an entire series. A pick in one game changes the strategic possibilities of the next — Seriesight calculates those restrictions automatically.
          </p>
        </div>
        {session && (
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--text-muted)]">
            <span className="rounded border border-[var(--border-subtle)] px-2 py-1">{session.format} vs {session.opponentTeamId}</span>
            <span className="rounded border border-[var(--border-subtle)] px-2 py-1">{session.mode === "none" ? "standard" : `${session.mode} fearless`}</span>
            {session.status === "active" && (
              <button type="button" onClick={() => setCancelOpen(true)} disabled={busy} className="min-h-[36px] rounded border border-[var(--accent-coral)]/50 px-2 py-1 text-[var(--accent-coral)] disabled:opacity-50">
                Cancel series
              </button>
            )}
            {session.status === "cancelled" && (
              <span className="rounded border border-[var(--accent-coral)]/50 px-2 py-1 text-[var(--accent-coral)]">cancelled</span>
            )}
            <button type="button" onClick={() => setResetOpen(true)} disabled={busy} className="min-h-[36px] rounded border border-[var(--accent-coral)]/50 px-2 py-1 text-[var(--accent-coral)] disabled:opacity-50">
              Reset series
            </button>
          </div>
        )}
      </header>

      {/* Create series */}
      {!session && (
        <Panel title="Start a series simulation" subtitle="Configure the Fearless ruleset, then draft game by game">
          {error && <p role="alert" className="mb-3 rounded border border-[var(--accent-coral)]/40 bg-[var(--accent-coral)]/10 px-3 py-2 text-xs text-[var(--accent-coral)]">{error.message}</p>}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-6">
            <label className="flex flex-col gap-1.5 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Opponent
              <select value={cfgOpponent} onChange={(e) => setCfgOpponent(e.target.value)} className="cfg-select" aria-label="Opponent">
                {teams.filter((t) => !t.isOurTeam).map((t) => <option key={t.id} value={t.id}>{t.shortName} — {t.name}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Format
              <select value={cfgFormat} onChange={(e) => setCfgFormat(e.target.value as SeriesFormat)} className="cfg-select" aria-label="Format">
                {["BO1", "BO3", "BO5"].map((f) => <option key={f}>{f}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Our side (Game 1)
              <select value={cfgSide} onChange={(e) => setCfgSide(e.target.value as Side)} className="cfg-select" aria-label="Our side">
                <option value="BLUE">Blue side</option>
                <option value="RED">Red side</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Tournament
              <select value={cfgTournament} onChange={(e) => setCfgTournament(e.target.value)} className="cfg-select" aria-label="Tournament">
                <option value="">Unscoped / practice</option>
                {tournaments.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Patch
              <select value={cfgPatch} onChange={(e) => setCfgPatch(e.target.value)} className="cfg-select" aria-label="Patch">
                <option value="">Current dataset patch</option>
                {patches.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Fearless ruleset
              <select value={cfgMode} onChange={(e) => setCfgMode(e.target.value as "hard" | "soft" | "none")} className="cfg-select" aria-label="Fearless ruleset">
                <option value="hard">Hard / Full Fearless (both teams)</option>
                <option value="soft">Soft Fearless (own picks)</option>
                <option value="none">Standard draft</option>
              </select>
            </label>
          </div>
          <button type="button" onClick={createSeries} disabled={busy} className="mt-4 rounded-lg border border-[var(--accent-violet)]/60 bg-[var(--accent-violet)]/10 px-5 py-2.5 text-sm font-semibold text-[var(--accent-violet)] disabled:opacity-50">
            {busy ? "Creating…" : "Create series board"}
          </button>
        </Panel>
      )}

      {session && (
        <>
          {error && <p role="alert" className="rounded border border-[var(--accent-coral)]/40 bg-[var(--accent-coral)]/10 px-3 py-2 text-xs text-[var(--accent-coral)]">{error.message} — {error.recovery}</p>}
          {session.status === "cancelled" && (
            <div role="status" className="rounded-xl border border-[var(--accent-coral)]/40 bg-[var(--accent-coral)]/10 px-4 py-3 text-xs text-[var(--accent-coral)]">
              This series is cancelled and locked. Finalized games remain available for review; use <strong>Reset series</strong> to return to an empty Game 1.
            </div>
          )}

          <div className="flex gap-2" role="tablist" aria-label="Series Lab views">
            {(["board", "tree"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={viewTab === tab}
                onClick={() => setViewTab(tab)}
                className={`min-h-[40px] rounded-lg border px-4 text-sm font-medium transition-colors ${
                  viewTab === tab
                    ? "border-[var(--accent-violet)]/60 bg-[var(--accent-violet)]/10 text-[var(--accent-violet)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {tab === "board" ? "Series board" : "Decision tree"}
              </button>
            ))}
          </div>

          {viewTab === "tree" ? (
            <SeriesDecisionTree sessionId={session.id} />
          ) : (
            <>
          {/* Five-game board */}
          <Panel
            title="Series board"
            subtitle={`Games 1–${maxGames} · each panel shows draft status, selections and introduced restrictions`}
            actions={
              session.games.some((g) => g.status === "finalized") && session.currentGame < maxGames ? (
                <button type="button" onClick={advance} disabled={busy} className="rounded-md border border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan)]/10 px-3 py-1.5 text-xs font-medium text-[var(--accent-cyan)]">
                  Advance to Game {session.currentGame + 1}
                </button>
              ) : null
            }
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-5">
              {Array.from({ length: maxGames }).map((_, i) => {
                const n = i + 1;
                const g = session.games.find((x) => x.gameNumber === n);
                const active = session.currentGame === n;
                const restr = restrictions?.restrictions.find((r) => r.gameNumber === n);
                return (
                  <article
                    key={n}
                    aria-label={`Game ${n}`}
                    className={`flex flex-col gap-2.5 rounded-xl border p-3.5 ${
                      active
                        ? "active-trace border-[var(--accent-violet)]/60 bg-[var(--accent-violet)]/[0.06]"
                        : g
                          ? "border-[var(--border-subtle)] bg-[var(--surface-1)]/70"
                          : "border-dashed border-[var(--border-subtle)] bg-transparent"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${active ? "text-[var(--accent-violet)]" : g ? "text-[var(--text-primary)]" : "text-[var(--text-disabled)]"}`}>
                        <SeriesGlyph size={14} /> Game {n}
                      </span>
                      {g ? (
                        <span className={`rounded-full px-2 py-0.5 text-[10px] ${g.status === "finalized" ? "bg-[var(--accent-green)]/10 text-[var(--accent-green)]" : "bg-[var(--accent-cyan)]/10 text-[var(--accent-cyan)]"}`}>
                          {g.status === "finalized" ? "drafted" : "drafting"}
                        </span>
                      ) : (
                        <span className="text-[10px] text-[var(--text-disabled)]">locked</span>
                      )}
                    </div>
                    {g ? (
                      <>
                        {([["BLUE", g.blue], ["RED", g.red]] as const).map(([side, bucket]) => {
                          const isOurBucket = bucket.teamId === session.ourTeamId;
                          const compScore = bucket.picks.length > 0 ? compositionScore(compositionProfile(bucket.picks.map((p) => p.championId))) : null;
                          return (
                            <div key={side}>
                              <p className="mb-1 flex items-center justify-between text-[9px] uppercase tracking-wider text-[var(--text-muted)]">
                                <span>{isOurBucket ? "Our picks" : "Opponent picks"} · {teams.find((t) => t.id === bucket.teamId)?.shortName ?? bucket.teamId}</span>
                                <span className="tnum normal-case">{compScore !== null ? `comp ${compScore}` : bucket.picks.length ? "comp —" : ""}</span>
                              </p>
                              <div className="grid grid-cols-5 gap-1">
                                {bucket.picks.map((p, idx) => (
                                  <div key={idx} className={`flex h-8 items-center justify-center rounded border ${isOurBucket ? "border-[var(--accent-cyan)]/40 bg-[var(--accent-cyan)]/10" : "border-[var(--accent-coral)]/40 bg-[var(--accent-coral)]/10"}`} title={getChampion(p.championId)?.displayName}>
                                    <span className="truncate px-1 text-[9px] text-[var(--text-primary)]">{getChampion(p.championId)?.displayName.slice(0, 6)}</span>
                                  </div>
                                ))}
                                {Array.from({ length: 5 - bucket.picks.length }).map((_, idx) => (
                                  <div key={`e${idx}`} className="h-8 rounded border border-dashed border-[var(--border-subtle)]" />
                                ))}
                              </div>
                            </div>
                          );
                        })}
                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Restrictions introduced</p>
                          <div className="mt-1 flex flex-col gap-1.5">
                            {Object.entries(restr?.introducedByTeam ?? {}).map(([teamId, champions]) => (
                              <div key={teamId}>
                                <p className="text-[9px] text-[var(--text-muted)]">
                                  {teamId === session.ourTeamId ? "Our picks" : "Opponent picks"} · {teams.find((t) => t.id === teamId)?.shortName ?? teamId}
                                </p>
                                <div className="mt-0.5 flex flex-wrap gap-1">
                                  {champions.length === 0 && <span className="text-[10px] text-[var(--text-disabled)]">none</span>}
                                  {champions.map((c) => (
                                    <span key={c} className="rounded bg-[var(--surface-3)] px-1.5 py-0.5 font-mono text-[9px] text-[var(--text-secondary)]" title={getChampion(c)?.displayName}>
                                      {getChampion(c)?.displayName.slice(0, 9) ?? c}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            ))}
                            {restr && Object.values(restr.introducedBansByTeam ?? {}).some((bans) => bans.length > 0) && (
                              <div>
                                <p className="text-[9px] text-[var(--text-muted)]">Bans tracked separately</p>
                                <div className="mt-0.5 flex flex-wrap gap-1">
                                  {Object.entries(restr.introducedBansByTeam ?? {}).flatMap(([teamId, bans]) =>
                                    bans.map((c) => (
                                      <span key={`${teamId}-${c}`} className="rounded border border-[var(--accent-coral)]/30 px-1.5 py-0.5 font-mono text-[9px] text-[var(--accent-coral)]" title={`${teamId} banned ${getChampion(c)?.displayName ?? c}`}>
                                        {getChampion(c)?.displayName.slice(0, 9) ?? c}
                                      </span>
                                    )),
                                  )}
                                </div>
                              </div>
                            )}
                            {(!restr || Object.values(restr.introducedByTeam).flat().length === 0) && <span className="text-[10px] text-[var(--text-disabled)]">none yet</span>}
                          </div>
                        </div>
                        {restr && (
                          <p className="tnum mt-auto text-[10px] text-[var(--text-muted)]">
                            Remaining pool for this game: <span className="font-semibold text-[var(--text-primary)]">{restr.poolRemaining}</span> of {session.pool.length}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                        Drafted after Game {n - 1} is finalized. Restrictions from earlier games will apply automatically.
                      </p>
                    )}
                    <textarea
                      value={noteDrafts[n] ?? g?.notes ?? ""}
                      onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [n]: e.target.value }))}
                      placeholder="Strategy notes…"
                      aria-label={`Strategy notes for game ${n}`}
                      disabled={!g}
                      className="mt-1 min-h-[46px] rounded border border-[var(--border-subtle)] bg-[var(--surface-2)]/70 px-2 py-1.5 text-[10px] text-[var(--text-secondary)] placeholder:text-[var(--text-disabled)] disabled:opacity-40"
                    />
                    {g && noteDrafts[n] !== undefined && noteDrafts[n] !== (g.notes ?? "") && (
                      <button
                        type="button"
                        onClick={() => void saveGameNote(n)}
                        disabled={savingNote !== null || busy}
                        className="min-h-[30px] rounded border border-[var(--accent-cyan)]/50 bg-[var(--accent-cyan)]/10 px-2 py-1 text-[10px] font-medium text-[var(--accent-cyan)] disabled:opacity-50"
                      >
                        {savingNote === n ? "Saving…" : "Save notes"}
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
            {session.currentGame > 1 && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => navigate("draft")} className="min-h-[44px] rounded-md border border-[var(--border-active)] px-3 py-2 text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]">
                  Open Game {session.currentGame} in the Draft Room
                </button>
                <button type="button" onClick={() => setProgressHelpOpen(true)} className="min-h-[44px] rounded-md border border-[var(--border-subtle)] px-3 py-2 text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]">
                  How does progression work?
                </button>
              </div>
            )}
          </Panel>

          {restrictions?.nextGamePreview && (
            <Panel
              title={`Game ${restrictions.nextGamePreview.nextGameNumber} preview`}
              subtitle={`Recalculated after Game ${session.currentGame}: reduced pool, opponent tendencies, role pools and strategic alternatives`}
            >
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-[var(--accent-cyan)]">Availability & role pools</p>
                  <p className="tnum mt-2 text-xs text-[var(--text-secondary)]">
                    Our pool: <span className="font-semibold text-[var(--text-primary)]">{restrictions.nextGamePreview.poolRemaining.ours}</span> champions · opponent pool: {restrictions.nextGamePreview.poolRemaining.opponent}
                  </p>
                  <p className="tnum mt-1 text-[10px] text-[var(--text-muted)]">
                    Role pools (us): {Object.entries(restrictions.nextGamePreview.rolePools.ours.byRole).map(([role, count]) => `${role} ${count}`).join(" · ")}
                  </p>
                  <p className="tnum mt-1 text-[10px] text-[var(--text-muted)]">
                    Locked for us: {restrictions.nextGamePreview.ourRestricted.length > 0 ? restrictions.nextGamePreview.ourRestricted.map((c) => getChampion(c)?.displayName ?? c).join(", ") : "none"} · for opponent: {restrictions.nextGamePreview.opponentRestricted.length}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-[var(--accent-violet)]">Opponent tendencies under reduced pool</p>
                  {restrictions.nextGamePreview.opponentTendencies.length === 0 ? (
                    <p className="mt-2 text-xs text-[var(--text-muted)]">No opponent usage observations available.</p>
                  ) : (
                    <ul className="mt-2 space-y-1 text-[11px] text-[var(--text-secondary)]">
                      {restrictions.nextGamePreview.opponentTendencies.map((t) => (
                        <li key={t.championId} className="flex justify-between gap-2">
                          <span className={t.available ? "text-[var(--text-primary)]" : "text-[var(--text-disabled)] line-through"}>{t.displayName}</span>
                          <span className="tnum font-mono text-[var(--text-muted)]">{t.picks} picks · {formatPct(t.pickRate)} · {t.available ? "available" : "locked"}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 p-3">
                  <p className="text-[10px] uppercase tracking-wider text-[var(--accent-amber)]">Recomputed alternatives</p>
                  {restrictions.nextGamePreview.picks.length === 0 && restrictions.nextGamePreview.alternatives.length === 0 ? (
                    <p className="mt-2 text-xs text-[var(--text-muted)]">No alternative composition has enough available champions.</p>
                  ) : (
                    <>
                      <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
                        Top picks: {restrictions.nextGamePreview.picks.map((r) => `${r.candidateName} (${r.score})`).join(" · ") || "insufficient data"}
                      </p>
                      <div className="mt-2 space-y-1">
                        {restrictions.nextGamePreview.alternatives.map((alt, index) => (
                          <p key={index} className="text-[10px] text-[var(--text-muted)]">
                            Comp {index + 1} {alt.score !== null ? `· ${alt.score}` : ""}: {alt.championIds.map((id) => getChampion(id)?.displayName ?? id).join(" / ")}
                          </p>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </Panel>
          )}

          {/* Series strategy map */}
          <Panel title="Series strategy map" subtitle="Game 1 choices → restrictions → next-game pool → adaptation">
            {restrictions && restrictions.restrictions.length > 0 ? (
              <div className="scroll-x overflow-x-auto pb-2" role="region" aria-label="Series strategy map, scrollable horizontally" tabIndex={0}>
                <svg viewBox="0 0 900 220" className="min-w-[720px]" role="img" aria-label="Series strategy map connecting picks to restrictions across games">
                  <defs>
                    <linearGradient id="map-line" x1="0" x2="1">
                      <stop offset="0%" stopColor="var(--accent-cyan)" />
                      <stop offset="100%" stopColor="var(--accent-violet)" />
                    </linearGradient>
                  </defs>
                  {restrictions.restrictions.map((r, i) => {
                    const x = 70 + i * 190;
                    const introduced = Object.values(r.introducedByTeam).flat().length;
                    return (
                      <g key={r.gameNumber}>
                        <line x1={x} y1="110" x2={x + 150} y2="110" stroke="url(#map-line)" strokeWidth="2" strokeDasharray={i < restrictions.restrictions.length - 1 ? "6 4" : undefined} opacity="0.7" />
                        <circle cx={x} cy="110" r="26" fill="var(--surface-2)" stroke={r.gameNumber === session.currentGame ? "var(--accent-violet)" : "var(--border-subtle)"} strokeWidth={r.gameNumber === session.currentGame ? 2.5 : 1.2} />
                        <text x={x} y="114" textAnchor="middle" fill="var(--text-primary)" fontSize="13" fontWeight="600">G{r.gameNumber}</text>
                        <text x={x} y="66" textAnchor="middle" fill="var(--text-secondary)" fontSize="10">picks locked</text>
                        <text x={x} y="80" textAnchor="middle" fill="var(--accent-cyan)" fontSize="12" fontWeight="700">{introduced}</text>
                        <text x={x} y="150" textAnchor="middle" fill="var(--text-muted)" fontSize="10">pool</text>
                        <text x={x} y="166" textAnchor="middle" fill="var(--accent-amber)" fontSize="12" fontWeight="700">{r.poolRemaining}</text>
                      </g>
                    );
                  })}
                  {restrictions.restrictions.length > 0 &&
                    (() => {
                      const last = restrictions.restrictions[restrictions.restrictions.length - 1];
                      const x = 70 + (restrictions.restrictions.length - 1) * 190 + 150;
                      return (
                        <g>
                          <circle cx={x} cy="110" r="22" fill="var(--surface-1)" stroke="var(--accent-green)" strokeWidth="1.4" />
                          <text x={x} y="106" textAnchor="middle" fill="var(--accent-green)" fontSize="9">next</text>
                          <text x={x} y="118" textAnchor="middle" fill="var(--accent-green)" fontSize="9">{last.poolRemaining} champs</text>
                        </g>
                      );
                    })()}
                  <text x="20" y="20" fill="var(--text-muted)" fontSize="10">Fearless mode: {restrictions.mode !== "none" ? `${restrictions.mode} (scope ${restrictions.scope})` : "standard"}</text>
                </svg>
              </div>
            ) : (
              <EmptyState title="Strategy map waiting" message="Finalize Game 1 to populate the restriction flow across the series." />
            )}
          </Panel>

          {/* Counterfactual */}
          <Panel
            title="Counterfactual simulator"
            subtitle="Clone a drafted game, swap one pick, and diff the Fearless fallout for the next game"
            actions={
              <div className="flex items-center gap-2">
                <label htmlFor="cf-add" className="text-[10px] uppercase text-[var(--text-muted)]">Replacement pick</label>
                <select id="cf-add" value={cfAddValue} onChange={(e) => setCfAdd(e.target.value)} disabled={cfPool.length === 0} className="min-h-[44px] rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 py-2 text-sm disabled:opacity-50">
                  {cfPool.length === 0 ? (
                    <option value="">No pool champions available</option>
                  ) : (
                    cfPool.map((id) => (
                      <option key={id} value={id}>{getChampion(id)?.displayName ?? id}</option>
                    ))
                  )}
                </select>
              </div>
            }
          >
            {cf && cfSource ? (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                {[cf.base, cf.variant].map((v, idx) => (
                  <div key={idx} className={`rounded-xl border p-4 ${idx === 0 ? "border-[var(--border-subtle)] bg-[var(--surface-2)]/60" : "border-[var(--accent-violet)]/50 bg-[var(--accent-violet)]/[0.06]"}`}>
                    <p className="text-xs font-semibold text-[var(--text-primary)]">{idx === 0 ? `Actual Game ${cfSource.gameNumber}` : `Counterfactual (${getChampion(cfSource.remove)?.displayName} → ${getChampion(cfAddValue)?.displayName})`}</p>
                    <p className="mt-2 flex flex-wrap gap-1.5">
                      {v.picks.map((p) => (
                        <span key={p} className={`rounded px-2 py-0.5 text-[10px] ${idx === 1 && p === cfAddValue ? "bg-[var(--accent-violet)]/25 text-[var(--accent-violet)]" : idx === 1 && p === cfSource.remove ? "hidden" : "bg-[var(--surface-3)] text-[var(--text-secondary)]"}`}>
                          {getChampion(p)?.displayName ?? p}
                        </span>
                      ))}
                    </p>
                    <p className="tnum mt-3 text-[11px] text-[var(--text-muted)]">Game {cfSource.gameNumber + 1} pool: <span className="font-semibold text-[var(--text-primary)]">{v.poolRemaining}</span> champions · {v.restrictedForNext.length} locked</p>
                    <p className="tnum mt-1 text-[10px] text-[var(--text-muted)]">
                      Our role pool: {Object.entries(v.rolePools.ours.byRole).map(([role, count]) => `${role} ${count}`).join(" · ")}
                    </p>
                    <p className="tnum mt-1 text-[10px] text-[var(--text-muted)]">
                      Composition flexibility: {v.rolePools.ours.flexCount} flex picks · opponent options: {v.rolePools.opponent.availableCount} champions ({v.rolePools.opponent.flexCount} flex)
                    </p>
                  </div>
                ))}
                <div className="rounded-xl border border-[var(--accent-amber)]/40 bg-[var(--accent-amber)]/[0.05] p-4">
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-amber)]"><CounterfactualGlyph size={14} /> Divergence</p>
                  <p className="mt-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    Newly available in Game {cfSource.gameNumber + 1}: {cf.delta.newlyAvailable.length > 0 ? cf.delta.newlyAvailable.map((c) => getChampion(c)?.displayName).join(", ") : "none"}.
                    <br />
                    Newly restricted: {cf.delta.newlyRestricted.length > 0 ? cf.delta.newlyRestricted.map((c) => getChampion(c)?.displayName).join(", ") : "none"}.
                  </p>
                  <p className="tnum mt-2 text-[11px] text-[var(--text-muted)]">Pool delta: {cf.variant.poolRemaining - cf.base.poolRemaining >= 0 ? "+" : ""}{cf.variant.poolRemaining - cf.base.poolRemaining} champions</p>
                  <p className="tnum mt-1 text-[11px] text-[var(--text-muted)]">Our available pool: {cf.base.rolePools.ours.availableCount} → {cf.variant.rolePools.ours.availableCount} · opponent options: {cf.base.rolePools.opponent.availableCount} → {cf.variant.rolePools.opponent.availableCount}</p>
                </div>
              </div>
            ) : (
              <EmptyState
                title="No counterfactual yet"
                message="Pick a locked champion from a drafted game below. The simulator clones the board and compares restriction propagation."
              />
            )}
            <div className="mt-4">
              <p className="mb-2 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Clone from a drafted game</p>
              <div className="flex flex-wrap gap-2">
                {session.games.filter((g) => g.status === "finalized").length === 0 && (
                  <p className="text-xs text-[var(--text-muted)]">Finalize at least one game to enable cloning.</p>
                )}
                {session.games.filter((g) => g.status === "finalized").map((g) =>
                  (g.blueTeamId === session.ourTeamId ? g.blue.picks : g.red.picks).map((p) => (
                    <button
                      key={`${g.gameNumber}-${p.championId}`}
                      type="button"
                      disabled={busy}
                      onClick={() => runCounterfactual(g.gameNumber, p.championId)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 py-2 text-[11px] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-violet)]"
                    >
                      <PickGlyph size={12} />
                      G{g.gameNumber}: swap out {getChampion(p.championId)?.displayName}
                    </button>
                  )),
                )}
              </div>
            </div>
          </Panel>

          {/* Series stats */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatTile label="Games drafted" value={`${session.games.filter((g) => g.status === "finalized").length}/${maxGames}`} detail="finalized draft boards" />
            <StatTile label="Fearless locks" value={restrictions?.restrictions.reduce((s, r) => s + Object.values(r.introducedByTeam).flat().length, 0) ?? 0} detail="champions removed from the pool" tone="violet" />
            <StatTile label="Current pool" value={restrictions?.restrictions[restrictions.restrictions.length - 1]?.poolRemaining ?? session.pool.length} detail="champions available next" tone="accent" />
            <StatTile label="Session version" value={`v${session.stateVersion}`} detail="optimistic-concurrency stamp" />
          </div>
            </>
          )}
        </>
      )}

      {!session && (
        <Panel title="How the Fearless Lab works">
          <ul className="grid gap-2 text-xs leading-relaxed text-[var(--text-secondary)] md:grid-cols-2">
            <li className="flex items-start gap-2"><HardFearlessGlyph size={14} /> <span><strong className="text-[var(--text-primary)]">Hard Fearless:</strong> any champion picked by either team in an earlier game is unavailable to both teams afterwards.</span></li>
            <li className="flex items-start gap-2"><SoftFearlessGlyph size={14} /> <span><strong className="text-[var(--text-primary)]">Soft Fearless:</strong> a team cannot re-pick its own earlier picks; the opponent&apos;s picks stay available.</span></li>
            <li className="flex items-start gap-2"><BanGlyph size={14} /> <span>Bans, picks and Fearless restrictions are tracked as separate states — bans never count as completed picks.</span></li>
            <li className="flex items-start gap-2"><RiskGlyph size={14} /> <span>Restrictions reset per series configuration; tournament rules may differ — Seriesight lets the coach configure each ruleset explicitly.</span></li>
          </ul>
        </Panel>
      )}

      <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <AlertDialogContent className="border-[var(--border-subtle)] bg-[var(--bg-primary)]">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[var(--text-primary)]">Cancel this series?</AlertDialogTitle>
            <AlertDialogDescription className="text-[var(--text-secondary)]">
              The session moves to the cancelled state and the current drafting board is locked. Finalized games stay in the ledger, and further draft actions are rejected until the series is reset.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-[var(--border-subtle)] bg-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]">
              Keep series active
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-[var(--accent-coral)] text-[var(--bg-void)] hover:bg-[var(--accent-coral)]/90"
              onClick={() => { setCancelOpen(false); void cancelSeries(); }}
            >
              Cancel series
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
        <AlertDialogContent className="border-[var(--border-subtle)] bg-[var(--bg-primary)]">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[var(--text-primary)]">Reset the entire series?</AlertDialogTitle>
            <AlertDialogDescription className="text-[var(--text-secondary)]">
              This discards every drafted game, restrictions and strategy notes for this session and returns it to an empty Game 1 with the same ruleset, teams, sides and pool. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-[var(--border-subtle)] bg-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]">
              Keep series
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-[var(--accent-coral)] text-[var(--bg-void)] hover:bg-[var(--accent-coral)]/90"
              onClick={() => { setResetOpen(false); void resetSeries(); }}
            >
              Reset series
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Progression explanation — replaces the previous one-line toast dead-end */}
      <Dialog open={progressHelpOpen} onOpenChange={setProgressHelpOpen}>
        <DialogContent className="max-h-[86dvh] overflow-y-auto border-[var(--border-subtle)] bg-[var(--bg-primary)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[var(--text-primary)]">How series progression works</DialogTitle>
            <DialogDescription className="text-[var(--text-secondary)]">
              Four gates take a series board from empty to finalized, game by game.
            </DialogDescription>
          </DialogHeader>
          <ol className="mt-1 space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
            <li className="flex gap-3">
              <span className="tnum mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--accent-cyan)]/50 text-xs font-semibold text-[var(--accent-cyan)]">1</span>
              <span><strong className="text-[var(--text-primary)]">Draft all 20 actions.</strong> Every ban and pick in the tournament sequence must be locked before the game can close.</span>
            </li>
            <li className="flex gap-3">
              <span className="tnum mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--accent-cyan)]/50 text-xs font-semibold text-[var(--accent-cyan)]">2</span>
              <span><strong className="text-[var(--text-primary)]">Assign a role to every pick.</strong> Open roles block finalization so the evidence ledger stays attributable.</span>
            </li>
            <li className="flex gap-3">
              <span className="tnum mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--accent-cyan)]/50 text-xs font-semibold text-[var(--accent-cyan)]">3</span>
              <span><strong className="text-[var(--text-primary)]">Finalize the game.</strong> The board locks, and Fearless restrictions propagate to the following game automatically.</span>
            </li>
            <li className="flex gap-3">
              <span className="tnum mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--accent-cyan)]/50 text-xs font-semibold text-[var(--accent-cyan)]">4</span>
              <span><strong className="text-[var(--text-primary)]">Advance.</strong> The next game unlocks on the Series board and in the Draft Room with the updated champion pool.</span>
            </li>
          </ol>
          <p className="mt-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60 px-3 py-2.5 text-xs leading-relaxed text-[var(--text-muted)]">
            Progress is never guessed: a game stays “drafting” until its 20 actions and role assignments are complete, so the restriction ledger always reflects verified boards only.
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}

