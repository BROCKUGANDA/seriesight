import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { deleteVodReview, isValidVideoRef, updateVodReview, VOD_REVIEW_STATUSES } from "@/services/vod";

export const dynamic = "force-dynamic";

const patchSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    videoRef: z
      .string()
      .trim()
      .min(3)
      .max(2048)
      .refine((value) => isValidVideoRef(value), "videoRef must be an http(s) URL or a short local reference")
      .optional(),
    gameContext: z.string().trim().max(200).optional(),
    status: z.enum(VOD_REVIEW_STATUSES).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");

type Context = { params: Promise<{ reviewId: string }> };

export const PATCH = handler(async (req: NextRequest, { params }: Context) => {
  const { reviewId } = await params;
  const body = await parseBody(req, patchSchema);
  const review = await updateVodReview(reviewId, body);
  return ok({ review }, req);
});

export const DELETE = handler(async (req: NextRequest, { params }: Context) => {
  const { reviewId } = await params;
  await deleteVodReview(reviewId);
  return ok({ removed: true }, req);
});
