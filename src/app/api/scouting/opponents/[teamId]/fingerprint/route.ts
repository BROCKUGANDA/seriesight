import type { NextRequest } from "next/server";
import { ok, handler, parseQuery } from "@/lib/api/respond";
import { z } from "zod";
import { getOpponentFingerprint } from "@/services/scouting";

export const dynamic = "force-dynamic";

const filtersSchema = z.object({
  tournamentId: z.string().optional(),
  patch: z.string().optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  gameNumber: z.coerce.number().int().min(1).max(5).optional(),
});

export const GET = handler(async (req: NextRequest, { params }: { params: Promise<{ teamId: string }> }) => {
  const { teamId } = await params;
  const filters = parseQuery(req, filtersSchema);
  return ok(await getOpponentFingerprint(teamId, filters), req);
});
