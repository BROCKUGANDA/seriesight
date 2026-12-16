import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { deletePracticeSession, updatePracticeSession, SESSION_KINDS, SESSION_RESULTS, SESSION_STATUSES } from "@/services/practice";

export const dynamic = "force-dynamic";

const dateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD")
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), "date must be a valid calendar date");

const timeSchema = z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "time must be HH:MM (24h)");

const patchSchema = z
  .object({
    kind: z.enum(SESSION_KINDS).optional(),
    date: dateSchema.optional(),
    time: timeSchema.optional(),
    opponent: z.string().trim().max(100).optional(),
    focus: z.string().trim().max(200).optional(),
    status: z.enum(SESSION_STATUSES).optional(),
    result: z.enum(SESSION_RESULTS).nullable().optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");

type Context = { params: Promise<{ practiceId: string }> };

export const PATCH = handler(async (req: NextRequest, { params }: Context) => {
  const { practiceId } = await params;
  const body = await parseBody(req, patchSchema);
  const session = await updatePracticeSession(practiceId, body);
  return ok({ session }, req);
});

export const DELETE = handler(async (req: NextRequest, { params }: Context) => {
  const { practiceId } = await params;
  await deletePracticeSession(practiceId);
  return ok({ removed: true }, req);
});
