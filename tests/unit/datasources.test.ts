import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { identityContext, type Identity } from "@/lib/auth";
import { runImport } from "@/services/datasources";
import { toAppError } from "@/lib/providers/grid/grid-errors";
import { GridError } from "@/lib/providers/grid/grid-types";

const workspaceId = `ds-test-${Date.now()}`;
const createdJobIds: string[] = [];

const identity = (): Identity => ({
  workspaceId,
  kind: "judge",
  userId: null,
  name: "Data source test",
  email: "ds-test@example.invalid",
  role: "Test sandbox",
  signedInAt: new Date().toISOString(),
  isAdmin: false,
});

afterAll(async () => {
  if (createdJobIds.length > 0) {
    await db.ingestionJobRecord.deleteMany({ where: { id: { in: createdJobIds } } });
  }
});

describe("ingestion job persistence and stages", () => {
  it("persists a fixture import through every named stage", async () => {
    const job = await identityContext.run(identity(), async () => runImport("fixture"));
    createdJobIds.push(job.id);
    expect(job.status).toBe("succeeded");
    expect(job.stage).toBe("verifying_results");
    expect(job.seriesCount).toBeGreaterThan(0);
    expect(job.gameCount).toBeGreaterThan(0);
    expect(job.errorCode).toBeNull();
    const row = await db.ingestionJobRecord.findUnique({ where: { id: job.id } });
    expect(row).toMatchObject({ workspaceId, provider: "fixture", status: "succeeded", stage: "verifying_results" });
  });

  it("persists a typed failed job and keeps workspace isolation", async () => {
    const job = await identityContext.run(identity(), async () => runImport("fixture", "missing-series"));
    createdJobIds.push(job.id);
    expect(job.status).toBe("failed");
    expect(job.errorCode).toBe("VALIDATION_ERROR");
    expect(job.lastError).toContain("VALIDATION_ERROR");
    const row = await db.ingestionJobRecord.findUnique({ where: { id: job.id } });
    expect(row).toMatchObject({ workspaceId, status: "failed", errorCode: "VALIDATION_ERROR" });
    const foreign = await db.ingestionJobRecord.findMany({ where: { workspaceId: "another-workspace", id: job.id } });
    expect(foreign).toHaveLength(0);
  });
});

describe("GRID error catalogue mapping", () => {
  it("maps specific provider error codes without collapsing them", () => {
    expect(toAppError(new GridError("INVALID_QUERY", "bad")).code).toBe("GRID_INVALID_QUERY");
    expect(toAppError(new GridError("UNSUPPORTED_TITLE", "bad")).code).toBe("GRID_UNSUPPORTED_TITLE");
    expect(toAppError(new GridError("PARTIAL_GAME_DATA", "bad")).code).toBe("GRID_PARTIAL_GAME_DATA");
    expect(toAppError(new GridError("UNKNOWN_TEAM", "bad")).code).toBe("GRID_UNKNOWN_TEAM");
    expect(toAppError(new GridError("MISSING_CHAMPION_ID", "bad")).code).toBe("GRID_MISSING_CHAMPION_ID");
  });
});
