/**
 * Reports service — builds and persists workspace-scoped coaching reports.
 * Every report carries generatedAt, provenance, evidence ids and limitations.
 */
import type { EvidenceRecord } from "@/domain/types";
import { db } from "@/lib/db";
import { currentWorkspace, identityContext } from "@/lib/auth";
import { ERRORS } from "@/domain/errors";
import { analyticsDataset, datasetTeams } from "@/domain/analytics/scouting-context";
import {
  buildDraftPreparationContent,
  buildMacroContent,
  buildOpponentScoutingContent,
  buildPlayerProfileContent,
  buildPostMatchReviewContent,
  buildSelfScoutContent,
  buildSeriesStrategyContent,
  REPORT_TYPES,
  type BuilderPlayer,
  type ReportContent,
  type ReportProvenance,
  type ReportType,
} from "@/domain/reports/builders";
import { getOpponentProfile } from "@/services/scouting";
import { getMacroAnalysis } from "@/services/macro";
import { getSession, listSessions, recommendationsForSession, seriesRestrictions } from "@/services/draft";
import { listPlayers } from "@/services/roster";
import { listSelfScoutGames } from "@/services/self-scout";
import { listVodAnnotations } from "@/services/vod";
import { getEvidence } from "@/services/evidence";

export const REPORT_STATUSES = ["draft", "approved"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export interface ReportDto {
  id: string;
  type: ReportType;
  title: string;
  subjectId: string | null;
  status: ReportStatus;
  version: number;
  content: ReportContent;
  createdAt: string;
  updatedAt: string;
}

type ReportRecord = {
  id: string;
  type: string;
  title: string;
  subjectId: string | null;
  status: string;
  version: number;
  contentJson: string;
  createdAt: Date;
  updatedAt: Date;
};

function parseContent(json: string): ReportContent {
  try {
    return JSON.parse(json) as ReportContent;
  } catch {
    return {
      generatedAt: new Date(0).toISOString(),
      type: "opponent-scouting",
      title: "Unreadable report",
      subject: null,
      provenance: { provider: "fixture", label: "Stored report could not be parsed", warnings: [] },
      sections: [],
      limitations: ["Stored report content could not be parsed. Regenerate the report."],
    };
  }
}

function toReportDto(record: ReportRecord): ReportDto {
  return {
    id: record.id,
    type: record.type as ReportType,
    title: record.title,
    subjectId: record.subjectId,
    status: record.status as ReportStatus,
    version: record.version,
    content: parseContent(record.contentJson),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function datasetProvenance(): ReportProvenance {
  const dataset = analyticsDataset();
  return { provider: dataset.provider, label: dataset.label, warnings: dataset.warnings };
}

function requireTeamSubject(subjectId: string | undefined) {
  if (!subjectId) throw ERRORS.validation("subjectId is required for this report type.", { field: "subjectId" });
  const team = datasetTeams().find((entry) => entry.id === subjectId);
  if (!team) throw ERRORS.unknownTeam(subjectId);
  return team;
}

async function resolveSession(subjectId: string | undefined) {
  let sessionId = subjectId;
  if (!sessionId) {
    const latest = await listSessions(1);
    if (!latest[0]) throw ERRORS.notFound("Draft session");
    sessionId = latest[0].id;
  }
  return getSession(sessionId);
}

export async function buildReportContent(
  type: ReportType,
  title: string,
  subjectId?: string,
): Promise<ReportContent> {
  if (!(REPORT_TYPES as readonly string[]).includes(type)) {
    throw ERRORS.validation(`Unsupported report type "${type}".`, { allowed: REPORT_TYPES });
  }
  const provenance = datasetProvenance();

  if (type === "opponent-scouting") {
    const team = requireTeamSubject(subjectId);
    const profile = await getOpponentProfile(team.id, {});
    return buildOpponentScoutingContent({ title, profile });
  }

  if (type === "macro-analysis") {
    const team = requireTeamSubject(subjectId);
    const analysis = await getMacroAnalysis(team.id, {});
    return buildMacroContent({ title, teamName: team.name, analysis });
  }

  if (type === "draft-preparation") {
    const session = await resolveSession(subjectId);
    const recommendations = recommendationsForSession(session);
    const restrictions = seriesRestrictions(session);
    return buildDraftPreparationContent({ title, session, recommendations, restrictions, provenance });
  }

  if (type === "series-strategy") {
    const session = await resolveSession(subjectId);
    const recommendations = recommendationsForSession(session);
    const restrictions = seriesRestrictions(session);
    const scenarios = await db.seriesScenarioRecord.findMany({
      where: { workspaceId: currentWorkspace(), sessionId: session.id },
      orderBy: { createdAt: "asc" },
      select: { name: true, gameNumber: true, restrictionsJson: true, remainingPoolJson: true },
    });
    return buildSeriesStrategyContent({ title, session, recommendations, restrictions, scenarios, provenance });
  }

  if (type === "self-scout") {
    const [players, games] = await Promise.all([listPlayers(), listSelfScoutGames({})]);
    return buildSelfScoutContent({ title, players, games, provenance });
  }

  if (type === "player-profile") {
    if (!subjectId) throw ERRORS.validation("subjectId is required for this report type.", { field: "subjectId" });
    const workspaceId = currentWorkspace();
    const player = await db.playerRecord.findFirst({
      where: { workspaceId, OR: [{ id: subjectId }, { playerKey: subjectId }] },
      include: { objectives: { orderBy: { createdAt: "asc" } } },
    });
    if (!player) throw ERRORS.notFound(`Player ${subjectId}`);
    const games = await listSelfScoutGames({});
    const builderPlayer: BuilderPlayer = {
      id: player.id,
      playerKey: player.playerKey,
      handle: player.handle,
      role: player.role as BuilderPlayer["role"],
      availability: player.availability,
      champions: (() => {
        try {
          const parsed: unknown = JSON.parse(player.championsJson);
          return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
        } catch {
          return [];
        }
      })(),
      objectives: player.objectives.map((objective) => ({
        id: objective.id,
        title: objective.title,
        owner: objective.owner,
        status: objective.status,
        target: objective.target,
        dueDate: objective.dueDate ? objective.dueDate.toISOString().slice(0, 10) : null,
      })),
    };
    return buildPlayerProfileContent({ title, player: builderPlayer, games, provenance });
  }

  // post-match-review
  if (!subjectId) throw ERRORS.validation("subjectId is required for this report type.", { field: "subjectId" });
  const workspaceId = currentWorkspace();
  const review = await db.vodReviewRecord.findFirst({ where: { id: subjectId, workspaceId } });
  if (!review) throw ERRORS.notFound(`VOD review ${subjectId}`);
  const annotations = await listVodAnnotations(review.id);
  const evidence = annotations
    .map((annotation) => (annotation.evidenceId ? getEvidence(annotation.evidenceId) : null))
    .filter((record): record is EvidenceRecord => record !== null);
  return buildPostMatchReviewContent({
    title,
    review: {
      id: review.id,
      title: review.title,
      videoRef: review.videoRef,
      gameContext: review.gameContext,
      status: review.status,
      createdAt: review.createdAt.toISOString(),
    },
    annotations: annotations.map((annotation) => ({
      id: annotation.id,
      timestampMs: annotation.timestampMs,
      category: annotation.category,
      content: annotation.content,
      evidenceId: annotation.evidenceId,
    })),
    evidence,
    provenance,
  });
}

export async function listReports(): Promise<ReportDto[]> {
  const workspaceId = currentWorkspace();
  const rows = await db.scoutingReportRecord.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(toReportDto);
}

export async function getReport(reportId: string): Promise<ReportDto> {
  const workspaceId = currentWorkspace();
  const row = await db.scoutingReportRecord.findFirst({ where: { id: reportId, workspaceId } });
  if (!row) throw ERRORS.notFound(`Report ${reportId}`);
  return toReportDto(row);
}

export interface CreateReportInput {
  type: ReportType;
  title: string;
  subjectId?: string;
}

export async function createReport(input: CreateReportInput): Promise<ReportDto> {
  const workspaceId = currentWorkspace();
  if (!(REPORT_TYPES as readonly string[]).includes(input.type)) {
    throw ERRORS.validation(`Unsupported report type "${input.type}".`, { allowed: REPORT_TYPES });
  }
  const content = await buildReportContent(input.type, input.title.trim(), input.subjectId);
  const identity = identityContext.getStore();
  const row = await db.scoutingReportRecord.create({
    data: {
      workspaceId,
      type: input.type,
      title: input.title.trim(),
      subjectId: content.subject?.id ?? input.subjectId ?? null,
      status: "draft",
      version: 1,
      contentJson: JSON.stringify(content),
      createdByUserId: identity?.kind === "coach" ? identity.userId : null,
    },
  });
  return toReportDto(row);
}

export interface UpdateReportInput {
  title?: string;
  status?: ReportStatus;
}

export async function updateReport(reportId: string, patch: UpdateReportInput): Promise<ReportDto> {
  const workspaceId = currentWorkspace();
  const existing = await db.scoutingReportRecord.findFirst({ where: { id: reportId, workspaceId }, select: { id: true } });
  if (!existing) throw ERRORS.notFound(`Report ${reportId}`);
  const data: { title?: string; status?: string } = {};
  if (patch.title !== undefined) data.title = patch.title.trim();
  if (patch.status !== undefined) {
    if (!(REPORT_STATUSES as readonly string[]).includes(patch.status)) {
      throw ERRORS.validation("status must be draft or approved.", { field: "status" });
    }
    data.status = patch.status;
  }
  const updated = await db.scoutingReportRecord.update({ where: { id: existing.id }, data });
  return toReportDto(updated);
}

export async function regenerateReport(reportId: string): Promise<ReportDto> {
  const workspaceId = currentWorkspace();
  const existing = await db.scoutingReportRecord.findFirst({ where: { id: reportId, workspaceId } });
  if (!existing) throw ERRORS.notFound(`Report ${reportId}`);
  const content = await buildReportContent(existing.type as ReportType, existing.title, existing.subjectId ?? undefined);
  const updated = await db.scoutingReportRecord.update({
    where: { id: existing.id },
    data: { contentJson: JSON.stringify(content), version: { increment: 1 } },
  });
  return toReportDto(updated);
}

export async function deleteReport(reportId: string): Promise<void> {
  const workspaceId = currentWorkspace();
  const result = await db.scoutingReportRecord.deleteMany({ where: { id: reportId, workspaceId } });
  if (result.count === 0) throw ERRORS.notFound(`Report ${reportId}`);
}
