/**
 * Series scenarios service — immutable persisted branches over finalized series
 * snapshots. Never mutates DraftSessionRecord.
 */
import type { DraftRuleset, DraftSession, FearlessMode, RestrictionScope, Role } from "@/domain/types";
import { db } from "@/lib/db";
import { currentWorkspace, identityContext } from "@/lib/auth";
import { ERRORS } from "@/domain/errors";
import { rulesetById } from "@/domain/draft/rulesets";
import {
  replacePickInSnapshot,
  restrictionsForNextGame,
  snapshotFromSession,
  type NextGameRestrictions,
  type SeriesSnapshot,
} from "@/domain/simulation/decision-tree";
import { getSession } from "@/services/draft";

export const SCENARIO_MAX_CHILDREN = 4;
export const SCENARIO_MAX_DEPTH = 5;

export interface ScenarioView {
  id: string;
  parentId: string | null;
  name: string;
  gameNumber: number;
  createdAt: string;
  ruleset: { id: string; mode: string; scope: string };
  snapshotPicks: Record<number, { blue: string[]; red: string[] }>;
  restrictionsForNextGame: { blue: string[]; red: string[] };
  remainingPoolForNextGame: { blue: string[]; red: string[] };
}

type ScenarioRecord = {
  id: string;
  workspaceId: string;
  sessionId: string;
  parentId: string | null;
  name: string;
  gameNumber: number;
  rulesetId: string;
  rulesetMode: string;
  rulesetScope: string;
  snapshotJson: string;
  restrictionsJson: string;
  remainingPoolJson: string;
  createdAt: Date;
};

function rulesetForRecord(row: Pick<ScenarioRecord, "rulesetId" | "rulesetMode" | "rulesetScope">): DraftRuleset {
  const base = rulesetById(row.rulesetId) ?? rulesetById("std-bo5");
  if (!base) throw ERRORS.validation(`Unknown stored ruleset ${row.rulesetId}.`);
  return {
    ...base,
    mode: row.rulesetMode as FearlessMode,
    restrictionsScope: row.rulesetScope as RestrictionScope,
  };
}

function parseSnapshot(row: Pick<ScenarioRecord, "snapshotJson">): SeriesSnapshot {
  try {
    return JSON.parse(row.snapshotJson) as SeriesSnapshot;
  } catch {
    throw ERRORS.scenarioInvalidTransition("Stored scenario snapshot is unreadable.");
  }
}

function toScenarioView(row: ScenarioRecord): ScenarioView {
  const snapshot = parseSnapshot(row);
  const ruleset = rulesetForRecord(row);
  const next: NextGameRestrictions = restrictionsForNextGame(snapshot, ruleset);
  const snapshotPicks: Record<number, { blue: string[]; red: string[] }> = {};
  for (const game of snapshot.games) {
    snapshotPicks[game.gameNumber] = { blue: [...game.bluePicks], red: [...game.redPicks] };
  }
  return {
    id: row.id,
    parentId: row.parentId,
    name: row.name,
    gameNumber: row.gameNumber,
    createdAt: row.createdAt.toISOString(),
    ruleset: { id: row.rulesetId, mode: row.rulesetMode, scope: row.rulesetScope },
    snapshotPicks,
    restrictionsForNextGame: { blue: next.blue, red: next.red },
    remainingPoolForNextGame: next.remainingPool,
  };
}

export async function listScenarios(sessionId: string): Promise<ScenarioView[]> {
  await getSession(sessionId);
  const workspaceId = currentWorkspace();
  const rows = await db.seriesScenarioRecord.findMany({
    where: { workspaceId, sessionId },
    orderBy: { createdAt: "asc" },
  });
  return rows.map(toScenarioView);
}

export interface CreateRootScenarioInput {
  sessionId: string;
  baseGameNumber?: number;
}

export async function createRootScenario(input: CreateRootScenarioInput): Promise<ScenarioView> {
  const workspaceId = currentWorkspace();
  const session = await getSession(input.sessionId);
  const existingRoot = await db.seriesScenarioRecord.findFirst({
    where: { workspaceId, sessionId: session.id, parentId: null },
    orderBy: { createdAt: "asc" },
  });
  if (existingRoot) return toScenarioView(existingRoot);

  const snapshot = snapshotFromSession(session, { upToGameNumber: input.baseGameNumber });
  const ruleset = rulesetFromSession(session);
  const next = restrictionsForNextGame(snapshot, ruleset);
  const identity = identityContext.getStore();
  const lastGame = snapshot.games[snapshot.games.length - 1];
  const row = await db.seriesScenarioRecord.create({
    data: {
      workspaceId,
      sessionId: session.id,
      parentId: null,
      name: `Series root · through Game ${lastGame.gameNumber}`,
      gameNumber: lastGame.gameNumber,
      rulesetId: session.rulesetId,
      rulesetMode: session.mode,
      rulesetScope: session.restrictionsScope,
      snapshotJson: JSON.stringify(snapshot),
      restrictionsJson: JSON.stringify({ blue: next.blue, red: next.red }),
      remainingPoolJson: JSON.stringify(next.remainingPool),
      createdByUserId: identity?.kind === "coach" ? identity.userId : null,
    },
  });
  return toScenarioView(row);
}

function rulesetFromSession(session: DraftSession): DraftRuleset {
  const base = rulesetById(session.rulesetId);
  if (!base) throw ERRORS.validation(`Unknown ruleset ${session.rulesetId}.`, { rulesetId: session.rulesetId });
  if (base.mode === session.mode && base.restrictionsScope === session.restrictionsScope) return base;
  return { ...base, mode: session.mode, restrictionsScope: session.restrictionsScope };
}

export interface BranchScenarioInput {
  name?: string;
  gameNumber: number;
  removeChampionId: string;
  addChampionId: string;
  role?: Role;
}

export async function branchScenario(scenarioId: string, input: BranchScenarioInput): Promise<ScenarioView> {
  const workspaceId = currentWorkspace();
  const parent = await db.seriesScenarioRecord.findFirst({ where: { id: scenarioId, workspaceId } });
  if (!parent) throw ERRORS.notFound(`Scenario ${scenarioId}`);

  const childCount = await db.seriesScenarioRecord.count({ where: { parentId: parent.id, workspaceId } });
  if (childCount >= SCENARIO_MAX_CHILDREN) {
    throw ERRORS.scenarioLimit(`Each scenario can have at most ${SCENARIO_MAX_CHILDREN} child branches.`);
  }
  let depth = 1;
  let cursor: typeof parent | null = parent;
  while (cursor?.parentId) {
    depth += 1;
    const ancestor = await db.seriesScenarioRecord.findFirst({
      where: { id: cursor.parentId, workspaceId },
      select: { id: true, parentId: true, workspaceId: true, sessionId: true, name: true, gameNumber: true, rulesetId: true, rulesetMode: true, rulesetScope: true, snapshotJson: true, restrictionsJson: true, remainingPoolJson: true, createdAt: true },
    });
    cursor = ancestor;
  }
  if (depth >= SCENARIO_MAX_DEPTH) {
    throw ERRORS.scenarioLimit(`The decision tree depth limit of ${SCENARIO_MAX_DEPTH} levels was reached.`);
  }

  const snapshot = parseSnapshot(parent);
  const variant = replacePickInSnapshot(snapshot, {
    gameNumber: input.gameNumber,
    removeChampionId: input.removeChampionId,
    addChampionId: input.addChampionId,
    role: input.role,
  });
  const ruleset = rulesetForRecord(parent);
  const next = restrictionsForNextGame(variant, ruleset);
  const identity = identityContext.getStore();
  const row = await db.seriesScenarioRecord.create({
    data: {
      workspaceId,
      sessionId: parent.sessionId,
      parentId: parent.id,
      name: input.name?.trim() || `Branch from ${parent.name}`,
      gameNumber: input.gameNumber,
      rulesetId: parent.rulesetId,
      rulesetMode: parent.rulesetMode,
      rulesetScope: parent.rulesetScope,
      snapshotJson: JSON.stringify(variant),
      restrictionsJson: JSON.stringify({ blue: next.blue, red: next.red }),
      remainingPoolJson: JSON.stringify(next.remainingPool),
      createdByUserId: identity?.kind === "coach" ? identity.userId : null,
    },
  });
  return toScenarioView(row);
}

export async function deleteScenario(scenarioId: string): Promise<void> {
  const workspaceId = currentWorkspace();
  const row = await db.seriesScenarioRecord.findFirst({ where: { id: scenarioId, workspaceId }, select: { id: true, parentId: true } });
  if (!row) throw ERRORS.notFound(`Scenario ${scenarioId}`);
  if (row.parentId === null) throw ERRORS.scenarioRootImmutable();

  const idsToDelete: string[] = [row.id];
  let frontier: string[] = [row.id];
  while (frontier.length > 0) {
    const children = await db.seriesScenarioRecord.findMany({
      where: { parentId: { in: frontier }, workspaceId },
      select: { id: true },
    });
    const childIds = children.map((child) => child.id);
    if (childIds.length === 0) break;
    idsToDelete.push(...childIds);
    frontier = childIds;
  }
  await db.seriesScenarioRecord.deleteMany({ where: { id: { in: idsToDelete }, workspaceId } });
}
