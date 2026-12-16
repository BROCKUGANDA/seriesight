/**
 * Playbook service — workspace-scoped coaching strategies. Every read and
 * mutation is filtered by the session's current workspace.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { currentWorkspace, identityContext } from "@/lib/auth";
import { ERRORS } from "@/domain/errors";

export const STRATEGY_CATEGORIES = ["early-spike", "scaling", "flex", "counter", "emergency"] as const;
export type StrategyCategory = (typeof STRATEGY_CATEGORIES)[number];
export const STRATEGY_STATUSES = ["ready", "draft", "retired"] as const;
export type StrategyStatus = (typeof STRATEGY_STATUSES)[number];

export interface PlaybookStrategyDto {
  id: string;
  name: string;
  category: StrategyCategory;
  status: StrategyStatus;
  comp: string;
  winCondition: string;
  keyTimings: string;
  steps: string[];
  tags: string[];
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

type StrategyRecord = {
  id: string;
  workspaceId: string;
  name: string;
  category: string;
  status: string;
  comp: string;
  winCondition: string;
  keyTimings: string;
  stepsJson: string;
  tagsJson: string;
  createdByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

function parseStringList(json: string): string[] {
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function toStrategyDto(record: StrategyRecord): PlaybookStrategyDto {
  return {
    id: record.id,
    name: record.name,
    category: record.category as StrategyCategory,
    status: record.status as StrategyStatus,
    comp: record.comp,
    winCondition: record.winCondition,
    keyTimings: record.keyTimings,
    steps: parseStringList(record.stepsJson),
    tags: parseStringList(record.tagsJson),
    createdByUserId: record.createdByUserId,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export interface CreateStrategyInput {
  name: string;
  category: StrategyCategory;
  status?: StrategyStatus;
  comp: string;
  winCondition?: string;
  keyTimings?: string;
  steps?: string[];
  tags?: string[];
}

export async function listStrategies(): Promise<PlaybookStrategyDto[]> {
  const workspaceId = currentWorkspace();
  const rows = await db.playbookStrategyRecord.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(toStrategyDto);
}

export async function createStrategy(input: CreateStrategyInput): Promise<PlaybookStrategyDto> {
  const workspaceId = currentWorkspace();
  const identity = identityContext.getStore();
  const record = await db.playbookStrategyRecord.create({
    data: {
      workspaceId,
      name: input.name.trim(),
      category: input.category,
      status: input.status ?? "draft",
      comp: input.comp.trim(),
      winCondition: (input.winCondition ?? "").trim(),
      keyTimings: (input.keyTimings ?? "").trim(),
      stepsJson: JSON.stringify((input.steps ?? []).map((step) => step.trim()).filter(Boolean)),
      tagsJson: JSON.stringify((input.tags ?? []).map((tag) => tag.trim()).filter(Boolean)),
      createdByUserId: identity?.kind === "coach" ? identity.userId : null,
    },
  });
  return toStrategyDto(record);
}

export interface UpdateStrategyInput {
  name?: string;
  category?: StrategyCategory;
  status?: StrategyStatus;
  comp?: string;
  winCondition?: string;
  keyTimings?: string;
  steps?: string[];
  tags?: string[];
}

export async function updateStrategy(strategyId: string, patch: UpdateStrategyInput): Promise<PlaybookStrategyDto> {
  const workspaceId = currentWorkspace();
  const existing = await db.playbookStrategyRecord.findFirst({ where: { id: strategyId, workspaceId }, select: { id: true } });
  if (!existing) throw ERRORS.notFound(`Strategy ${strategyId}`);

  const data: Prisma.PlaybookStrategyRecordUpdateInput = {};
  if (patch.name !== undefined) data.name = patch.name.trim();
  if (patch.category !== undefined) data.category = patch.category;
  if (patch.status !== undefined) data.status = patch.status;
  if (patch.comp !== undefined) data.comp = patch.comp.trim();
  if (patch.winCondition !== undefined) data.winCondition = patch.winCondition.trim();
  if (patch.keyTimings !== undefined) data.keyTimings = patch.keyTimings.trim();
  if (patch.steps !== undefined) data.stepsJson = JSON.stringify(patch.steps.map((step) => step.trim()).filter(Boolean));
  if (patch.tags !== undefined) data.tagsJson = JSON.stringify(patch.tags.map((tag) => tag.trim()).filter(Boolean));

  const updated = await db.playbookStrategyRecord.update({ where: { id: existing.id }, data });
  return toStrategyDto(updated);
}

export async function deleteStrategy(strategyId: string): Promise<void> {
  const workspaceId = currentWorkspace();
  const result = await db.playbookStrategyRecord.deleteMany({ where: { id: strategyId, workspaceId } });
  if (result.count === 0) throw ERRORS.notFound(`Strategy ${strategyId}`);
}
