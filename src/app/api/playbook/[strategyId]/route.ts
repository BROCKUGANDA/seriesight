import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { deleteStrategy, updateStrategy, STRATEGY_CATEGORIES, STRATEGY_STATUSES } from "@/services/playbook";

export const dynamic = "force-dynamic";

const patchSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    category: z.enum(STRATEGY_CATEGORIES).optional(),
    status: z.enum(STRATEGY_STATUSES).optional(),
    comp: z.string().trim().min(2).max(300).optional(),
    winCondition: z.string().trim().max(500).optional(),
    keyTimings: z.string().trim().max(500).optional(),
    steps: z.array(z.string().trim().max(300)).max(20).optional(),
    tags: z.array(z.string().trim().max(50)).max(10).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");

type Context = { params: Promise<{ strategyId: string }> };

export const PATCH = handler(async (req: NextRequest, { params }: Context) => {
  const { strategyId } = await params;
  const body = await parseBody(req, patchSchema);
  const strategy = await updateStrategy(strategyId, body);
  return ok({ strategy }, req);
});

export const DELETE = handler(async (req: NextRequest, { params }: Context) => {
  const { strategyId } = await params;
  await deleteStrategy(strategyId);
  return ok({ removed: true }, req);
});
