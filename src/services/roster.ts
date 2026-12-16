/**
 * Roster service — workspace-scoped players and coaching objectives.
 */
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { currentWorkspace } from "@/lib/auth";
import { ERRORS } from "@/domain/errors";
import { ALL_ROLES, type Role } from "@/domain/types";

export const AVAILABILITIES = ["available", "questionable", "unavailable"] as const;
export type Availability = (typeof AVAILABILITIES)[number];
export const OBJECTIVE_STATUSES = ["open", "done"] as const;
export type ObjectiveStatus = (typeof OBJECTIVE_STATUSES)[number];

export interface ObjectiveDto {
  id: string;
  playerId: string | null;
  title: string;
  owner: string;
  status: ObjectiveStatus;
  target: string;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlayerDto {
  id: string;
  playerKey: string;
  handle: string;
  role: Role;
  form: number | null;
  confidence: number | null;
  availability: Availability;
  champions: string[];
  notes: string | null;
  objectives: ObjectiveDto[];
  createdAt: string;
  updatedAt: string;
}

type ObjectiveRecord = {
  id: string;
  playerId: string | null;
  title: string;
  owner: string;
  status: string;
  target: string;
  dueDate: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

type PlayerRecordRow = {
  id: string;
  playerKey: string;
  handle: string;
  role: string;
  form: number | null;
  confidence: number | null;
  availability: string;
  championsJson: string;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  objectives?: ObjectiveRecord[];
};

function parseChampions(json: string): string[] {
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function toObjectiveDto(record: ObjectiveRecord): ObjectiveDto {
  return {
    id: record.id,
    playerId: record.playerId,
    title: record.title,
    owner: record.owner,
    status: record.status as ObjectiveStatus,
    target: record.target,
    dueDate: record.dueDate ? record.dueDate.toISOString().slice(0, 10) : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function toPlayerDto(record: PlayerRecordRow): PlayerDto {
  return {
    id: record.id,
    playerKey: record.playerKey,
    handle: record.handle,
    role: record.role as Role,
    form: record.form,
    confidence: record.confidence,
    availability: record.availability as Availability,
    champions: parseChampions(record.championsJson),
    notes: record.notes,
    objectives: (record.objectives ?? []).map(toObjectiveDto),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

const PLAYER_INCLUDE = { objectives: { orderBy: { createdAt: "asc" as const } } };

export async function listPlayers(): Promise<PlayerDto[]> {
  const workspaceId = currentWorkspace();
  const rows = await db.playerRecord.findMany({
    where: { workspaceId },
    include: PLAYER_INCLUDE,
    orderBy: { createdAt: "asc" },
  });
  return rows.map(toPlayerDto);
}

export interface CreatePlayerInput {
  playerKey: string;
  handle: string;
  role: Role;
  form?: number | null;
  confidence?: number | null;
  availability?: Availability;
  champions?: string[];
  notes?: string | null;
}

export async function createPlayer(input: CreatePlayerInput): Promise<PlayerDto> {
  const workspaceId = currentWorkspace();
  try {
    const record = await db.playerRecord.create({
      data: {
        workspaceId,
        playerKey: input.playerKey.trim(),
        handle: input.handle.trim(),
        role: input.role,
        form: input.form ?? null,
        confidence: input.confidence ?? null,
        availability: input.availability ?? "available",
        championsJson: JSON.stringify((input.champions ?? []).map((c) => c.trim()).filter(Boolean)),
        notes: input.notes ?? null,
      },
      include: PLAYER_INCLUDE,
    });
    return toPlayerDto(record);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw ERRORS.validation("A player with that ID already exists.", { playerKey: input.playerKey });
    }
    throw error;
  }
}

export interface UpdatePlayerInput {
  handle?: string;
  role?: Role;
  form?: number | null;
  confidence?: number | null;
  availability?: Availability;
  champions?: string[];
  notes?: string | null;
}

export async function updatePlayer(playerId: string, patch: UpdatePlayerInput): Promise<PlayerDto> {
  const workspaceId = currentWorkspace();
  const existing = await db.playerRecord.findFirst({ where: { id: playerId, workspaceId }, select: { id: true } });
  if (!existing) throw ERRORS.notFound(`Player ${playerId}`);

  const data: Prisma.PlayerRecordUpdateInput = {};
  if (patch.handle !== undefined) data.handle = patch.handle.trim();
  if (patch.role !== undefined) data.role = patch.role;
  if (patch.form !== undefined) data.form = patch.form;
  if (patch.confidence !== undefined) data.confidence = patch.confidence;
  if (patch.availability !== undefined) data.availability = patch.availability;
  if (patch.champions !== undefined) data.championsJson = JSON.stringify(patch.champions.map((c) => c.trim()).filter(Boolean));
  if (patch.notes !== undefined) data.notes = patch.notes;

  const updated = await db.playerRecord.update({ where: { id: existing.id }, data, include: PLAYER_INCLUDE });
  return toPlayerDto(updated);
}

export async function deletePlayer(playerId: string): Promise<void> {
  const workspaceId = currentWorkspace();
  const result = await db.playerRecord.deleteMany({ where: { id: playerId, workspaceId } });
  if (result.count === 0) throw ERRORS.notFound(`Player ${playerId}`);
}

export interface CreateObjectiveInput {
  title: string;
  owner?: string;
  target?: string;
  dueDate?: Date | null;
}

export async function createObjective(playerId: string, input: CreateObjectiveInput): Promise<ObjectiveDto> {
  const workspaceId = currentWorkspace();
  const player = await db.playerRecord.findFirst({ where: { id: playerId, workspaceId }, select: { id: true } });
  if (!player) throw ERRORS.notFound(`Player ${playerId}`);
  const record = await db.coachingObjectiveRecord.create({
    data: {
      workspaceId,
      playerId: player.id,
      title: input.title.trim(),
      owner: (input.owner ?? "Coach").trim() || "Coach",
      target: (input.target ?? "").trim(),
      dueDate: input.dueDate ?? null,
    },
  });
  return toObjectiveDto(record);
}

export interface UpdateObjectiveInput {
  title?: string;
  owner?: string;
  status?: ObjectiveStatus;
  target?: string;
  dueDate?: Date | null;
}

export async function updateObjective(objectiveId: string, patch: UpdateObjectiveInput): Promise<ObjectiveDto> {
  const workspaceId = currentWorkspace();
  const existing = await db.coachingObjectiveRecord.findFirst({ where: { id: objectiveId, workspaceId }, select: { id: true } });
  if (!existing) throw ERRORS.notFound(`Objective ${objectiveId}`);

  const data: Prisma.CoachingObjectiveRecordUpdateInput = {};
  if (patch.title !== undefined) data.title = patch.title.trim();
  if (patch.owner !== undefined) data.owner = patch.owner.trim() || "Coach";
  if (patch.status !== undefined) data.status = patch.status;
  if (patch.target !== undefined) data.target = patch.target.trim();
  if (patch.dueDate !== undefined) data.dueDate = patch.dueDate;

  const updated = await db.coachingObjectiveRecord.update({ where: { id: existing.id }, data });
  return toObjectiveDto(updated);
}

export async function deleteObjective(objectiveId: string): Promise<void> {
  const workspaceId = currentWorkspace();
  const result = await db.coachingObjectiveRecord.deleteMany({ where: { id: objectiveId, workspaceId } });
  if (result.count === 0) throw ERRORS.notFound(`Objective ${objectiveId}`);
}

export async function listWorkspaceObjectives(): Promise<ObjectiveDto[]> {
  const workspaceId = currentWorkspace();
  const rows = await db.coachingObjectiveRecord.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "asc" },
  });
  return rows.map(toObjectiveDto);
}

export function isValidRole(role: string): role is Role {
  return (ALL_ROLES as readonly string[]).includes(role);
}
