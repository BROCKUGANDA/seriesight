"use client";

/**
 * Draft Risk Radar (PRD §9) — surfaces explainable draft risks with severity,
 * evidence, formula, impact and mitigation. Purely informational: never mutates
 * draft state.
 */
import { useMemo, useState } from "react";
import { Panel, EmptyState } from "@/components/common/primitives";
import { Reveal, StaggerContainer, RevealItem } from "@/components/fx/motion";
import { computeDraftRisks, type RiskFinding, type RiskSeverity } from "@/domain/risk/radar";
import { createGameState } from "@/domain/draft/engine";
import { rulesetById } from "@/domain/draft/rulesets";

const SEVERITY_STYLE: Record<RiskSeverity, string> = {
  low: "text-[var(--text-secondary)] border-[var(--border-subtle)]",
  medium: "text-[var(--accent-amber)] border-[var(--accent-amber)]/40",
  high: "text-[var(--accent-coral)] border-[var(--accent-coral)]/40",
  critical: "text-[var(--accent-coral)] border-[var(--accent-coral)] bg-[var(--accent-coral)]/10",
};

export function RiskRadar() {
  const [filter, setFilter] = useState<RiskSeverity | "all">("all");

  const findings = useMemo<RiskFinding[]>(() => {
    const ruleset = rulesetById("std-bo5")!;
    const state = createGameState({
      ruleset,
      blueTeamId: "blue",
      redTeamId: "red",
      ourSide: "BLUE",
      priorPicksByTeam: {},
      pool: Array.from({ length: 40 }, (_, i) => `c${i}`),
      gameNumber: 1,
    });
    return computeDraftRisks(state, {
      sessionId: "demo",
      seriesGames: 5,
      poolSize: 40,
      minSampleSize: 8,
    });
  }, []);

  const filtered = filter === "all" ? findings : findings.filter((f) => f.severity === filter);

  return (
    <div className="space-y-6">
      <Reveal>
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Draft Risk Radar</h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Explainable draft risks, severity and mitigation. Risks are calculated, never invented.
            </p>
          </div>
          <div className="flex gap-2">
            {(["all", "low", "medium", "high", "critical"] as const).map((s) => (
              <button
                key={s}
                onClick={() => setFilter(s)}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                  filter === s
                    ? "border-[var(--accent-cyan)] text-[var(--accent-cyan)]"
                    : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-default)]"
                }`}
              >
                {s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1)}
              </button>
            ))}
          </div>
        </header>
      </Reveal>

      {filtered.length === 0 ? (
        <EmptyState
          title="No risks at this severity"
          message="Adjust the filter or load a draft session to calculate risks."
        />
      ) : (
        <StaggerContainer className="grid gap-4 md:grid-cols-2">
          {filtered.map((f) => (
            <RevealItem key={f.id}>
              <Panel className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-[var(--text-tertiary)]">{f.category}</p>
                    <h2 className="mt-1 text-base font-semibold text-[var(--text-primary)]">{f.title}</h2>
                  </div>
                  <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${SEVERITY_STYLE[f.severity]}`}>
                    {f.severity}
                  </span>
                </div>
                <dl className="space-y-2 text-sm">
                  <div>
                    <dt className="font-medium text-[var(--text-secondary)]">Evidence</dt>
                    <dd className="text-[var(--text-primary)]">{f.evidence}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-[var(--text-secondary)]">Formula</dt>
                    <dd className="font-mono text-xs text-[var(--text-tertiary)]">{f.formula}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-[var(--text-secondary)]">Impact</dt>
                    <dd className="text-[var(--text-primary)]">{f.impact}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-[var(--text-secondary)]">Mitigation</dt>
                    <dd className="text-[var(--text-primary)]">{f.mitigation}</dd>
                  </div>
                </dl>
                <p className="text-xs text-[var(--text-muted)]">Calculated {new Date(f.calculatedAt).toLocaleString()}</p>
              </Panel>
            </RevealItem>
          ))}
        </StaggerContainer>
      )}
    </div>
  );
}
