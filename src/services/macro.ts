/**
 * Macro Atlas service (PRD D4). Modules degrade independently — a missing
 * dimension never blocks the whole page; partial coverage is explicit.
 */
import type { Game, MetricStat } from "@/domain/types";
import { ScoutingContext, analyticsDataset, datasetTeams, type DraftGame, type ScoutingFilters } from "@/domain/analytics/scouting-context";
import { DEFAULT_INTERVALS } from "@/domain/analytics/macro";
import { firstDragonRate } from "@/domain/analytics/macro";
import { rateStat } from "@/domain/analytics/stats";
import { ERRORS } from "@/domain/errors";
import { STANDARD_PATTERNS, topSequences, type SequenceMatch } from "@/domain/macro/sequences";

export interface MacroModule {
  id: string;
  title: string;
  description: string;
  status: "available" | "unavailable";
  unavailableReason?: string;
  stat: MetricStat | null;
  supportingStat?: MetricStat | null;
  supportingLabel?: string;
  gameIds: string[];
  patchDistribution: Record<string, number>;
}

export interface MacroAggregateTeam {
  teamId: string;
  kills: number | null;
  structuresDestroyed: number | null;
  netWorth: number | null;
  firstKill: boolean | null;
  dragons: number;
  heralds: number;
  barons: number;
  turrets: number;
  firstDragon: boolean;
  firstHerald: boolean;
  firstBaron: boolean;
  firstTurret: boolean;
}

export interface MacroAggregateGame {
  gameId: string;
  gameNumber: number;
  seriesId: string;
  patch: string;
  durationSec: number | null;
  blueTeamId: string;
  redTeamId: string;
  winnerTeamId: string | null;
  teams: MacroAggregateTeam[];
}

export interface MacroAnalysis {
  provider: "fixture" | "grid";
  label: string;
  warnings: string[];
  teamId: string;
  gamesAnalyzed: number;
  objectiveCoverage: number;
  excludedGames: string[];
  modules: MacroModule[];
  intervals: { label: string; dragons: number; heralds: number; barons: number; turrets: number; kills: number; gamesContributing: number }[];
  sequences: SequenceMatch[];
  /** "timed" uses event timestamps; "aggregate" uses GRID provider objective totals without fabricated times. */
  timelineMode: "timed" | "aggregate" | "none";
  aggregateTimeline: MacroAggregateGame[];
  timeline: {
    gameId: string;
    gameNumber: number;
    seriesId: string;
    patch: string;
    durationSec: number;
    blueTeamId: string;
    redTeamId: string;
    events: { id: string; type: string; timestampSec: number; teamId: string | null; value?: number }[];
  }[];
  scope: { tournamentId: string | null; patch: string | null; side: string; fromDate: string | null; toDate: string | null; gameNumber: number | null };
  evidenceCount: number;
}

function toTimeline(games: DraftGame[]): MacroAnalysis["timeline"] {
  return games.map((g) => ({
    gameId: g.id,
    gameNumber: g.gameNumber,
    seriesId: g.seriesId,
    patch: g.patch,
    durationSec: g.durationSec ?? 0,
    blueTeamId: g.blueTeamId,
    redTeamId: g.redTeamId,
    events: g.events.map((e) => ({ id: e.id, type: e.type, timestampSec: e.timestampSec, teamId: e.teamId, value: e.value })),
  }));
}

export async function getMacroAnalysis(teamId: string, filters: ScoutingFilters): Promise<MacroAnalysis> {
  if (!datasetTeams().some((t) => t.id === teamId)) throw ERRORS.unknownTeam(teamId);
  const ctx = new ScoutingContext(teamId, filters);
  const m = ctx.macro();
  const games = ctx.draftGames;
  const patchDist = ctx.summary.patchDistribution;
  const excluded = ctx.draftGames.filter((g) => !g.coverage.objectives).map((g) => g.id);
  const timeline = toTimeline(games);
  const aggregateTimeline: MacroAggregateGame[] = games
    .filter((g) => g.macro && g.macro.teams.length > 0)
    .map((g) => ({
      gameId: g.id,
      gameNumber: g.gameNumber,
      seriesId: g.seriesId,
      patch: g.patch,
      durationSec: g.durationSec,
      blueTeamId: g.blueTeamId,
      redTeamId: g.redTeamId,
      winnerTeamId: g.winnerTeamId,
      teams: (g.macro?.teams ?? []).map((team) => {
        const counts = team.objectiveCounts;
        const dragons = counts.slayDragon ?? Object.entries(counts)
          .filter(([key]) => /Drake$/i.test(key) && key !== "slayDragon")
          .reduce((sum, [, value]) => sum + value, 0);
        return {
          teamId: team.teamId,
          kills: team.kills,
          structuresDestroyed: team.structuresDestroyed,
          netWorth: team.netWorth,
          firstKill: team.firstKill,
          dragons,
          heralds: counts.slayRiftHerald ?? 0,
          barons: counts.slayBaron ?? 0,
          turrets: counts.destroyTower ?? team.structuresDestroyed ?? 0,
          firstDragon: team.firstObjectives.includes("slayDragon"),
          firstHerald: team.firstObjectives.includes("slayRiftHerald"),
          firstBaron: team.firstObjectives.includes("slayBaron"),
          firstTurret: team.firstObjectives.includes("destroyTower"),
        };
      }),
    }));
  const hasTimedEvents = timeline.some((game) => game.events.length > 0);
  const timelineMode: MacroAnalysis["timelineMode"] = hasTimedEvents ? "timed" : aggregateTimeline.length > 0 ? "aggregate" : "none";
  const teamEvents = timeline.flatMap((game) =>
    game.events
      .filter((event) => event.teamId === teamId)
      .map((event) => ({ gameId: game.gameId, type: event.type, at: event.timestampSec * 1000 })),
  );
  const sequences = topSequences(teamEvents, STANDARD_PATTERNS, 2);
  const objectiveGames = games.filter((g) => g.coverage.objectives);
  const sequenceGameIds = new Set(sequences.flatMap((sequence) => sequence.gameIds));
  const sequenceStat = rateStat({
    definition: "repeated_objective_sequence_rate (objective-covered games matching at least one documented sequence, min 2 occurrences)",
    numerator: sequenceGameIds.size,
    denominator: objectiveGames.length,
  });
  const blueGames = games.filter((g) => g.blueTeamId === teamId);
  const redGames = games.filter((g) => g.redTeamId === teamId);
  const blueFirst = firstDragonRate(blueGames, teamId);
  const redFirst = firstDragonRate(redGames, teamId);
  const sideDenominator = blueFirst.stat.denominator + redFirst.stat.denominator;
  const blueStronger = (blueFirst.stat.value ?? -1) >= (redFirst.stat.value ?? -1);
  const strongerSide = blueStronger ? "BLUE" : "RED";
  const strongerStat = blueStronger ? blueFirst.stat : redFirst.stat;
  const weakerStat = blueStronger ? redFirst.stat : blueFirst.stat;
  const chronological = [...ctx.draftGames]
    .filter((g) => g.coverage.draft && g.winnerTeamId !== null)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const half = Math.ceil(chronological.length / 2);
  const earlierGames = chronological.slice(0, chronological.length - half);
  const recentGames = chronological.slice(chronological.length - half);
  const winRateFor = (list: { winnerTeamId: string | null }[], label: string) =>
    rateStat({ definition: `team_win_rate_${label} (games analyzed)`, numerator: list.filter((g) => g.winnerTeamId === teamId).length, denominator: list.length });
  const recentWinRate = winRateFor(recentGames, "recent_half");
  const earlierWinRate = winRateFor(earlierGames, "earlier_half");

  const modules: MacroModule[] = [
    {
      id: "first-dragon",
      title: "First dragon acquisition",
      description: "Share of eligible games where the team secured the first recorded dragon.",
      status: m.firstDragon.stat.denominator > 0 ? "available" : "unavailable",
      unavailableReason: m.firstDragon.stat.denominator === 0 ? "No games in this filter carry objective event coverage." : undefined,
      stat: m.firstDragon.stat.denominator > 0 ? m.firstDragon.stat : null,
      gameIds: m.firstDragon.gameIds,
      patchDistribution: patchDist,
    },
    {
      id: "herald-control",
      title: "Herald control",
      description: "Share of games with a herald event where the team secured it.",
      status: m.herald.stat.denominator > 0 ? "available" : "unavailable",
      unavailableReason: m.herald.stat.denominator === 0 ? "No herald events in the filtered games." : undefined,
      stat: m.herald.stat.denominator > 0 ? m.herald.stat : null,
      gameIds: m.herald.gameIds,
      patchDistribution: patchDist,
    },
    {
      id: "baron-control",
      title: "Baron control",
      description: "Share of games with a baron event where the team secured at least one Baron.",
      status: m.baron.stat.denominator > 0 ? "available" : "unavailable",
      unavailableReason: m.baron.stat.denominator === 0 ? "No baron events in the filtered games." : undefined,
      stat: m.baron.stat.denominator > 0 ? m.baron.stat : null,
      gameIds: m.baron.gameIds,
      patchDistribution: patchDist,
    },
    {
      id: "first-turret",
      title: "Turret progression",
      description: "Rate of first turrets secured plus interval turret pressure.",
      status: m.firstTurret.stat.denominator > 0 ? "available" : "unavailable",
      unavailableReason: m.firstTurret.stat.denominator === 0 ? "No turret events in the filtered games." : undefined,
      stat: m.firstTurret.stat.denominator > 0 ? m.firstTurret.stat : null,
      gameIds: m.firstTurret.gameIds,
      patchDistribution: patchDist,
    },
    {
      id: "objective-sequence",
      title: "Objective sequence",
      description: "Share of objective-covered games containing at least one documented repeated event sequence (minimum 2 occurrences).",
      status: hasTimedEvents && sequenceStat.denominator > 0 ? "available" : "unavailable",
      unavailableReason:
        sequenceStat.denominator === 0
          ? "No objective-covered games in this filter."
          : !hasTimedEvents
            ? "Aggregate provider objectives carry no event timestamps, so objective order cannot be measured without fabrication."
            : undefined,
      stat: hasTimedEvents && sequenceStat.denominator > 0 ? sequenceStat : null,
      gameIds: [...sequenceGameIds],
      patchDistribution: patchDist,
    },
    {
      id: "early-kills",
      title: "Early-game kill pattern",
      description: "Kills before 15:00 for the team and its opponents across eligible games.",
      status: m.earlyKills.stat.denominator > 0 ? "available" : "unavailable",
      unavailableReason: m.earlyKills.stat.denominator === 0 ? "No kill events in the filtered games." : undefined,
      stat: m.earlyKills.stat.denominator > 0 ? m.earlyKills.stat : null,
      supportingStat: m.earlyKills.opponentStat,
      gameIds: m.earlyKills.gameIds,
      patchDistribution: patchDist,
    },
    {
      id: "side-macro",
      title: "Side-specific macro patterns",
      description: `First-dragon rate split by side — Blue ${blueFirst.stat.numerator}/${blueFirst.stat.denominator}, Red ${redFirst.stat.numerator}/${redFirst.stat.denominator}. Stronger side: ${strongerSide}.`,
      status: sideDenominator > 0 ? "available" : "unavailable",
      unavailableReason: sideDenominator === 0 ? "No side-specific objective coverage in this filter." : undefined,
      stat: sideDenominator > 0 ? strongerStat : null,
      supportingStat: sideDenominator > 0 ? weakerStat : null,
      supportingLabel: strongerSide === "BLUE" ? "Red side" : "Blue side",
      gameIds: (blueStronger ? blueGames : redGames).map((g) => g.id),
      patchDistribution: patchDist,
    },
    {
      id: "performance-over-time",
      title: "Team performance over time",
      description: "Win rate in the most recent half of the filtered games, compared with the earlier half.",
      status: recentWinRate.denominator > 0 ? "available" : "unavailable",
      unavailableReason: recentWinRate.denominator === 0 ? "No completed games in this filter." : undefined,
      stat: recentWinRate.denominator > 0 ? recentWinRate : null,
      supportingStat: earlierWinRate.denominator > 0 ? earlierWinRate : null,
      supportingLabel: "Earlier half",
      gameIds: chronological.map((g) => g.id),
      patchDistribution: patchDist,
    },
    {
      id: "duration",
      title: "Game duration",
      description: "Average real game length across completed games in the filter.",
      status: m.duration.stat.denominator > 0 ? "available" : "unavailable",
      stat: m.duration.stat.denominator > 0 ? m.duration.stat : null,
      gameIds: m.duration.gameIds,
      patchDistribution: patchDist,
    },
    {
      id: "economy",
      title: "Early-game economic trend",
      description: "Interval gold / damage aggregates.",
      status: "unavailable",
      unavailableReason:
        "The connected provider does not expose interval gold/damage aggregates for this dataset. Seriesight shows an explicit unavailable state rather than an estimate.",
      stat: null,
      gameIds: [],
      patchDistribution: patchDist,
    },
  ];

  return {
    provider: ctx.dataset.provider,
    label: ctx.dataset.label,
    warnings: ctx.dataset.warnings,
    teamId,
    gamesAnalyzed: ctx.draftGames.length,
    objectiveCoverage: m.objectiveCoverage,
    excludedGames: excluded,
    modules,
    intervals: m.intervals,
    sequences,
    timelineMode,
    aggregateTimeline,
    timeline,
    scope: {
      tournamentId: filters.tournamentId ?? null,
      patch: filters.patch ?? null,
      side: filters.side ?? "both",
      fromDate: filters.fromDate ?? null,
      toDate: filters.toDate ?? null,
      gameNumber: filters.gameNumber ?? null,
    },
    evidenceCount: ctx.ledger.size(),
  };
}

export function gameDetail(gameId: string): Game | null {
  const dataset = analyticsDataset();
  const legacy = dataset.games.find((g) => g.id === gameId);
  if (legacy) return legacy;
  if (dataset.provider !== "grid") return null;
  const ctxTeam = datasetTeams(dataset).find((team) => new ScoutingContext(team.id).draftGames.some((g) => g.id === gameId));
  if (!ctxTeam) return null;
  const draftGame = new ScoutingContext(ctxTeam.id).draftGames.find((g) => g.id === gameId);
  return (draftGame as unknown as Game) ?? null;
}

export function seriesDetail(seriesId: string) {
  return analyticsDataset().series.find((s) => s.id === seriesId) ?? null;
}

export function defaultIntervals() {
  return DEFAULT_INTERVALS;
}

export function gamesForTeam(teamId: string) {
  return analyticsDataset().games.filter((g) => g.blueTeamId === teamId || g.redTeamId === teamId);
}
