"use client";

/**
 * VOD Review — workspace-scoped review metadata, timestamped annotations and
 * evidence links persisted through /api/vod. Video references are stored as
 * text/URLs only; nothing is downloaded, uploaded or fetched server-side.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiClientError, apiFetch, apiPost } from "@/lib/api-client";
import { Panel, EmptyState, SkeletonBlock, ErrorState, EvidenceChip } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";
import { useWorkspaceStore } from "@/store/workspace";
import { formatTimestamp } from "@/domain/vod/links";

type AnnotationCategory = "note" | "objective" | "draft" | "evidence";
type ReviewStatus = "open" | "reviewed" | "archived";

interface VodAnnotation {
  id: string;
  reviewId: string;
  timestampMs: number;
  category: AnnotationCategory;
  content: string;
  evidenceId: string | null;
  createdAt: string;
  updatedAt: string;
}

interface VodReview {
  id: string;
  title: string;
  videoRef: string;
  sourceType: string;
  gameContext: string;
  status: ReviewStatus;
  annotationCount: number;
  createdAt: string;
  updatedAt: string;
}

const CATEGORIES: AnnotationCategory[] = ["note", "objective", "draft", "evidence"];

const CATEGORY_STYLE: Record<AnnotationCategory, string> = {
  note: "text-[var(--text-secondary)] border-[var(--border-subtle)]",
  objective: "text-[var(--accent-cyan)] border-[var(--accent-cyan)]/40",
  draft: "text-[var(--accent-violet)] border-[var(--accent-violet)]/40",
  evidence: "text-[var(--accent-green)] border-[var(--accent-green)]/40",
};

const STATUS_LABEL: Record<ReviewStatus, string> = {
  open: "Open",
  reviewed: "Reviewed",
  archived: "Archived",
};

const TIMELINE_MS = 35 * 60 * 1000;

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiClientError ? error.message : fallback;
}

function parseTimestamp(value: string): number | null {
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 60_000 + Number(match[2]) * 1000;
}

function isWebUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

export function VodReview() {
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const [reviews, setReviews] = useState<VodReview[] | null>(null);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [annotations, setAnnotations] = useState<VodAnnotation[] | null>(null);
  const [annotationsError, setAnnotationsError] = useState<ApiClientError | null>(null);
  const [tab, setTab] = useState<"reviews" | "evidence">("reviews");
  const [busy, setBusy] = useState(false);

  const [reviewForm, setReviewForm] = useState({ title: "", videoRef: "", gameContext: "" });
  const [confirmDeleteReview, setConfirmDeleteReview] = useState<string | null>(null);

  const [annForm, setAnnForm] = useState({
    timestamp: "",
    category: "note" as AnnotationCategory,
    content: "",
    evidenceId: "",
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");

  const [evidenceRows, setEvidenceRows] = useState<(VodAnnotation & { reviewTitle: string })[] | null>(null);
  const [evidenceError, setEvidenceError] = useState<ApiClientError | null>(null);

  const load = useCallback(() => {
    setError(null);
    setReviews(null);
    apiFetch<{ reviews: VodReview[] }>("/api/vod/reviews")
      .then((data) => {
        setReviews(data.reviews);
        setSelectedId((current) =>
          data.reviews.some((r) => r.id === current) ? current : data.reviews[0]?.id ?? "",
        );
      })
      .catch((e: ApiClientError) => setError(e));
  }, []);

  useEffect(() => {
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [load]);

  const effectiveSelectedId = selectedId || reviews?.[0]?.id || "";
  const selectedReview = reviews?.find((r) => r.id === effectiveSelectedId) ?? null;

  const loadAnnotations = useCallback((reviewId: string) => {
    setAnnotationsError(null);
    setAnnotations(null);
    apiFetch<{ annotations: VodAnnotation[] }>(`/api/vod/reviews/${reviewId}/annotations`)
      .then((data) => setAnnotations(data.annotations))
      .catch((e: ApiClientError) => setAnnotationsError(e));
  }, []);

  useEffect(() => {
    if (!effectiveSelectedId) return;
    const timer = setTimeout(() => loadAnnotations(effectiveSelectedId), 0);
    return () => clearTimeout(timer);
  }, [effectiveSelectedId, loadAnnotations]);

  const loadEvidenceRows = useCallback(() => {
    if (!reviews) return;
    setEvidenceError(null);
    setEvidenceRows(null);
    Promise.all(
      reviews.map(async (review) => {
        const data = await apiFetch<{ annotations: VodAnnotation[] }>(`/api/vod/reviews/${review.id}/annotations`);
        return data.annotations
          .filter((annotation) => annotation.evidenceId)
          .map((annotation) => ({ ...annotation, reviewTitle: review.title }));
      }),
    )
      .then((groups) => setEvidenceRows(groups.flat()))
      .catch((e: ApiClientError) => setEvidenceError(e));
  }, [reviews]);

  useEffect(() => {
    if (tab === "evidence") {
      const timer = setTimeout(loadEvidenceRows, 0);
      return () => clearTimeout(timer);
    }
  }, [tab, loadEvidenceRows]);

  const evidenceGroups = useMemo(() => {
    const groups = new Map<string, { evidenceId: string; items: (VodAnnotation & { reviewTitle: string })[] }>();
    for (const row of evidenceRows ?? []) {
      if (!row.evidenceId) continue;
      const group = groups.get(row.evidenceId) ?? { evidenceId: row.evidenceId, items: [] };
      group.items.push(row);
      groups.set(row.evidenceId, group);
    }
    return [...groups.values()];
  }, [evidenceRows]);

  const createReview = async () => {
    if (!reviewForm.title.trim() || !reviewForm.videoRef.trim()) {
      pushToast("A review needs a title and a video reference.", "warn");
      return;
    }
    setBusy(true);
    try {
      const created = await apiPost<{ review: VodReview }>("/api/vod/reviews", {
        title: reviewForm.title.trim(),
        videoRef: reviewForm.videoRef.trim(),
        gameContext: reviewForm.gameContext.trim(),
      });
      setReviews((prev) => [created.review, ...(prev ?? [])]);
      setSelectedId(created.review.id);
      setReviewForm({ title: "", videoRef: "", gameContext: "" });
      setTab("reviews");
      pushToast("VOD review created.", "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not create the review."), "error");
    } finally {
      setBusy(false);
    }
  };

  const toggleReviewStatus = async (review: VodReview) => {
    const next: ReviewStatus = review.status === "open" ? "reviewed" : "open";
    try {
      const updated = await apiFetch<{ review: VodReview }>(`/api/vod/reviews/${review.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      setReviews((prev) => (prev ?? []).map((r) => (r.id === review.id ? updated.review : r)));
      pushToast(`Review marked ${STATUS_LABEL[next].toLowerCase()}.`, "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not update the review."), "error");
    }
  };

  const deleteReview = async (review: VodReview) => {
    try {
      await apiFetch<{ removed: boolean }>(`/api/vod/reviews/${review.id}`, { method: "DELETE" });
      const remaining = (reviews ?? []).filter((r) => r.id !== review.id);
      setReviews(remaining);
      setConfirmDeleteReview(null);
      if (effectiveSelectedId === review.id) {
        setSelectedId(remaining[0]?.id ?? "");
        if (remaining.length === 0) setAnnotations([]);
      }
      pushToast("Review deleted with its annotations.", "warn");
    } catch (e) {
      pushToast(errorMessage(e, "Could not delete the review."), "error");
    }
  };

  const addAnnotation = async () => {
    if (!selectedReview) return;
    const timestampMs = parseTimestamp(annForm.timestamp);
    if (timestampMs === null) {
      pushToast("Timestamp must be mm:ss — for example 13:42.", "warn");
      return;
    }
    if (!annForm.content.trim()) {
      pushToast("Write the annotation content.", "warn");
      return;
    }
    setBusy(true);
    try {
      const created = await apiPost<{ annotation: VodAnnotation }>(`/api/vod/reviews/${selectedReview.id}/annotations`, {
        timestampMs,
        category: annForm.category,
        content: annForm.content.trim(),
        evidenceId: annForm.evidenceId.trim() || undefined,
      });
      setAnnotations((prev) =>
        [...(prev ?? []), created.annotation].sort((a, b) => a.timestampMs - b.timestampMs),
      );
      setReviews((prev) =>
        (prev ?? []).map((r) =>
          r.id === selectedReview.id ? { ...r, annotationCount: r.annotationCount + 1 } : r,
        ),
      );
      setAnnForm({ ...annForm, content: "", evidenceId: "" });
      pushToast("Annotation saved.", "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not save the annotation."), "error");
    } finally {
      setBusy(false);
    }
  };

  const saveAnnotationEdits = async (annotation: VodAnnotation) => {
    if (!editContent.trim()) {
      pushToast("Annotation content cannot be empty.", "warn");
      return;
    }
    try {
      const updated = await apiFetch<{ annotation: VodAnnotation }>(`/api/vod/annotations/${annotation.id}`, {
        method: "PATCH",
        body: JSON.stringify({ content: editContent.trim() }),
      });
      setAnnotations((prev) => (prev ?? []).map((a) => (a.id === annotation.id ? updated.annotation : a)));
      setEditingId(null);
      setEditContent("");
      pushToast("Annotation updated.", "ok");
    } catch (e) {
      pushToast(errorMessage(e, "Could not update the annotation."), "error");
    }
  };

  const deleteAnnotation = async (annotation: VodAnnotation) => {
    try {
      await apiFetch<{ removed: boolean }>(`/api/vod/annotations/${annotation.id}`, { method: "DELETE" });
      setAnnotations((prev) => (prev ?? []).filter((a) => a.id !== annotation.id));
      setReviews((prev) =>
        (prev ?? []).map((r) =>
          r.id === annotation.reviewId ? { ...r, annotationCount: Math.max(0, r.annotationCount - 1) } : r,
        ),
      );
      pushToast("Annotation deleted.", "warn");
    } catch (e) {
      pushToast(errorMessage(e, "Could not delete the annotation."), "error");
    }
  };

  const openEvidenceAnnotation = (row: VodAnnotation & { reviewTitle: string }) => {
    setSelectedId(row.reviewId);
    setTab("reviews");
    setTimeout(() => document.getElementById(`ann-${row.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
  };

  const totalAnnotations = (reviews ?? []).reduce((sum, review) => sum + review.annotationCount, 0);

  if (error) {
    return <ErrorState code={error.code} message={error.message} recovery={error.recovery} retryable={error.retryable} onRetry={load} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">VOD Review</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--text-secondary)]">
            Timestamped annotations, objective markers and evidence links persisted per workspace. References are stored as metadata only; no video is downloaded or redistributed.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--text-muted)]">
          <span className="rounded border border-[var(--border-subtle)] px-2 py-1">{(reviews ?? []).length} reviews</span>
          <span className="rounded border border-[var(--border-subtle)] px-2 py-1">{totalAnnotations} annotations</span>
        </div>
      </header>

      <Panel title="New review" subtitle="Attach a review to an authorized video URL or a local reference">
        <div className="grid gap-3 md:grid-cols-3">
          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
            Title
            <input value={reviewForm.title} onChange={(e) => setReviewForm({ ...reviewForm, title: e.target.value })} placeholder="SGT vs NVX — Game 2" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
            Video reference
            <input value={reviewForm.videoRef} onChange={(e) => setReviewForm({ ...reviewForm, videoRef: e.target.value })} placeholder="https://… or local-review-ref" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
            Game context (optional)
            <input value={reviewForm.gameContext} onChange={(e) => setReviewForm({ ...reviewForm, gameContext: e.target.value })} placeholder="Game 2 review" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          </label>
        </div>
        <button type="button" onClick={() => void createReview()} disabled={busy} className="mt-4 rounded-lg border border-[var(--accent-amber)]/50 bg-[var(--accent-amber)]/10 px-4 py-2 text-sm font-semibold text-[var(--accent-amber)] disabled:opacity-50">
          {busy ? "Creating…" : "Create review"}
        </button>
      </Panel>

      {reviews === null ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 3 }).map((_, i) => <SkeletonBlock key={i} className="h-28" />)}
        </div>
      ) : reviews.length === 0 ? (
        <EmptyState title="No VOD reviews yet" message="Create a review above to start timestamped annotations and evidence links." />
      ) : (
        <>
          <div className="flex gap-2" role="tablist" aria-label="VOD review views">
            {(["reviews", "evidence"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`min-h-[40px] rounded-lg border px-4 text-sm font-medium transition-colors ${
                  tab === t
                    ? "border-[var(--accent-amber)]/60 bg-[var(--accent-amber)]/10 text-[var(--accent-amber)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {t === "reviews" ? "Reviews & annotations" : "Evidence links"}
              </button>
            ))}
          </div>

          {tab === "reviews" ? (
            <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
              <Panel title="Reviews" subtitle="Select a review to inspect">
                <ul className="space-y-2">
                  {reviews.map((review) => {
                    const selected = review.id === effectiveSelectedId;
                    const removing = confirmDeleteReview === review.id;
                    return (
                      <li key={review.id} className={`rounded-lg border p-3 ${selected ? "border-[var(--accent-amber)]/60 bg-[var(--accent-amber)]/5" : "border-[var(--border-subtle)]"}`}>
                        <button
                          type="button"
                          onClick={() => setSelectedId(review.id)}
                          aria-pressed={selected}
                          className="w-full text-left"
                        >
                          <p className="text-sm font-semibold text-[var(--text-primary)]">{review.title}</p>
                          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                            {STATUS_LABEL[review.status]} · {review.annotationCount} annotation{review.annotationCount === 1 ? "" : "s"}
                          </p>
                        </button>
                        {removing ? (
                          <div className="mt-2 flex gap-2">
                            <button type="button" onClick={() => void deleteReview(review)} className="rounded border border-[var(--accent-coral)]/60 px-2 py-1 text-[11px] font-semibold text-[var(--accent-coral)]">Confirm delete</button>
                            <button type="button" onClick={() => setConfirmDeleteReview(null)} className="rounded border border-[var(--border-subtle)] px-2 py-1 text-[11px] text-[var(--text-secondary)]">Keep</button>
                          </div>
                        ) : (
                          <button type="button" onClick={() => setConfirmDeleteReview(review.id)} className="mt-2 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent-coral)]" aria-label={`Delete review ${review.title}`}>Delete</button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Panel>

              <div className="flex min-w-0 flex-col gap-6">
                {selectedReview && (
                  <Panel title={selectedReview.title} subtitle={selectedReview.gameContext || "No game context recorded"}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 text-sm text-[var(--text-secondary)]">
                        Reference:{" "}
                        {isWebUrl(selectedReview.videoRef) ? (
                          <a href={selectedReview.videoRef} target="_blank" rel="noopener noreferrer" className="break-all font-mono text-[12px] text-[var(--accent-cyan)] underline">
                            {selectedReview.videoRef}
                          </a>
                        ) : (
                          <span className="break-all font-mono text-[12px] text-[var(--text-primary)]">{selectedReview.videoRef}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full border border-[var(--border-subtle)] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                          {STATUS_LABEL[selectedReview.status]}
                        </span>
                        <button type="button" onClick={() => void toggleReviewStatus(selectedReview)} className="rounded-md border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                          {selectedReview.status === "open" ? "Mark reviewed" : "Reopen"}
                        </button>
                      </div>
                    </div>

                    {/* Timeline 0-35 min */}
                    <div className="mt-5">
                      <p className="mb-2 text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Timeline (0–35 min) · {annotations?.length ?? 0} markers</p>
                      <div className="relative h-12 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/60" role="group" aria-label="Annotation timeline">
                        {[0, 10, 20, 30, 35].map((minute) => (
                          <span key={minute} className="absolute top-1 font-mono text-[9px] text-[var(--text-muted)]" style={{ left: `${(minute / 35) * 100}%`, transform: minute === 35 ? "translateX(-100%)" : minute === 0 ? undefined : "translateX(-50%)" }}>
                            {minute}m
                          </span>
                        ))}
                        {(annotations ?? []).map((annotation) => {
                          const position = Math.min(100, Math.max(0, (annotation.timestampMs / TIMELINE_MS) * 100));
                          return (
                            <button
                              key={annotation.id}
                              type="button"
                              onClick={() => document.getElementById(`ann-${annotation.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                              style={{ left: `${position}%` }}
                              title={`${formatTimestamp(annotation.timestampMs)} · ${annotation.category}: ${annotation.content}`}
                              aria-label={`Jump to annotation at ${formatTimestamp(annotation.timestampMs)}: ${annotation.content}`}
                              className={`absolute bottom-1.5 h-3.5 w-3.5 -translate-x-1/2 rounded-full border ${CATEGORY_STYLE[annotation.category]}`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </Panel>
                )}

                {selectedReview && (
                  <Panel title="Add annotation" subtitle="Timestamps are explicit mm:ss — never invented">
                    <div className="grid gap-3 md:grid-cols-4">
                      <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                        Timestamp (mm:ss)
                        <input value={annForm.timestamp} onChange={(e) => setAnnForm({ ...annForm, timestamp: e.target.value })} placeholder="13:42" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)]">
                        Category
                        <select value={annForm.category} onChange={(e) => setAnnForm({ ...annForm, category: e.target.value as AnnotationCategory })} className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]">
                          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] text-[var(--text-muted)] md:col-span-2">
                        Evidence ID (optional)
                        <input value={annForm.evidenceId} onChange={(e) => setAnnForm({ ...annForm, evidenceId: e.target.value })} placeholder="EV-XXXXXXXX" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 font-mono text-sm text-[var(--text-primary)]" />
                      </label>
                    </div>
                    <textarea value={annForm.content} onChange={(e) => setAnnForm({ ...annForm, content: e.target.value })} rows={2} placeholder="What should the staff notice at this timestamp?" aria-label="Annotation content" className="mt-3 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
                    <button type="button" onClick={() => void addAnnotation()} disabled={busy} className="mt-3 rounded-md bg-[var(--accent-amber)] px-4 py-2 text-sm font-medium text-[var(--bg-void)] disabled:opacity-50">
                      Add annotation
                    </button>
                  </Panel>
                )}

                <Panel title="Annotations" subtitle="Sorted by timestamp">
                  {annotationsError ? (
                    <ErrorState code={annotationsError.code} message={annotationsError.message} recovery={annotationsError.recovery} retryable={annotationsError.retryable} onRetry={() => effectiveSelectedId && loadAnnotations(effectiveSelectedId)} />
                  ) : annotations === null ? (
                    <div className="flex flex-col gap-2">{Array.from({ length: 3 }).map((_, i) => <SkeletonBlock key={i} className="h-16" />)}</div>
                  ) : annotations.length === 0 ? (
                    <EmptyState title="No annotations yet" message="Add a timestamped annotation above to begin the review." />
                  ) : (
                    <ul className="space-y-2">
                      {annotations.map((annotation) => (
                        <li key={annotation.id} id={`ann-${annotation.id}`} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-2)]/40 px-3 py-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-[var(--accent-amber)]">{formatTimestamp(annotation.timestampMs)}</span>
                              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${CATEGORY_STYLE[annotation.category]}`}>{annotation.category}</span>
                              {annotation.evidenceId && <EvidenceChip evidenceId={annotation.evidenceId} compact />}
                            </div>
                            <div className="flex items-center gap-2">
                              <button type="button" onClick={() => { setEditingId(annotation.id); setEditContent(annotation.content); }} className="text-xs text-[var(--accent-cyan)]">Edit</button>
                              <button type="button" onClick={() => void deleteAnnotation(annotation)} className="text-xs text-[var(--accent-coral)]" aria-label="Delete annotation">Delete</button>
                            </div>
                          </div>
                          {editingId === annotation.id ? (
                            <div className="mt-2 flex flex-wrap gap-2">
                              <textarea value={editContent} onChange={(e) => setEditContent(e.target.value)} rows={2} aria-label="Edit annotation content" className="min-w-[200px] flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
                              <button type="button" onClick={() => void saveAnnotationEdits(annotation)} className="rounded-md border border-[var(--accent-cyan)]/50 px-3 py-1.5 text-xs font-semibold text-[var(--accent-cyan)]">Save</button>
                              <button type="button" onClick={() => setEditingId(null)} className="rounded-md border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)]">Cancel</button>
                            </div>
                          ) : (
                            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">{annotation.content}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>
            </div>
          ) : (
            <Panel title="Evidence links" subtitle="Annotations linked to a verified evidence record, grouped by evidence id">
              {evidenceError ? (
                <ErrorState code={evidenceError.code} message={evidenceError.message} recovery={evidenceError.recovery} retryable={evidenceError.retryable} onRetry={loadEvidenceRows} />
              ) : evidenceRows === null ? (
                <div className="flex flex-col gap-2">{Array.from({ length: 3 }).map((_, i) => <SkeletonBlock key={i} className="h-16" />)}</div>
              ) : evidenceGroups.length === 0 ? (
                <EmptyState title="No evidence links yet" message="Attach an evidence ID to an annotation in a review to see it grouped here." />
              ) : (
                <div className="space-y-3">
                  {evidenceGroups.map((group) => (
                    <div key={group.evidenceId} className="rounded-lg border border-[var(--border-subtle)] p-3">
                      <EvidenceChip evidenceId={group.evidenceId} />
                      <ul className="mt-2 space-y-1.5">
                        {group.items.map((row) => (
                          <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                            <span>
                              <span className="font-mono text-[var(--accent-amber)]">{formatTimestamp(row.timestampMs)}</span> · {row.reviewTitle} · {row.content}
                            </span>
                            <button type="button" onClick={() => openEvidenceAnnotation(row)} className="text-[var(--accent-cyan)] hover:underline">Open annotation</button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
