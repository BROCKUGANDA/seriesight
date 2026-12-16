import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { AVAILABILITIES, deletePlayer, updatePlayer } from "@/services/roster";

export const dynamic = "force-dynamic";

const roleSchema = z.enum(["TOP", "JUNGLE", "MID", "BOT", "SUPPORT"]);

const patchSchema = z
  .object({
    handle: z.string().trim().min(1).max(80).optional(),
    role: roleSchema.optional(),
    form: z.number().int().min(0).max(100).nullable().optional(),
    confidence: z.number().int().min(0).max(100).nullable().optional(),
    availability: z.enum(AVAILABILITIES).optional(),
    champions: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");

type Context = { params: Promise<{ playerId: string }> };

export const PATCH = handler(async (req: NextRequest, { params }: Context) => {
  const { playerId } = await params;
  const body = await parseBody(req, patchSchema);
  const player = await updatePlayer(playerId, body);
  return ok({ player }, req);
});

export const DELETE = handler(async (req: NextRequest, { params }: Context) => {
  const { playerId } = await params;
  await deletePlayer(playerId);
  return ok({ removed: true }, req);
});
