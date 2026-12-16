import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { deleteReport, getReport, updateReport } from "@/services/reports";

export const dynamic = "force-dynamic";

const patchSchema = z
  .object({
    title: z.string().trim().min(2).max(160).optional(),
    status: z.enum(["draft", "approved"]).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");

type Context = { params: Promise<{ reportId: string }> };

export const GET = handler(async (req: NextRequest, { params }: Context) => {
  const { reportId } = await params;
  return ok({ report: await getReport(reportId) }, req);
});

export const PATCH = handler(async (req: NextRequest, { params }: Context) => {
  const { reportId } = await params;
  const body = await parseBody(req, patchSchema);
  return ok({ report: await updateReport(reportId, body) }, req);
});

export const DELETE = handler(async (req: NextRequest, { params }: Context) => {
  const { reportId } = await params;
  await deleteReport(reportId);
  return ok({ removed: true }, req);
});
