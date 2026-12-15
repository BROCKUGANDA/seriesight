"use client";
import { useState } from "react";
import { Panel, EmptyState } from "@/components/common/primitives";
import { Reveal } from "@/components/fx/motion";
import { linkEvidenceToVod, linksForEvidence, formatTimestamp, type VodLink } from "@/domain/vod/links";

export function VodLinks() {
  const [links, setLinks] = useState<VodLink[]>([]);
  const [evidenceId, setEvidenceId] = useState("");
  const [videoRef, setVideoRef] = useState("");
  const [ts, setTs] = useState("");

  const add = () => {
    if (!evidenceId.trim() || !videoRef.trim() || ts === "") return;
    const l = linkEvidenceToVod({ evidenceId: evidenceId.trim(), videoRef: videoRef.trim(), timestampMs: Number(ts) });
    setLinks((prev) => [...prev, l]);
    setEvidenceId(""); setVideoRef(""); setTs("");
  };
  const evIds = [...new Set(links.map((l) => l.evidenceId))];

  return (
    <div className="space-y-6">
      <Reveal>
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">VOD Evidence Links</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Navigate from an analytical observation to an authorized video timestamp. Timestamps are never invented.</p>
        </header>
      </Reveal>
      <Panel className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          <input value={evidenceId} onChange={(e) => setEvidenceId(e.target.value)} placeholder="Evidence ID" aria-label="Evidence ID" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <input value={videoRef} onChange={(e) => setVideoRef(e.target.value)} placeholder="Video reference" aria-label="Video reference" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <input value={ts} onChange={(e) => setTs(e.target.value)} type="number" placeholder="Timestamp (ms)" aria-label="Timestamp in milliseconds" className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-1)] px-3 py-2 text-sm text-[var(--text-primary)]" />
        </div>
        <button onClick={add} className="rounded-md bg-[var(--accent-amber)] px-4 py-2 text-sm font-medium text-[var(--bg-void)]">Link evidence</button>
        {links.length === 0 ? <EmptyState title="No links yet" message="Link evidence to a video timestamp." /> : (
          <div className="space-y-3">
            {evIds.map((id) => (
              <div key={id} className="rounded-md border border-[var(--border-subtle)] p-3">
                <p className="text-sm font-medium text-[var(--text-primary)]">Evidence {id}</p>
                <ul className="mt-1 space-y-1">
                  {linksForEvidence(links, id).map((l, i) => (
                    <li key={i} className="text-xs text-[var(--text-tertiary)]">{l.videoRef} · {formatTimestamp(l.timestampMs)}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
