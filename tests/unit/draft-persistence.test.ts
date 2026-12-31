import { afterAll, describe, expect, it, vi } from "vitest";
import { AuthenticatedRequest as NextRequest } from "../helpers/auth";
import { db } from "@/lib/db";
import { AppError } from "@/domain/errors";
import { cancelSession, createSession, applyDraftAction, assignPickRole, getSession, resetGame, resetSeries, DEFAULT_POOL } from "@/services/draft";
import { POST as actionsPOST } from "@/app/api/draft/sessions/[sessionId]/actions/route";
import { POST as cancelPOST } from "@/app/api/draft/sessions/[sessionId]/cancel/route";
import { POST as finalizePOST } from "@/app/api/draft/sessions/[sessionId]/finalize/route";
import { POST as nextGamePOST } from "@/app/api/draft/sessions/[sessionId]/next-game/route";
import { POST as redoPOST } from "@/app/api/draft/sessions/[sessionId]/redo/route";
import { POST as resetPOST } from "@/app/api/draft/sessions/[sessionId]/reset/route";
import { POST as rolesPOST } from "@/app/api/draft/sessions/[sessionId]/roles/route";
import { POST as undoPOST } from "@/app/api/draft/sessions/[sessionId]/undo/route";

const createdSessionIds: string[] = [];

afterAll(async () => {
  await db.draftSessionRecord.deleteMany({ where: { id: { in: createdSessionIds } } });
});

async function newSession(): Promise<string> {
  const session = await createSession({ opponentTeamId: "NVX", format: "BO5", rulesetId: "std-bo5" });
  createdSessionIds.push(session.id);
  return session.id;
}

describe("custom draft ruleset persistence", () => {
  it("persists a custom sequence and reduced champion pool across a reload", async () => {
    const customSequence = [
      { order: 1, type: "ban" as const, side: "BLUE" as const, phase: "BAN_PHASE_1" as const },
      { order: 2, type: "ban" as const, side: "RED" as const, phase: "BAN_PHASE_1" as const },
      { order: 3, type: "pick" as const, side: "BLUE" as const, phase: "PICK_PHASE_1" as const },
      { order: 4, type: "pick" as const, side: "RED" as const, phase: "PICK_PHASE_1" as const },
    ];
    const pool = DEFAULT_POOL.slice(0, 20);
    const session = await createSession({
      opponentTeamId: "NVX",
      format: "BO3",
      rulesetId: "custom",
      customSequence,
      rulesetName: "Scrim BO3",
      modeOverride: "none",
      pool,
    });
    createdSessionIds.push(session.id);

    const reloaded = await getSession(session.id);
    expect(reloaded.ruleset?.name).toBe("Scrim BO3");
    expect(reloaded.ruleset?.actionSequence).toHaveLength(4);
    expect(reloaded.ruleset?.actionSequence.map((slot) => `${slot.type}:${slot.side}`)).toEqual(["ban:BLUE", "ban:RED", "pick:BLUE", "pick:RED"]);
    expect(reloaded.pool).toEqual(pool);
    expect(reloaded.games[0].blue.bans).toHaveLength(1);
    expect(reloaded.games[0].red.bans).toHaveLength(1);
  });

  it("rejects a malformed custom sequence without creating a session", async () => {
    await expect(createSession({
      opponentTeamId: "NVX",
      format: "BO1",
      rulesetId: "custom",
      customSequence: [],
    })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });
});

describe("draft mutation API version validation", () => {
  const routes: { name: string; handler: typeof actionsPOST; body: Record<string, unknown> }[] = [
    { name: "actions", handler: actionsPOST, body: { type: "ban", championId: "kalista" } },
    { name: "cancel", handler: cancelPOST, body: {} },
    { name: "finalize", handler: finalizePOST, body: {} },
    { name: "next-game", handler: nextGamePOST, body: {} },
    { name: "redo", handler: redoPOST, body: {} },
    { name: "reset", handler: resetPOST, body: {} },
    { name: "roles", handler: rolesPOST, body: { side: "BLUE", pickIndex: 0, role: "TOP" } },
    { name: "undo", handler: undoPOST, body: {} },
  ];

  it.each(routes)("rejects a missing expectedStateVersion on $name", async ({ handler, body }) => {
    const request = new NextRequest("http://localhost:3000/api/draft/sessions/missing", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const response = await handler(request, { params: Promise.resolve({ sessionId: "missing" }) });
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error.code).toBe("VALIDATION_ERROR");
  });

  it.each(routes)("rejects an invalid expectedStateVersion on $name", async ({ handler, body }) => {
    const request = new NextRequest("http://localhost:3000/api/draft/sessions/missing", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...body, expectedStateVersion: 0 }),
    });
    const response = await handler(request, { params: Promise.resolve({ sessionId: "missing" }) });

    expect(response.status).toBe(400);
  });

  it.each(routes)("rejects an empty request body on $name", async ({ handler }) => {
    const request = new NextRequest("http://localhost:3000/api/draft/sessions/missing", { method: "POST" });
    const response = await handler(request, { params: Promise.resolve({ sessionId: "missing" }) });

    expect(response.status).toBe(400);
  });
});

describe("draft persistence compare-and-swap", () => {
  it("rejects reset on a finalized game without changing session version", async () => {
    const session = await createSession({ opponentTeamId: "NVX", format: "BO5", rulesetId: "std-bo5" });
    createdSessionIds.push(session.id);
    const finalizedGames = session.games.map((game) => ({ ...game, status: "finalized" as const }));
    await db.draftSessionRecord.update({
      where: { id: session.id },
      data: { gamesJson: JSON.stringify(finalizedGames) },
    });

    await expect(resetGame(session.id, session.stateVersion)).rejects.toMatchObject({ code: "DRAFT_SESSION_COMPLETED" });
    const persisted = await db.draftSessionRecord.findUniqueOrThrow({ where: { id: session.id } });
    expect(persisted.stateVersion).toBe(session.stateVersion);
    expect(JSON.parse(persisted.gamesJson)[0].status).toBe("finalized");
  });

  it("allows only one write from a shared version and rolls back its losing audit row", async () => {
    const sessionId = await newSession();
    const originalFindUnique = db.draftSessionRecord.findUnique.bind(db.draftSessionRecord);
    let initialReads = 0;
    let releaseInitialReads!: () => void;
    const bothReadsComplete = new Promise<void>((resolve) => {
      releaseInitialReads = resolve;
    });
    const findUniqueSpy = vi.spyOn(db.draftSessionRecord, "findUnique").mockImplementation((args) => {
      const delayedRead = (async () => {
        const record = await originalFindUnique(args);
        if (args.where.id === sessionId && initialReads < 2) {
          initialReads++;
          if (initialReads === 2) releaseInitialReads();
          await bothReadsComplete;
        }
        return record;
      })();
      return delayedRead as unknown as ReturnType<typeof db.draftSessionRecord.findUnique>;
    });

    let outcomes: PromiseSettledResult<Awaited<ReturnType<typeof applyDraftAction>>>[];
    try {
      const mutation = () => applyDraftAction(sessionId, { type: "ban", championId: "kalista", expectedStateVersion: 1 });
      outcomes = await Promise.allSettled([mutation(), mutation()]);
    } finally {
      findUniqueSpy.mockRestore();
    }

    expect(initialReads).toBe(2);
    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const rejected = outcomes.find((outcome) => outcome.status === "rejected");
    expect(rejected?.status).toBe("rejected");
    if (rejected?.status === "rejected") {
      expect(rejected.reason).toBeInstanceOf(AppError);
      expect(rejected.reason.code).toBe("DRAFT_STALE_VERSION");
    }

    const [persisted, auditCount] = await Promise.all([
      db.draftSessionRecord.findUniqueOrThrow({ where: { id: sessionId } }),
      db.draftActionRecord.count({ where: { sessionId } }),
    ]);
    expect(persisted.stateVersion).toBe(2);
    expect(auditCount).toBe(1);
  });

  it("preserves an assigned player when only the role changes", async () => {
    const customSequence = [
      { order: 1, type: "ban" as const, side: "BLUE" as const, phase: "BAN_PHASE_1" as const },
      { order: 2, type: "ban" as const, side: "RED" as const, phase: "BAN_PHASE_1" as const },
      { order: 3, type: "pick" as const, side: "BLUE" as const, phase: "PICK_PHASE_1" as const },
      { order: 4, type: "pick" as const, side: "RED" as const, phase: "PICK_PHASE_1" as const },
    ];
    const session = await createSession({ opponentTeamId: "NVX", format: "BO3", rulesetId: "custom", customSequence, modeOverride: "none" });
    createdSessionIds.push(session.id);
    let current = session;
    current = (await applyDraftAction(session.id, { type: "ban", championId: "kalista", expectedStateVersion: current.stateVersion })).session;
    current = (await applyDraftAction(session.id, { type: "ban", championId: "azir", expectedStateVersion: current.stateVersion })).session;
    current = (await applyDraftAction(session.id, { type: "pick", championId: "aatrox", role: "TOP", playerId: "p-top", expectedStateVersion: current.stateVersion })).session;
    current = (await applyDraftAction(session.id, { type: "pick", championId: "ksante", role: "TOP", expectedStateVersion: current.stateVersion })).session;
    const roleOnly = await assignPickRole(session.id, { side: "BLUE", pickIndex: 0, role: "TOP", expectedStateVersion: current.stateVersion });
    expect(roleOnly.session.games[0].blue.picks[0]).toMatchObject({ championId: "aatrox", role: "TOP", playerId: "p-top" });
    // The audit event carries the team on the clock and the session version.
    const audit = await db.draftActionRecord.findFirstOrThrow({ where: { sessionId: session.id, order: 3 } });
    expect(audit.teamId).toBe("SGT");
    expect(audit.priorStateVersion).toBe(3);
  });

  it("resets an entire series board back to an empty Game 1", async () => {
    const session = await createSession({ opponentTeamId: "NVX", format: "BO5", rulesetId: "std-bo5" });
    createdSessionIds.push(session.id);
    const acted = await applyDraftAction(session.id, { type: "ban", championId: "kalista", expectedStateVersion: 1 });
    const reset = await resetSeries(session.id, acted.session.stateVersion);
    expect(reset.session.games).toHaveLength(1);
    expect(reset.session.games[0].gameNumber).toBe(1);
    expect(reset.session.games[0].actions).toHaveLength(0);
    expect(reset.session.currentGame).toBe(1);
    expect(reset.session.status).toBe("active");
    expect(reset.session.stateVersion).toBe(acted.session.stateVersion + 1);
  });

  it("cancels an active series, locks its drafting game and reopens only through reset", async () => {
    const session = await createSession({ opponentTeamId: "NVX", format: "BO5", rulesetId: "std-bo5" });
    createdSessionIds.push(session.id);
    const acted = await applyDraftAction(session.id, { type: "ban", championId: "kalista", expectedStateVersion: 1 });
    const cancelled = await cancelSession(session.id, acted.session.stateVersion);
    expect(cancelled.session.status).toBe("cancelled");
    expect(cancelled.session.games[0].status).toBe("cancelled");
    expect(cancelled.session.games[0].phase).toBe("CANCELLED");
    expect(cancelled.session.stateVersion).toBe(acted.session.stateVersion + 1);

    await expect(applyDraftAction(session.id, { type: "ban", championId: "azir", expectedStateVersion: cancelled.session.stateVersion }))
      .rejects.toMatchObject({ code: "DRAFT_SESSION_COMPLETED" });
    await expect(cancelSession(session.id, cancelled.session.stateVersion)).rejects.toMatchObject({ code: "DRAFT_SESSION_COMPLETED" });

    const reset = await resetSeries(session.id, cancelled.session.stateVersion);
    expect(reset.session.status).toBe("active");
    expect(reset.session.games[0].status).toBe("drafting");
    expect(reset.session.games[0].actions).toHaveLength(0);
  });

  it("rolls back an audit row when the session update fails", async () => {
    const sessionId = await newSession();
    const triggerName = `draft_fail_update_${sessionId.replaceAll("-", "")}`;
    await db.$executeRawUnsafe(
      `CREATE TRIGGER "${triggerName}" BEFORE UPDATE ON "DraftSessionRecord" WHEN OLD."id" = '${sessionId}' BEGIN SELECT RAISE(ABORT, 'forced draft update failure'); END;`,
    );

    try {
      await expect(
        applyDraftAction(sessionId, { type: "ban", championId: "kalista", expectedStateVersion: 1 }),
      ).rejects.toThrow();

      const [persisted, auditCount] = await Promise.all([
        db.draftSessionRecord.findUniqueOrThrow({ where: { id: sessionId } }),
        db.draftActionRecord.count({ where: { sessionId } }),
      ]);
      expect(persisted.stateVersion).toBe(1);
      expect(auditCount).toBe(0);
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${triggerName}";`);
    }
  });
});