import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody, parseQuery } from "@/lib/api/respond";
import { getChampion } from "@/fixtures/champions";
import {
  createSelfScoutGame,
  isValidIsoDate,
  listSelfScoutGames,
  SELF_SCOUT_RESULTS,
  SELF_SCOUT_SOURCES,
} from "@/services/self-scout";
import type { Role } from "@/domain/types";

export const dynamic = "force-dynamic";

const dateSchema = z
  .string()
  .trim()
  .refine((value) => isValidIsoDate(value), "date must be a valid YYYY-MM-DD date");

const querySchema = z.object({
  playerId: z.string().trim().min(1).max(64).optional(),
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  source: z.enum(SELF_SCOUT_SOURCES).optional(),
});

const pickSchema = z.object({
  playerId: z.string().trim().min(1).max(64),
  championId: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .refine((id) => getChampion(id) !== undefined, "Unknown champion id"),
  role: z.enum(["TOP", "JUNGLE", "MID", "BOT", "SUPPORT"]),
  result: z.enum(SELF_SCOUT_RESULTS),
});

const createSchema = z.object({
  date: dateSchema,
  source: z.enum(SELF_SCOUT_SOURCES),
  opponent: z.string().trim().max(100).optional(),
  result: z.enum(SELF_SCOUT_RESULTS).nullable().optional(),
  notes: z.string().trim().max(1000).optional(),
  picks: z.array(pickSchema).min(1).max(10),
});

export const GET = handler(async (req: NextRequest) => {
  const filters = parseQuery(req, querySchema);
  return ok({ games: await listSelfScoutGames(filters) }, req);
});

export const POST = handler(async (req: NextRequest) => {
  const body = await parseBody(req, createSchema);
  const game = await createSelfScoutGame({
    date: body.date,
    source: body.source,
    opponent: body.opponent,
    result: body.result,
    notes: body.notes,
    picks: body.picks.map((pick) => ({
      playerId: pick.playerId,
      championId: pick.championId,
      role: pick.role as Role,
      result: pick.result,
    })),
  });
  return ok({ game }, req, { created: true });
});
