import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody, parseQuery } from "@/lib/api/respond";
import { createRootScenario, listScenarios } from "@/services/scenarios";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  sessionId: z.string().min(6).max(64),
});

const createSchema = z.object({
  sessionId: z.string().min(6).max(64),
  baseGameNumber: z.number().int().min(1).max(5).optional(),
});

export const GET = handler(async (req: NextRequest) => {
  const query = parseQuery(req, querySchema);
  return ok({ scenarios: await listScenarios(query.sessionId) }, req);
});

export const POST = handler(async (req: NextRequest) => {
  const body = await parseBody(req, createSchema);
  const scenario = await createRootScenario(body);
  return ok({ scenario }, req, { created: true });
});
