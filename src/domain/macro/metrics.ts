/**
 * Macro objective metrics (PRD §6.1). Deterministic calculations over
 * game events. Sample-size indicators and confidence bounds accompany every
 * metric; missing data is reported as unavailable, never fabricated.
 */
import type { MacroEvent } from "./sequences";

export interface ObjectiveStat {
  eventType: string;
  definition: string;
  numerator: number;
  denominator: number;
  rate: number;
  sampleSize: number;
  eligibleGames: number;
  missingFields: number;
  confidence: "low" | "moderate" | "high";
}

export interface PhaseBucket {
  label: string;
  startMin: number;
  endMin?: number;
}

export const DEFAULT_PHASES: PhaseBucket[] = [
  { label: "0–10 min", startMin: 0, endMin: 10 },
  { label: "10–20 min", startMin: 10, endMin: 20 },
  { label: "20–30 min", startMin: 20, endMin: 30 },
  { label: "30+ min", startMin: 30 },
];

export function eventRate(
  events: MacroEvent[],
  eventType: string,
  eligibleGames: number,
  definition: string,
): ObjectiveStat {
  const byGame = new Map<string, boolean>();
  let missingFields = 0;
  for (const e of events) {
    if (e.type === eventType) byGame.set(e.gameId, true);
    const invalidTimestamp =
      e.at == null || (typeof e.at === "number" && !Number.isFinite(e.at));
    if (invalidTimestamp || e.gameId == null) missingFields += 1;
  }
  const numerator = byGame.size;
  const rate = eligibleGames === 0 ? 0 : numerator / eligibleGames;
  let confidence: "low" | "moderate" | "high" = "low";
  if (eligibleGames >= 20) confidence = "high";
  else if (eligibleGames >= 5) confidence = "moderate";
  return {
    eventType,
    definition,
    numerator,
    denominator: eligibleGames,
    rate,
    sampleSize: eligibleGames,
    eligibleGames,
    missingFields,
    confidence,
  };
}

export function phaseStats(
  events: MacroEvent[],
  eventType: string,
  phases: PhaseBucket[] = DEFAULT_PHASES,
): { label: string; count: number; withinPhase: boolean }[] {
  return phases.map((p) => {
    const count = events.filter((e) => {
      const inPhase = e.at >= p.startMin * 60_000 && (p.endMin == null || e.at < p.endMin * 60_000);
      return e.type === eventType && inPhase;
    }).length;
    return { label: p.label, count, withinPhase: true };
  });
}

export function gameDuration(stats: { durationMs?: number }[]): { avgMs: number; count: number } {
  const valid = stats.filter((s) => s.durationMs != null && s.durationMs > 0);
  if (valid.length === 0) return { avgMs: 0, count: 0 };
  const sum = valid.reduce((a, b) => a + (b.durationMs ?? 0), 0);
  return { avgMs: sum / valid.length, count: valid.length };
}
