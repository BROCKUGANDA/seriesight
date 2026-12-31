import { NextRequest } from "next/server";
import { ok, handler, parseBody } from "@/lib/api/respond";
import { z } from "zod";
import { startNextGame } from "@/services/draft";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ expectedStateVersion: z.number().int().min(1) });

/**
 * PRD J1 name for simulating the next game. Delegates to the same guarded
 * transition as /next-game: completed current game opens the next game with
 * sides swapped and Fearless restrictions inherited.
 */
export const POST = handler(async (req: NextRequest, { params }: { params: Promise<{ sessionId: string }> }) => {
  const { sessionId } = await params;
  const body = await parseBody(req, bodySchema);
  const result = await startNextGame(sessionId, body.expectedStateVersion);
  return ok(result, req, { stateVersion: result.session.stateVersion });
});
