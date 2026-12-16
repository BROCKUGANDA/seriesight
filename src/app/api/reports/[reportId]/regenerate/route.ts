import { NextRequest } from "next/server";
import { handler, ok } from "@/lib/api/respond";
import { regenerateReport } from "@/services/reports";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ reportId: string }> };

export const POST = handler(async (req: NextRequest, { params }: Context) => {
  const { reportId } = await params;
  return ok({ report: await regenerateReport(reportId) }, req);
});
