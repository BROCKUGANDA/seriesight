import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { randomBytes, randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { SESSION_COOKIE, tokenDigest } from "@/lib/auth";
import { GET as reportsGET, POST as reportsPOST } from "@/app/api/reports/route";
import { GET as reportGET, PATCH as reportPATCH, DELETE as reportDELETE } from "@/app/api/reports/[reportId]/route";
import { POST as regeneratePOST } from "@/app/api/reports/[reportId]/regenerate/route";
import { POST as analystPOST } from "@/app/api/ai/analyst/route";
import { GET as evidenceGET } from "@/app/api/evidence/[evidenceId]/route";
import { POST as draftSessionPOST } from "@/app/api/draft/sessions/route";

const wsA = `test-report-a-${randomUUID()}`;
const wsB = `test-report-b-${randomUUID()}`;
const tokenA = randomBytes(32).toString("hex");
const tokenB = randomBytes(32).toString("hex");

beforeAll(async () => {
  const expiresAt = new Date(Date.now() + 3_600_000);
  await db.authSessionRecord.createMany({
    data: [
      { tokenHash: tokenDigest(tokenA), workspaceId: wsA, expiresAt },
      { tokenHash: tokenDigest(tokenB), workspaceId: wsB, expiresAt },
    ],
  });
});

afterAll(async () => {
  await db.scoutingReportRecord.deleteMany({ where: { workspaceId: { in: [wsA, wsB] } } });
  await db.seriesScenarioRecord.deleteMany({ where: { workspaceId: { in: [wsA, wsB] } } });
  await db.draftSessionRecord.deleteMany({ where: { workspaceId: { in: [wsA, wsB] } } });
  await db.authSessionRecord.deleteMany({ where: { tokenHash: { in: [tokenDigest(tokenA), tokenDigest(tokenB)] } } });
});

function request(token: string, path: string, method: string, body?: unknown): NextRequest {
  const headers = new Headers({ cookie: `${SESSION_COOKIE}=${token}`, origin: "http://localhost:3000" });
  if (body !== undefined) headers.set("content-type", "application/json");
  return new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

const context = <T extends Record<string, string>>(params: T) => ({ params: Promise.resolve(params) });

async function readJson(response: Response) {
  return { status: response.status, json: await response.json() };
}

interface ReportSection {
  heading: string;
  summary: string;
  facts: { label: string; value: string; evidenceId?: string }[];
  bullets: string[];
  evidenceIds: string[];
}

describe("reports API", () => {
  it("builds an evidence-linked opponent scouting report and validates subjects", async () => {
    const created = await readJson(
      await reportsPOST(
        request(tokenA, "/api/reports", "POST", {
          type: "opponent-scouting",
          title: "Nova Vanguard scouting brief",
          subjectId: "NVX",
        }),
      ),
    );
    expect(created.status).toBe(200);
    const report = created.json.data.report;
    expect(report.type).toBe("opponent-scouting");
    expect(report.subjectId).toBe("NVX");
    expect(report.version).toBe(1);
    expect(report.status).toBe("draft");
    expect(report.content.provenance.provider).toBe("fixture");
    expect(report.content.sections.length).toBeGreaterThanOrEqual(2);
    const sections = report.content.sections as ReportSection[];
    const allEvidenceIds = sections.flatMap((section) => section.evidenceIds);
    expect(allEvidenceIds.length).toBeGreaterThan(0);
    expect(allEvidenceIds[0]).toMatch(/^EV-/);
    for (const section of sections) {
      expect(section.heading.length).toBeGreaterThan(2);
      expect(Array.isArray(section.facts)).toBe(true);
      expect(Array.isArray(section.bullets)).toBe(true);
    }
    const tendencySection = sections.find((section) => section.evidenceIds.length > 0);
    expect(tendencySection).toBeDefined();
    expect(tendencySection!.facts.some((fact) => /sample|n=|\//.test(fact.value) || fact.evidenceId)).toBe(true);

    await db.scoutingReportRecord.delete({ where: { id: report.id } });

    const missingSubject = await readJson(
      await reportsPOST(request(tokenA, "/api/reports", "POST", { type: "opponent-scouting", title: "No subject" })),
    );
    expect(missingSubject.status).toBe(400);
    expect(missingSubject.json.error.code).toBe("VALIDATION_ERROR");

    const unsupportedType = await readJson(
      await reportsPOST(request(tokenA, "/api/reports", "POST", { type: "unknown-type", title: "Nope", subjectId: "NVX" })),
    );
    expect(unsupportedType.status).toBe(400);

    const unknownTeam = await readJson(
      await reportsPOST(request(tokenA, "/api/reports", "POST", { type: "opponent-scouting", title: "Unknown", subjectId: "ZZZ" })),
    );
    expect(unknownTeam.status).toBe(400);
    expect(unknownTeam.json.error.code).toBe("GRID_UNKNOWN_TEAM");

    const macro = await readJson(
      await reportsPOST(request(tokenA, "/api/reports", "POST", { type: "macro-analysis", title: "NVX macro", subjectId: "NVX" })),
    );
    expect(macro.status).toBe(200);
    expect(macro.json.data.report.content.sections.some((s: ReportSection) => s.bullets.length > 0 || s.facts.length > 0)).toBe(true);
    await db.scoutingReportRecord.delete({ where: { id: macro.json.data.report.id } });

    const selfScout = await readJson(
      await reportsPOST(request(tokenA, "/api/reports", "POST", { type: "self-scout", title: "Own team review" })),
    );
    expect(selfScout.status).toBe(200);
    expect(selfScout.json.data.report.content.sections.length).toBeGreaterThanOrEqual(1);
    await db.scoutingReportRecord.delete({ where: { id: selfScout.json.data.report.id } });
  });

  it("builds a draft-preparation report, lists/gets/patches/regenerates, and isolates workspaces", async () => {
    const sessionResponse = await readJson(
      await draftSessionPOST(
        request(tokenA, "/api/draft/sessions", "POST", {
          opponentTeamId: "NVX",
          format: "BO5",
          rulesetId: "ff-hard-bo5",
        }),
      ),
    );
    expect(sessionResponse.status).toBe(200);
    const sessionId = sessionResponse.json.data.id as string;

    const created = await readJson(
      await reportsPOST(
        request(tokenA, "/api/reports", "POST", {
          type: "draft-preparation",
          title: "NVX draft plan",
          subjectId: sessionId,
        }),
      ),
    );
    expect(created.status).toBe(200);
    const report = created.json.data.report;
    expect(report.content.subject.id).toBe(sessionId);
    expect(report.content.sections.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(report.content.sections)).toMatch(/recommend|Restriction|pool/i);

    const latestDefault = await readJson(
      await reportsPOST(request(tokenA, "/api/reports", "POST", { type: "draft-preparation", title: "Latest session plan" })),
    );
    expect(latestDefault.status).toBe(200);
    await db.scoutingReportRecord.delete({ where: { id: latestDefault.json.data.report.id } });

    const listed = await readJson(await reportsGET(request(tokenA, "/api/reports", "GET")));
    expect(listed.status).toBe(200);
    expect(listed.json.data.reports.some((r: { id: string }) => r.id === report.id)).toBe(true);

    const fetched = await readJson(
      await reportGET(request(tokenA, `/api/reports/${report.id}`, "GET"), context({ reportId: report.id })),
    );
    expect(fetched.status).toBe(200);
    expect(fetched.json.data.report.title).toBe("NVX draft plan");

    const patched = await readJson(
      await reportPATCH(
        request(tokenA, `/api/reports/${report.id}`, "PATCH", { title: "NVX draft plan v2", status: "approved" }),
        context({ reportId: report.id }),
      ),
    );
    expect(patched.status).toBe(200);
    expect(patched.json.data.report.title).toBe("NVX draft plan v2");
    expect(patched.json.data.report.status).toBe("approved");

    const regenerated = await readJson(
      await regeneratePOST(request(tokenA, `/api/reports/${report.id}/regenerate`, "POST", {}), context({ reportId: report.id })),
    );
    expect(regenerated.status).toBe(200);
    expect(regenerated.json.data.report.version).toBe(2);

    const otherList = await readJson(await reportsGET(request(tokenB, "/api/reports", "GET")));
    expect(otherList.json.data.reports.some((r: { id: string }) => r.id === report.id)).toBe(false);
    const otherGet = await readJson(
      await reportGET(request(tokenB, `/api/reports/${report.id}`, "GET"), context({ reportId: report.id })),
    );
    expect(otherGet.status).toBe(404);
    const otherPatch = await readJson(
      await reportPATCH(
        request(tokenB, `/api/reports/${report.id}`, "PATCH", { title: "Hijacked" }),
        context({ reportId: report.id }),
      ),
    );
    expect(otherPatch.status).toBe(404);
    const otherRegenerate = await readJson(
      await regeneratePOST(request(tokenB, `/api/reports/${report.id}/regenerate`, "POST", {}), context({ reportId: report.id })),
    );
    expect(otherRegenerate.status).toBe(404);
    const otherDelete = await readJson(
      await reportDELETE(request(tokenB, `/api/reports/${report.id}`, "DELETE"), context({ reportId: report.id })),
    );
    expect(otherDelete.status).toBe(404);

    const stillOwned = await db.scoutingReportRecord.findUniqueOrThrow({ where: { id: report.id } });
    expect(stillOwned.workspaceId).toBe(wsA);
    expect(stillOwned.title).toBe("NVX draft plan v2");

    const removed = await readJson(
      await reportDELETE(request(tokenA, `/api/reports/${report.id}`, "DELETE"), context({ reportId: report.id })),
    );
    expect(removed.status).toBe(200);
    const gone = await readJson(
      await reportGET(request(tokenA, `/api/reports/${report.id}`, "GET"), context({ reportId: report.id })),
    );
    expect(gone.status).toBe(404);
  });
});

describe("AI analyst API", () => {
  it("answers with deterministic evidence citations that resolve in the evidence ledger", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const response = await readJson(
        await analystPOST(
          request(tokenA, "/api/ai/analyst", "POST", { question: "Nova Vanguard pick priority", teamId: "NVX" }),
        ),
      );
      expect(response.status).toBe(200);
      expect(response.json.data.insufficientEvidence).toBe(false);
      expect(response.json.data.citations.length).toBeGreaterThanOrEqual(1);
      expect(fetchSpy).not.toHaveBeenCalled();

      const citation = response.json.data.citations[0];
      expect(citation.evidenceId).toMatch(/^EV-/);
      expect(typeof citation.sampleSize).toBe("number");
      expect(typeof citation.metricDefinition).toBe("string");
      expect(response.json.data.answer).toContain(citation.evidenceId);

      const resolved = await readJson(
        await evidenceGET(request(tokenA, `/api/evidence/${citation.evidenceId}`, "GET"), context({ evidenceId: citation.evidenceId })),
      );
      expect(resolved.status).toBe(200);
      expect(resolved.json.data.found).toBe(true);
      expect(resolved.json.data.record.id).toBe(citation.evidenceId);

      const noMatch = await readJson(
        await analystPOST(request(tokenA, "/api/ai/analyst", "POST", { question: "zzzz-no-match" })),
      );
      expect(noMatch.status).toBe(200);
      expect(noMatch.json.data.insufficientEvidence).toBe(true);
      expect(noMatch.json.data.citations).toEqual([]);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("validates the question and team", async () => {
    const tooShort = await readJson(
      await analystPOST(request(tokenA, "/api/ai/analyst", "POST", { question: "x" })),
    );
    expect(tooShort.status).toBe(400);
    expect(tooShort.json.error.code).toBe("VALIDATION_ERROR");

    const unknownTeam = await readJson(
      await analystPOST(request(tokenA, "/api/ai/analyst", "POST", { question: "pick priority", teamId: "ZZZ" })),
    );
    expect(unknownTeam.status).toBe(400);
    expect(unknownTeam.json.error.code).toBe("GRID_UNKNOWN_TEAM");
  });
});
