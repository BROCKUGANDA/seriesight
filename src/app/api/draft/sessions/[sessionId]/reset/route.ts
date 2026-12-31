import { NextRequest } from "next/server";
import { ok, handler, parseBody } from "@/lib/api/respond";
import { z } from "zod";
import { resetGame, resetSeries } from "@/services/draft";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  expectedStateVersion: z.number().int().min(1),
  scope: z.enum(["game", "series"]).optional(),
});

/** Reset the current game to an empty board (undo history is discarded). */
export const POST = handler(async (req: NextRequest, { params }: { params: Promise<{ sessionId: string }> }) => {
  const { sessionId } = await params;
  const body = await parseBody(req, bodySchema);
  const result = body.scope === "series"
    ? await resetSeries(sessionId, body.expectedStateVersion)
    : await resetGame(sessionId, body.expectedStateVersion);
  return ok(result, req, { stateVersion: result.session.stateVersion });
});
