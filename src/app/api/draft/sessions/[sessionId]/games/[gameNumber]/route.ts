/**
 * Game notes — PATCH /api/draft/sessions/[sessionId]/games/[gameNumber]
 * Persists the coach's strategy notes for one game in the series board.
 */
import type { NextRequest } from "next/server";
import { ok, handler, parseBody } from "@/lib/api/respond";
import { z } from "zod";
import { ERRORS } from "@/domain/errors";
import { updateGameNotes } from "@/services/draft";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  notes: z.string().max(2000),
  expectedStateVersion: z.number().int().min(1),
});

export const PATCH = handler(async (req: NextRequest, { params }: { params: Promise<{ sessionId: string; gameNumber: string }> }) => {
  const { sessionId, gameNumber } = await params;
  const game = Number(gameNumber);
  if (!Number.isInteger(game) || game < 1) {
    throw ERRORS.validation("Game number must be a positive integer.", { gameNumber });
  }
  const body = await parseBody(req, bodySchema);
  const session = await updateGameNotes(sessionId, { gameNumber: game, notes: body.notes.trim(), expectedStateVersion: body.expectedStateVersion });
  return ok({ session }, req, { stateVersion: session.stateVersion });
});
