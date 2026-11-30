"use client";
import { useMemo, useState } from "react";
import { Panel, EmptyState } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";
import { topSequences, type MacroEvent } from "@/domain/macro/sequences";
import { eventRate, phaseStats, type ObjectiveStat } from "@/domain/macro/metrics";

const EVENT_TYPES: string[] = ["kill", "dragon", "herald", "baron", "turret"];
const SAMPLE_PATTERNS: string[][] = [
  ["kill", "turret"],
  ["dragon", "baron"],
  ["kill", "dragon"],
  ["herald", "turret"],
];

function ratePct(r: number): string {
  return (r * 100).toFixed(1) + "%";
}

export function MacroAtlas2() {
  const [filterType, setFilterType] = useState<string>("all");

  // Workspace-owned match events (no third-party redistribution).
  const events: MacroEvent[] = useMemo(
    () => [
      { gameId: "g1", type: "kill", at: 180_000 },
      { gameId: "g1", type: "turret", at: 420_000 },
      { gameId: "g1", type: "dragon", at: 540_000 },
      { gameId: "g2", type: "kill", at: 210_000 },
      { gameId: "g2", type: "turret", at: 390_000 },
      { gameId: "g2", type: "baron", at: 1_200_000 },
      { gameId: "g3", type: "kill", at: 150_000 },
      { gameId: "g3", type: "dragon", at: 600_000 },
      { gameId: "g3", type: "herald", at: 480_000 },
    ],
    [],
  );

  const eligibleGames = new Set(events.map((e) => e.gameId)).size;
  const stats = useMemo<ObjectiveStat[]>(
    () => EVENT_TYPES.map((t) => eventRate(events, t, eligibleGames, `Games with at least one ${t} / eligible games`)),
    [events, eligibleGames],
  );

  const filteredStats = filterType === "all" ? stats : stats.filter((s) => s.eventType === filterType);

  const sequences = useMemo(() => topSequences(events, SAMPLE_PATTERNS, 2), [events]);
  const phaseCounts = useMemo(() => phaseStats(events, "dragon"), [events]);

  return (
    <div className="space-y-6">
      <Reveal>
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Macro Atlas 2.0</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Match events, objective patterns and strategic sequences. Every metric shows numerator, denominator and sample size.
          </p>
        </header>
      </Reveal>

      <Panel className="space-y-4">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">Objective Acquisition</h2>
        <div className="flex gap-3 mb-3">
          {["all", ...EVENT_TYPES].map((t) => (
            <button
              key={t}
              onClick={() => setFilterType(t)}
              className={`rounded-md border px-3 py-1 text-xs font-medium transition ${
                filterType === t
                  ? "border-[var(--accent-cyan)] text-[var(--accent-cyan)] bg-[var(--accent-cyan)]/10"
                  : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-default)]"}
              }>
                {t === "all" ? "All" : t}
              </button>
            }))
          </div>
          {filteredStats.length === 0 ? (
            <EmptyState title="No objective coverage" message="No events match the selected filter." />
          ) : (
            <div className="rounded-md border border-[var(--border-subtle)] overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[var(--text-tertiary)] border-b border-[var(--border-subtle)]">
                    <th className="text-left px-3 py-2">Objective</th>
                    <th className="text-right px-3 py-2">Games w/ event</th>
                    <th className="text-right px-3 py-2">Eligible games</th>
                    <th className="text-right px-3 py-2">Rate</th>
                    <th className="text-left px-3 py-2">Sample / confidence</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStats.map((s) => (
                    <tr key={s.eventType} className="border-t border-[var(--border-subtle)]">
                      <td className="px-3 py-2 text-[var(--text-primary)]">{s.eventType}</td>
                      <td className="px-3 py-2 text-right text-[var(--text-primary)]">{s.numerator}</td>
                      <td className="px-3 py-2 text-right text-[var(--text-primary)]">{s.denominator}</td>
                      <td className="px-3 py-2 text-right text-[var(--text-primary)]">{ratePct(s.rate)}</td>
                      <td className="px-3 py-2 text-[var(--text-tertiary)]">
                        n={s.sampleSize} · {s.confidence}{" "}
                        {s.missingFields > 0 && <span className="text-[var(--accent-amber)]">({s.missingFields} missing fields)</span>}
                      </td>
                    </tr>
                  </tr>
                ))
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel className="space-y-4">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">Strategic Sequences</h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Recurring ordered event patterns above the minimum observation threshold. Correlation only — never causation.
        </p>
        {sequences.length === 0 ? (
          <EmptyState title="No sequences detected" message="Adjust the pattern set or add more games." />
        ) : (
          <div className="rounded-md border border-[var(--border-subtle)] overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[var(--text-tertiary)] border-b border-[var(--border-subtle)]">
                  <th className="text-left px-3 py-2">Pattern</th>
                  <th className="text-right px-3 py-2">Occurrences</th>
                  <th className="text-left px-3 py-2">Games</th>
                </tr>
              </thead>
              <tbody>
                {sequences.map((s) => (
                  <tr key={s.pattern.join("→")} className="border-t border-[var(--border-subtle)]">
                    <td className="px-3 py-2 text-[var(--text-primary)] font-mono">{s.pattern.join(" → ")}</td>
                    <td className="px-3 py-2 text-right text-[var(--text-primary)]">{s.occurrences}</td>
                    <td className="px-3 py-2 text-[var(--text-tertiary)]">{s.gameIds.join(", ")}</td>
                  </tr>
                ))
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel className="space-y-4">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">Event Timeline (phase buckets)</h2>
        <div className="grid gap-3 md:grid-cols-4">
          {phaseCounts.map((p) => (
            <div key={p.label} className="rounded-md border border-[var(--border-subtle)] p-3">
              <p className="text-xs text-[var(--text-tertiary)] uppercase">{p.label}</p>
              <p className="text-xl font-semibold text-[var(--text-primary)]">{p.count}</p>
              <p className="text-xs text-[var(--text-secondary)]">dragon events</p>
            </div>
          ))
        </div>
      </Panel>
    </div>
  );
}