/**
 * Draft session service — the only component that mutates persisted draft state.
 * Flow per PRD G3: Coach input → state machine → rule validation → action event →
 * series restrictions → composition analysis → recommendation refresh → board.
 */
import { db } from "@/lib/db";
import { currentWorkspace } from "@/lib/auth";
import { selectedDataset } from "@/services/dataset";
import type { Prisma } from "@prisma/client";
import type {
  DraftGameState,
  DraftRuleset,
  DraftRulesetAction,
  DraftSession,
  FearlessMode,
  RestrictionScope,
  Role,
  SeriesFormat,
  Side,
} from "@/domain/types";
import { ERRORS } from "@/domain/errors";
import { CHAMPIONS, getChampion } from "@/fixtures/champions";
import { CURRENT_PATCH, OUR_TEAM_ID, TEAM_INDEX } from "@/fixtures/teams";
import {
  applyAction,
  assignRole,
  availability,
  bansByTeam,
  createGameState,
  draftProgress,
  finalizeGame,
  picksByTeam,
  fearlessRestrictionsFor,
  redo,
  undo,
  type EngineOptions,
} from "@/domain/draft/engine";
import { buildCustomRuleset, gamesForFormat, rulesetById, winsNeeded } from "@/domain/draft/rulesets";
import { ScoutingContext } from "@/domain/analytics/scouting-context";
import { recommend, type DraftAnalyticsOutput } from "@/domain/analytics/recommendations";
import { computeDraftRisks, type RiskFinding } from "@/domain/risk/radar";
import { registerLedgerRecords } from "@/services/evidence";
import {
  replacePickInSnapshot,
  restrictionsForNextGame,
  snapshotFromSession,
} from "@/domain/simulation/decision-tree";

export const WORKSPACE_ID = "ws-demo";
export const DEFAULT_POOL = CHAMPIONS.map((c) => c.id);

interface SessionRecordLike {
  id: string;
  workspaceId: string;
  ourTeamId: string;
  opponentTeamId: string;
  format: string;
  rulesetId: string;
  rulesetJson: string | null;
  mode: string;
  restrictionsScope: string;
  tournamentId: string | null;
  patch: string;
  ourSide: string;
  poolJson: string;
  currentGame: number;
  status: string;
  stateVersion: number;
  gamesJson: string;
  createdAt: Date;
  updatedAt: Date;
}

function toSession(rec: SessionRecordLike): DraftSession {
  const pool = (() => {
    try {
      const parsed = JSON.parse(rec.poolJson) as string[];
      return Array.isArray(parsed) && parsed.length >= 20 ? parsed : DEFAULT_POOL;
    } catch {
      return DEFAULT_POOL;
    }
  })();
 const ruleset = (() => {
   if (rec.rulesetJson) {
     try {
       const parsed = JSON.parse(rec.rulesetJson) as DraftRuleset;
       if (!parsed || !Array.isArray(parsed.actionSequence) || parsed.actionSequence.length === 0) throw new Error("invalid custom ruleset");
       return {
         ...parsed,
         restrictPicks: parsed.restrictPicks !== false,
         restrictBans: parsed.restrictBans === true,
         restrictionsReset: parsed.restrictionsReset ?? (parsed.mode === "none" ? "per_game" : "per_series"),
       };
     } catch {
       throw ERRORS.validation("Custom ruleset is corrupt.");
     }
   }
  const base = rulesetById(rec.rulesetId);
  if (base) return { ...base, mode: rec.mode as FearlessMode, restrictionsScope: rec.restrictionsScope as RestrictionScope };
  if (rec.rulesetId === "custom") throw ERRORS.validation("Custom ruleset is corrupt.");
  return undefined;
  })();
  return {
    id: rec.id,
    workspaceId: rec.workspaceId,
    ourTeamId: rec.ourTeamId,
    opponentTeamId: rec.opponentTeamId,
    format: rec.format as SeriesFormat,
    rulesetId: rec.rulesetId,
    ruleset,
    mode: rec.mode as FearlessMode,
    restrictionsScope: rec.restrictionsScope as RestrictionScope,
    tournamentId: rec.tournamentId,
    patch: rec.patch,
    currentGame: rec.currentGame,
    status: rec.status as DraftSession["status"],
    stateVersion: rec.stateVersion,
    games: JSON.parse(rec.gamesJson) as DraftGameState[],
    pool,
    createdAt: rec.createdAt.toISOString(),
    updatedAt: rec.updatedAt.toISOString(),
  };
}

function engineOptionsFor(session: DraftSession, game: DraftGameState, ruleset: DraftRuleset): EngineOptions {
  // Prior picks come from finalized games earlier in the session.
  const priorPicksByTeam: Record<string, string[]> = {};
  const priorBansByTeam: Record<string, string[]> = {};
  for (const g of session.games) {
    if (g.status !== "finalized") continue;
    for (const [teamId, picks] of Object.entries(picksByTeam(g))) {
      priorPicksByTeam[teamId] = [...(priorPicksByTeam[teamId] ?? []), ...picks];
    }
    for (const [teamId, bans] of Object.entries(bansByTeam(g))) {
      priorBansByTeam[teamId] = [...(priorBansByTeam[teamId] ?? []), ...bans];
    }
  }
  return {
    ruleset,
    blueTeamId: game.blueTeamId,
    redTeamId: game.redTeamId,
    ourSide: game.ourSide as Side,
    priorPicksByTeam,
    priorBansByTeam,
    pool: session.pool,
    gameNumber: game.gameNumber,
    stateVersion: session.stateVersion,
  };
}

function rulesetFor(session: DraftSession): DraftRuleset {
  if (session.ruleset) {
    return {
      ...session.ruleset,
      mode: session.mode,
      restrictionsScope: session.restrictionsScope,
      restrictPicks: session.ruleset.restrictPicks !== false,
      restrictBans: session.ruleset.restrictBans === true,
      restrictionsReset: session.ruleset.restrictionsReset ?? (session.mode === "none" ? "per_game" : "per_series"),
    };
  }
  const base = rulesetById(session.rulesetId);
  if (!base) throw ERRORS.validation(`Unknown ruleset ${session.rulesetId}.`, { rulesetId: session.rulesetId });
  // Mode/scope stored on the session are authoritative (coach override at creation).
  if (base.mode === session.mode && base.restrictionsScope === session.restrictionsScope) return base;
  return { ...base, mode: session.mode, restrictionsScope: session.restrictionsScope };
}

export interface CreateSessionInput {
  opponentTeamId: string;
  ourTeamId?: string;
  format: SeriesFormat;
  rulesetId?: string;
  customSequence?: DraftRulesetAction[];
  rulesetName?: string;
  modeOverride?: FearlessMode;
  scopeOverride?: RestrictionScope;
  restrictPicks?: boolean;
  restrictBans?: boolean;
  restrictionsReset?: "per_series" | "per_game";
  ourSide?: Side;
  tournamentId?: string | null;
  patch?: string;
  pool?: string[];
}

export async function createSession(input: CreateSessionInput): Promise<DraftSession> {
  const base = input.customSequence ? undefined : (input.rulesetId ? rulesetById(input.rulesetId) : undefined);
  if (!input.customSequence && !base) throw ERRORS.validation(`Unknown ruleset "${input.rulesetId ?? ""}".`, { rulesetId: input.rulesetId ?? null });
  const mode: FearlessMode = input.modeOverride ?? base?.mode ?? "none";
  const scope: RestrictionScope = input.scopeOverride ?? base?.restrictionsScope ?? (mode === "hard" ? "both" : "own");
  const ruleset = input.customSequence
    ? buildCustomRuleset({
        format: input.format,
        mode,
        scope,
        sequence: input.customSequence,
        name: input.rulesetName,
        restrictPicks: input.restrictPicks,
        restrictBans: input.restrictBans,
        restrictionsReset: input.restrictionsReset,
      })
    : {
        ...base!,
        mode,
        restrictionsScope: scope,
        restrictPicks: input.restrictPicks ?? base!.restrictPicks,
        restrictBans: input.restrictBans ?? base!.restrictBans,
        restrictionsReset: input.restrictionsReset ?? base!.restrictionsReset,
      };
  const dataset = selectedDataset();
  const allowedTeams = dataset?.provider === "grid"
    ? new Set(dataset.historicalSeries.flatMap((series) => series.teams.map((team) => `grid:${team.id}`)))
    : new Set(TEAM_INDEX.keys());
  const ourTeamId = input.ourTeamId ?? (
    dataset?.provider === "grid"
      ? ([...allowedTeams].find((id) => id !== input.opponentTeamId) ?? OUR_TEAM_ID)
      : OUR_TEAM_ID
  );
  if (!allowedTeams.has(input.opponentTeamId)) throw ERRORS.unknownTeam(input.opponentTeamId);
  if (!allowedTeams.has(ourTeamId)) throw ERRORS.unknownTeam(ourTeamId);
  if (ourTeamId === input.opponentTeamId) throw ERRORS.validation("Choose two different teams.");
  const ourSide: Side = input.ourSide ?? "BLUE";
  const blueTeamId = ourSide === "BLUE" ? ourTeamId : input.opponentTeamId;
  const redTeamId = ourSide === "BLUE" ? input.opponentTeamId : ourTeamId;
  const requestedPool = input.pool ?? DEFAULT_POOL;
  const pool = [...new Set(requestedPool.filter((id) => Boolean(getChampion(id))))];
  if (pool.length < 20) throw ERRORS.validation("Choose at least 20 valid champions.", { pool: pool.length });

  const sessionDraft: DraftSession = {
    id: "",
    workspaceId: currentWorkspace(),
    ourTeamId,
    opponentTeamId: input.opponentTeamId,
    format: input.format,
    rulesetId: ruleset.id,
    ruleset,
    mode,
    restrictionsScope: scope,
    currentGame: 1,
    status: "active",
    stateVersion: 1,
    games: [],
    tournamentId: input.tournamentId ?? null,
    patch: input.patch ?? (
      dataset?.provider === "grid"
        ? ([...new Set(dataset.series.map((s) => s.patch).filter((p) => Boolean(p) && p !== "unknown"))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).at(-1) ?? "unknown")
        : CURRENT_PATCH
    ),
    pool,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  sessionDraft.games = [
    createGameState({
      ruleset,
      blueTeamId,
      redTeamId,
      ourSide,
      priorPicksByTeam: {},
      pool,
      gameNumber: 1,
    }),
  ];

  const rec = await db.draftSessionRecord.create({
    data: {
      workspaceId: sessionDraft.workspaceId,
      ourTeamId: sessionDraft.ourTeamId,
      opponentTeamId: sessionDraft.opponentTeamId,
      format: sessionDraft.format,
      rulesetId: sessionDraft.rulesetId,
      rulesetJson:
        input.customSequence ||
        ruleset.restrictPicks !== base?.restrictPicks ||
        ruleset.restrictBans !== base?.restrictBans ||
        ruleset.restrictionsReset !== base?.restrictionsReset
          ? JSON.stringify(ruleset)
          : null,
      mode,
      restrictionsScope: scope,
      tournamentId: sessionDraft.tournamentId,
      patch: sessionDraft.patch,
      ourSide,
      poolJson: JSON.stringify(pool),
      currentGame: 1,
      status: "active",
      stateVersion: 1,
      gamesJson: JSON.stringify(sessionDraft.games),
    },
  });
  return toSession(rec);
}

async function loadSession(sessionId: string): Promise<{ rec: SessionRecordLike; session: DraftSession }> {
  const rec = await db.draftSessionRecord.findUnique({ where: { id: sessionId } });
  if (!rec || rec.workspaceId !== currentWorkspace()) throw ERRORS.notFound(`Draft session ${sessionId}`);
  return { rec, session: toSession(rec) };
}

async function persist(
  session: DraftSession,
  expectedStateVersion: number,
  action?: {
    gameNumber: number;
    record: { id: string; order: number; type: string; side: string; teamId: string; championId: string; playerId: string | null; role: string | null; phase: string; actor: string; priorStateVersion: number };
  },
): Promise<DraftSession> {
  return db.$transaction(async (tx) => {
    if (action) await auditAction(tx, session.id, action.gameNumber, action.record);
    const updated = await tx.draftSessionRecord.updateMany({
      where: { id: session.id, workspaceId: currentWorkspace(), stateVersion: expectedStateVersion },
      data: {
        currentGame: session.currentGame,
        status: session.status,
        stateVersion: session.stateVersion,
        gamesJson: JSON.stringify(session.games),
        updatedAt: new Date(),
      },
    });
    if (updated.count !== 1) {
      const current = await tx.draftSessionRecord.findUnique({
        where: { id: session.id },
        select: { stateVersion: true },
      });
      if (!current) throw ERRORS.notFound(`Draft session ${session.id}`);
      throw ERRORS.staleVersion(expectedStateVersion, current.stateVersion);
    }
    const rec = await tx.draftSessionRecord.findUniqueOrThrow({ where: { id: session.id } });
    return toSession(rec);
  });
}

async function auditAction(
  tx: Prisma.TransactionClient,
  sessionId: string,
  gameNumber: number,
  action: { id: string; order: number; type: string; side: string; teamId: string; championId: string; playerId: string | null; role: string | null; phase: string; actor: string; priorStateVersion: number },
): Promise<void> {
  await tx.draftActionRecord.create({
    data: {
      id: action.id,
      sessionId,
      gameNumber,
      order: action.order,
      type: action.type,
      side: action.side,
      teamId: action.teamId,
      championId: action.championId,
      playerId: action.playerId,
      role: action.role,
      phase: action.phase,
      actor: action.actor,
      priorStateVersion: action.priorStateVersion,
    },
  });
}

function guardVersion(session: DraftSession, expectedVersion: number): void {
  if (expectedVersion !== session.stateVersion) {
    throw ERRORS.staleVersion(expectedVersion, session.stateVersion);
  }
}

function currentGame(session: DraftSession): DraftGameState {
  const game = session.games.find((g) => g.gameNumber === session.currentGame);
  if (!game) throw ERRORS.notFound(`Game ${session.currentGame} in session ${session.id}`);
  return game;
}

/** Availability map for a session's current game (champion grid state). */
export function availabilityForSession(session: DraftSession, gameNumber?: number): Record<string, { available: boolean; reasons: { kind: string; detail: string }[] }> {
  const game = gameNumber ? session.games.find((g) => g.gameNumber === gameNumber) ?? currentGame(session) : currentGame(session);
  const ruleset = rulesetFor(session);
  const opts = engineOptionsFor(session, game, ruleset);
  const avail = availability(game, opts);
  const out: Record<string, { available: boolean; reasons: { kind: string; detail: string }[] }> = {};
  for (const champId of opts.pool) {
    const a = avail.get(champId)!;
    out[champId] = {
      available: a.available,
      reasons: a.reasons.map((r) => ({
        kind: r.kind,
        detail:
          r.kind === "ban"
            ? `banned this game (${r.side})`
            : r.kind === "pick"
              ? `picked this game (${r.side})`
              : r.kind === "fearless"
                ? `${r.mode === "hard" ? "Hard" : "Soft"} Fearless — locked via ${r.via}`
                : "outside configured pool",
      })),
    };
  }
  return out;
}

export interface ApplyActionResult {
  session: DraftSession;
  availability: ReturnType<typeof availabilityForSession>;
  progress: { applied: number; total: number; pct: number };
}

export async function applyDraftAction(
  sessionId: string,
  input: { type: "ban" | "pick"; championId: string; playerId?: string | null; role?: Role | null; actor?: string; expectedStateVersion: number },
): Promise<ApplyActionResult> {
  const { session } = await loadSession(sessionId);
  guardVersion(session, input.expectedStateVersion);
  if (session.status !== "active") throw ERRORS.sessionCompleted();
  const ruleset = rulesetFor(session);
  const game = currentGame(session);
  const opts = engineOptionsFor(session, game, ruleset);

  const { state: nextGame, action } = applyAction(
    game,
    { ...input, actor: input.actor ?? "coach" },
    opts,
  );
  const games = session.games.map((g) => (g.gameNumber === nextGame.gameNumber ? nextGame : g));
  const updated: DraftSession = { ...session, games, stateVersion: session.stateVersion + 1, updatedAt: new Date().toISOString() };
  const saved = await persist(updated, session.stateVersion, { gameNumber: nextGame.gameNumber, record: action });
  return { session: saved, availability: availabilityForSession(saved), progress: draftProgress(nextGame, ruleset) };
}

export async function undoLast(sessionId: string, expectedStateVersion: number): Promise<ApplyActionResult> {
  const { session } = await loadSession(sessionId);
  guardVersion(session, expectedStateVersion);
  if (session.status !== "active") throw ERRORS.sessionCompleted();
  const ruleset = rulesetFor(session);
  const game = currentGame(session);
  const opts = engineOptionsFor(session, game, ruleset);
  const nextGame = undo(game, opts);
  const games = session.games.map((g) => (g.gameNumber === nextGame.gameNumber ? nextGame : g));
  const saved = await persist({ ...session, games, stateVersion: session.stateVersion + 1, updatedAt: new Date().toISOString() }, session.stateVersion);
  return { session: saved, availability: availabilityForSession(saved), progress: draftProgress(nextGame, ruleset) };
}

export async function redoLast(sessionId: string, expectedStateVersion: number): Promise<ApplyActionResult> {
  const { session } = await loadSession(sessionId);
  guardVersion(session, expectedStateVersion);
  if (session.status !== "active") throw ERRORS.sessionCompleted();
  const ruleset = rulesetFor(session);
  const game = currentGame(session);
  const opts = engineOptionsFor(session, game, ruleset);
  const nextGame = redo(game, opts);
  const games = session.games.map((g) => (g.gameNumber === nextGame.gameNumber ? nextGame : g));
  const saved = await persist({ ...session, games, stateVersion: session.stateVersion + 1, updatedAt: new Date().toISOString() }, session.stateVersion);
  return { session: saved, availability: availabilityForSession(saved), progress: draftProgress(nextGame, ruleset) };
}

export async function assignPickRole(
  sessionId: string,
  input: { side: Side; pickIndex: number; role: Role; playerId?: string | null; expectedStateVersion: number },
): Promise<ApplyActionResult> {
  const { session } = await loadSession(sessionId);
  guardVersion(session, input.expectedStateVersion);
  if (session.status !== "active") throw ERRORS.sessionCompleted();
  const ruleset = rulesetFor(session);
  const game = currentGame(session);
  const existingPick = (input.side === "BLUE" ? game.blue.picks : game.red.picks)[input.pickIndex];
  const nextGame = assignRole(
    game,
    input.side,
    input.pickIndex,
    input.role,
    input.playerId === undefined ? (existingPick?.playerId ?? null) : input.playerId,
  );
  const games = session.games.map((g) => (g.gameNumber === nextGame.gameNumber ? nextGame : g));
  const saved = await persist({ ...session, games, stateVersion: session.stateVersion + 1, updatedAt: new Date().toISOString() }, session.stateVersion);
  return { session: saved, availability: availabilityForSession(saved), progress: draftProgress(nextGame, ruleset) };
}

export async function finalizeCurrentGame(sessionId: string, expectedStateVersion: number): Promise<{ session: DraftSession; seriesComplete: boolean }> {
  const { session } = await loadSession(sessionId);
  guardVersion(session, expectedStateVersion);
  if (session.status !== "active") throw ERRORS.sessionCompleted();
  const ruleset = rulesetFor(session);
  const game = currentGame(session);
  const nextGame = finalizeGame(game, ruleset);
  const games = session.games.map((g) => (g.gameNumber === nextGame.gameNumber ? nextGame : g));
  let updated: DraftSession = { ...session, games, stateVersion: session.stateVersion + 1, updatedAt: new Date().toISOString() };
  const maxGames = gamesForFormat(updated.format);
  // The demo session tracks draft completion; series completes when all games are drafted.
  if (updated.games.length >= maxGames && updated.games.every((g) => g.status === "finalized")) {
    updated = { ...updated, status: "completed" };
  }
  const saved = await persist(updated, session.stateVersion);
  return { session: saved, seriesComplete: saved.status === "completed" };
}

export async function startNextGame(sessionId: string, expectedStateVersion: number): Promise<ApplyActionResult> {
  const { session } = await loadSession(sessionId);
  guardVersion(session, expectedStateVersion);
  if (session.status !== "active") throw ERRORS.sessionCompleted();
  const ruleset = rulesetFor(session);
  const maxGames = gamesForFormat(session.format);
  if (session.games.some((g) => g.gameNumber === session.currentGame && g.status !== "finalized")) {
    throw ERRORS.validation("Finish the current game before starting the next one.");
  }
  if (session.currentGame >= maxGames) throw ERRORS.validation(`A ${session.format} series has at most ${maxGames} games.`);
  const lastGame = session.games[session.games.length - 1];
  const nextNumber = lastGame.gameNumber + 1;
  // Alternate sides between games (standard tournament behaviour).
  const ourSide: Side = lastGame.ourSide === "BLUE" ? "RED" : "BLUE";
  const ourTeam = session.ourTeamId;
  const oppTeam = session.opponentTeamId;
  const blueTeamId = ourSide === "BLUE" ? ourTeam : oppTeam;
  const redTeamId = ourSide === "BLUE" ? oppTeam : ourTeam;
  const opts: EngineOptions = {
    ruleset,
    blueTeamId,
    redTeamId,
    ourSide,
    priorPicksByTeam: {},
    priorBansByTeam: {},
    pool: session.pool,
    gameNumber: nextNumber,
    stateVersion: session.stateVersion + 1,
  };
  // Fearless sources: picks and bans from all finalized games (tracked separately).
  for (const g of session.games) {
    if (g.status !== "finalized") continue;
    for (const [teamId, picks] of Object.entries(picksByTeam(g))) {
      opts.priorPicksByTeam[teamId] = [...(opts.priorPicksByTeam[teamId] ?? []), ...picks];
    }
    for (const [teamId, bans] of Object.entries(bansByTeam(g))) {
      opts.priorBansByTeam![teamId] = [...(opts.priorBansByTeam![teamId] ?? []), ...bans];
    }
  }
  const nextGame = createGameState(opts);
  const games = [...session.games, nextGame];
  const saved = await persist({
    ...session,
    games,
    currentGame: nextNumber,
    stateVersion: session.stateVersion + 1,
    updatedAt: new Date().toISOString(),
  }, session.stateVersion);
  return { session: saved, availability: availabilityForSession(saved), progress: draftProgress(nextGame, ruleset) };
}

export async function resetGame(sessionId: string, expectedStateVersion: number): Promise<ApplyActionResult> {
  const { session } = await loadSession(sessionId);
  guardVersion(session, expectedStateVersion);
  if (session.status !== "active") throw ERRORS.sessionCompleted();
  const ruleset = rulesetFor(session);
  const game = currentGame(session);
  if (game.status !== "drafting") throw ERRORS.sessionCompleted();
  const fresh = createGameState(engineOptionsFor(session, game, ruleset));
  const games = session.games.map((g) => (g.gameNumber === game.gameNumber ? fresh : g));
  const saved = await persist({ ...session, games, stateVersion: session.stateVersion + 1, updatedAt: new Date().toISOString() }, session.stateVersion);
  return { session: saved, availability: availabilityForSession(saved), progress: draftProgress(fresh, ruleset) };
}

/** Cancel an active series. Drafting games become cancelled and further mutations are rejected until reset. */
export async function cancelSession(sessionId: string, expectedStateVersion: number): Promise<ApplyActionResult> {
  const { session } = await loadSession(sessionId);
  guardVersion(session, expectedStateVersion);
  if (session.status !== "active") throw ERRORS.sessionCompleted();
  const ruleset = rulesetFor(session);
  const games = session.games.map((g) =>
    g.gameNumber === session.currentGame && g.status === "drafting"
      ? { ...g, status: "cancelled" as const, phase: "CANCELLED" as const }
      : g,
  );
  const saved = await persist(
    {
      ...session,
      games,
      status: "cancelled",
      stateVersion: session.stateVersion + 1,
      updatedAt: new Date().toISOString(),
    },
    session.stateVersion,
  );
  const game = currentGame(saved);
  return { session: saved, availability: availabilityForSession(saved), progress: draftProgress(game, ruleset) };
}

/** Reset the whole series back to an empty Game 1 (explicit recovery path). */
export async function resetSeries(sessionId: string, expectedStateVersion: number): Promise<ApplyActionResult> {
  const { session } = await loadSession(sessionId);
  guardVersion(session, expectedStateVersion);
  const ruleset = rulesetFor(session);
  const first = session.games[0];
  if (!first) throw ERRORS.notFound(`Game 1 in session ${sessionId}`);
  const fresh = createGameState({
    ruleset,
    blueTeamId: first.blueTeamId,
    redTeamId: first.redTeamId,
    ourSide: first.ourSide,
    priorPicksByTeam: {},
    priorBansByTeam: {},
    pool: session.pool,
    gameNumber: 1,
  });
  const saved = await persist(
    {
      ...session,
      games: [fresh],
      currentGame: 1,
      status: "active",
      stateVersion: session.stateVersion + 1,
      updatedAt: new Date().toISOString(),
    },
    session.stateVersion,
  );
  return { session: saved, availability: availabilityForSession(saved), progress: draftProgress(fresh, ruleset) };
}

export async function updateGameNotes(
  sessionId: string,
  input: { gameNumber: number; notes: string; expectedStateVersion: number },
): Promise<DraftSession> {
  const { session } = await loadSession(sessionId);
  guardVersion(session, input.expectedStateVersion);
  const game = session.games.find((g) => g.gameNumber === input.gameNumber);
  if (!game) throw ERRORS.notFound(`Game ${input.gameNumber} in session ${sessionId}`);
  const games = session.games.map((g) =>
    g.gameNumber === input.gameNumber ? { ...g, notes: input.notes } : g,
  );
  return persist(
    { ...session, games, stateVersion: session.stateVersion + 1, updatedAt: new Date().toISOString() },
    session.stateVersion,
  );
}

export async function getSession(sessionId: string): Promise<DraftSession> {
  const { session } = await loadSession(sessionId);
  return session;
}

export async function listSessions(limit = 12): Promise<DraftSession[]> {
  const recs = await db.draftSessionRecord.findMany({
    where: { workspaceId: currentWorkspace() },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return recs.map(toSession);
}

/** Recommendations for the current draft moment (PRD D5 draft analysis). */
export function recommendationsForSession(session: DraftSession): DraftAnalyticsOutput {
  const game = currentGame(session);
  const ruleset = rulesetFor(session);
  const opts = engineOptionsFor(session, game, ruleset);
  const avail = availability(game, opts);
  const unavailable = new Set([...avail.entries()].filter(([, a]) => !a.available).map(([id]) => id));
  const ourTeam = session.ourTeamId;
  const ourSide: Side = game.blueTeamId === ourTeam ? "BLUE" : "RED";
  const ourPicks = (game.blueTeamId === ourTeam ? game.blue.picks : game.red.picks).map((p) => p.championId);
  const oppPicks = (game.blueTeamId === ourTeam ? game.red.picks : game.blue.picks).map((p) => p.championId);
  const ourBans = (game.blueTeamId === ourTeam ? game.blue.bans : game.red.bans).filter((b): b is string => b !== null);
  const oppBans = (game.blueTeamId === ourTeam ? game.red.bans : game.blue.bans).filter((b): b is string => b !== null);

  const opponentCtx = new ScoutingContext(session.opponentTeamId, { patch: session.patch });
  const ourCtx = new ScoutingContext(ourTeam, {});
  const poolChampions = CHAMPIONS.filter((c) => opts.pool.includes(c.id));
  const result = recommend({
    opponentCtx,
    ourCtx,
    ourSide,
    gameNumber: session.currentGame,
    fearlessMode: ruleset.mode,
    unavailableChampionIds: unavailable,
    opponentPicks: oppPicks,
    ourPicks,
    ourBans,
    opponentBans: oppBans,
    pool: poolChampions,
  });
  registerLedgerRecords(ourCtx.ledger);
  registerLedgerRecords(opponentCtx.ledger);
  return result;
}

/** Fearless restriction ledger for Series Lab: which champions each game locked. */
export interface SeriesRestrictionRow {
  gameNumber: number;
  introducedByTeam: Record<string, string[]>;
  introducedBansByTeam: Record<string, string[]>;
  restrictedNextByTeam: Record<string, string[]>;
  poolRemaining: number;
  restrictedNext: string[];
}

export function seriesRestrictions(session: DraftSession): SeriesRestrictionRow[] {
  const ruleset = rulesetFor(session);
  const pool = Array.isArray(session.pool) ? session.pool.length : DEFAULT_POOL.length;
  const out: SeriesRestrictionRow[] = [];
  const priorPicksByTeam: Record<string, string[]> = {};
  const priorBansByTeam: Record<string, string[]> = {};
  for (const g of session.games) {
    // Restriction set that applies to THIS game, from games finalized before it.
    const blueRestricted = [...fearlessRestrictionsFor("BLUE", g.blueTeamId, { priorPicksByTeam, priorBansByTeam, ruleset }).keys()].sort();
    const redRestricted = [...fearlessRestrictionsFor("RED", g.redTeamId, { priorPicksByTeam, priorBansByTeam, ruleset }).keys()].sort();
    const ourSide: Side = g.blueTeamId === session.ourTeamId ? "BLUE" : "RED";
    const restrictedNext = ourSide === "BLUE" ? blueRestricted : redRestricted;
    const picks = picksByTeam(g);
    const bans = bansByTeam(g);
    out.push({
      gameNumber: g.gameNumber,
      introducedByTeam: picks,
      introducedBansByTeam: bans,
      restrictedNextByTeam: { [g.blueTeamId]: blueRestricted, [g.redTeamId]: redRestricted },
      poolRemaining: pool - restrictedNext.length,
      restrictedNext,
    });
    if (g.status === "finalized") {
      for (const [teamId, champIds] of Object.entries(picks)) {
        priorPicksByTeam[teamId] = [...(priorPicksByTeam[teamId] ?? []), ...champIds];
      }
      for (const [teamId, champIds] of Object.entries(bans)) {
        priorBansByTeam[teamId] = [...(priorBansByTeam[teamId] ?? []), ...champIds];
      }
    }
  }
  return out;
}

export interface NextGamePreview {
  nextGameNumber: number;
  ourSide: Side;
  ourRestricted: string[];
  opponentRestricted: string[];
  poolRemaining: { ours: number; opponent: number };
  rolePools: { ours: RolePoolSummary; opponent: RolePoolSummary };
  picks: DraftAnalyticsOutput["picks"];
  bans: DraftAnalyticsOutput["bans"];
  alternatives: DraftAnalyticsOutput["alternatives"];
  opponentTendencies: { championId: string; displayName: string; picks: number; pickRate: number | null; available: boolean }[];
}

/** Recompute next-game availability, role pools and strategic alternatives. */
export function nextGamePreview(session: DraftSession): NextGamePreview | null {
  const maxGames = gamesForFormat(session.format);
  if (session.currentGame >= maxGames || session.status !== "active") return null;
  const lastGame = session.games.find((g) => g.gameNumber === session.currentGame);
  if (!lastGame || lastGame.status !== "finalized") return null;
  const ruleset = rulesetFor(session);
  const priorPicksByTeam: Record<string, string[]> = {};
  const priorBansByTeam: Record<string, string[]> = {};
  for (const g of session.games) {
    if (g.status !== "finalized") continue;
    for (const [teamId, picks] of Object.entries(picksByTeam(g))) {
      priorPicksByTeam[teamId] = [...(priorPicksByTeam[teamId] ?? []), ...picks];
    }
    for (const [teamId, bans] of Object.entries(bansByTeam(g))) {
      priorBansByTeam[teamId] = [...(priorBansByTeam[teamId] ?? []), ...bans];
    }
  }
  const nextNumber = session.currentGame + 1;
  const ourSide: Side = lastGame.ourSide === "BLUE" ? "RED" : "BLUE";
  const nextBlueTeam = ourSide === "BLUE" ? session.ourTeamId : session.opponentTeamId;
  const nextRedTeam = ourSide === "BLUE" ? session.opponentTeamId : session.ourTeamId;
  const blueRestricted = [...fearlessRestrictionsFor("BLUE", nextBlueTeam, { priorPicksByTeam, priorBansByTeam, ruleset }).keys()].sort();
  const redRestricted = [...fearlessRestrictionsFor("RED", nextRedTeam, { priorPicksByTeam, priorBansByTeam, ruleset }).keys()].sort();
  const ourRestricted = ourSide === "BLUE" ? blueRestricted : redRestricted;
  const opponentRestricted = ourSide === "BLUE" ? redRestricted : blueRestricted;
  const ourPool = session.pool.filter((id) => !ourRestricted.includes(id));
  const opponentPool = session.pool.filter((id) => !opponentRestricted.includes(id));
  const opponentCtx = new ScoutingContext(session.opponentTeamId, { patch: session.patch });
  const ourCtx = new ScoutingContext(session.ourTeamId, {});
  const availablePool = CHAMPIONS.filter((champion) => ourPool.includes(champion.id));
  const preview = recommend({
    opponentCtx,
    ourCtx,
    ourSide,
    gameNumber: nextNumber,
    fearlessMode: ruleset.mode,
    unavailableChampionIds: new Set(ourRestricted),
    opponentPicks: [],
    ourPicks: [],
    ourBans: [],
    opponentBans: [],
    pool: availablePool,
  });
  registerLedgerRecords(ourCtx.ledger);
  registerLedgerRecords(opponentCtx.ledger);
  return {
    nextGameNumber: nextNumber,
    ourSide,
    ourRestricted,
    opponentRestricted,
    poolRemaining: { ours: ourPool.length, opponent: opponentPool.length },
    rolePools: {
      ours: rolePoolSummary(ourPool, ourRestricted),
      opponent: rolePoolSummary(opponentPool, opponentRestricted),
    },
    picks: preview.picks,
    bans: preview.bans,
    alternatives: preview.alternatives,
    opponentTendencies: opponentCtx.usageList(1).slice(0, 5).map((usage) => ({
      championId: usage.championId,
      displayName: usage.displayName,
      picks: usage.picks,
      pickRate: usage.pickRate.value,
      available: opponentPool.includes(usage.championId),
    })),
  };
}

/**
 * Counterfactual: clone a completed game with one champion swapped, then compare
 * the resulting Fearless availability for the next game side by side.
 */
export interface RolePoolSummary {
  availableCount: number;
  flexCount: number;
  byRole: Record<Role, number>;
}

function rolePoolSummary(pool: string[], restricted: string[]): RolePoolSummary {
  const blocked = new Set(restricted);
  const available = pool.filter((id) => !blocked.has(id));
  const byRole: Record<Role, number> = { TOP: 0, JUNGLE: 0, MID: 0, BOT: 0, SUPPORT: 0 };
  let flexCount = 0;
  for (const id of available) {
    const champion = getChampion(id);
    if (!champion) continue;
    if (champion.flexRoles.length > 0) flexCount += 1;
    for (const role of new Set<Role>([champion.primaryRole, ...champion.flexRoles])) {
      byRole[role] += 1;
    }
  }
  return { availableCount: available.length, flexCount, byRole };
}

export function counterfactual(
  session: DraftSession,
  input: { baseGameNumber: number; removeChampionId: string; addChampionId: string; role?: Role },
): {
  base: {
    gameNumber: number; picks: string[]; restrictedForNext: string[]; restrictedByTeam: Record<string, string[]>;
    poolRemaining: number; rolePools: { ours: RolePoolSummary; opponent: RolePoolSummary };
  };
  variant: {
    gameNumber: number; picks: string[]; restrictedForNext: string[]; restrictedByTeam: Record<string, string[]>;
    poolRemaining: number; rolePools: { ours: RolePoolSummary; opponent: RolePoolSummary };
  };
  delta: { newlyAvailable: string[]; newlyRestricted: string[] };
} {
  const ruleset = rulesetFor(session);
  const baseGame = session.games.find((g) => g.gameNumber === input.baseGameNumber);
  if (!baseGame) throw ERRORS.notFound(`Game ${input.baseGameNumber}`);
  const snapshot = snapshotFromSession(session, { upToGameNumber: input.baseGameNumber });
  const snapshotGame = snapshot.games.find((g) => g.gameNumber === input.baseGameNumber);
  if (!snapshotGame) throw ERRORS.notFound(`Game ${input.baseGameNumber}`);
  const basePicks = [...snapshotGame.bluePicks, ...snapshotGame.redPicks];
  if (!basePicks.includes(input.removeChampionId)) {
    throw ERRORS.validation(`${input.removeChampionId} was not picked in game ${input.baseGameNumber}.`);
  }
  const variantSnapshot = replacePickInSnapshot(snapshot, {
    gameNumber: input.baseGameNumber,
    removeChampionId: input.removeChampionId,
    addChampionId: input.addChampionId,
    role: input.role,
  });
  const variantGame = variantSnapshot.games.find((g) => g.gameNumber === input.baseGameNumber)!;
  const variantPicks = [...variantGame.bluePicks, ...variantGame.redPicks];

  const baseNext = restrictionsForNextGame(snapshot, ruleset);
  const variantNext = restrictionsForNextGame(variantSnapshot, ruleset);
  const ourSide: Side = baseGame.blueTeamId === session.ourTeamId ? "BLUE" : "RED";
  const baseRestricted = ourSide === "BLUE" ? baseNext.blue : baseNext.red;
  const variantRestricted = ourSide === "BLUE" ? variantNext.blue : variantNext.red;
  const baseOpponentRestricted = ourSide === "BLUE" ? baseNext.red : baseNext.blue;
  const variantOpponentRestricted = ourSide === "BLUE" ? variantNext.red : variantNext.blue;
  const poolSize = snapshot.pool.length;
  return {
    base: {
      gameNumber: baseGame.gameNumber,
      picks: basePicks,
      restrictedForNext: baseRestricted,
      restrictedByTeam: { [baseGame.blueTeamId]: baseNext.blue, [baseGame.redTeamId]: baseNext.red },
      poolRemaining: poolSize - baseRestricted.length,
      rolePools: {
        ours: rolePoolSummary(snapshot.pool, baseRestricted),
        opponent: rolePoolSummary(snapshot.pool, baseOpponentRestricted),
      },
    },
    variant: {
      gameNumber: baseGame.gameNumber,
      picks: variantPicks,
      restrictedForNext: variantRestricted,
      restrictedByTeam: { [baseGame.blueTeamId]: variantNext.blue, [baseGame.redTeamId]: variantNext.red },
      poolRemaining: poolSize - variantRestricted.length,
      rolePools: {
        ours: rolePoolSummary(snapshot.pool, variantRestricted),
        opponent: rolePoolSummary(snapshot.pool, variantOpponentRestricted),
      },
    },
    delta: {
      newlyAvailable: baseRestricted.filter((c) => !variantRestricted.includes(c)),
      newlyRestricted: variantRestricted.filter((c) => !baseRestricted.includes(c)),
    },
  };
}

export interface SessionRiskResult {
  sessionId: string;
  stateVersion: number;
  gameNumber: number;
  findings: RiskFinding[];
}

/** Live risk findings for a workspace-scoped session's current game. */
export async function riskForSession(sessionId: string): Promise<SessionRiskResult> {
  const { session } = await loadSession(sessionId);
  const ruleset = rulesetFor(session);
  const game = currentGame(session);
  const opts = engineOptionsFor(session, game, ruleset);
  const avail = availability(game, opts);
  const ourSide: Side = game.blueTeamId === session.ourTeamId ? "BLUE" : "RED";
  const availableByRole: Record<Role, number> = { TOP: 0, JUNGLE: 0, MID: 0, BOT: 0, SUPPORT: 0 };
  const restrictedChampionIds: string[] = [];
  for (const championId of opts.pool) {
    const entry = avail.get(championId);
    if (!entry) continue;
    const sideView = entry.bySide[ourSide];
    if (sideView.available) {
      const champion = getChampion(championId);
      if (!champion) continue;
      for (const role of new Set<Role>([champion.primaryRole, ...champion.flexRoles])) {
        availableByRole[role] = (availableByRole[role] ?? 0) + 1;
      }
    } else if (sideView.reasons.some((reason) => reason.kind === "fearless")) {
      restrictedChampionIds.push(championId);
    }
  }
  const findings = computeDraftRisks(game, {
    sessionId: session.id,
    seriesGames: gamesForFormat(session.format),
    poolSize: session.pool.length,
    minSampleSize: 8,
    rulesetMode: session.mode,
    rulesetScope: session.restrictionsScope,
    availableByRole,
    restrictedChampionIds,
  });
  return {
    sessionId: session.id,
    stateVersion: session.stateVersion,
    gameNumber: session.currentGame,
    findings,
  };
}

export function winsNeededFor(format: SeriesFormat): number {
  return winsNeeded(format);
}
