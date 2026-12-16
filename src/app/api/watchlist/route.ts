import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { listWatchlist, upsertWatchlistItem } from "@/services/watchlist";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  teamId: z.string().trim().min(1).max(32),
  label: z.string().trim().min(1).max(80),
});

export const GET = handler(async (req: NextRequest) => {
  return ok({ watchlist: await listWatchlist() }, req);
});

export const POST = handler(async (req: NextRequest) => {
  const body = await parseBody(req, createSchema);
  const item = await upsertWatchlistItem(body.teamId, body.label);
  return ok({ item }, req, { created: true });
});
