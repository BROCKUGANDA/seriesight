/**
 * Evidence service — workspace and dataset scoped evidence records.
 * Records are deterministic (same inputs → same id), so lookups recompute the
 * canonical contexts on a cache miss instead of failing.
 */
import type { EvidenceRecord } from "@/domain/types";
import { EvidenceLedger } from "@/domain/evidence/builder";
import { ScoutingContext, buildInsights, analyticsDataset, datasetTeams } from "@/domain/analytics/scouting-context";
import { identityContext } from "@/lib/auth";
import { createHash } from "node:crypto";

interface EvidenceScope {
  fingerprint: string;
  records: Map<string, EvidenceRecord>;
  harvested: boolean;
}

const registries = new Map<string, EvidenceScope>();

function scope(): EvidenceScope {
  const dataset = analyticsDataset();
  const workspaceId = identityContext.getStore()?.workspaceId ?? "ws-demo";
  const fingerprint = dataset.provider === "fixture" ? dataset.datasetId
    : createHash("sha256").update(JSON.stringify(dataset.historicalSeries)).digest("hex");
  let current = registries.get(workspaceId);
  if (!current || current.fingerprint !== fingerprint) {
    current = { fingerprint, records: new Map(), harvested: false };
    registries.set(workspaceId, current);
  }
  return current;
}

/** Recompute the canonical contexts once per workspace/dataset fingerprint. */
function harvest(current: EvidenceScope): void {
  if (current.harvested) return;
  current.harvested = true;
  for (const team of datasetTeams()) {
    const ctx = new ScoutingContext(team.id);
    const insights = buildInsights(ctx);
    for (const insight of insights) {
      const rec = ctx.ledger.get(insight.evidenceId);
      if (rec) rec.insightId = insight.id;
    }
    for (const rec of ctx.ledger.all()) {
      if (!current.records.has(rec.id)) current.records.set(rec.id, rec);
    }
  }
}

export function registerLedgerRecords(ledger: EvidenceLedger): void {
  const current = scope();
  const dataset = analyticsDataset();
  for (const rec of ledger.all()) {
    if (rec.provider !== dataset.provider) continue;
    if (rec.provider === "grid") {
      rec.datasetId = dataset.datasetId;
      rec.ingestedAt = dataset.historicalSeries.map((s) => s.fetchedAt).sort().at(-1)!;
      rec.limitations = [dataset.label, ...dataset.warnings, ...rec.limitations.filter((s) => !/fixture|synthetic/i.test(s))];
    }
    if (!current.records.has(rec.id)) current.records.set(rec.id, rec);
  }
}

export function getEvidence(evidenceId: string): EvidenceRecord | null {
  const current = scope();
  const found = current.records.get(evidenceId);
  if (found) return found;
  harvest(current);
  return current.records.get(evidenceId) ?? null;
}

export function listEvidence(): EvidenceRecord[] {
  const current = scope();
  harvest(current);
  return [...current.records.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/** The number of distinct evidence records currently resolvable. */
export function evidenceCount(): number {
  const current = scope();
  harvest(current);
  return current.records.size;
}
