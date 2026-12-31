/**
 * Data sources + ingestion service (PRD D8, K4, L).
 * GRID imports persist validated historical series in the coach workspace.
 * Fixture fallback is always explicitly labelled and is never imported as GRID.
 */
import { db } from "@/lib/db";
import type { DataSourceConnection, IngestionJob, IngestionStage } from "@/domain/types";
import { AppError, ERRORS } from "@/domain/errors";
import { probeGrid, circuitSnapshot } from "@/lib/providers/grid/grid-client";
import { currentWorkspace, identityContext, requireCoach } from "@/lib/auth";
import { requireWorkspaceRole } from "@/services/organizations";
import { fetchGridHistoricalSeries } from "@/lib/providers/grid/grid-history";
import { GridError } from "@/lib/providers/grid/grid-types";
import { getHistoricalSeries, gridConnectionKey, persistGridHistoricalSeries } from "./dataset";
import { toAppError } from "@/lib/providers/grid/grid-errors";
import { AUTHORIZED_ENDPOINTS } from "@/lib/providers/grid/grid-capabilities";
import { resolveStaticData } from "@/lib/providers/data-dragon";
import { FIXTURE_GAMES, FIXTURE_SERIES, FIXTURE_INFO } from "@/fixtures/dataset";
import { ScoutingContext, buildInsights, datasetTeams } from "@/domain/analytics/scouting-context";
import { registerLedgerRecords } from "@/services/evidence";

type IngestionJobRecordLike = {
  id: string;
  provider: string;
  jobType: string;
  status: string;
  stage: string;
  attempts: number;
  seriesCount: number;
  gameCount: number;
  lastError: string | null;
  errorCode: string | null;
  createdAt: Date;
  completedAt: Date | null;
};

function toIngestionJob(rec: IngestionJobRecordLike): IngestionJob {
  return {
    id: rec.id,
    provider: rec.provider as IngestionJob["provider"],
    jobType: rec.jobType as IngestionJob["jobType"],
    status: rec.status as IngestionJob["status"],
    stage: rec.stage as IngestionStage,
    attempts: rec.attempts,
    seriesCount: rec.seriesCount,
    gameCount: rec.gameCount,
    lastError: rec.lastError,
    errorCode: rec.errorCode,
    createdAt: rec.createdAt.toISOString(),
    completedAt: rec.completedAt?.toISOString() ?? null,
  };
}

async function connectionRecord(provider: string): Promise<DataSourceConnection | null> {
  currentWorkspace();
  if (provider === "grid" && identityContext.getStore()?.kind !== "coach") return null;
  const key = provider === "grid" ? gridConnectionKey() : provider;
  const rec = await db.dataSourceConnectionRecord.findUnique({ where: { provider: key } });
  if (!rec) return null;
  return {
    provider: provider as DataSourceConnection["provider"],
    status: rec.status as DataSourceConnection["status"],
    label: rec.label,
    lastVerifiedAt: rec.lastVerifiedAt?.toISOString() ?? null,
    lastSuccessfulRequestAt: rec.lastSuccessfulRequestAt?.toISOString() ?? null,
    lastImportAttemptAt: rec.lastImportAttemptAt?.toISOString() ?? null,
    authorizedEndpoints: JSON.parse(rec.authorizedEndpointsJson) as string[],
    rateLimitRemaining: rec.rateLimitRemaining,
    parsedSeriesCount: rec.parsedSeriesCount,
    failedImportCount: rec.failedImportCount,
    metadata: JSON.parse(rec.metadataJson) as Record<string, string | number | boolean | null>,
  };
}

async function upsertConnection(conn: DataSourceConnection): Promise<void> {
  const provider = conn.provider === "grid" ? (requireCoach(), gridConnectionKey()) : conn.provider;
  await db.dataSourceConnectionRecord.upsert({
    where: { provider },
    create: {
      provider,
      status: conn.status,
      label: conn.label,
      lastVerifiedAt: conn.lastVerifiedAt ? new Date(conn.lastVerifiedAt) : null,
      lastSuccessfulRequestAt: conn.lastSuccessfulRequestAt ? new Date(conn.lastSuccessfulRequestAt) : null,
      lastImportAttemptAt: conn.lastImportAttemptAt ? new Date(conn.lastImportAttemptAt) : null,
      authorizedEndpointsJson: JSON.stringify(conn.authorizedEndpoints),
      rateLimitRemaining: conn.rateLimitRemaining,
      parsedSeriesCount: conn.parsedSeriesCount,
      failedImportCount: conn.failedImportCount,
      metadataJson: JSON.stringify(conn.metadata),
    },
    update: {
      status: conn.status,
      label: conn.label,
      lastVerifiedAt: conn.lastVerifiedAt ? new Date(conn.lastVerifiedAt) : null,
      lastSuccessfulRequestAt: conn.lastSuccessfulRequestAt ? new Date(conn.lastSuccessfulRequestAt) : null,
      lastImportAttemptAt: conn.lastImportAttemptAt ? new Date(conn.lastImportAttemptAt) : null,
      authorizedEndpointsJson: JSON.stringify(conn.authorizedEndpoints),
      rateLimitRemaining: conn.rateLimitRemaining,
      parsedSeriesCount: conn.parsedSeriesCount,
      failedImportCount: conn.failedImportCount,
      metadataJson: JSON.stringify(conn.metadata),
    },
  });
}

export async function ensureConnections(): Promise<void> {
  const existing = await connectionRecord("fixture");
  if (!existing) {
    await upsertConnection({
      provider: "fixture",
      status: "connected",
      label: "Seriesight Demo Fixture Dataset",
      lastVerifiedAt: new Date().toISOString(),
      lastSuccessfulRequestAt: new Date().toISOString(),
      lastImportAttemptAt: null,
      authorizedEndpoints: ["local://fixtures/demo-dataset"],
      rateLimitRemaining: null,
      parsedSeriesCount: FIXTURE_INFO.seriesCount,
      failedImportCount: 0,
      metadata: {
        datasetId: FIXTURE_INFO.datasetId,
        label: FIXTURE_INFO.label,
        games: FIXTURE_INFO.gameCount,
        deterministicSeed: FIXTURE_INFO.seed,
        note: "Illustrative fixture data. Not actual Cloud9 performance and not an official GRID dataset.",
      },
    });
  }
  if (identityContext.getStore()?.kind !== "coach") return;
  const grid = await connectionRecord("grid");
  if (!grid) {
    await upsertConnection({
      provider: "grid",
      status: "not_configured",
      label: "GRID Central Data (Open Access)",
      lastVerifiedAt: null,
      lastSuccessfulRequestAt: null,
      lastImportAttemptAt: null,
      authorizedEndpoints: AUTHORIZED_ENDPOINTS,
      rateLimitRemaining: null,
      parsedSeriesCount: 0,
      failedImportCount: 0,
      metadata: {
        authHeader: "x-api-key (server-side only)",
        note: "Configure GRID_API_KEY in the server environment, then run Verify Connection.",
        commercialNote: "GRID Open Access is limited to non-commercial learning and experimentation.",
      },
    });
  }
}

export async function dataSourcesOverview(): Promise<{
  connections: DataSourceConnection[];
  circuit: { state: string; failures: number; failureThreshold: number };
  staticData: { version: string; source: string; warnings: string[]; fetchedAt: string };
  jobs: IngestionJob[];
}> {
  await ensureConnections();
  const fixture = await connectionRecord("fixture");
  const grid = await connectionRecord("grid");
  const staticData = await resolveStaticData();
  return {
    connections: [fixture, grid].filter(Boolean) as DataSourceConnection[],
    circuit: circuitSnapshot(),
    staticData: {
      version: staticData.version,
      source: staticData.source,
      warnings: staticData.warnings,
      fetchedAt: staticData.fetchedAt,
    },
    jobs: await recentJobs(),
  };
}

/**
 * Import an explicit official completed series. Missing access never falls through
 * into fixture success. Reimport replaces the same workspace/series atomically.
 */
export async function runImport(provider: "fixture" | "grid", targetSeriesId?: string): Promise<IngestionJob> {
  // GRID imports require coach ownership; labeled fixture imports stay available
  // to every authenticated workspace, including the judge demo sandbox.
  if (provider === "grid") await requireWorkspaceRole("coach");
  else currentWorkspace();
  await ensureConnections();
  const workspaceId = currentWorkspace();
  const created = await db.ingestionJobRecord.create({
    data: {
      workspaceId,
      provider,
      jobType: "series_import",
      status: "running",
      stage: "connecting",
      attempts: 1,
      seriesCount: 0,
      gameCount: 0,
    },
  });
  let job = toIngestionJob(created);
  const updateJob = async (patch: Partial<IngestionJob>): Promise<void> => {
    job = { ...job, ...patch };
    const updated = await db.ingestionJobRecord.update({
      where: { id: job.id },
      data: {
        status: job.status,
        stage: job.stage,
        attempts: job.attempts,
        seriesCount: job.seriesCount,
        gameCount: job.gameCount,
        lastError: job.lastError,
        errorCode: job.errorCode,
        completedAt: job.completedAt ? new Date(job.completedAt) : null,
      },
    });
    job = toIngestionJob(updated);
  };
  const setStage = async (stage: IngestionStage, patch: Partial<IngestionJob> = {}): Promise<void> => {
    await updateJob({ ...patch, stage });
  };
  const finish = async (patch: Partial<IngestionJob>): Promise<void> => {
    await updateJob({ ...patch, completedAt: new Date().toISOString() });
  };

  try {
    if (provider === "grid") {
      if (!targetSeriesId) throw new GridError("INVALID_QUERY", "Provide an explicit completed GRID seriesId; automatic discovery is not enabled.");
      const initial = await connectionRecord("grid");
      if (initial) await upsertConnection({ ...initial, status: "authenticating", lastImportAttemptAt: job.createdAt });
      await setStage("retrieving_metadata");
      const history = await fetchGridHistoricalSeries(targetSeriesId);
      const importing = await connectionRecord("grid");
      if (importing) await upsertConnection({ ...importing, status: "importing", lastImportAttemptAt: job.createdAt });
      await setStage("validating_payloads");
      if (!history.seriesId || history.games.length === 0) throw new GridError("PARTIAL_GAME_DATA", "The provider returned no complete game for this series.");
      await setStage("normalizing");
      await persistGridHistoricalSeries(history);
      await setStage("computing_insights");
      await setStage("verifying_results");
      const persisted = await getHistoricalSeries();
      const conn = await connectionRecord("grid");
      if (conn) {
        await upsertConnection({
          ...conn,
          status: "connected",
          parsedSeriesCount: persisted.length,
          lastImportAttemptAt: job.createdAt,
          lastSuccessfulRequestAt: new Date().toISOString(),
        });
      }
      await finish({ status: "succeeded", seriesCount: 1, gameCount: history.games.length });
      return job;
    }

    await setStage("retrieving_metadata");
    const target = targetSeriesId ? FIXTURE_SERIES.filter((s) => s.id === targetSeriesId) : FIXTURE_SERIES.filter((s) => s.status === "completed");
    if (!target.length) throw ERRORS.validation("No fixture series matched the requested ID.");
    await setStage("validating_payloads");
    if (target.some((series) => series.gameIds.length === 0) || FIXTURE_GAMES.some((g) => g.draft.picks.length !== 10 || g.draft.bans.length !== 10)) {
      throw ERRORS.validation("Fixture draft validation failed: every game needs ten picks and ten bans.");
    }
    await setStage("normalizing");
    const normalized = target.map((series) => ({
      id: series.id,
      games: series.gameIds.filter((id) => FIXTURE_GAMES.some((g) => g.id === id)),
    }));
    await setStage("computing_insights");
    for (const team of datasetTeams()) {
      const ctx = new ScoutingContext(team.id);
      buildInsights(ctx);
      registerLedgerRecords(ctx.ledger);
    }
    await setStage("verifying_results");
    const gameCount = normalized.reduce((sum, series) => sum + series.games.length, 0);
    if (gameCount === 0) throw ERRORS.validation("Fixture normalization produced no games.");
    await finish({ status: "succeeded", seriesCount: normalized.length, gameCount });
    return job;
  } catch (err) {
    const appErr = err instanceof AppError ? err : toAppError(err);
    await finish({
      status: "failed",
      lastError: `${appErr.code}: ${appErr.message}`,
      errorCode: appErr.code,
    });
    if (provider === "grid") {
      const conn = await connectionRecord("grid");
      const status: DataSourceConnection["status"] =
        appErr.code === "GRID_CREDENTIAL_MISSING"
          ? "not_configured"
          : appErr.code === "GRID_UNAUTHORIZED" || appErr.code === "GRID_FORBIDDEN"
            ? "access_denied"
            : appErr.code === "GRID_RATE_LIMITED"
              ? "rate_limited"
              : appErr.code === "GRID_PARTIAL_GAME_DATA"
                ? "partial_success"
                : appErr.code.startsWith("GRID_")
                  ? "schema_mismatch"
                  : "temporarily_unavailable";
      if (conn) await upsertConnection({ ...conn, status, lastImportAttemptAt: job.createdAt, failedImportCount: conn.failedImportCount + 1 });
    }
    return job;
  }
}

export async function verifyGridConnection(): Promise<{ status: string; detail: string }> {
  await requireWorkspaceRole("coach");
  await ensureConnections();
  const gridBefore = await connectionRecord("grid");
  if (gridBefore) await upsertConnection({ ...gridBefore, status: "authenticating" });
  const probe = await probeGrid();
  const grid = await connectionRecord("grid");
  if (grid) {
    await upsertConnection({
      ...grid,
      status: probe.status as DataSourceConnection["status"],
      lastVerifiedAt: new Date().toISOString(),
      lastSuccessfulRequestAt: probe.lastSuccessfulRequestAt,
    });
  }
  return probe;
}

export async function recentJobs(): Promise<IngestionJob[]> {
  const rows = await db.ingestionJobRecord.findMany({
    where: { workspaceId: currentWorkspace() },
    orderBy: { createdAt: "desc" },
    take: 12,
  });
  return rows.map(toIngestionJob);
}
