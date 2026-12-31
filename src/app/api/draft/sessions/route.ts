import { NextRequest } from "next/server";
import { ok, handler, parseBody } from "@/lib/api/respond";
import { z } from "zod";
import { createSession, listSessions } from "@/services/draft";

export const dynamic = "force-dynamic";

export const GET = handler(async (req) => {
  const sessions = await listSessions(15);
  return ok(sessions, req);
});

const createSchema = z.object({
  opponentTeamId: z.string().min(2).max(64),
  ourTeamId: z.string().min(2).max(64).optional(),
  format: z.enum(["BO1", "BO3", "BO5"]),
  rulesetId: z.string().min(3).max(40).optional(),
  customSequence: z.array(z.object({
    order: z.number().int().min(1).max(40).optional(),
    type: z.enum(["ban", "pick"]),
    side: z.enum(["BLUE", "RED"]),
    phase: z.enum(["BAN_PHASE_1", "PICK_PHASE_1", "BAN_PHASE_2", "PICK_PHASE_2"]),
  })).min(1).max(40).optional(),
  rulesetName: z.string().min(1).max(80).optional(),
  pool: z.array(z.string().min(1).max(40)).min(20).max(200).optional(),
  modeOverride: z.enum(["none", "hard", "soft"]).optional(),
  scopeOverride: z.enum(["both", "own"]).optional(),
  restrictPicks: z.boolean().optional(),
  restrictBans: z.boolean().optional(),
  restrictionsReset: z.enum(["per_series", "per_game"]).optional(),
  ourSide: z.enum(["BLUE", "RED"]).optional(),
  tournamentId: z.string().optional().nullable(),
  patch: z.string().optional(),
}).superRefine((value, ctx) => {
  if (!value.rulesetId && !value.customSequence) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Provide rulesetId or customSequence.", path: ["rulesetId"] });
  }
});

export const POST = handler(async (req: NextRequest) => {
  const body = await parseBody(req, createSchema);
  const customSequence = body.customSequence?.map((slot, index) => ({
    ...slot,
    order: slot.order ?? index + 1,
  }));
  const session = await createSession({ ...body, customSequence });
  return ok(session, req, { created: true });
});
