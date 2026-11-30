/**
 * Draft Risk Radar (PRD §9). Deterministic, explainable risk findings derived
 * from a draft state + session context. Every finding carries its formula,
 * evidence and a mitigation suggestion. Findings are informational only and
 * never mutate draft state.
 */
import type { DraftGameState, DraftRuleset, Role, Side } from "@/domain/types";
import { getChampion } from "@/fixtures/champions";

export type RiskSeverity = "low" | "medium" | "high" | "critical";

export interface RiskFinding {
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

export interface RiskContext {
  sessionId?: string;
  /** Number of eligible games in the series format (1/3/5). */
  seriesGames: number;
  /** Champions in the workspace pool. */
  poolSize: number;
  /** Minimum sample size considered reliable. */
  minSampleSize: number;
}

function severityFromScore(score: number): RiskSeverity {
  if (score >= 0.8) return "critical";
  if (score >= 0.6) return "high";
  if (score >= 0.35) return "medium";
  return "low";
}

/** Champions picked on a side. */
function sidePicks(state: DraftGameState, side: Side): string[] {
  const board = side === "BLUE" ? state.blue : state.red;
  return board.picks.map((p) => p.championId).filter(Boolean);
}

function sideBans(state: DraftGameState, side: Side): string[] {
  const board = side === "BLUE" ? state.blue : state.red;
  return board.bans.filter((c): c is string => Boolean(c));
}

export function computeDraftRisks(state: DraftGameState, ctx: RiskContext): RiskFinding[] {
  const findings: RiskFinding[] = [];
  const now = new Date().toISOString();
  const allPicks = [...sidePicks(state, "BLUE"), ...sidePicks(state, "RED")];
  const uniquePicks = new Set(allPicks);

  // 1. Champion overdependence: any champion picked more than once in this game? (shouldn't happen)
  // More meaningful: concentration of a single champion across both sides' bans+picks.
  const counts = new Map<string, number>();
  for (const c of allPicks) counts.set(c, (counts.get(c) ?? 0) + 1);
  for (const [champId, n] of counts) {
    if (n > 1) {
      findings.push({
        id: `overdep-${champId}`,
        category: "Champion overdependence",
        severity: "high",
        title: `${getChampion(champId)?.displayName ?? champId} selected multiple times`,
        evidence: `Champion ${champId} appears ${n} times in the current draft.`,
        formula: "occurrences(champion) in (blue.picks ∪ red.picks)",
        impact: "Duplicate champion selection is illegal in a single game.",
        mitigation: "Replace the duplicate with a different champion.",
        relatedSessionId: ctx.sessionId,
        calculatedAt: now,
      });
    }
  }

  // 2. Role-pool depletion: if fewer than 2 champions remain available per role after bans.
  // Approximate using pool size vs bans.
  const banned = new Set([...sideBans(state, "BLUE"), ...sideBans(state, "RED")]);
  const remaining = ctx.poolSize - banned.size - uniquePicks.size;
  const poolPressure = ctx.poolSize > 0 ? 1 - remaining / ctx.poolSize : 0;
  if (poolPressure >= 0.6) {
    findings.push({
      id: "pool-depletion",
      category: "Role-pool depletion",
      severity: severityFromScore(poolPressure),
      title: "Champion pool under heavy pressure",
      evidence: `${banned.size} bans + ${uniquePicks.size} picks consume ${banned.size + uniquePicks.size} of ${ctx.poolSize} pool champions; ${remaining} remain.`,
      formula: "1 - (poolSize - bans - picks) / poolSize",
      impact: "Late-game drafts may have few legal options.",
      mitigation: "Diversify early picks or reduce ban overlap.",
      relatedSessionId: ctx.sessionId,
      calculatedAt: now,
    });
  }

  // 3. Fearless pressure: when series has >1 game, picks reduce future availability.
  if (ctx.seriesGames > 1) {
    const fearlessMode = state.rulesetId.includes("hard") ? "hard" : "soft";
    const pressure = Math.min(1, uniquePicks.size / Math.max(1, ctx.poolSize * 0.2));
    if (pressure >= 0.3) {
      findings.push({
        id: "fearless-pressure",
        category: "Fearless exhaustion risk",
        severity: severityFromScore(pressure),
        title: `${fearlessMode === "hard" ? "Hard" : "Soft"} Fearless pressure`,
        evidence: `${uniquePicks.size} champions consumed this game; ${ctx.seriesGames - 1} further game(s) will inherit restrictions.`,
        formula: "min(1, picksThisGame / (poolSize * 0.2))",
        impact: "Later games may lose access to comfort picks.",
        mitigation: "Reserve high-priority champions for later games where the ruleset allows.",
        relatedSessionId: ctx.sessionId,
        calculatedAt: now,
      });
    }
  }

  // 4. Composition imbalance: check damage type coverage heuristic.
  // Without real champion attributes, flag when one side has no bans+picks variety.
  const blueCount = sidePicks(state, "BLUE").length + sideBans(state, "BLUE").length;
  const redCount = sidePicks(state, "RED").length + sideBans(state, "RED").length;
  const imbalance = Math.abs(blueCount - redCount);
  if (imbalance >= 3) {
    findings.push({
      id: "composition-imbalance",
      category: "Composition imbalance",
      severity: "medium",
      title: "Draft action counts are uneven between sides",
      evidence: `Blue side has ${blueCount} actions, red side has ${redCount} (difference ${imbalance}).`,
      formula: "|blueActions - redActions|",
      impact: "May indicate an incomplete or desynced draft.",
      mitigation: "Verify the draft sequence and turn order.",
      relatedSessionId: ctx.sessionId,
      calculatedAt: now,
    });
  }

  // 5. Missing player info: if no champion picks yet on a side that should have them.
  for (const side of ["BLUE", "RED"] as Side[]) {
    const picks = sidePicks(state, side);
    const turn = state.turn;
    if (turn >= 6 && picks.length === 0) {
      findings.push({
        id: `missing-player-${side}`,
        category: "Missing player information",
        severity: "medium",
        title: `${side} side has no picks recorded mid-draft`,
        evidence: `Turn ${turn} reached but ${side} has 0 picks.`,
        formula: "turn >= 6 AND picks(side) == 0",
        impact: "Player assignment and role coverage cannot be assessed.",
        mitigation: "Confirm player assignments and record picks.",
        relatedSessionId: ctx.sessionId,
        calculatedAt: now,
      });
    }
  }

  // 6. Low-confidence recommendations: when sample size below threshold.
  if (ctx.minSampleSize > 0 && allPicks.length > 0 && allPicks.length < ctx.minSampleSize) {
    findings.push({
      id: "low-confidence",
      category: "Low-confidence recommendations",
      severity: "low",
      title: "Insufficient sample for confident recommendations",
      evidence: `${allPicks.length} picks observed; minimum reliable sample is ${ctx.minSampleSize}.`,
      formula: "picks < minSampleSize",
      impact: "Recommendation scores may be unstable.",
      mitigation: "Gather more historical data before relying on rankings.",
      relatedSessionId: ctx.sessionId,
      calculatedAt: now,
    });
  }

  return findings;
}
