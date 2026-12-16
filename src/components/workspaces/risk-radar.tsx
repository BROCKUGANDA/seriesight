"use client";

/**
 * Draft Risk Radar — live calculated risks for the selected persisted draft
 * session via /api/draft/sessions/:id/risk. Informational only: never mutates
 * draft state and never invents findings.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { Panel, EmptyState, ErrorState, SkeletonBlock } from "@/components/common/primitives";
import { Reveal, StaggerContainer, RevealItem } from "@/components/fx/motion";
import { useWorkspaceStore } from "@/store/workspace";
import { useHashRoute } from "@/hooks/use-hash-route";

type RiskSeverity = "low" | "medium" | "high" | "critical";

interface RiskFinding {
  id: string;
  category: string;
  severity: RiskSeverity;
  title: string;
  evidence: string;
  formula: string;
  impact: string;
  mitigation: string;
  relatedSessionId?: string;
  calculatedAt: string;
}

interface SessionRow {
  id: string;
  opponentTeamId: string;
  format: string;
  currentGame: number;
  mode: string;
  status: string;
}

interface RiskPayload {
  sessionId: string;
  stateVersion: number;
  gameNumber: number;
  findings: RiskFinding[];
}

const SEVERITY_STYLE: Record<RiskSeverity, string> = {
  low: "text-[var(--text-secondary)] border-[var(--border-subtle)]",
  medium: "text-[var(--accent-amber)] border-[var(--accent-amber)]/40",
  high: "text-[var(--accent-coral)] border-[var(--accent-coral)]/40",
  critical: "text-[var(--accent-coral)] border-[var(--accent-coral)] bg-[var(--accent-coral)]/10",
};

export function RiskRadar() {
  const activeSession = useWorkspaceStore((s) => s.activeSession);
  const [, navigate] = useHashRoute();

  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [risk, setRisk] = useState<RiskPayload | null>(null);
  const [riskError, setRiskError] = useState<ApiClientError | null>(null);
  const [filter, setFilter] = useState<RiskSeverity | "all">("all");

  const loadSessions = useCallback(() => {
    setError(null);
    setSessions(null);
    apiFetch<SessionRow[]>("/api/draft/sessions")
      .then((rows) => {
        setSessions(rows);
        setSelectedId((current) => {
          if (current && rows.some((row) => row.id === current)) return current;
          if (activeSession && rows.some((row) => row.id === activeSession.id)) return activeSession.id;
          return rows[0]?.id ?? "";
        });
      })
      .catch((e: ApiClientError) => setError(e));
  }, [activeSession]);

  useEffect(() => {
    const timer = setTimeout(loadSessions, 0);
    return () => clearTimeout(timer);
  }, [loadSessions]);

  const effectiveSelectedId = selectedId || sessions?.[0]?.id || "";

  const loadRisk = useCallback((sessionId: string) => {
    setRiskError(null);
    setRisk(null);
    apiFetch<RiskPayload>(`/api/draft/sessions/${encodeURIComponent(sessionId)}/risk`)
      .then(setRisk)
      .catch((e: ApiClientError) => setRiskError(e));
  }, []);

  useEffect(() => {
    if (!effectiveSelectedId) return;
    const timer = setTimeout(() => loadRisk(effectiveSelectedId), 0);
    return () => clearTimeout(timer);
  }, [effectiveSelectedId, loadRisk]);

  const findings = risk?.findings ?? [];
  const filtered = useMemo(
    () => (filter === "all" ? findings : findings.filter((finding) => finding.severity === filter)),
    [findings, filter],
  );

  if (error) {
    return <ErrorState code={error.code} message={error.message} recovery={error.recovery} retryable={error.retryable} onRetry={loadSessions} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <Reveal>
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Draft Risk Radar</h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Live explainable draft risks calculated from the selected session&apos;s current board, pool and configured ruleset. Risks are calculated, never invented.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="risk-session" className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Session</label>
            <select
              id="risk-session"
              value={effectiveSelectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              disabled={!sessions || sessions.length === 0}
              className="min-h-[40px] rounded-md border border-[var(--border-subtle)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text-primary)] disabled:opacity-50"
            >
              {(sessions ?? []).map((session) => (
                <option key={session.id} value={session.id}>
                  {session.format} vs {session.opponentTeamId} · Game {session.currentGame} · {session.mode}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => effectiveSelectedId && loadRisk(effectiveSelectedId)}
              disabled={!effectiveSelectedId}
              className="min-h-[40px] rounded-md border border-[var(--border-subtle)] px-3 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
            >
              Refresh
            </button>
          </div>
        </header>
      </Reveal>

      {sessions === null ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 3 }).map((_, i) => <SkeletonBlock key={i} className="h-28" />)}
        </div>
      ) : sessions.length === 0 ? (
        <EmptyState
          title="No draft sessions yet"
          message="No draft sessions yet — create one in Draft Room to calculate live risks."
          action={
            <button type="button" onClick={() => navigate("draft")} className="min-h-[40px] rounded-lg border border-[var(--border-active)] bg-[var(--surface-2)] px-4 text-[13px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-cyan)]">
              Open Draft Room
            </button>
          }
        />
      ) : riskError ? (
        <ErrorState code={riskError.code} message={riskError.message} recovery={riskError.recovery} retryable={riskError.retryable} onRetry={() => loadRisk(effectiveSelectedId)} />
      ) : risk === null ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 3 }).map((_, i) => <SkeletonBlock key={i} className="h-28" />)}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--text-muted)]">
              <span className="rounded border border-[var(--border-subtle)] px-2 py-1">Game {risk.gameNumber}</span>
              <span className="rounded border border-[var(--border-subtle)] px-2 py-1">state v{risk.stateVersion}</span>
              <span className="rounded border border-[var(--border-subtle)] px-2 py-1">{findings.length} finding{findings.length === 1 ? "" : "s"}</span>
            </div>
            <div className="flex gap-2">
              {(["all", "low", "medium", "high", "critical"] as const).map((severity) => (
                <button
                  key={severity}
                  type="button"
                  onClick={() => setFilter(severity)}
                  aria-pressed={filter === severity}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                    filter === severity
                      ? "border-[var(--accent-cyan)] text-[var(--accent-cyan)]"
                      : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-default)]"
                  }`}
                >
                  {severity === "all" ? "All" : severity.charAt(0).toUpperCase() + severity.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {findings.length === 0 ? (
            <EmptyState
              title="No active risks"
              message="This board state has no calculated risks at the current pool and rule configuration."
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="No risks at this severity"
              message="Adjust the severity filter to see the current findings for this session."
            />
          ) : (
            <StaggerContainer className="grid gap-4 md:grid-cols-2">
              {filtered.map((finding) => (
                <RevealItem key={finding.id}>
                  <Panel className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium uppercase tracking-wide text-[var(--text-tertiary)]">{finding.category}</p>
                        <h2 className="mt-1 text-base font-semibold text-[var(--text-primary)]">{finding.title}</h2>
                      </div>
                      <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${SEVERITY_STYLE[finding.severity]}`}>
                        {finding.severity}
                      </span>
                    </div>
                    <dl className="space-y-2 text-sm">
                      <div>
                        <dt className="font-medium text-[var(--text-secondary)]">Evidence</dt>
                        <dd className="text-[var(--text-primary)]">{finding.evidence}</dd>
                      </div>
                      <div>
                        <dt className="font-medium text-[var(--text-secondary)]">Formula</dt>
                        <dd className="font-mono text-xs text-[var(--text-tertiary)]">{finding.formula}</dd>
                      </div>
                      <div>
                        <dt className="font-medium text-[var(--text-secondary)]">Impact</dt>
                        <dd className="text-[var(--text-primary)]">{finding.impact}</dd>
                      </div>
                      <div>
                        <dt className="font-medium text-[var(--text-secondary)]">Mitigation</dt>
                        <dd className="text-[var(--text-primary)]">{finding.mitigation}</dd>
                      </div>
                    </dl>
                    <p className="text-xs text-[var(--text-muted)]">Calculated {new Date(finding.calculatedAt).toLocaleString()}</p>
                  </Panel>
                </RevealItem>
              ))}
            </StaggerContainer>
          )}
        </>
      )}
    </div>
  );
}
