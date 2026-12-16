import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { createPracticeSession, listPracticeSessions, SESSION_KINDS } from "@/services/practice";

export const dynamic = "force-dynamic";

const dateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD")
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), "date must be a valid calendar date");

const timeSchema = z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "time must be HH:MM (24h)");

const createSchema = z.object({
  kind: z.enum(SESSION_KINDS),
  date: dateSchema,
  time: timeSchema,
  opponent: z.string().trim().max(100).optional(),
  focus: z.string().trim().max(200).optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const GET = handler(async (req: NextRequest) => {
  return ok({ sessions: await listPracticeSessions() }, req);
});

export const POST = handler(async (req: NextRequest) => {
  const body = await parseBody(req, createSchema);
  const session = await createPracticeSession(body);
  return ok({ session }, req, { created: true });
});
