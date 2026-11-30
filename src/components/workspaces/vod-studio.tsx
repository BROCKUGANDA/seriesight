"use client";
import { useState } from "react";
import { Panel, EmptyState } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";
import { useVodStore } from "@/store/vod";
import { formatTimestamp } from "@/domain/vod/links";

const CATS = ["note", "objective", "draft", "evidence"] as const;

export function VodStudio() {
  const { annotations, addAnnotation, removeAnnotation } = useVodStore();
  const [reviewId, setReviewId] = useState("review-1");
  const [ts, setTs] = useState("");
  const [category, setCategory] = useState<(typeof CATS)[number]>("note");
  const [content, setContent] = useState("");
  const [evidenceId, setEvidenceId] = useState("");

  const add = () => {
    if (ts === "" || !content.trim()) return;
    addAnnotation({ reviewId, timestampMs: Number(ts), category, content: content.trim(), evidenceId: evidenceId.trim() || undefined });
    setTs(""); setContent(""); setEvidenceId("");
  };
  const forReview = annotations.filter((a) => a.reviewId === reviewId).sort((a, b) => a.timestampMs - b.timestampMs);

  return (
    <div className="space-y-6">
      <Reveal>
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">VOD Review Studio</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Timestamped annotations, objective markers and evidence links. Persisted locally; no video is downloaded or redistributed.</p>
        </header>
      </Reveal>
      <Panel className="space-y-4">
        <div className="grid gap-3 md:grid-cols-4">
          <input value={reviewId} onChange={(e) => setReviewId(e.target.value)} placeholder="Review ID" aria-label="Review ID" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <input value={ts} onChange={(e) => setTs(e.target.value)} type="number" placeholder="Timestamp (ms)" aria-label="Timestamp in milliseconds" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <select value={category} onChange={(e) => setCategory(e.target.value as typeof category)} aria-label="Category" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
            {CATS.map((c) => <option key={c}>{c}</option>)}
          </select>
          <input value={evidenceId} onChange={(e) => setEvidenceId(e.target.value)} placeholder="Evidence ID (optional)" aria-label="Evidence ID" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
        </div>
        <textarea value={content} onChange={(e) => setContent(e.target.value)} placeholder="Annotation" aria-label="Annotation" className="h-20 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
        <button onClick={add} className="rounded-md bg-[var(--accent-amber)] px-4 py-2 text-sm font-medium text-[var(--bg-void)]">Add annotation</button>
        {forReview.length === 0 ? <EmptyState title="No annotations" message="Add a timestamped annotation to begin the review." /> : (
          <ul className="space-y-2">
            {forReview.map((a) => (
              <li key={a.id} className="rounded-md border border-[var(--border-subtle)] px-3 py-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-[var(--text-primary)]"><span className="font-mono text-xs text-[var(--accent-cyan)]">{formatTimestamp(a.timestampMs)}</span> · {a.category}</p>
                  <button onClick={() => removeAnnotation(a.id)} className="text-xs text-[var(--accent-coral)]" aria-label="Delete annotation">Delete</button>
                </div>
                <p className="text-sm text-[var(--text-secondary)]">{a.content}</p>
                {a.evidenceId && <p className="text-xs text-[var(--text-tertiary)]">Evidence: {a.evidenceId}</p>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
