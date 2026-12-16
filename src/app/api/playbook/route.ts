import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { createStrategy, listStrategies, STRATEGY_CATEGORIES, STRATEGY_STATUSES } from "@/services/playbook";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.enum(STRATEGY_CATEGORIES),
  status: z.enum(STRATEGY_STATUSES).optional(),
  comp: z.string().trim().min(2).max(300),
  winCondition: z.string().trim().max(500).optional(),
  keyTimings: z.string().trim().max(500).optional(),
  steps: z.array(z.string().trim().max(300)).max(20).optional(),
  tags: z.array(z.string().trim().max(50)).max(10).optional(),
});

export const GET = handler(async (req: NextRequest) => {
  return ok({ strategies: await listStrategies() }, req);
});

export const POST = handler(async (req: NextRequest) => {
  const body = await parseBody(req, createSchema);
  const strategy = await createStrategy(body);
  return ok({ strategy }, req, { created: true });
});
