/**
 * Self-Scout service — workspace-scoped own-team games, picks, CSV import.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { currentWorkspace } from "@/lib/auth";
import { ERRORS } from "@/domain/errors";
import { ALL_ROLES, type Role } from "@/domain/types";
import { getChampion } from "@/fixtures/champions";

export const SELF_SCOUT_SOURCES = ["official", "scrim", "manual"] as const;
export type SelfScoutSource = (typeof SELF_SCOUT_SOURCES)[number];
export const SELF_SCOUT_RESULTS = ["win", "loss"] as const;
export type SelfScoutResult = (typeof SELF_SCOUT_RESULTS)[number];

export const CSV_HEADER = "gameId,date,source,opponent,result,playerId,championId,role";
const CSV_COLUMNS = CSV_HEADER.split(",");
export const CSV_MAX_BYTES = 512_000;
export const CSV_MAX_ROWS = 10_000;
export const CSV_MAX_GAMES = 1_000;

export interface SelfScoutPick {
  playerId: string;
  championId: string;
  role: Role;
  result: SelfScoutResult;
}

export interface SelfScoutGameDto {
  id: string;
  date: string;
  source: SelfScoutSource;
  opponent: string;
  result: SelfScoutResult | null;
  notes: string;
  picks: SelfScoutPick[];
  createdAt: string;
  updatedAt: string;
}

type GameRecord = {
  id: string;
  date: string;
  source: string;
  opponent: string;
  result: string | null;
  notes: string;
  picksJson: string;
  createdAt: Date;
  updatedAt: Date;
};

function parsePicks(json: string): SelfScoutPick[] {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item): SelfScoutPick[] => {
      if (!item || typeof item !== "object") return [];
      const row = item as Record<string, unknown>;
      if (
        typeof row.playerId !== "string" ||
        typeof row.championId !== "string" ||
        typeof row.role !== "string" ||
        typeof row.result !== "string"
      ) {
        return [];
      }
      if (!(ALL_ROLES as readonly string[]).includes(row.role)) return [];
      if (!(SELF_SCOUT_RESULTS as readonly string[]).includes(row.result)) return [];
      return [
        {
          playerId: row.playerId,
          championId: row.championId,
          role: row.role as Role,
          result: row.result as SelfScoutResult,
        },
      ];
    });
  } catch {
    return [];
  }
}

function toGameDto(record: GameRecord): SelfScoutGameDto {
  return {
    id: record.id,
    date: record.date,
    source: record.source as SelfScoutSource,
    opponent: record.opponent,
    result: record.result as SelfScoutResult | null,
    notes: record.notes,
    picks: parsePicks(record.picksJson),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isSource(value: string): value is SelfScoutSource {
  return (SELF_SCOUT_SOURCES as readonly string[]).includes(value);
}

function isResult(value: string): value is SelfScoutResult {
  return (SELF_SCOUT_RESULTS as readonly string[]).includes(value);
}

function isRole(value: string): value is Role {
  return (ALL_ROLES as readonly string[]).includes(value);
}

export interface SelfScoutFilters {
  playerId?: string;
  from?: string;
  to?: string;
  source?: SelfScoutSource;
}

export async function listSelfScoutGames(filters: SelfScoutFilters = {}): Promise<SelfScoutGameDto[]> {
  const workspaceId = currentWorkspace();
  const where: Prisma.SelfScoutGameRecordWhereInput = { workspaceId };
  if (filters.source) where.source = filters.source;
  if (filters.from || filters.to) {
    where.date = {
      ...(filters.from ? { gte: filters.from } : {}),
      ...(filters.to ? { lte: filters.to } : {}),
    };
  }
  const rows = await db.selfScoutGameRecord.findMany({
    where,
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
  const games = rows.map(toGameDto);
  return filters.playerId ? games.filter((game) => game.picks.some((pick) => pick.playerId === filters.playerId)) : games;
}

export interface CreateSelfScoutGameInput {
  date: string;
  source: SelfScoutSource;
  opponent?: string;
  result?: SelfScoutResult | null;
  notes?: string;
  picks: SelfScoutPick[];
}

export async function createSelfScoutGame(input: CreateSelfScoutGameInput): Promise<SelfScoutGameDto> {
  const workspaceId = currentWorkspace();
  if (!isValidIsoDate(input.date)) throw ERRORS.validation("date must be a valid YYYY-MM-DD date.", { field: "date" });
  if (!isSource(input.source)) throw ERRORS.validation("Unknown self-scout source.", { field: "source" });
  if (input.result !== undefined && input.result !== null && !isResult(input.result)) {
    throw ERRORS.validation("result must be win or loss.", { field: "result" });
  }
  if (!Array.isArray(input.picks) || input.picks.length < 1 || input.picks.length > 10) {
    throw ERRORS.validation("A game must include between 1 and 10 picks.", { field: "picks" });
  }
  const picks: SelfScoutPick[] = input.picks.map((pick, index) => {
    if (!pick.playerId || pick.playerId.trim().length === 0 || pick.playerId.length > 64) {
      throw ERRORS.validation("Invalid playerId in picks.", { field: "picks", index });
    }
    if (!getChampion(pick.championId)) {
      throw ERRORS.validation(`Unknown champion "${pick.championId}".`, { field: "championId", index });
    }
    if (!isRole(pick.role)) throw ERRORS.validation("Invalid role in picks.", { field: "role", index });
    if (!isResult(pick.result)) throw ERRORS.validation("Invalid result in picks.", { field: "result", index });
    return { playerId: pick.playerId.trim(), championId: pick.championId, role: pick.role, result: pick.result };
  });

  const record = await db.selfScoutGameRecord.create({
    data: {
      workspaceId,
      date: input.date,
      source: input.source,
      opponent: (input.opponent ?? "").trim(),
      result: input.result ?? null,
      notes: (input.notes ?? "").trim(),
      picksJson: JSON.stringify(picks),
    },
  });
  return toGameDto(record);
}

export async function deleteSelfScoutGame(gameId: string): Promise<void> {
  const workspaceId = currentWorkspace();
  const result = await db.selfScoutGameRecord.deleteMany({ where: { id: gameId, workspaceId } });
  if (result.count === 0) throw ERRORS.notFound(`Self-scout game ${gameId}`);
}

export interface CsvImportResult {
  importedGames: number;
  importedPicks: number;
  skippedGames: number;
}

interface CsvGroup {
  gameId: string;
  date: string;
  source: SelfScoutSource;
  opponent: string;
  result: SelfScoutResult;
  picks: SelfScoutPick[];
}

/**
 * Import games from a CSV with the exact header in CSV_HEADER. All rows are
 * validated before any insert; the inserts run in one transaction.
 */
export async function importSelfScoutCsv(csv: string): Promise<CsvImportResult> {
  const workspaceId = currentWorkspace();
  if (Buffer.byteLength(csv, "utf8") > CSV_MAX_BYTES) {
    throw ERRORS.validation("CSV import exceeds 512 KB.", { maxBytes: CSV_MAX_BYTES });
  }
  const lines = csv
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) throw ERRORS.validation("CSV import is empty.", { expectedHeader: CSV_HEADER });

  const header = lines[0].split(",").map((cell) => cell.trim());
  if (header.length !== CSV_COLUMNS.length || header.some((cell, index) => cell !== CSV_COLUMNS[index])) {
    throw ERRORS.validation(`CSV header must be exactly: ${CSV_HEADER}`, { expectedHeader: CSV_HEADER });
  }
  const dataLines = lines.slice(1);
  if (dataLines.length === 0) throw ERRORS.validation("CSV must contain at least one data row.", { header: CSV_HEADER });
  if (dataLines.length > CSV_MAX_ROWS) throw ERRORS.validation("CSV import exceeds 10,000 rows.", { maxRows: CSV_MAX_ROWS });

  const groups = new Map<string, CsvGroup>();
  for (let i = 0; i < dataLines.length; i++) {
    const rowNumber = i + 2;
    const cells = dataLines[i].split(",").map((cell) => cell.trim());
    if (cells.length !== CSV_COLUMNS.length) {
      throw ERRORS.validation(`CSV row ${rowNumber} must have ${CSV_COLUMNS.length} columns.`, { row: rowNumber });
    }
    const [gameId, date, source, opponent, result, playerId, championId, role] = cells;
    if (!gameId || gameId.length > 64) throw ERRORS.validation("gameId is required (max 64 chars).", { row: rowNumber, field: "gameId" });
    if (!isValidIsoDate(date)) throw ERRORS.validation("date must be a valid YYYY-MM-DD date.", { row: rowNumber, field: "date" });
    if (!isSource(source)) throw ERRORS.validation("source must be official, scrim or manual.", { row: rowNumber, field: "source" });
    if (opponent.length > 100) throw ERRORS.validation("opponent exceeds 100 chars.", { row: rowNumber, field: "opponent" });
    if (!isResult(result)) throw ERRORS.validation("result must be win or loss.", { row: rowNumber, field: "result" });
    if (!playerId || playerId.length > 64) throw ERRORS.validation("playerId is required (max 64 chars).", { row: rowNumber, field: "playerId" });
    if (!getChampion(championId)) throw ERRORS.validation(`Unknown champion "${championId}".`, { row: rowNumber, field: "championId" });
    if (!isRole(role)) throw ERRORS.validation("role must be TOP, JUNGLE, MID, BOT or SUPPORT.", { row: rowNumber, field: "role" });

    const pick: SelfScoutPick = { playerId, championId, role, result };
    const existing = groups.get(gameId);
    if (existing) {
      if (existing.date !== date || existing.source !== source || existing.opponent !== opponent || existing.result !== result) {
        throw ERRORS.validation(
          `CSV rows for game "${gameId}" disagree on date, source, opponent or result.`,
          { row: rowNumber, gameId },
        );
      }
      existing.picks.push(pick);
    } else {
      groups.set(gameId, { gameId, date, source, opponent, result, picks: [pick] });
    }
  }

  if (groups.size > CSV_MAX_GAMES) {
    throw ERRORS.validation("CSV import exceeds 1,000 games.", { maxGames: CSV_MAX_GAMES });
  }
  const gameGroups = [...groups.values()];
  for (const group of gameGroups) {
    if (group.picks.length > 10) {
      throw ERRORS.validation(`Game "${group.gameId}" has more than 10 picks.`, { gameId: group.gameId });
    }
  }

  const totalPicks = gameGroups.reduce((sum, group) => sum + group.picks.length, 0);
  await db.$transaction(async (tx) => {
    for (const group of gameGroups) {
      await tx.selfScoutGameRecord.create({
        data: {
          workspaceId,
          date: group.date,
          source: group.source,
          opponent: group.opponent,
          result: group.result,
          notes: "",
          picksJson: JSON.stringify(group.picks),
        },
      });
    }
  });
  return { importedGames: gameGroups.length, importedPicks: totalPicks, skippedGames: 0 };
}
