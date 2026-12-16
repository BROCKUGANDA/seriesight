import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { REPORT_TYPES } from "@/domain/reports/builders";
import { createReport, listReports } from "@/services/reports";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  type: z.enum(REPORT_TYPES),
  title: z.string().trim().min(2).max(160),
  subjectId: z.string().trim().min(1).max(120).optional(),
});

export const GET = handler(async (req: NextRequest) => {
  return ok({ reports: await listReports() }, req);
});

export const POST = handler(async (req: NextRequest) => {
  const body = await parseBody(req, createSchema);
  const report = await createReport(body);
  return ok({ report }, req, { created: true });
});
