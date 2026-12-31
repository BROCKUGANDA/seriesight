import type { NextRequest } from "next/server";
import { ok, handler, parseQuery } from "@/lib/api/respond";
import { z } from "zod";
import { runRecommendationBacktest } from "@/services/backtest";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  teamId: z.string().min(2).max(40).optional(),
  topK: z.coerce.number().int().min(1).max(5).default(3),
  minPriorDraftGames: z.coerce.number().int().min(1).max(50).default(4),
});

export const GET = handler(async (req: NextRequest) => {
  const query = parseQuery(req, querySchema);
  return ok(runRecommendationBacktest(query), req);
});
