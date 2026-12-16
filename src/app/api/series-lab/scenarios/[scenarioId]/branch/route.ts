import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { branchScenario } from "@/services/scenarios";

export const dynamic = "force-dynamic";

const branchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  gameNumber: z.number().int().min(1).max(5),
  removeChampionId: z.string().trim().min(1).max(60),
  addChampionId: z.string().trim().min(1).max(60),
  role: z.enum(["TOP", "JUNGLE", "MID", "BOT", "SUPPORT"]).optional(),
});

type Context = { params: Promise<{ scenarioId: string }> };

export const POST = handler(async (req: NextRequest, { params }: Context) => {
  const { scenarioId } = await params;
  const body = await parseBody(req, branchSchema);
  const scenario = await branchScenario(scenarioId, body);
  return ok({ scenario }, req, { created: true });
});
