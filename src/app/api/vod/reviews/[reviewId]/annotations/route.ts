import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { createVodAnnotation, listVodAnnotations, VOD_ANNOTATION_CATEGORIES, VOD_MAX_TIMESTAMP_MS } from "@/services/vod";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  timestampMs: z.number().int().min(0).max(VOD_MAX_TIMESTAMP_MS),
  category: z.enum(VOD_ANNOTATION_CATEGORIES),
  content: z.string().trim().min(1).max(2000),
  evidenceId: z.string().trim().max(64).optional(),
});

type Context = { params: Promise<{ reviewId: string }> };

export const GET = handler(async (req: NextRequest, { params }: Context) => {
  const { reviewId } = await params;
  return ok({ annotations: await listVodAnnotations(reviewId) }, req);
});

export const POST = handler(async (req: NextRequest, { params }: Context) => {
  const { reviewId } = await params;
  const body = await parseBody(req, createSchema);
  const annotation = await createVodAnnotation(reviewId, body);
  return ok({ annotation }, req, { created: true });
});
