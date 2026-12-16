"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiClientError, apiFetch, apiPost } from "@/lib/api-client";
import { Panel, EmptyState, ErrorState, SkeletonBlock } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";
import { useWorkspaceStore } from "@/store/workspace";
import { championHistory, winRate, championName } from "@/domain/selfscout/analytics";
import { ALL_ROLES, type Role } from "@/domain/types";

const ROLE_LABEL: Record<Role, string> = {
  TOP: "Top",
  JUNGLE: "Jungle",
  MID: "Mid",
  BOT: "Bot",
  SUPPORT: "Support",
};

type Source = "official" | "scrim" | "manual";
type Result = "win" | "loss";

interface Pick {
  playerId: string;
  championId: string;
  role: Role;
  result: Result;
}

interface SelfScoutGame {
  id: string;
  date: string;
  source: Source;
  opponent: string;
  result: Result | null;
  notes: string;
  picks: Pick[];
  createdAt: string;
  updatedAt: string;
}

interface Objective {
  id: string;
  playerId: string | null;
  title: string;
  owner: string;
  status: "open" | "done";
  target: string;
  dueDate: string | null;
}

interface Player {
  id: string;
  playerKey: string;
  handle: string;
  role: Role;
  objectives: Objective[];
}

interface ChampionRow {
  id: string;
  displayName: string;
}

const SOURCE_STYLE: Record<Source, { label: string; cls: string }> = {
  official: { label: "Official", cls: "text-[var(--accent-cyan)] border-[var(--accent-cyan)]/40 bg-[var(--accent-cyan)]/10" },
  scrim: { label: "Scrim", cls: "text-[var(--accent-amber)] border-[var(--accent-amber)]/40 bg-[var(--accent-amber)]/10" },
  manual: { label: "Manual", cls: "text-[var(--accent-violet)] border-[var(--accent-violet)]/40 bg-[var(--accent-violet)]/10" },
};

const CSV_TEMPLATE = "gameId,date,source,opponent,result,playerId,championId,role\ng-1,2026-10-20,official,NVX,win,p-top,aatrox,TOP";

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiClientError ? error.message : fallback;
}

export function SelfScout() {
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const [players, setPlayers] = useState<Player[] | null>(null);
  const [games, setGames] = useState<SelfScoutGame[] | null>(null);
  const [champions, setChampions] = useState<ChampionRow[]>([]);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [busy, setBusy] = useState(false);

  // roster form
  const [playerKey, setPlayerKey] = useState("");
  const [handle, setHandle] = useState("");
  const [role, setRole] = useState<Role>(ALL_ROLES[0]);

  // manual game form
  const [gameDate, setGameDate] = useState("");
  const [gameSource, setGameSource] = useState<Source>("scrim");
  const [gameOpponent, setGameOpponent] = useState("");
  const [gameResult, setGameResult] = useState<Result>("win");
  const [gamePlayerId, setGamePlayerId] = useState("");
  const [gameChampionId, setGameChampionId] = useState("");
  const [gameRole, setGameRole] = useState<Role>(ALL_ROLES[0]);

  // CSV import
  const [csvText, setCsvText] = useState("");
  const [importSummary, setImportSummary] = useState<string | null>(null);

  // history + objectives
  const [historyPlayerId, setHistoryPlayerId] = useState("");
  const [objPlayerId, setObjPlayerId] = useState("");
  const [objTitle, setObjTitle] = useState("");
  const [objOwner, setObjOwner] = useState("Coach");
  const [objTarget, setObjTarget] = useState("");

  const load = useCallback(() => {
    setError(null);
    setPlayers(null);
    setGames(null);
    Promise.all([
      apiFetch<{ players: Player[] }>("/api/players"),
      apiFetch<{ games: SelfScoutGame[] }>("/api/self-scout/games"),
    ])
      .then(([p, g]) => {
        setPlayers(p.players);
        setGames(g.games);
      })
      .catch((e: ApiClientError) => setError(e));
  }, []);

  useEffect(() => {
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    apiFetch<{ champions: ChampionRow[] }>("/api/champions")
      .then((data) => setChampions(data.champions))
      .catch(() => setChampions([]));
  }, []);

  const roster = players ?? [];
  const gameRows = games ?? [];

  const playerOptions = useMemo(() => {
    const options = new Map<string, string>();
    for (const p of roster) options.set(p.playerKey, `${p.handle} (${p.playerKey})`);
    for (const g of gameRows) {
      for (const pick of g.picks) {
        if (!options.has(pick.playerId)) options.set(pick.playerId, pick.playerId);
      }
    }
    return [...options.entries()];
  }, [roster, gameRows]);

  const effectiveHistoryPlayer = historyPlayerId || playerOptions[0]?.[0] || "";
  const historyGames = useMemo(
    () =>
      gameRows.map((g) => ({
        id: g.id,
        date: g.date,
        picks: g.picks.map((p) => ({ ...p, result: p.result })),
      })),
    [gameRows],
  );
  const playerHistory = effectiveHistoryPlayer ? championHistory(historyGames, effectiveHistoryPlayer) : [];
  const overallRate = winRate(playerHistory);

  const allObjectives = roster.flatMap((p) => p.objectives.map((o) => ({ ...o, handle: p.handle })));
  const effectiveObjPlayer = objPlayerId || roster[0]?.playerKey || "";

  const addRosterPlayer = async () => {
    if (!playerKey.trim() || !handle.trim()) {
      pushToast("A player needs an ID and a handle.", "warn");
      return;
    }
    setBusy(true);
    try {
      const created = await apiPost<{ player: Player }>("/api/players", {
        playerKey: playerKey.trim(),
        handle: handle.trim(),
        role,
      });
      setPlayers((prev) => [...(prev ?? []), { ...created.player, objectives: created.player.objectives ?? [] }]);
      setPlayerKey("");
      setHandle("");
      pushToast(`${created.player.handle} added to the roster.`, "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not add the player."), "error");
    } finally {
      setBusy(false);
    }
  };

  const removeRosterPlayer = async (p: Player) => {
    try {
      await apiFetch<{ removed: boolean }>(`/api/players/${p.id}`, { method: "DELETE" });
      setPlayers((prev) => (prev ?? []).filter((row) => row.id !== p.id));
      pushToast(`${p.handle} removed from the roster.`, "warn");
    } catch (e) {
      pushToast(errorMessage(e, "Could not remove the player."), "error");
    }
  };

  const selectGamePlayer = (key: string) => {
    setGamePlayerId(key);
    const player = roster.find((p) => p.playerKey === key);
    if (player) setGameRole(player.role);
  };

  const submitGame = async () => {
    if (!gameDate || !gamePlayerId || !gameChampionId) {
      pushToast("A game needs a date, a roster player and a champion.", "warn");
      return;
    }
    setBusy(true);
    try {
      const created = await apiPost<{ game: SelfScoutGame }>("/api/self-scout/games", {
        date: gameDate,
        source: gameSource,
        opponent: gameOpponent.trim(),
        result: gameResult,
        picks: [{ playerId: gamePlayerId, championId: gameChampionId, role: gameRole, result: gameResult }],
      });
      setGames((prev) => [created.game, ...(prev ?? [])]);
      setGameDate("");
      setGameOpponent("");
      setGameChampionId("");
      pushToast("Game logged to self-scout history.", "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not log the game."), "error");
    } finally {
      setBusy(false);
    }
  };

  const deleteGame = async (game: SelfScoutGame) => {
    try {
      await apiFetch<{ removed: boolean }>(`/api/self-scout/games/${game.id}`, { method: "DELETE" });
      setGames((prev) => (prev ?? []).filter((row) => row.id !== game.id));
      pushToast("Game removed from self-scout history.", "warn");
    } catch (e) {
      pushToast(errorMessage(e, "Could not remove the game."), "error");
    }
  };

  const importCsv = async () => {
    if (!csvText.trim()) {
      pushToast("Paste CSV rows or choose a CSV file first.", "warn");
      return;
    }
    setBusy(true);
    setImportSummary(null);
    try {
      const result = await apiPost<{ importedGames: number; importedPicks: number }>("/api/self-scout/games/import", {
        csv: csvText,
      });
      setImportSummary(`Imported ${result.importedGames} game${result.importedGames === 1 ? "" : "s"} and ${result.importedPicks} pick${result.importedPicks === 1 ? "" : "s"}.`);
      setCsvText("");
      const refreshed = await apiFetch<{ games: SelfScoutGame[] }>("/api/self-scout/games");
      setGames(refreshed.games);
      pushToast("CSV import complete.", "ok");
    } catch (e) {
      setImportSummary(errorMessage(e, "CSV import failed."));
      pushToast(errorMessage(e, "CSV import failed."), "error");
    } finally {
      setBusy(false);
    }
  };

  const onCsvFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result ?? ""));
    reader.onerror = () => pushToast("Could not read the selected file.", "error");
    reader.readAsText(file);
  };

  const addObjective = async () => {
    if (!effectiveObjPlayer || !objTitle.trim()) {
      pushToast("Choose a player and write the objective title.", "warn");
      return;
    }
    const player = roster.find((p) => p.playerKey === effectiveObjPlayer);
    if (!player) {
      pushToast("Select a roster player to attach the objective.", "warn");
      return;
    }
    try {
      const created = await apiPost<{ objective: Objective }>(`/api/players/${player.id}/objectives`, {
        title: objTitle.trim(),
        owner: objOwner.trim() || "Coach",
        target: objTarget.trim(),
      });
      setPlayers((prev) =>
        (prev ?? []).map((row) =>
          row.id === player.id ? { ...row, objectives: [...row.objectives, created.objective] } : row,
        ),
      );
      setObjTitle("");
      setObjTarget("");
      pushToast("Objective added.", "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not add the objective."), "error");
    }
  };

  const toggleObjective = async (objective: Objective) => {
    const next = objective.status === "done" ? "open" : "done";
    try {
      const updated = await apiFetch<{ objective: Objective }>(`/api/objectives/${objective.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      setPlayers((prev) =>
        (prev ?? []).map((row) => ({
          ...row,
          objectives: row.objectives.map((o) => (o.id === objective.id ? updated.objective : o)),
        })),
      );
    } catch (e) {
      pushToast(errorMessage(e, "Could not update the objective."), "error");
    }
  };

  const removeObjective = async (objective: Objective) => {
    try {
      await apiFetch<{ removed: boolean }>(`/api/objectives/${objective.id}`, { method: "DELETE" });
      setPlayers((prev) =>
        (prev ?? []).map((row) => ({
          ...row,
          objectives: row.objectives.filter((o) => o.id !== objective.id),
        })),
      );
      pushToast("Objective removed.", "warn");
    } catch (e) {
      pushToast(errorMessage(e, "Could not remove the objective."), "error");
    }
  };

  if (error) {
    return <ErrorState code={error.code} message={error.message} recovery={error.recovery} retryable={error.retryable} onRetry={load} />;
  }

  return (
    <div className="space-y-6">
      <Reveal>
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Self-Scout</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Own-team intelligence: roster, champion history, CSV game import and coaching objectives. Private to this workspace.
          </p>
        </header>
      </Reveal>

      {players === null || games === null ? (
        <div className="space-y-3">
          <SkeletonBlock className="h-40" />
          <SkeletonBlock className="h-40" />
        </div>
      ) : (
        <>
          <Panel className="space-y-4">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">Roster</h2>
            <div className="grid gap-3 md:grid-cols-4">
              <input value={playerKey} onChange={(e) => setPlayerKey(e.target.value)} placeholder="Player ID" aria-label="Player ID" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
              <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="Handle" aria-label="Handle" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
              <select value={role} onChange={(e) => setRole(e.target.value as Role)} aria-label="Role" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
                {ALL_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
              <button type="button" onClick={() => void addRosterPlayer()} disabled={busy} className="rounded-md bg-[var(--accent-cyan)] px-4 py-2 text-sm font-medium text-[var(--bg-void)] disabled:opacity-50">Add</button>
            </div>
            {roster.length === 0 ? (
              <EmptyState title="No roster members" message="Add players to build own-team intelligence." />
            ) : (
              <ul className="space-y-2">
                {roster.map((p) => (
                  <li key={p.id} className="flex items-center justify-between rounded-md border border-[var(--border-subtle)] px-3 py-2">
                    <div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">{p.handle}</p>
                      <p className="text-xs text-[var(--text-tertiary)]">{ROLE_LABEL[p.role]} · {p.playerKey}</p>
                    </div>
                    <button type="button" onClick={() => void removeRosterPlayer(p)} className="text-xs text-[var(--accent-coral)]" aria-label={`Remove ${p.handle}`}>Remove</button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel className="space-y-4">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">Log a game</h2>
            {roster.length === 0 ? (
              <EmptyState title="Add a roster player first" message="Games reference a roster player so champion history stays attributed." />
            ) : (
              <>
                <div className="grid gap-3 md:grid-cols-4">
                  <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                    Date
                    <input type="date" value={gameDate} onChange={(e) => setGameDate(e.target.value)} aria-label="Game date" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                    Source
                    <select value={gameSource} onChange={(e) => setGameSource(e.target.value as Source)} aria-label="Game source" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
                      <option value="official">Official</option>
                      <option value="scrim">Scrim</option>
                      <option value="manual">Manual</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                    Opponent
                    <input value={gameOpponent} onChange={(e) => setGameOpponent(e.target.value)} placeholder="e.g. NVX" aria-label="Opponent" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                    Result
                    <select value={gameResult} onChange={(e) => setGameResult(e.target.value as Result)} aria-label="Game result" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
                      <option value="win">Win</option>
                      <option value="loss">Loss</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                    Player
                    <select value={gamePlayerId} onChange={(e) => selectGamePlayer(e.target.value)} aria-label="Player" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
                      <option value="">Select player…</option>
                      {roster.map((p) => <option key={p.id} value={p.playerKey}>{p.handle}</option>)}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                    Champion
                    <select value={gameChampionId} onChange={(e) => setGameChampionId(e.target.value)} aria-label="Champion" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
                      <option value="">Select champion…</option>
                      {champions.map((c) => <option key={c.id} value={c.id}>{c.displayName}</option>)}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                    Role
                    <select value={gameRole} onChange={(e) => setGameRole(e.target.value as Role)} aria-label="Role" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
                      {ALL_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                    </select>
                  </label>
                  <button type="button" onClick={() => void submitGame()} disabled={busy} className="self-end rounded-md bg-[var(--accent-cyan)] px-4 py-2 text-sm font-medium text-[var(--bg-void)] disabled:opacity-50">Log game</button>
                </div>
              </>
            )}
          </Panel>

          <Panel className="space-y-4">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">Import CSV</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Header: <code className="font-mono text-[var(--accent-cyan)]">{CSV_TEMPLATE.split("\n")[0]}</code>. Rows are grouped by gameId; all rows for a game must agree on date, source, opponent and result.
            </p>
            <textarea value={csvText} onChange={(e) => setCsvText(e.target.value)} rows={4} placeholder={CSV_TEMPLATE} aria-label="CSV content" className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]" />
            <div className="flex flex-wrap items-center gap-3">
              <input id="self-scout-csv-file" type="file" accept=".csv,text/csv" onChange={(e) => onCsvFile(e.target.files?.[0])} className="text-xs text-[var(--text-secondary)]" aria-label="Choose CSV file" />
              <button type="button" onClick={() => void importCsv()} disabled={busy} className="rounded-md bg-[var(--accent-cyan)] px-4 py-2 text-sm font-medium text-[var(--bg-void)] disabled:opacity-50">{busy ? "Importing…" : "Import CSV"}</button>
            </div>
            {importSummary && <p role="status" className="text-xs text-[var(--accent-green)]">{importSummary}</p>}
          </Panel>

          <Panel className="space-y-4">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">Champion History</h2>
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="self-scout-history-player" className="sr-only">Player to inspect</label>
              <select id="self-scout-history-player" value={effectiveHistoryPlayer} onChange={(e) => setHistoryPlayerId(e.target.value)} aria-label="Player to inspect" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
                {playerOptions.length === 0 && <option value="">No players yet</option>}
                {playerOptions.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
              {playerHistory.length > 0 && (
                <span className="text-xs text-[var(--text-secondary)]">
                  Overall win rate <span className="font-mono text-[var(--text-primary)]">{(overallRate * 100).toFixed(0)}%</span> over {playerHistory.reduce((sum, h) => sum + h.games, 0)} recorded picks
                </span>
              )}
            </div>
            {gameRows.length === 0 ? (
              <EmptyState title="No recorded games" message="Log a game above or import a CSV to build champion history." />
            ) : playerHistory.length === 0 ? (
              <EmptyState title="No champion history" message={`No recorded games for ${effectiveHistoryPlayer || "this player"}.`} />
            ) : (
              <div className="overflow-x-auto rounded-md border border-[var(--border-subtle)]">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[var(--text-tertiary)]">
                      <th className="px-3 py-2 text-left">Champion</th>
                      <th className="px-3 py-2 text-right">Games</th>
                      <th className="px-3 py-2 text-right">Win rate</th>
                      <th className="px-3 py-2 text-right">Last played</th>
                    </tr>
                  </thead>
                  <tbody>
                    {playerHistory.map((h) => {
                      const rate = h.games > 0 ? h.wins / h.games : 0;
                      return (
                        <tr key={h.championId} className="border-t border-[var(--border-subtle)]">
                          <td className="px-3 py-2 text-[var(--text-primary)]">{championName(h.championId)}</td>
                          <td className="px-3 py-2 text-right text-[var(--text-primary)]">{h.games}</td>
                          <td className="px-3 py-2 text-right">
                            <span className={`font-mono ${rate >= 0.5 ? "text-[var(--accent-green)]" : "text-[var(--accent-coral)]"}`}>
                              {(rate * 100).toFixed(0)}% ({h.wins}/{h.games})
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right text-[var(--text-tertiary)]">{h.lastPlayed ?? "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel className="space-y-4">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">Match History</h2>
            {gameRows.length === 0 ? (
              <EmptyState title="No recorded games" message="Self-scout history is empty for this workspace." />
            ) : (
              <ul className="space-y-2">
                {gameRows.map((g) => {
                  const source = SOURCE_STYLE[g.source];
                  return (
                    <li key={g.id} className="rounded-md border border-[var(--border-subtle)] px-3 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-[var(--text-primary)]">{g.date}</span>
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${source.cls}`}>{source.label}</span>
                          {g.opponent && <span className="text-xs text-[var(--text-secondary)]">vs {g.opponent}</span>}
                          {g.result && <span className={`text-xs font-semibold ${g.result === "win" ? "text-[var(--accent-green)]" : "text-[var(--accent-coral)]"}`}>{g.result === "win" ? "Win" : "Loss"}</span>}
                        </div>
                        <button type="button" onClick={() => void deleteGame(g)} className="text-xs text-[var(--accent-coral)]" aria-label={`Delete game ${g.date} vs ${g.opponent || "unknown"}`}>Delete</button>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {g.picks.map((pick, index) => (
                          <span key={index} className="rounded bg-[var(--surface-2)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
                            {pick.playerId} · {championName(pick.championId)} · {ROLE_LABEL[pick.role]} · {pick.result}
                          </span>
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel className="space-y-4">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">Improvement Objectives</h2>
            <div className="grid gap-3 md:grid-cols-5">
              <select value={effectiveObjPlayer} onChange={(e) => setObjPlayerId(e.target.value)} aria-label="Objective player" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
                {roster.length === 0 && <option value="">No roster players</option>}
                {roster.map((p) => <option key={p.id} value={p.playerKey}>{p.handle}</option>)}
              </select>
              <input value={objTitle} onChange={(e) => setObjTitle(e.target.value)} placeholder="Objective title" aria-label="Objective title" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
              <input value={objOwner} onChange={(e) => setObjOwner(e.target.value)} placeholder="Owner" aria-label="Owner" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
              <input value={objTarget} onChange={(e) => setObjTarget(e.target.value)} placeholder="Target / measurement" aria-label="Target" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
              <button type="button" onClick={() => void addObjective()} disabled={busy} className="rounded-md bg-[var(--accent-cyan)] px-4 py-2 text-sm font-medium text-[var(--bg-void)] disabled:opacity-50">Add</button>
            </div>
            {allObjectives.length === 0 ? (
              <EmptyState title="No objectives yet" message="Create an improvement objective to track coaching progress." />
            ) : (
              <ul className="space-y-2">
                {allObjectives.map((o) => (
                  <li key={o.id} className="flex items-center justify-between rounded-md border border-[var(--border-subtle)] px-3 py-2">
                    <div>
                      <p className={`text-sm font-medium ${o.status === "done" ? "text-[var(--text-muted)] line-through" : "text-[var(--text-primary)]"}`}>{o.title}</p>
                      <p className="text-xs text-[var(--text-tertiary)]">{o.handle} · {o.owner} · {o.target || "no target"}{o.dueDate ? ` · due ${o.dueDate}` : ""}</p>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => void toggleObjective(o)} className="text-xs text-[var(--accent-cyan)]">{o.status === "open" ? "Mark done" : "Reopen"}</button>
                      <button type="button" onClick={() => void removeObjective(o)} className="text-xs text-[var(--accent-coral)]" aria-label={`Delete ${o.title}`}>Delete</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
