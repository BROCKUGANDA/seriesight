/**
 * VOD evidence-to-timestamp linking (PRD §11.3). Maps an evidence record to
 * authorized video timestamps. Never invents timestamps — only links that are
 * explicitly provided are returned.
 */
export interface VodLink {
  evidenceId: string;
  videoRef: string;
  timestampMs: number;
  note?: string;
}

export function linkEvidenceToVod(link: VodLink): VodLink {
  if (link.timestampMs < 0) throw new Error("timestampMs must be >= 0");
  return link;
}

export function linksForEvidence(links: VodLink[], evidenceId: string): VodLink[] {
  return links.filter((l) => l.evidenceId === evidenceId);
}

export function formatTimestamp(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}
