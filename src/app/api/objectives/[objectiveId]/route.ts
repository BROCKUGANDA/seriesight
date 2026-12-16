import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { ERRORS } from "@/domain/errors";
import { deleteObjective, updateObjective } from "@/services/roster";

export const dynamic = "force-dynamic";

const patchSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    owner: z.string().trim().min(1).max(80).optional(),
    status: z.enum(["open", "done"]).optional(),
    target: z.string().trim().max(200).optional(),
    dueDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "dueDate must be YYYY-MM-DD").nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");

type Context = { params: Promise<{ objectiveId: string }> };

export const PATCH = handler(async (req: NextRequest, { params }: Context) => {
  const { objectiveId } = await params;
  const body = await parseBody(req, patchSchema);
  let dueDate: Date | null | undefined;
  if (body.dueDate === null || body.dueDate === "") {
    dueDate = null;
  } else if (body.dueDate !== undefined) {
    dueDate = new Date(`${body.dueDate}T00:00:00.000Z`);
    if (Number.isNaN(dueDate.getTime())) throw ERRORS.validation("dueDate must be a valid date.");
  }
  const objective = await updateObjective(objectiveId, {
    title: body.title,
    owner: body.owner,
    status: body.status,
    target: body.target,
    dueDate,
  });
  return ok({ objective }, req);
});

export const DELETE = handler(async (req: NextRequest, { params }: Context) => {
  const { objectiveId } = await params;
  await deleteObjective(objectiveId);
  return ok({ removed: true }, req);
});
