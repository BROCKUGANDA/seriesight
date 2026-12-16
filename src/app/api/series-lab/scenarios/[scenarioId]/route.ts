import { NextRequest } from "next/server";
import { handler, ok } from "@/lib/api/respond";
import { deleteScenario } from "@/services/scenarios";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ scenarioId: string }> };

export const DELETE = handler(async (req: NextRequest, { params }: Context) => {
  const { scenarioId } = await params;
  await deleteScenario(scenarioId);
  return ok({ removed: true }, req);
});
