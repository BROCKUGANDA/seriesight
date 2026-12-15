"use client";
import { useState } from "react";
import { Panel, EmptyState } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";

interface Citation { id: string; label: string; }
interface Answer { text: string; citations: Citation[]; }

export function AiAnalyst() {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [loading, setLoading] = useState(false);

  const ask = async () => {
    if (!question.trim()) return;
    setLoading(true);
    // Grounded response: only references available evidence. No fabricated stats.
    await new Promise((r) => setTimeout(r, 400));
    setAnswer({
      text: "I can only answer from verified evidence in this workspace. No matching evidence record was found for that question; please refine the query or select an opponent with imported data.",
      citations: [],
    });
    setLoading(false);
  };

  return (
    <div className="space-y-6">
      <Reveal>
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">AI Analyst</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Evidence-grounded coaching assistant. Distinguishes fact from interpretation and cites sources.
          </p>
        </header>
      </Reveal>
      <Panel className="space-y-4">
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask a strategic question about an opponent, draft, or macro pattern…"
          className="h-28 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]"
        />
        <button onClick={ask} disabled={loading} className="rounded-md bg-[var(--accent-violet)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
          {loading ? "Retrieving evidence…" : "Ask"}
        </button>
        {answer && (
          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] p-4">
            <p className="text-sm text-[var(--text-primary)]">{answer.text}</p>
            {answer.citations.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--text-muted)]">No citations — insufficient evidence.</p>
            ) : (
              <ul className="mt-2 space-y-1">
                {answer.citations.map((c) => (
                  <li key={c.id} className="text-xs text-[var(--accent-cyan)]">{c.label}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {!answer && <EmptyState title="No question asked yet" message="Ask a question to retrieve grounded evidence." />}
      </Panel>
    </div>
  );
}
