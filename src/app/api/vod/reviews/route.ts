import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { createVodReview, isValidVideoRef, listVodReviews, VOD_REVIEW_STATUSES } from "@/services/vod";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  title: z.string().trim().min(1).max(160),
  videoRef: z
    .string()
    .trim()
    .min(3)
    .max(2048)
    .refine((value) => isValidVideoRef(value), "videoRef must be an http(s) URL or a short local reference"),
  gameContext: z.string().trim().max(200).optional(),
  status: z.enum(VOD_REVIEW_STATUSES).optional(),
});

export const GET = handler(async (req: NextRequest) => {
  return ok({ reviews: await listVodReviews() }, req);
});

export const POST = handler(async (req: NextRequest) => {
  const body = await parseBody(req, createSchema);
  const review = await createVodReview(body);
  return ok({ review }, req, { created: true });
});
