/**
 * Scouting service — opponent profiles, tendencies and evidence, per PRD D3.
 */
import type { Insight, Team } from "@/domain/types";
import { OUR_TEAM_ID } from "@/fixtures/teams";
import { ScoutingContext, buildInsights, datasetTeams, type CrossGameShift, type OpponentSummary, type RepeatedComposition, type ScoutingFilters } from "@/domain/analytics/scouting-context";
import { ERRORS } from "@/domain/errors";
import { registerLedgerRecords } from "./evidence";

export function listTeams(): (Team & { isOurTeam: boolean })[] {
  return datasetTeams().map((t) => ({ ...t, isOurTeam: t.id === OUR_TEAM_ID }));
}

export interface ScoutingBriefing {
  mostImportant: Insight[];
  alternativeResponses: string[];
  insufficientEvidence: string[];
}

export interface OpponentProfile {
  provider: "fixture" | "grid";
  label: string;
  warnings: string[];
  team: Team;
  isOurTeam: boolean;
  summary: OpponentSummary;
  usage: ReturnType<ScoutingContext["usageList"]>;
  insights: Insight[];
  briefing: ScoutingBriefing;
  players: ReturnType<ScoutingContext["playerPools"]>;
  sideSplit: { BLUE: number; RED: number };
  evidenceCount: number;
}

export async function getOpponentProfile(teamId: string, filters: ScoutingFilters): Promise<OpponentProfile> {
  const team = datasetTeams().find((t) => t.id === teamId);
  if (!team) throw ERRORS.unknownTeam(teamId);
  const ctx = new ScoutingContext(teamId, filters);
  const insights = buildInsights(ctx);
  // Bind insights to their evidence ids and register the records globally.
  for (const insight of insights) {
    const rec = ctx.ledger.get(insight.evidenceId);
    if (rec) rec.insightId = insight.id;
  }
  registerLedgerRecords(ctx.ledger);
  const summary = ctx.summary;
  const usage = ctx.usageList(2);
  const rank = { high: 3, moderate: 2, low: 1 } as const;
  const mostImportant = [...insights]
    .sort((a, b) => rank[b.metric.strength] - rank[a.metric.strength] || b.metric.sampleSize - a.metric.sampleSize)
    .slice(0, 3);
  const alternativeResponses: string[] = [];
  for (const item of usage.slice(0, 4)) {
    if ((item.pickRate.value ?? 0) >= 0.35) {
      alternativeResponses.push(
        `Deny ${item.displayName} in an early ban or secure it in the first rotation — picked in ${item.picks}/${item.eligibleGames} eligible games.`,
      );
    } else if (item.bans >= 3 && (item.pickRate.value ?? 0) < 0.25) {
      alternativeResponses.push(
        `Leave ${item.displayName} open and spend the ban elsewhere — banned ${item.bans} times but picked in only ${item.picks}/${item.eligibleGames} games.`,
      );
    }
    if (item.firstRotationPicks >= Math.max(1, Math.ceil(item.picks / 2))) {
      alternativeResponses.push(`${item.displayName} is regularly taken inside the first rotation (${item.firstRotationPicks} first-rotation picks).`);
    }
  }
  if (alternativeResponses.length === 0 && usage[0]) {
    alternativeResponses.push(`Monitor ${usage[0].displayName}, the highest-activity champion in this filter, with ${usage[0].eligibleGames} eligible games of sample.`);
  }
  const insufficientEvidence: string[] = [];
  if (summary.gamesAnalyzed === 0) insufficientEvidence.push("No games match the active filters; widen the tournament, patch or date range.");
  if (summary.coverage.players < summary.gamesAnalyzed) {
    insufficientEvidence.push(`Player attribution is missing in ${summary.gamesAnalyzed - summary.coverage.players} of ${summary.gamesAnalyzed} filtered games.`);
  }
  if (summary.coverage.objectives < summary.gamesAnalyzed) {
    insufficientEvidence.push(`Objective event coverage is missing in ${summary.gamesAnalyzed - summary.coverage.objectives} of ${summary.gamesAnalyzed} filtered games.`);
  }
  if (summary.coverage.draft < summary.gamesAnalyzed) {
    insufficientEvidence.push(`Draft pick/ban data is missing in ${summary.gamesAnalyzed - summary.coverage.draft} of ${summary.gamesAnalyzed} filtered games.`);
  }
  if (usage[0] && usage[0].eligibleGames < 5) {
    insufficientEvidence.push(`Largest usage sample is ${usage[0].eligibleGames} eligible games (below 5); treat priorities as provisional.`);
  }
  if (ctx.repeatedCompositions().length === 0) {
    insufficientEvidence.push("No repeated five-champion composition appears in at least two filtered games.");
  }
  if (summary.seriesAnalyzed < 3) insufficientEvidence.push(`Only ${summary.seriesAnalyzed} series match; matchup-specific conclusions need more head-to-head history.`);
  if (insufficientEvidence.length === 0) insufficientEvidence.push("No material limitation detected in the current filtered sample; review per-insight limitations before acting.");
  return {
    provider: ctx.dataset.provider,
    label: ctx.dataset.label,
    warnings: ctx.dataset.warnings,
    team,
    isOurTeam: teamId === OUR_TEAM_ID,
    summary,
    usage,
    insights,
    briefing: { mostImportant, alternativeResponses, insufficientEvidence },
    players: ctx.playerPools(),
    sideSplit: summary.sideDistribution,
    evidenceCount: ctx.ledger.size(),
  };
}

export async function getOpponentTrends(teamId: string, filters: ScoutingFilters): Promise<{
  provider: "fixture" | "grid";
  label: string;
  warnings: string[];
  teamId: string;
  insights: Insight[];
  crossGame: CrossGameShift[];
  repeatedCompositions: RepeatedComposition[];
  macro: ReturnType<ScoutingContext["macro"]>;
}> {
  if (!datasetTeams().some((t) => t.id === teamId)) throw ERRORS.unknownTeam(teamId);
  const ctx = new ScoutingContext(teamId, filters);
  const insights = buildInsights(ctx);
  for (const insight of insights) {
    const rec = ctx.ledger.get(insight.evidenceId);
    if (rec) rec.insightId = insight.id;
  }
  registerLedgerRecords(ctx.ledger);
  return {
    provider: ctx.dataset.provider,
    label: ctx.dataset.label,
    warnings: ctx.dataset.warnings,
    teamId,
    insights,
    crossGame: ctx.crossGameShift(),
    repeatedCompositions: ctx.repeatedCompositions(),
    macro: ctx.macro(),
  };
}

export async function getOpponentFingerprint(teamId: string, filters: ScoutingFilters): Promise<{
  provider: "fixture" | "grid";
  label: string;
  warnings: string[];
  teamId: string;
  sample: { games: number; drafts: number };
  signatureChampions: { championId: string; displayName: string; picks: number; bans: number; eligibleGames: number; pickRate: number | null; banRate: number | null }[];
  firstRotationPriority: { championId: string; displayName: string; firstRotationPicks: number; eligibleGames: number } | null;
  banPriority: { championId: string; displayName: string; bans: number; eligibleGames: number } | null;
  sideTendency: { blueGames: number; redGames: number; blueShare: number | null };
  crossGame: CrossGameShift[];
  repeatedCompositions: RepeatedComposition[];
  limitations: string[];
  evidenceCount: number;
}> {
  if (!datasetTeams().some((t) => t.id === teamId)) throw ERRORS.unknownTeam(teamId);
  const ctx = new ScoutingContext(teamId, filters);
  const usage = ctx.usageList(1);
  const summary = ctx.summary;
  const top = usage.slice(0, 6);
  const firstRot = [...usage].sort((a, b) => b.firstRotationPicks - a.firstRotationPicks || b.picks - a.picks)[0];
  const banPri = [...usage].sort((a, b) => b.bans - a.bans || b.picks - a.picks)[0];
  const blue = summary.sideDistribution.BLUE;
  const red = summary.sideDistribution.RED;
  const limitations: string[] = [];
  if (summary.coverage.draft < 5) limitations.push(`Only ${summary.coverage.draft} draft-covered games match the current filters; treat the fingerprint as provisional.`);
  if (summary.gamesAnalyzed === 0) limitations.push("No games match the current filters.");
  limitations.push("Fingerprint dimensions are descriptive counts, not causal predictions.");
  return {
    provider: ctx.dataset.provider,
    label: ctx.dataset.label,
    warnings: ctx.dataset.warnings,
    teamId,
    sample: { games: summary.gamesAnalyzed, drafts: summary.coverage.draft },
    signatureChampions: top.map((u) => ({
      championId: u.championId,
      displayName: u.displayName,
      picks: u.picks,
      bans: u.bans,
      eligibleGames: u.eligibleGames,
      pickRate: u.pickRate.value,
      banRate: u.banRate.value,
    })),
    firstRotationPriority: firstRot && firstRot.firstRotationPicks > 0
      ? { championId: firstRot.championId, displayName: firstRot.displayName, firstRotationPicks: firstRot.firstRotationPicks, eligibleGames: firstRot.eligibleGames }
      : null,
    banPriority: banPri && banPri.bans > 0
      ? { championId: banPri.championId, displayName: banPri.displayName, bans: banPri.bans, eligibleGames: banPri.eligibleGames }
      : null,
    sideTendency: {
      blueGames: blue,
      redGames: red,
      blueShare: blue + red > 0 ? blue / (blue + red) : null,
    },
    crossGame: ctx.crossGameShift(),
    repeatedCompositions: ctx.repeatedCompositions(),
    limitations,
    evidenceCount: ctx.ledger.size(),
  };
}

export async function getPatchComparison(
  teamId: string,
  basePatch: string,
  targetPatch: string,
  filters: ScoutingFilters,
): Promise<{
  teamId: string;
  basePatch: string;
  targetPatch: string;
  baseGames: number;
  targetGames: number;
  changes: { championId: string; displayName: string; base: { picks: number; bans: number; eligibleGames: number; pickRate: number | null; banRate: number | null }; target: { picks: number; bans: number; eligibleGames: number; pickRate: number | null; banRate: number | null }; pickRateDelta: number | null; banRateDelta: number | null }[];
}> {
  if (!datasetTeams().some((t) => t.id === teamId)) throw ERRORS.unknownTeam(teamId);
  const baseCtx = new ScoutingContext(teamId, { ...filters, patch: basePatch });
  const targetCtx = new ScoutingContext(teamId, { ...filters, patch: targetPatch });
  const baseMap = new Map(baseCtx.usageList(1).map((u) => [u.championId, u]));
  const targetMap = new Map(targetCtx.usageList(1).map((u) => [u.championId, u]));
  const ids = [...new Set([...baseMap.keys(), ...targetMap.keys()])];
  const changes = ids.map((id) => {
    const b = baseMap.get(id);
    const t = targetMap.get(id);
    const base = {
      picks: b?.picks ?? 0,
      bans: b?.bans ?? 0,
      eligibleGames: b?.eligibleGames ?? 0,
      pickRate: b?.pickRate.value ?? null,
      banRate: b?.banRate.value ?? null,
    };
    const target = {
      picks: t?.picks ?? 0,
      bans: t?.bans ?? 0,
      eligibleGames: t?.eligibleGames ?? 0,
      pickRate: t?.pickRate.value ?? null,
      banRate: t?.banRate.value ?? null,
    };
    return {
      championId: id,
      displayName: t?.displayName ?? b?.displayName ?? id,
      base,
      target,
      pickRateDelta: base.pickRate !== null && target.pickRate !== null ? target.pickRate - base.pickRate : null,
      banRateDelta: base.banRate !== null && target.banRate !== null ? target.banRate - base.banRate : null,
    };
  }).sort((a, b) => Math.abs(b.pickRateDelta ?? 0) + Math.abs(b.banRateDelta ?? 0) - (Math.abs(a.pickRateDelta ?? 0) + Math.abs(a.banRateDelta ?? 0)));
  return {
    teamId,
    basePatch,
    targetPatch,
    baseGames: baseCtx.draftGames.length,
    targetGames: targetCtx.draftGames.length,
    changes: changes.slice(0, 12),
  };
}

export { type ScoutingFilters };
