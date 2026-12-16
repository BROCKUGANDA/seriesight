/**
 * Series decision engine helpers — pure, immutable snapshot operations used by
 * the persisted scenario service and counterfactual simulator. No mutable
 * in-memory tree; branches are persisted as immutable rows.
 */
import { CHAMPIONS, getChampion } from "@/fixtures/champions";
import { ERRORS } from "@/domain/errors";
import { fearlessRestrictionsFor } from "@/domain/draft/engine";
import type { DraftGameState, DraftRuleset, DraftSession, Role, Side } from "@/domain/types";

export interface PickDetail {
  championId: string;
  playerId: string | null;
  role: Role | null;
}

export interface SnapshotGame {
  gameNumber: number;
  blueTeamId: string;
  redTeamId: string;
  bluePicks: string[];
  redPicks: string[];
  blueBans: string[];
  redBans: string[];
  bluePickDetails: PickDetail[];
  redPickDetails: PickDetail[];
  state: DraftGameState | null;
}

export interface SeriesSnapshot {
  sessionId: string;
  ourTeamId: string;
  opponentTeamId: string;
  pool: string[];
  games: SnapshotGame[];
}

export interface NextGameRestrictions {
  blue: string[];
  red: string[];
  remainingPool: { blue: string[]; red: string[] };
}

const DEFAULT_POOL = CHAMPIONS.map((champion) => champion.id);

function sessionPool(session: DraftSession): string[] {
  return Array.isArray(session.pool) && session.pool.length > 0 ? [...session.pool] : [...DEFAULT_POOL];
}

function toSnapshotGame(game: DraftGameState): SnapshotGame {
  const bluePickList = game.blue?.picks ?? [];
  const redPickList = game.red?.picks ?? [];
  return {
    gameNumber: game.gameNumber,
    blueTeamId: game.blueTeamId,
    redTeamId: game.redTeamId,
    bluePicks: bluePickList.map((pick) => pick.championId),
    redPicks: redPickList.map((pick) => pick.championId),
    blueBans: (game.blue?.bans ?? []).filter((ban): ban is string => Boolean(ban)),
    redBans: (game.red?.bans ?? []).filter((ban): ban is string => Boolean(ban)),
    bluePickDetails: bluePickList.map((pick) => ({
      championId: pick.championId,
      playerId: pick.playerId ?? null,
      role: pick.role ?? null,
    })),
    redPickDetails: redPickList.map((pick) => ({
      championId: pick.championId,
      playerId: pick.playerId ?? null,
      role: pick.role ?? null,
    })),
    state: structuredClone(game),
  };
}

/**
 * Build an immutable snapshot of finalized games up to and including
 * opts.upToGameNumber (default: every finalized game). Requires at least one
 * finalized game.
 */
export function snapshotFromSession(
  session: DraftSession,
  opts?: { upToGameNumber?: number },
): SeriesSnapshot {
  const finalized = (session.games ?? [])
    .filter(
      (game) =>
        game.status === "finalized" &&
        (opts?.upToGameNumber === undefined || game.gameNumber <= opts.upToGameNumber),
    )
    .sort((a, b) => a.gameNumber - b.gameNumber);
  if (finalized.length === 0) {
    throw ERRORS.scenarioInvalidTransition("Finalize at least one game before creating a scenario.");
  }
  return {
    sessionId: session.id,
    ourTeamId: session.ourTeamId,
    opponentTeamId: session.opponentTeamId,
    pool: sessionPool(session),
    games: finalized.map(toSnapshotGame),
  };
}

export interface ReplacePickInput {
  gameNumber: number;
  removeChampionId: string;
  addChampionId: string;
  role?: Role;
}

/**
 * Return a cloned snapshot with one picked champion replaced by an available
 * champion in the same pick slot. The original snapshot is never mutated.
 */
export function replacePickInSnapshot(snapshot: SeriesSnapshot, input: ReplacePickInput): SeriesSnapshot {
  const next = structuredClone(snapshot);
  const game = next.games.find((entry) => entry.gameNumber === input.gameNumber);
  if (!game) {
    throw ERRORS.scenarioInvalidTransition(`Game ${input.gameNumber} is not present in this scenario snapshot.`);
  }
  const side: Side | null = game.bluePicks.includes(input.removeChampionId)
    ? "BLUE"
    : game.redPicks.includes(input.removeChampionId)
      ? "RED"
      : null;
  if (!side) {
    throw ERRORS.scenarioInvalidTransition(
      `${input.removeChampionId} was not picked in game ${input.gameNumber}.`,
      { gameNumber: input.gameNumber, removeChampionId: input.removeChampionId },
    );
  }
  if (!snapshot.pool.includes(input.addChampionId)) {
    throw ERRORS.scenarioInvalidTransition(`${input.addChampionId} is not in the session champion pool.`, {
      addChampionId: input.addChampionId,
    });
  }
  if (!getChampion(input.addChampionId)) {
    throw ERRORS.scenarioInvalidTransition(`Unknown champion "${input.addChampionId}".`);
  }
  const unavailable = new Set([
    ...game.bluePicks,
    ...game.redPicks,
    ...game.blueBans,
    ...game.redBans,
  ]);
  if (unavailable.has(input.addChampionId)) {
    throw ERRORS.scenarioInvalidTransition(
      `${input.addChampionId} is already picked or banned in game ${input.gameNumber}.`,
      { gameNumber: input.gameNumber, addChampionId: input.addChampionId },
    );
  }

  const picks = side === "BLUE" ? game.bluePicks : game.redPicks;
  const details = side === "BLUE" ? game.bluePickDetails : game.redPickDetails;
  const index = picks.indexOf(input.removeChampionId);
  picks[index] = input.addChampionId;
  const existing = details[index] ?? { championId: input.removeChampionId, playerId: null, role: null };
  const nextRole = existing.role ?? input.role ?? null;
  details[index] = { championId: input.addChampionId, playerId: existing.playerId, role: nextRole };

  if (game.state) {
    const board = side === "BLUE" ? game.state.blue : game.state.red;
    const statePick = board?.picks?.[index];
    if (statePick) {
      board.picks[index] = {
        ...statePick,
        championId: input.addChampionId,
        role: nextRole ?? statePick.role ?? null,
      };
    }
  }
  return next;
}

/**
 * Fearless restrictions applied to the next game after this snapshot's
 * finalized games. Blue/red lists are champion ids restricted for that side's
 * team; remainingPool removes only Fearless restrictions (bans and picks reset
 * each game).
 */
export function restrictionsForNextGame(
  snapshot: SeriesSnapshot,
  ruleset: DraftRuleset,
): NextGameRestrictions {
  const games = [...snapshot.games].sort((a, b) => a.gameNumber - b.gameNumber);
  const last = games[games.length - 1];
  if (!last) throw ERRORS.scenarioInvalidTransition("Scenario snapshot has no finalized games.");
  const priorPicksByTeam: Record<string, string[]> = {};
  const addPicks = (teamId: string, picks: string[]) => {
    priorPicksByTeam[teamId] = [...(priorPicksByTeam[teamId] ?? []), ...picks];
  };
  for (const game of games) {
    addPicks(game.blueTeamId, game.bluePicks);
    addPicks(game.redTeamId, game.redPicks);
  }
  const blueRestrictions = fearlessRestrictionsFor("BLUE", last.blueTeamId, { priorPicksByTeam, ruleset });
  const redRestrictions = fearlessRestrictionsFor("RED", last.redTeamId, { priorPicksByTeam, ruleset });
  const blue = [...blueRestrictions.keys()].sort();
  const red = [...redRestrictions.keys()].sort();
  const blueSet = new Set(blue);
  const redSet = new Set(red);
  return {
    blue,
    red,
    remainingPool: {
      blue: snapshot.pool.filter((championId) => !blueSet.has(championId)).sort(),
      red: snapshot.pool.filter((championId) => !redSet.has(championId)).sort(),
    },
  };
}
