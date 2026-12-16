import { NextRequest } from "next/server";
import { handler, ok } from "@/lib/api/respond";
import { riskForSession } from "@/services/draft";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ sessionId: string }> };

export const GET = handler(async (req: NextRequest, { params }: Context) => {
  const { sessionId } = await params;
  const risk = await riskForSession(sessionId);
  return ok(risk, req);
});
