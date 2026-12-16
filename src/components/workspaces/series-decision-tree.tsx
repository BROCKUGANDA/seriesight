"use client";

/**
 * Series Decision Tree — persisted immutable branches over finalized series
 * snapshots via /api/series-lab/scenarios. No synthetic pools; branches never
 * mutate the live draft session.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiClientError, apiFetch, apiPost } from "@/lib/api-client";
import { Panel, EmptyState, ErrorState, SkeletonBlock } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";
import { useWorkspaceStore } from "@/store/workspace";
import { CHAMPIONS, getChampion } from "@/fixtures/champions";

interface ScenarioView {
  id: string;
  parentId: string | null;
  name: string;
  gameNumber: number;
  createdAt: string;
  ruleset: { id: string; mode: string; scope: string };
  snapshotPicks: Record<string, { blue: string[]; red: string[] }>;
  restrictionsForNextGame: { blue: string[]; red: string[] };
  remainingPoolForNextGame: { blue: string[]; red: string[] };
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiClientError ? error.message : fallback;
}

function championNames(ids: string[]): string {
  if (ids.length === 0) return "none";
  return ids.map((id) => getChampion(id)?.displayName ?? id).join(", ");
}

export function SeriesDecisionTree({ sessionId }: { sessionId?: string }) {
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const activeSession = useWorkspaceStore((s) => s.activeSession);
  const [fallbackSessionId, setFallbackSessionId] = useState<string | null>(null);
  const effectiveSessionId = sessionId ?? activeSession?.id ?? fallbackSessionId;

  useEffect(() => {
    if (sessionId || activeSession?.id) return;
    let cancelled = false;
    apiFetch<{ id: string }[]>("/api/draft/sessions")
      .then((rows) => {
        if (!cancelled) setFallbackSessionId(rows[0]?.id ?? "");
      })
      .catch(() => {
        if (!cancelled) setFallbackSessionId("");
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, activeSession?.id]);

  const [scenarios, setScenarios] = useState<ScenarioView[] | null>(null);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [compareId, setCompareId] = useState("");
  const [branchName, setBranchName] = useState("");
  const [gameNumberInput, setGameNumberInput] = useState("");
  const [removeInput, setRemoveInput] = useState("");
  const [addInput, setAddInput] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!effectiveSessionId) return;
    setError(null);
    setScenarios(null);
    apiFetch<{ scenarios: ScenarioView[] }>(`/api/series-lab/scenarios?sessionId=${encodeURIComponent(effectiveSessionId)}`)
      .then((data) => {
        setScenarios(data.scenarios);
        setSelectedId((current) =>
          data.scenarios.some((scenario) => scenario.id === current) ? current : data.scenarios[0]?.id ?? "",
        );
      })
      .catch((e: ApiClientError) => setError(e));
  }, [effectiveSessionId]);

  useEffect(() => {
    if (!effectiveSessionId) return;
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [effectiveSessionId, load]);

  const rows = scenarios ?? [];
  const selected = rows.find((scenario) => scenario.id === selectedId) ?? null;
  const compare = rows.find((scenario) => scenario.id === compareId) ?? null;

  const gameNumbers = useMemo(
    () => (selected ? Object.keys(selected.snapshotPicks).map(Number).sort((a, b) => a - b) : []),
    [selected],
  );
  const activeGameNumber = gameNumbers.includes(Number(gameNumberInput))
    ? Number(gameNumberInput)
    : (gameNumbers[gameNumbers.length - 1] ?? 1);
  const gamePicks = selected?.snapshotPicks[String(activeGameNumber)] ?? { blue: [], red: [] };
  const removeOptions = [
    ...gamePicks.blue.map((id) => ({ id, label: `Blue — ${getChampion(id)?.displayName ?? id}` })),
    ...gamePicks.red.map((id) => ({ id, label: `Red — ${getChampion(id)?.displayName ?? id}` })),
  ];
  const effectiveRemove = removeOptions.some((option) => option.id === removeInput)
    ? removeInput
    : (removeOptions[0]?.id ?? "");
  const addOptions = CHAMPIONS.filter((champion) => !gamePicks.blue.includes(champion.id) && !gamePicks.red.includes(champion.id));
  const effectiveAdd = addOptions.some((champion) => champion.id === addInput)
    ? addInput
    : (addOptions[0]?.id ?? "");

  const createRoot = async () => {
    if (!effectiveSessionId) return;
    setBusy(true);
    try {
      const data = await apiPost<{ scenario: ScenarioView }>("/api/series-lab/scenarios", { sessionId: effectiveSessionId });
      setScenarios((prev) =>
        prev?.some((scenario) => scenario.id === data.scenario.id) ? prev : [...(prev ?? []), data.scenario],
      );
      setSelectedId(data.scenario.id);
      pushToast("Root scenario created from finalized games.", "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not create the root scenario."), "error");
    } finally {
      setBusy(false);
    }
  };

  const createBranch = async () => {
    if (!selected) {
      pushToast("Select a scenario to branch from.", "warn");
      return;
    }
    if (!effectiveRemove || !effectiveAdd) {
      pushToast("Select which picked champion to replace and its replacement.", "warn");
      return;
    }
    setBusy(true);
    try {
      const data = await apiPost<{ scenario: ScenarioView }>(`/api/series-lab/scenarios/${selected.id}/branch`, {
        ...(branchName.trim() ? { name: branchName.trim() } : {}),
        gameNumber: activeGameNumber,
        removeChampionId: effectiveRemove,
        addChampionId: effectiveAdd,
      });
      setScenarios((prev) => [...(prev ?? []), data.scenario]);
      setSelectedId(data.scenario.id);
      setBranchName("");
      pushToast("Branch created — restrictions recalculated without changing the live session.", "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not create the branch."), "error");
    } finally {
      setBusy(false);
    }
  };

  const deleteBranch = async (scenario: ScenarioView) => {
    try {
      await apiFetch<{ removed: boolean }>(`/api/series-lab/scenarios/${scenario.id}`, { method: "DELETE" });
      setScenarios((prev) => (prev ?? []).filter((row) => row.id !== scenario.id));
      if (selectedId === scenario.id) setSelectedId(rows.find((row) => row.id !== scenario.id)?.id ?? "");
      if (compareId === scenario.id) setCompareId("");
      setConfirmDeleteId(null);
      pushToast("Branch deleted.", "warn");
    } catch (e) {
      pushToast(errorMessage(e, "Could not delete the branch."), "error");
    }
  };

  if (effectiveSessionId === null) {
    return <SkeletonBlock className="h-48" />;
  }
  if (effectiveSessionId === "") {
    return (
      <EmptyState
        title="No draft session"
        message="Create a best-of series in Series Lab, finalize Game 1, then return here to build decision branches."
      />
    );
  }
  if (error) {
    return <ErrorState code={error.code} message={error.message} recovery={error.recovery} retryable={error.retryable} onRetry={load} />;
  }
  if (scenarios === null) {
    return (
      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <SkeletonBlock className="h-72" />
        <SkeletonBlock className="h-72" />
      </div>
    );
  }

  const compareGames = selected && compare
    ? [...new Set([...Object.keys(selected.snapshotPicks), ...Object.keys(compare.snapshotPicks)])].map(Number).sort((a, b) => a - b)
    : [];

  return (
    <div className="flex flex-col gap-4">
      <Reveal>
        <Panel
          title="Series decision tree"
          subtitle={`Immutable branches over finalized snapshots · ${rows.length} scenario${rows.length === 1 ? "" : "s"}`}
          actions={
            <button
              type="button"
              onClick={() => void createRoot()}
              disabled={busy}
              className="min-h-[38px] rounded-md border border-[var(--accent-violet)]/60 bg-[var(--accent-violet)]/10 px-3 text-xs font-semibold text-[var(--accent-violet)] disabled:opacity-50"
            >
              {busy ? "Working…" : "Create root scenario"}
            </button>
          }
        >
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Branches represent legal draft alternatives after at least one finalized game. Creating or deleting a branch never changes the live draft session; each node stores its ruleset version, picks, next-game restrictions and remaining champion pool.
          </p>
        </Panel>
      </Reveal>

      {rows.length === 0 ? (
        <EmptyState
          title="No scenarios yet"
          message="Finalize at least one game in the series, then create the root scenario to start exploring alternative draft paths."
          action={
            <button type="button" onClick={() => void createRoot()} disabled={busy} className="min-h-[40px] rounded-lg border border-[var(--border-active)] bg-[var(--surface-2)] px-4 text-[13px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-violet)]">
              Create root scenario
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
          <Panel title="Scenarios" subtitle="Select a node to inspect or branch from">
            <ul className="space-y-2">
              {rows.map((scenario) => {
                const isSelected = scenario.id === selectedId;
                const isCompare = scenario.id === compareId;
                const removing = confirmDeleteId === scenario.id;
                return (
                  <li key={scenario.id} className={`rounded-lg border p-3 ${isSelected ? "border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan)]/5" : "border-[var(--border-subtle)]"}`}>
                    <button type="button" onClick={() => setSelectedId(scenario.id)} aria-pressed={isSelected} className="w-full text-left">
                      <p className="text-sm font-semibold text-[var(--text-primary)]">{scenario.name}</p>
                      <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                        {scenario.parentId === null ? "Root" : "Branch"} · Game {scenario.gameNumber} · {scenario.ruleset.mode} ({scenario.ruleset.scope})
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                        Next restrictions: blue {scenario.restrictionsForNextGame.blue.length} · red {scenario.restrictionsForNextGame.red.length} · remaining {scenario.remainingPoolForNextGame.blue.length}/{scenario.remainingPoolForNextGame.red.length}
                      </p>
                    </button>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCompareId(isCompare ? "" : scenario.id)}
                        aria-pressed={isCompare}
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium ${isCompare ? "border-[var(--accent-amber)]/60 bg-[var(--accent-amber)]/10 text-[var(--accent-amber)]" : "border-[var(--border-subtle)] text-[var(--text-secondary)]"}`}
                      >
                        {isCompare ? "Comparing" : "Compare"}
                      </button>
                      {scenario.parentId !== null && (
                        removing ? (
                          <>
                            <button type="button" onClick={() => void deleteBranch(scenario)} className="rounded-md border border-[var(--accent-coral)]/60 px-2 py-1 text-[11px] font-semibold text-[var(--accent-coral)]">Confirm</button>
                            <button type="button" onClick={() => setConfirmDeleteId(null)} className="rounded-md border border-[var(--border-subtle)] px-2 py-1 text-[11px] text-[var(--text-secondary)]">Keep</button>
                          </>
                        ) : (
                          <button type="button" onClick={() => setConfirmDeleteId(scenario.id)} className="ml-auto text-[11px] text-[var(--text-muted)] hover:text-[var(--accent-coral)]" aria-label={`Delete branch ${scenario.name}`}>Delete</button>
                        )
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Panel>

          <div className="flex min-w-0 flex-col gap-4">
            {selected ? (
              <Panel title={selected.name} subtitle={`Game ${selected.gameNumber} · ruleset ${selected.ruleset.id} (${selected.ruleset.mode}, scope ${selected.ruleset.scope})`}>
                <div className="space-y-3">
                  {gameNumbers.map((gameNumber) => {
                    const picks = selected.snapshotPicks[String(gameNumber)];
                    return (
                      <div key={gameNumber} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/40 p-3 text-xs">
                        <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Game {gameNumber} picks</p>
                        <p className="mt-1 text-[var(--text-secondary)]"><span className="text-[var(--accent-cyan)]">Blue:</span> {championNames(picks.blue)}</p>
                        <p className="mt-0.5 text-[var(--text-secondary)]"><span className="text-[var(--accent-coral)]">Red:</span> {championNames(picks.red)}</p>
                      </div>
                    );
                  })}
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-lg border border-[var(--border-subtle)] p-3 text-xs">
                      <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Restricted for next game</p>
                      <p className="mt-1 text-[var(--text-secondary)]"><span className="text-[var(--accent-cyan)]">Blue:</span> {championNames(selected.restrictionsForNextGame.blue)}</p>
                      <p className="mt-0.5 text-[var(--text-secondary)]"><span className="text-[var(--accent-coral)]">Red:</span> {championNames(selected.restrictionsForNextGame.red)}</p>
                    </div>
                    <div className="rounded-lg border border-[var(--border-subtle)] p-3 text-xs">
                      <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Remaining pool for next game</p>
                      <p className="tnum mt-1 text-[var(--text-secondary)]">Blue: {selected.remainingPoolForNextGame.blue.length} champions</p>
                      <p className="tnum mt-0.5 text-[var(--text-secondary)]">Red: {selected.remainingPoolForNextGame.red.length} champions</p>
                    </div>
                  </div>
                </div>
              </Panel>
            ) : (
              <EmptyState title="No scenario selected" message="Select a node from the list to inspect its snapshot and restrictions." />
            )}

            {selected && (
              <Panel title="Create branch from selected scenario" subtitle="Swap one locked pick in a finalized snapshot; the live session is not modified">
                {removeOptions.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">This scenario has no recorded picks to swap.</p>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                      Branch name (optional)
                      <input value={branchName} onChange={(e) => setBranchName(e.target.value)} placeholder={`Branch from ${selected.name}`} className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                      Game to modify
                      <select value={activeGameNumber} onChange={(e) => setGameNumberInput(e.target.value)} className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
                        {gameNumbers.map((gameNumber) => <option key={gameNumber} value={gameNumber}>Game {gameNumber}</option>)}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                      Replace pick
                      <select value={effectiveRemove} onChange={(e) => setRemoveInput(e.target.value)} className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
                        {removeOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                      New champion
                      <select value={effectiveAdd} onChange={(e) => setAddInput(e.target.value)} className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
                        {addOptions.map((champion) => <option key={champion.id} value={champion.id}>{champion.displayName}</option>)}
                      </select>
                    </label>
                    <div className="md:col-span-2">
                      <button type="button" onClick={() => void createBranch()} disabled={busy} className="min-h-[40px] rounded-lg border border-[var(--accent-violet)]/60 bg-[var(--accent-violet)]/10 px-4 text-[13px] font-semibold text-[var(--accent-violet)] disabled:opacity-50">
                        {busy ? "Creating…" : "Create branch"}
                      </button>
                    </div>
                  </div>
                )}
              </Panel>
            )}

            <Panel title="Scenario comparison" subtitle="Side-by-side differences between two immutable snapshots">
              {!selected || !compare || selected.id === compare.id ? (
                <p className="text-xs text-[var(--text-muted)]">Use the Compare button on a second scenario to see picks, restrictions and remaining pool side by side.</p>
              ) : (
                <div className="scroll-x overflow-x-auto rounded-lg border border-[var(--border-subtle)]" role="region" aria-label="Scenario comparison, scrollable horizontally" tabIndex={0}>
                  <table className="w-full min-w-[520px] text-left text-xs">
                    <thead className="bg-[var(--surface-2)] text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                      <tr>
                        <th className="px-3 py-2 font-medium">Field</th>
                        <th className="px-3 py-2 font-medium">{selected.name}</th>
                        <th className="px-3 py-2 font-medium">{compare.name}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      <tr>
                        <td className="px-3 py-2 text-[var(--text-muted)]">Ruleset</td>
                        <td className="px-3 py-2 text-[var(--text-secondary)]">{selected.ruleset.mode} ({selected.ruleset.scope})</td>
                        <td className="px-3 py-2 text-[var(--text-secondary)]">{compare.ruleset.mode} ({compare.ruleset.scope})</td>
                      </tr>
                      {compareGames.map((gameNumber) => {
                        const a = selected.snapshotPicks[String(gameNumber)];
                        const b = compare.snapshotPicks[String(gameNumber)];
                        return (
                          <tr key={gameNumber}>
                            <td className="px-3 py-2 text-[var(--text-muted)]">Game {gameNumber} picks</td>
                            <td className="px-3 py-2 text-[var(--text-secondary)]">B: {championNames(a?.blue ?? [])} · R: {championNames(a?.red ?? [])}</td>
                            <td className="px-3 py-2 text-[var(--text-secondary)]">B: {championNames(b?.blue ?? [])} · R: {championNames(b?.red ?? [])}</td>
                          </tr>
                        );
                      })}
                      <tr>
                        <td className="px-3 py-2 text-[var(--text-muted)]">Next restrictions (blue / red)</td>
                        <td className="px-3 py-2 text-[var(--text-secondary)]">{selected.restrictionsForNextGame.blue.length} / {selected.restrictionsForNextGame.red.length}</td>
                        <td className="px-3 py-2 text-[var(--text-secondary)]">{compare.restrictionsForNextGame.blue.length} / {compare.restrictionsForNextGame.red.length}</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 text-[var(--text-muted)]">Remaining pool (blue / red)</td>
                        <td className="px-3 py-2 text-[var(--text-secondary)]">{selected.remainingPoolForNextGame.blue.length} / {selected.remainingPoolForNextGame.red.length}</td>
                        <td className="px-3 py-2 text-[var(--text-secondary)]">{compare.remainingPoolForNextGame.blue.length} / {compare.remainingPoolForNextGame.red.length}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}
