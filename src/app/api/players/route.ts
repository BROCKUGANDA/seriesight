import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { AVAILABILITIES, createPlayer, listPlayers } from "@/services/roster";

export const dynamic = "force-dynamic";

const roleSchema = z.enum(["TOP", "JUNGLE", "MID", "BOT", "SUPPORT"]);

const createSchema = z.object({
  playerKey: z.string().trim().min(1).max(64),
  handle: z.string().trim().min(1).max(80),
  role: roleSchema,
  form: z.number().int().min(0).max(100).nullable().optional(),
  confidence: z.number().int().min(0).max(100).nullable().optional(),
  availability: z.enum(AVAILABILITIES).optional(),
  champions: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const GET = handler(async (req: NextRequest) => {
  return ok({ players: await listPlayers() }, req);
});

export const POST = handler(async (req: NextRequest) => {
  const body = await parseBody(req, createSchema);
  const player = await createPlayer(body);
  return ok({ player }, req, { created: true });
});
