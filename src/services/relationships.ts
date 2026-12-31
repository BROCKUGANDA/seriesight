/**
 * Champion relationships for the live draft board (PRD D5):
 * observed synergy, matchup, flex and role-alternative evidence from the
 * selected dataset. Every row carries its sample size; absent samples stay empty.
 */
import type { Champion, Role } from "@/domain/types";
import { ALL_ROLES } from "@/domain/types";
import { getChampion } from "@/fixtures/champions";
import { analyticsDataset } from "@/domain/analytics/scouting-context";
import { availabilityForSession, getSession } from "@/services/draft";

export interface RelationshipPair {
  championIds: [string, string];
  displayNames: [string, string];
  games: number;
  wins: number;
  winRate: number | null;
}

export interface DraftRelationships {
  sessionId: string;
  ourPicks: string[];
  opponentPicks: string[];
  synergies: RelationshipPair[];
  matchups: RelationshipPair[];
  flexOptions: { championId: string; displayName: string; primaryRole: Role; flexRoles: Role[] }[];
  roleAlternatives: { role: Role; available: number; topChampions: string[] }[];
  sample: { gamesAnalyzed: number; draftCoveredGames: number };
  limitations: string[];
}

function recordPair(games: { winnerTeamId: string | null; sides: { teamId: string; championIds: string[] }[] }[], a: string, b: string): { games: number; wins: number } {
  let total = 0;
  let wins = 0;
  for (const g of games) {
    const holder = g.sides.find((s) => s.championIds.includes(a) && s.championIds.includes(b));
    if (!holder) continue;
    total += 1;
    if (g.winnerTeamId === holder.teamId) wins += 1;
  }
  return { games: total, wins };
}

function matchupRecord(games: { winnerTeamId: string | null; sides: { teamId: string; championIds: string[] }[] }[], ours: string, opp: string): { games: number; wins: number } {
  let total = 0;
  let wins = 0;
  for (const g of games) {
    const ourSide = g.sides.find((s) => s.championIds.includes(ours));
    const oppSide = g.sides.find((s) => s.championIds.includes(opp) && s.teamId !== ourSide?.teamId);
    if (!ourSide || !oppSide) continue;
    total += 1;
    if (g.winnerTeamId === ourSide.teamId) wins += 1;
  }
  return { games: total, wins };
}

export async function getDraftRelationships(sessionId: string): Promise<DraftRelationships> {
  const session = await getSession(sessionId);
  const game = session.games.find((g) => g.gameNumber === session.currentGame);
  if (!game) throw new Error(`Game ${session.currentGame} not found in session ${sessionId}`);
  const ourSide = game.blueTeamId === session.ourTeamId ? game.blue : game.red;
  const oppSide = ourSide === game.blue ? game.red : game.blue;
  const ourPicks = ourSide.picks.map((p) => p.championId);
  const opponentPicks = oppSide.picks.map((p) => p.championId);

  const dataset = analyticsDataset();
  const draftCovered = dataset.games.filter((g) => g.coverage.draft);
  const observed = draftCovered.map((g) => ({
    winnerTeamId: g.winnerTeamId,
    sides: [
      { teamId: g.blueTeamId, championIds: g.draft.picks.filter((p) => p.teamId === g.blueTeamId).map((p) => p.championId) },
      { teamId: g.redTeamId, championIds: g.draft.picks.filter((p) => p.teamId === g.redTeamId).map((p) => p.championId) },
    ],
  }));

  const synergies: RelationshipPair[] = [];
  for (let i = 0; i < ourPicks.length; i += 1) {
    for (let j = i + 1; j < ourPicks.length; j += 1) {
      const rec = recordPair(observed, ourPicks[i], ourPicks[j]);
      if (rec.games === 0) continue;
      synergies.push({
        championIds: [ourPicks[i], ourPicks[j]],
        displayNames: [getChampion(ourPicks[i])?.displayName ?? ourPicks[i], getChampion(ourPicks[j])?.displayName ?? ourPicks[j]],
        games: rec.games,
        wins: rec.wins,
        winRate: rec.games > 0 ? rec.wins / rec.games : null,
      });
    }
  }
  synergies.sort((a, b) => b.games - a.games);

  const matchups: RelationshipPair[] = [];
  for (const ours of ourPicks) {
    for (const opp of opponentPicks) {
      const rec = matchupRecord(observed, ours, opp);
      if (rec.games === 0) continue;
      matchups.push({
        championIds: [ours, opp],
        displayNames: [getChampion(ours)?.displayName ?? ours, getChampion(opp)?.displayName ?? opp],
        games: rec.games,
        wins: rec.wins,
        winRate: rec.games > 0 ? rec.wins / rec.games : null,
      });
    }
  }
  matchups.sort((a, b) => b.games - a.games);

  const availability = availabilityForSession(session);
  const availableIds = session.pool.filter((id) => availability[id]?.available);
  const flexOptions = availableIds
    .map((id) => getChampion(id))
    .filter((c): c is Champion => Boolean(c && c.flexRoles.length > 0))
    .slice(0, 12)
    .map((c) => ({ championId: c.id, displayName: c.displayName, primaryRole: c.primaryRole, flexRoles: c.flexRoles }));

  const roleAlternatives = ALL_ROLES.map((role) => {
    const candidates = availableIds
      .map((id) => getChampion(id))
      .filter((c): c is Champion => Boolean(c && (c.primaryRole === role || c.flexRoles.includes(role))));
    return {
      role,
      available: candidates.length,
      topChampions: candidates.slice(0, 5).map((c) => c.displayName),
    };
  });

  return {
    sessionId,
    ourPicks,
    opponentPicks,
    synergies: synergies.slice(0, 10),
    matchups: matchups.slice(0, 10),
    flexOptions,
    roleAlternatives,
    sample: { gamesAnalyzed: dataset.games.length, draftCoveredGames: draftCovered.length },
    limitations: [
      "Relationship rows show observed historical co-occurrence only; small samples do not imply causation or future performance.",
      "Flex options and role alternatives are computed from the current available pool and curated champion roles.",
    ],
  };
}
