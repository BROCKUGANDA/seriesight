"use client";

/**
 * AI Analyst — deterministic, evidence-grounded Q&A over verified workspace
 * evidence records. Answers cite exact evidence ids or declare insufficient
 * evidence; no external generative model is required.
 */
import { useCallback, useEffect, useState } from "react";
import { ApiClientError, apiFetch, apiPost } from "@/lib/api-client";
import { Panel, EmptyState, ErrorState, SkeletonBlock, EvidenceChip } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";
import { useWorkspaceStore } from "@/store/workspace";

interface TeamRow {
  id: string;
  name: string;
  shortName: string;
  isOurTeam: boolean;
}

interface Citation {
  evidenceId: string;
  insightTitle: string;
  teamName: string;
  sampleSize: number;
  patchContext: string;
  metricDefinition: string;
  numerator: number;
  denominator: number;
  confidenceLower: number | null;
  confidenceUpper: number | null;
  limitations: string[];
}

interface Answer {
  question: string;
  answer: string;
  insufficientEvidence: boolean;
  citations: Citation[];
}

const SUGGESTED_QUESTIONS = [
  "Nova Vanguard pick priority",
  "ban priority",
  "side dependence",
];

function formatPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function AiAnalyst() {
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const [teams, setTeams] = useState<TeamRow[] | null>(null);
  const [teamId, setTeamId] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiClientError | null>(null);

  const loadTeams = useCallback(() => {
    setTeams(null);
    apiFetch<TeamRow[]>("/api/teams")
      .then((rows) => {
        setTeams(rows);
        setTeamId((current) =>
          rows.some((team) => team.id === current) ? current : (rows.find((team) => !team.isOurTeam)?.id ?? rows[0]?.id ?? ""),
        );
      })
      .catch(() => setTeams([]));
  }, []);

  useEffect(() => {
    const timer = setTimeout(loadTeams, 0);
    return () => clearTimeout(timer);
  }, [loadTeams]);

  const ask = async (overrideQuestion?: string) => {
    const q = (overrideQuestion ?? question).trim();
    if (q.length < 2) {
      pushToast("Ask a question of at least 2 characters.", "warn");
      return;
    }
    setPending(true);
    setError(null);
    setAnswer(null);
    try {
      const result = await apiPost<Answer>("/api/ai/analyst", { question: q, ...(teamId ? { teamId } : {}) });
      setAnswer(result);
    } catch (e) {
      if (e instanceof ApiClientError) {
        setError(e);
        pushToast(`The analyst could not answer — ${e.message} (${e.code}).`, "error");
      } else {
        pushToast("The analyst request failed. Retry it.", "error");
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <Reveal>
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">AI Analyst</h1>
          <p className="mt-1 max-w-3xl text-sm text-[var(--text-secondary)]">
            Evidence-grounded coaching assistant. Every factual claim cites a verified workspace evidence record with its sample size, numerator, denominator and limitations — or states that evidence is insufficient. Deterministic retrieval only; no external model calls.
          </p>
        </header>
      </Reveal>

      <Panel title="Ask about the workspace evidence" subtitle="Questions are matched against verified evidence records, not generated from memory">
        <div className="grid gap-3 md:grid-cols-3">
          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
            Team scope
            <select
              value={teamId}
              onChange={(e) => {
                setTeamId(e.target.value);
                setAnswer(null);
              }}
              aria-label="Team scope"
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]"
            >
              {teams === null && <option value="">Loading teams…</option>}
              {teams?.map((team) => (
                <option key={team.id} value={team.id}>{team.name} ({team.shortName})</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)] md:col-span-2">
            Question
            <textarea
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
                setAnswer(null);
              }}
              rows={2}
              maxLength={500}
              placeholder="e.g. Why should we prioritize this opponent's pick patterns?"
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]"
              aria-label="Question"
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void ask()}
            disabled={pending}
            className="rounded-md bg-[var(--accent-violet)] px-4 py-2 text-sm font-semibold text-[var(--bg-void)] disabled:opacity-50"
          >
            {pending ? "Retrieving evidence…" : "Ask"}
          </button>
          {SUGGESTED_QUESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => {
                setQuestion(suggestion);
                setAnswer(null);
                void ask(suggestion);
              }}
              disabled={pending}
              className="rounded-full border border-[var(--border-subtle)] px-3 py-1.5 text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent-violet)]/50 hover:text-[var(--text-primary)] disabled:opacity-50"
            >
              {suggestion}
            </button>
          ))}
        </div>
      </Panel>

      {error && (
        <ErrorState code={error.code} message={error.message} recovery={error.recovery} retryable={error.retryable} onRetry={() => void ask()} />
      )}

      {pending && (
        <div className="space-y-2">
          <SkeletonBlock className="h-20" />
          <SkeletonBlock className="h-28" />
        </div>
      )}

      {!pending && answer && (
        <div className="space-y-4">
          <Panel title="Grounded answer" subtitle={`Question: ${answer.question}`}>
            {answer.insufficientEvidence ? (
              <div className="rounded-lg border border-[var(--accent-amber)]/40 bg-[var(--accent-amber)]/10 px-4 py-3">
                <p className="text-sm font-semibold text-[var(--accent-amber)]">Insufficient evidence</p>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">{answer.answer}</p>
              </div>
            ) : (
              <p className="text-sm leading-relaxed text-[var(--text-primary)]">{answer.answer}</p>
            )}
          </Panel>

          {answer.citations.length > 0 && (
            <Panel title="Citations" subtitle="Every citation resolves to a record in the Evidence Ledger">
              <ul className="space-y-3">
                {answer.citations.map((citation) => {
                  const ci =
                    citation.confidenceLower !== null && citation.confidenceUpper !== null
                      ? `${formatPercent(citation.confidenceLower)}–${formatPercent(citation.confidenceUpper)}`
                      : null;
                  return (
                    <li key={citation.evidenceId} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/40 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--text-primary)]">{citation.insightTitle}</p>
                          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                            {citation.teamName} · patch {citation.patchContext} · n={citation.sampleSize}
                          </p>
                        </div>
                        <EvidenceChip evidenceId={citation.evidenceId} />
                      </div>
                      <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
                        <div>
                          <dt className="text-[var(--text-muted)]">Observation</dt>
                          <dd className="font-mono text-[var(--text-primary)]">{citation.numerator}/{citation.denominator}</dd>
                        </div>
                        <div>
                          <dt className="text-[var(--text-muted)]">Wilson 95% CI</dt>
                          <dd className="font-mono text-[var(--text-primary)]">{ci ?? "not computed"}</dd>
                        </div>
                        <div>
                          <dt className="text-[var(--text-muted)]">Metric definition</dt>
                          <dd className="font-mono text-[10px] text-[var(--text-secondary)]">{citation.metricDefinition}</dd>
                        </div>
                      </dl>
                      {citation.limitations.length > 0 && (
                        <p className="mt-2 text-[11px] text-[var(--text-muted)]">Limitations: {citation.limitations.join("; ")}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Panel>
          )}
        </div>
      )}

      {!pending && !answer && !error && (
        <EmptyState
          title="No question asked yet"
          message="Ask a question above or pick a suggested prompt to retrieve grounded evidence with citations."
        />
      )}
    </div>
  );
}
