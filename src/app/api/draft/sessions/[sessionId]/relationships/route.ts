import type { NextRequest } from "next/server";
import { ok, handler } from "@/lib/api/respond";
import { getDraftRelationships } from "@/services/relationships";

export const dynamic = "force-dynamic";

export const GET = handler(async (req: NextRequest, { params }: { params: Promise<{ sessionId: string }> }) => {
  const { sessionId } = await params;
  return ok(await getDraftRelationships(sessionId), req);
});
