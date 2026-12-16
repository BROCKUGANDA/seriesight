/**
 * Practice planner service — workspace-scoped scrim, drill, veto and review sessions.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { currentWorkspace } from "@/lib/auth";
import { ERRORS } from "@/domain/errors";

export const SESSION_KINDS = ["scrim", "drill", "review", "veto"] as const;
export type SessionKind = (typeof SESSION_KINDS)[number];
export const SESSION_STATUSES = ["scheduled", "done", "cancelled"] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];
export const SESSION_RESULTS = ["win", "loss"] as const;
export type SessionResult = (typeof SESSION_RESULTS)[number];

export interface PracticeSessionDto {
  id: string;
  kind: SessionKind;
  date: string;
  time: string;
  opponent: string;
  focus: string;
  status: SessionStatus;
  result: SessionResult | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

type PracticeRecord = {
  id: string;
  kind: string;
  date: string;
  time: string;
  opponent: string;
  focus: string;
  status: string;
  result: string | null;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
};

function toPracticeDto(record: PracticeRecord): PracticeSessionDto {
  return {
    id: record.id,
    kind: record.kind as SessionKind,
    date: record.date,
    time: record.time,
    opponent: record.opponent,
    focus: record.focus,
    status: record.status as SessionStatus,
    result: record.result as SessionResult | null,
    notes: record.notes,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export async function listPracticeSessions(): Promise<PracticeSessionDto[]> {
  const workspaceId = currentWorkspace();
  const rows = await db.practiceSessionRecord.findMany({
    where: { workspaceId },
    orderBy: [{ date: "asc" }, { time: "asc" }],
  });
  return rows.map(toPracticeDto);
}

export interface CreatePracticeInput {
  kind: SessionKind;
  date: string;
  time: string;
  opponent?: string;
  focus?: string;
  notes?: string;
}

export async function createPracticeSession(input: CreatePracticeInput): Promise<PracticeSessionDto> {
  const workspaceId = currentWorkspace();
  const record = await db.practiceSessionRecord.create({
    data: {
      workspaceId,
      kind: input.kind,
      date: input.date,
      time: input.time,
      opponent: (input.opponent ?? "").trim(),
      focus: (input.focus ?? "").trim(),
      notes: (input.notes ?? "").trim(),
      status: "scheduled",
    },
  });
  return toPracticeDto(record);
}

export interface UpdatePracticeInput {
  kind?: SessionKind;
  date?: string;
  time?: string;
  opponent?: string;
  focus?: string;
  status?: SessionStatus;
  result?: SessionResult | null;
  notes?: string;
}

export async function updatePracticeSession(practiceId: string, patch: UpdatePracticeInput): Promise<PracticeSessionDto> {
  const workspaceId = currentWorkspace();
  const existing = await db.practiceSessionRecord.findFirst({ where: { id: practiceId, workspaceId }, select: { id: true } });
  if (!existing) throw ERRORS.notFound(`Practice session ${practiceId}`);

  const data: Prisma.PracticeSessionRecordUpdateInput = {};
  if (patch.kind !== undefined) data.kind = patch.kind;
  if (patch.date !== undefined) data.date = patch.date;
  if (patch.time !== undefined) data.time = patch.time;
  if (patch.opponent !== undefined) data.opponent = patch.opponent.trim();
  if (patch.focus !== undefined) data.focus = patch.focus.trim();
  if (patch.status !== undefined) data.status = patch.status;
  if (patch.result !== undefined) data.result = patch.result;
  if (patch.notes !== undefined) data.notes = patch.notes.trim();

  const updated = await db.practiceSessionRecord.update({ where: { id: existing.id }, data });
  return toPracticeDto(updated);
}

export async function deletePracticeSession(practiceId: string): Promise<void> {
  const workspaceId = currentWorkspace();
  const result = await db.practiceSessionRecord.deleteMany({ where: { id: practiceId, workspaceId } });
  if (result.count === 0) throw ERRORS.notFound(`Practice session ${practiceId}`);
}
