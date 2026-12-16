/**
 * VOD Review service — workspace-scoped review metadata, timestamped
 * annotations and optional evidence links. No video is fetched or stored.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { currentWorkspace, identityContext } from "@/lib/auth";
import { ERRORS } from "@/domain/errors";
import { getEvidence } from "@/services/evidence";

export const VOD_ANNOTATION_CATEGORIES = ["note", "objective", "draft", "evidence"] as const;
export type VodAnnotationCategory = (typeof VOD_ANNOTATION_CATEGORIES)[number];
export const VOD_REVIEW_STATUSES = ["open", "reviewed", "archived"] as const;
export type VodReviewStatus = (typeof VOD_REVIEW_STATUSES)[number];

export const VOD_MAX_TIMESTAMP_MS = 21_600_000;
const VIDEO_REF_MAX_LENGTH = 2048;
const LOCAL_REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/;

/**
 * Accepts an http(s) URL or a short local reference. Rejects other schemes
 * (javascript:, data:, file:) and oversized strings. Never fetched server-side.
 */
export function isValidVideoRef(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length < 3 || trimmed.length > VIDEO_REF_MAX_LENGTH) return false;
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(trimmed);
  if (scheme) {
    if (!/^https?$/i.test(scheme[1])) return false;
    try {
      const url = new URL(trimmed);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }
  return LOCAL_REF_PATTERN.test(trimmed);
}

export interface VodAnnotationDto {
  id: string;
  reviewId: string;
  timestampMs: number;
  category: VodAnnotationCategory;
  content: string;
  evidenceId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VodReviewDto {
  id: string;
  title: string;
  videoRef: string;
  sourceType: string;
  gameContext: string;
  status: VodReviewStatus;
  annotationCount: number;
  createdAt: string;
  updatedAt: string;
}

type AnnotationRecord = {
  id: string;
  reviewId: string;
  timestampMs: number;
  category: string;
  content: string;
  evidenceId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type ReviewRecord = {
  id: string;
  title: string;
  videoRef: string;
  sourceType: string;
  gameContext: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  annotations?: { id: string }[];
  _count?: { annotations: number };
};

function toAnnotationDto(record: AnnotationRecord): VodAnnotationDto {
  return {
    id: record.id,
    reviewId: record.reviewId,
    timestampMs: record.timestampMs,
    category: record.category as VodAnnotationCategory,
    content: record.content,
    evidenceId: record.evidenceId,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function toReviewDto(record: ReviewRecord): VodReviewDto {
  return {
    id: record.id,
    title: record.title,
    videoRef: record.videoRef,
    sourceType: record.sourceType,
    gameContext: record.gameContext,
    status: record.status as VodReviewStatus,
    annotationCount: record._count?.annotations ?? record.annotations?.length ?? 0,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function assertAnnotationFields(input: {
  timestampMs?: number;
  category?: string;
  content?: string;
}): void {
  if (input.timestampMs !== undefined) {
    if (!Number.isInteger(input.timestampMs) || input.timestampMs < 0 || input.timestampMs > VOD_MAX_TIMESTAMP_MS) {
      throw ERRORS.validation("timestampMs must be an integer between 0 and 21600000.", { field: "timestampMs" });
    }
  }
  if (input.category !== undefined) {
    if (!(VOD_ANNOTATION_CATEGORIES as readonly string[]).includes(input.category)) {
      throw ERRORS.validation("Unknown annotation category.", { field: "category" });
    }
  }
  if (input.content !== undefined) {
    const trimmed = input.content.trim();
    if (trimmed.length < 1 || trimmed.length > 2000) {
      throw ERRORS.validation("content must be 1..2000 characters.", { field: "content" });
    }
  }
}

function assertEvidenceExists(evidenceId: string): void {
  if (!getEvidence(evidenceId)) {
    throw ERRORS.validation("Unknown evidence record id.", { evidenceId });
  }
}

export async function listVodReviews(): Promise<VodReviewDto[]> {
  const workspaceId = currentWorkspace();
  const rows = await db.vodReviewRecord.findMany({
    where: { workspaceId },
    include: { _count: { select: { annotations: true } } },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(toReviewDto);
}

export interface CreateVodReviewInput {
  title: string;
  videoRef: string;
  gameContext?: string;
  status?: VodReviewStatus;
}

export async function createVodReview(input: CreateVodReviewInput): Promise<VodReviewDto> {
  const workspaceId = currentWorkspace();
  if (!isValidVideoRef(input.videoRef)) {
    throw ERRORS.validation("videoRef must be an http(s) URL or a short local reference.", { field: "videoRef" });
  }
  const identity = identityContext.getStore();
  const trimmedRef = input.videoRef.trim();
  const record = await db.vodReviewRecord.create({
    data: {
      workspaceId,
      title: input.title.trim(),
      videoRef: trimmedRef,
      sourceType: /^https?:\/\//i.test(trimmedRef) ? "url" : "reference",
      gameContext: (input.gameContext ?? "").trim(),
      status: input.status ?? "open",
      createdByUserId: identity?.kind === "coach" ? identity.userId : null,
    },
    include: { _count: { select: { annotations: true } } },
  });
  return toReviewDto(record);
}

export interface UpdateVodReviewInput {
  title?: string;
  videoRef?: string;
  gameContext?: string;
  status?: VodReviewStatus;
}

export async function updateVodReview(reviewId: string, patch: UpdateVodReviewInput): Promise<VodReviewDto> {
  const workspaceId = currentWorkspace();
  const existing = await db.vodReviewRecord.findFirst({ where: { id: reviewId, workspaceId }, select: { id: true } });
  if (!existing) throw ERRORS.notFound(`VOD review ${reviewId}`);
  if (patch.videoRef !== undefined && !isValidVideoRef(patch.videoRef)) {
    throw ERRORS.validation("videoRef must be an http(s) URL or a short local reference.", { field: "videoRef" });
  }

  const data: Prisma.VodReviewRecordUpdateInput = {};
  if (patch.title !== undefined) data.title = patch.title.trim();
  if (patch.videoRef !== undefined) {
    const trimmed = patch.videoRef.trim();
    data.videoRef = trimmed;
    data.sourceType = /^https?:\/\//i.test(trimmed) ? "url" : "reference";
  }
  if (patch.gameContext !== undefined) data.gameContext = patch.gameContext.trim();
  if (patch.status !== undefined) data.status = patch.status;

  const updated = await db.vodReviewRecord.update({
    where: { id: existing.id },
    data,
    include: { _count: { select: { annotations: true } } },
  });
  return toReviewDto(updated);
}

export async function deleteVodReview(reviewId: string): Promise<void> {
  const workspaceId = currentWorkspace();
  const result = await db.vodReviewRecord.deleteMany({ where: { id: reviewId, workspaceId } });
  if (result.count === 0) throw ERRORS.notFound(`VOD review ${reviewId}`);
}

export async function listVodAnnotations(reviewId: string): Promise<VodAnnotationDto[]> {
  const workspaceId = currentWorkspace();
  const review = await db.vodReviewRecord.findFirst({ where: { id: reviewId, workspaceId }, select: { id: true } });
  if (!review) throw ERRORS.notFound(`VOD review ${reviewId}`);
  const rows = await db.vodAnnotationRecord.findMany({
    where: { reviewId: review.id, workspaceId },
    orderBy: { timestampMs: "asc" },
  });
  return rows.map(toAnnotationDto);
}

export interface CreateVodAnnotationInput {
  timestampMs: number;
  category: VodAnnotationCategory;
  content: string;
  evidenceId?: string | null;
}

export async function createVodAnnotation(reviewId: string, input: CreateVodAnnotationInput): Promise<VodAnnotationDto> {
  const workspaceId = currentWorkspace();
  const review = await db.vodReviewRecord.findFirst({ where: { id: reviewId, workspaceId }, select: { id: true } });
  if (!review) throw ERRORS.notFound(`VOD review ${reviewId}`);
  assertAnnotationFields(input);
  const evidenceId = input.evidenceId?.trim() || null;
  if (evidenceId) assertEvidenceExists(evidenceId);

  const record = await db.vodAnnotationRecord.create({
    data: {
      workspaceId,
      reviewId: review.id,
      timestampMs: input.timestampMs,
      category: input.category,
      content: input.content.trim(),
      evidenceId,
    },
  });
  return toAnnotationDto(record);
}

export interface UpdateVodAnnotationInput {
  timestampMs?: number;
  category?: VodAnnotationCategory;
  content?: string;
  evidenceId?: string | null;
}

export async function updateVodAnnotation(annotationId: string, patch: UpdateVodAnnotationInput): Promise<VodAnnotationDto> {
  const workspaceId = currentWorkspace();
  const existing = await db.vodAnnotationRecord.findFirst({ where: { id: annotationId, workspaceId }, select: { id: true } });
  if (!existing) throw ERRORS.notFound(`VOD annotation ${annotationId}`);
  assertAnnotationFields(patch);

  const data: Prisma.VodAnnotationRecordUpdateInput = {};
  if (patch.timestampMs !== undefined) data.timestampMs = patch.timestampMs;
  if (patch.category !== undefined) data.category = patch.category;
  if (patch.content !== undefined) data.content = patch.content.trim();
  if (patch.evidenceId !== undefined) {
    const evidenceId = patch.evidenceId?.trim() || null;
    if (evidenceId) assertEvidenceExists(evidenceId);
    data.evidenceId = evidenceId;
  }

  const updated = await db.vodAnnotationRecord.update({ where: { id: existing.id }, data });
  return toAnnotationDto(updated);
}

export async function deleteVodAnnotation(annotationId: string): Promise<void> {
  const workspaceId = currentWorkspace();
  const result = await db.vodAnnotationRecord.deleteMany({ where: { id: annotationId, workspaceId } });
  if (result.count === 0) throw ERRORS.notFound(`VOD annotation ${annotationId}`);
}
