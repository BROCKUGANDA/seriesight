import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { answerEvidenceQuestion } from "@/services/analyst";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  question: z.string().trim().min(2).max(500),
  teamId: z.string().trim().min(1).max(64).optional(),
});

export const POST = handler(async (req: NextRequest) => {
  const body = await parseBody(req, bodySchema);
  const result = await answerEvidenceQuestion(body.question, body.teamId);
  return ok(result, req);
});
