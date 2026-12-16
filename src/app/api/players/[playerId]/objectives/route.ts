import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { ERRORS } from "@/domain/errors";
import { createObjective } from "@/services/roster";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  title: z.string().trim().min(1).max(200),
  owner: z.string().trim().min(1).max(80).optional(),
  target: z.string().trim().max(200).optional(),
  dueDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "dueDate must be YYYY-MM-DD").nullable().optional(),
});

type Context = { params: Promise<{ playerId: string }> };

export const POST = handler(async (req: NextRequest, { params }: Context) => {
  const { playerId } = await params;
  const body = await parseBody(req, createSchema);
  let dueDate: Date | null | undefined;
  if (body.dueDate === null || body.dueDate === "") {
    dueDate = null;
  } else if (body.dueDate !== undefined) {
    dueDate = new Date(`${body.dueDate}T00:00:00.000Z`);
    if (Number.isNaN(dueDate.getTime())) throw ERRORS.validation("dueDate must be a valid date.");
  }
  const objective = await createObjective(playerId, {
    title: body.title,
    owner: body.owner,
    target: body.target,
    dueDate,
  });
  return ok({ objective }, req, { created: true });
});
