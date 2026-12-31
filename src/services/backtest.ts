/**
 * Historical recommendation backtest — evaluates the chronological priority
 * heuristic against observed games without future leakage.
 *
 * For every draft-covered team-game, the top-K historically most-picked and
 * most-banned champions computed from strictly earlier games are compared with
 * the team's actual picks and bans in that game. This is an honest backtest of
 * the priority ranking, not a claim about the live draft-sequence engine.
 */
import { ScoutingContext, analyticsDataset, datasetTeams } from "@/domain/analytics/scouting-context";
import { wilsonInterval } from "@/domain/analytics/stats";
import type { ConfidenceInterval } from "@/domain/types";

export interface BacktestSlice {
  evaluated: number;
  hits: number;
  hitRate: number | null;
  confidence: ConfidenceInterval | null;
}

export interface BacktestResult {
  provider: "fixture" | "grid";
  datasetLabel: string;
  topK: number;
  minPriorDraftGames: number;
  teamFilter: string | null;
  samples: { teamGames: number; skippedInsufficientHistory: number };
  pickRecommendation: BacktestSlice;
  banRecommendation: BacktestSlice;
  byTeam: { teamId: string; teamName: string; pick: BacktestSlice; ban: BacktestSlice }[];
  method: string;
  limitations: string[];
}

function priorDay(dateISO: string): string {
  const day = new Date(`${dateISO.slice(0, 10)}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

function slice(hits: number, evaluated: number): BacktestSlice {
  return {
    evaluated,
    hits,
    hitRate: evaluated > 0 ? hits / evaluated : null,
    confidence: wilsonInterval(hits, evaluated),
  };
}

export function runRecommendationBacktest(input: { teamId?: string; topK?: number; minPriorDraftGames?: number } = {}): BacktestResult {
  const dataset = analyticsDataset();
  const teams = datasetTeams(dataset);
  const topK = Math.max(1, Math.min(input.topK ?? 3, 5));
  const minPrior = Math.max(1, input.minPriorDraftGames ?? 4);
  const teamIds = input.teamId ? teams.filter((t) => t.id === input.teamId).map((t) => t.id) : teams.map((t) => t.id);
  if (input.teamId && teamIds.length === 0) teamIds.push(input.teamId);

  const byTeam = teamIds.map((teamId) => {
    const team = teams.find((t) => t.id === teamId);
    const games = dataset.games
      .filter((g) => g.coverage.draft && (g.blueTeamId === teamId || g.redTeamId === teamId))
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    let pickHits = 0;
    let pickEvaluated = 0;
    let banHits = 0;
    let banEvaluated = 0;
    let skipped = 0;

    for (const game of games) {
      const priorToDate = priorDay(game.startedAt);
      const prior = new ScoutingContext(teamId, { toDate: priorToDate });
      if (prior.draftGames.length < minPrior) {
        skipped += 1;
        continue;
      }
      const usage = prior.usageList(1);
      const topPicks = [...usage]
        .filter((u) => u.picks > 0)
        .sort((a, b) => b.picks - a.picks || b.firstRotationPicks - a.firstRotationPicks || b.pickRate.value! - a.pickRate.value!)
        .slice(0, topK)
        .map((u) => u.championId);
      const topBans = [...usage]
        .filter((u) => u.bans > 0)
        .sort((a, b) => b.bans - a.bans || b.banRate.value! - a.banRate.value!)
        .slice(0, topK)
        .map((u) => u.championId);
      const actualPicks = game.draft.picks.filter((p) => p.teamId === teamId).map((p) => p.championId);
      const actualBans = game.draft.bans.filter((p) => p.teamId === teamId).map((p) => p.championId);
      if (actualPicks.length > 0 && topPicks.length > 0) {
        pickEvaluated += 1;
        if (actualPicks.some((id) => topPicks.includes(id))) pickHits += 1;
      }
      if (actualBans.length > 0 && topBans.length > 0) {
        banEvaluated += 1;
        if (actualBans.some((id) => topBans.includes(id))) banHits += 1;
      }
    }
    return {
      teamId,
      teamName: team?.shortName ?? teamId,
      pick: slice(pickHits, pickEvaluated),
      ban: slice(banHits, banEvaluated),
      skipped,
      teamGames: games.length,
    };
  });

  const total = (key: "pick" | "ban") => {
    const hits = byTeam.reduce((s, t) => s + t[key].hits, 0);
    const evaluated = byTeam.reduce((s, t) => s + t[key].evaluated, 0);
    return slice(hits, evaluated);
  };
  const skippedInsufficientHistory = byTeam.reduce((s, t) => s + t.skipped, 0);

  return {
    provider: dataset.provider,
    datasetLabel: dataset.label,
    topK,
    minPriorDraftGames: minPrior,
    teamFilter: input.teamId ?? null,
    samples: {
      teamGames: byTeam.reduce((s, t) => s + t.teamGames, 0),
      skippedInsufficientHistory,
    },
    pickRecommendation: total("pick"),
    banRecommendation: total("ban"),
    byTeam: byTeam.map(({ teamId, teamName, pick, ban }) => ({ teamId, teamName, pick, ban })),
    method: `Chronological hold-out: for each team-game, rank champions by pick frequency and by ban frequency using only games dated strictly before the target game (minimum ${minPrior} prior draft-covered games), then score a hit when any of the team's actual ${topK === 1 ? "pick" : `top-${topK} picks`} (or bans) appears in the recommended set.`,
    limitations: [
      "Evaluate a frequency-priority heuristic, not the live draft-sequence recommendation model.",
      "The fixture dataset is illustrative and small; Wilson 95% intervals are wide when the sample is limited.",
      "Games with fewer than the minimum prior draft-covered games are skipped rather than imputed.",
    ],
  };
}
