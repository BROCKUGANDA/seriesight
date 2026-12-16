import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseQuery } from "@/lib/api/respond";
import { buildEvidenceGraph } from "@/services/evidence-graph";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  teamId: z.string().trim().min(1).max(64).optional(),
});

export const GET = handler(async (req: NextRequest) => {
  const query = parseQuery(req, querySchema);
  return ok(buildEvidenceGraph(query.teamId), req);
});
