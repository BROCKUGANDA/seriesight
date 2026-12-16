import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { deleteVodAnnotation, updateVodAnnotation, VOD_ANNOTATION_CATEGORIES, VOD_MAX_TIMESTAMP_MS } from "@/services/vod";

export const dynamic = "force-dynamic";

const patchSchema = z
  .object({
    timestampMs: z.number().int().min(0).max(VOD_MAX_TIMESTAMP_MS).optional(),
    category: z.enum(VOD_ANNOTATION_CATEGORIES).optional(),
    content: z.string().trim().min(1).max(2000).optional(),
    evidenceId: z.string().trim().max(64).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");

type Context = { params: Promise<{ annotationId: string }> };

export const PATCH = handler(async (req: NextRequest, { params }: Context) => {
  const { annotationId } = await params;
  const body = await parseBody(req, patchSchema);
  const annotation = await updateVodAnnotation(annotationId, body);
  return ok({ annotation }, req);
});

export const DELETE = handler(async (req: NextRequest, { params }: Context) => {
  const { annotationId } = await params;
  await deleteVodAnnotation(annotationId);
  return ok({ removed: true }, req);
});
