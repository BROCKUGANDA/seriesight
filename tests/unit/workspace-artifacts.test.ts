import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { randomBytes, randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { SESSION_COOKIE, tokenDigest } from "@/lib/auth";
import { GET as playbookGET, POST as playbookPOST } from "@/app/api/playbook/route";
import { PATCH as playbookPATCH, DELETE as playbookDELETE } from "@/app/api/playbook/[strategyId]/route";
import { GET as playersGET, POST as playersPOST } from "@/app/api/players/route";
import { PATCH as playerPATCH, DELETE as playerDELETE } from "@/app/api/players/[playerId]/route";
import { POST as objectivePOST } from "@/app/api/players/[playerId]/objectives/route";
import { PATCH as objectivePATCH, DELETE as objectiveDELETE } from "@/app/api/objectives/[objectiveId]/route";
import { GET as practiceGET, POST as practicePOST } from "@/app/api/practice/route";
import { PATCH as practicePATCH, DELETE as practiceDELETE } from "@/app/api/practice/[practiceId]/route";
import { GET as watchlistGET, POST as watchlistPOST } from "@/app/api/watchlist/route";
import { DELETE as watchlistDELETE } from "@/app/api/watchlist/[watchId]/route";
import { GET as gamesGET, POST as gamesPOST } from "@/app/api/self-scout/games/route";
import { DELETE as gameDELETE } from "@/app/api/self-scout/games/[gameId]/route";
import { POST as importPOST } from "@/app/api/self-scout/games/import/route";
import { GET as vodReviewsGET, POST as vodReviewsPOST } from "@/app/api/vod/reviews/route";
import { PATCH as vodReviewPATCH, DELETE as vodReviewDELETE } from "@/app/api/vod/reviews/[reviewId]/route";
import { GET as annotationsGET, POST as annotationsPOST } from "@/app/api/vod/reviews/[reviewId]/annotations/route";
import { PATCH as annotationPATCH, DELETE as annotationDELETE } from "@/app/api/vod/annotations/[annotationId]/route";
import { GET as evidenceListGET } from "@/app/api/evidence/[evidenceId]/route";

const wsA = `test-a-${randomUUID()}`;
const wsB = `test-b-${randomUUID()}`;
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
  const where = { workspaceId: { in: [wsA, wsB] } };
  await db.draftSessionRecord.deleteMany({ where });
  await db.vodAnnotationRecord.deleteMany({ where });
  await db.vodReviewRecord.deleteMany({ where });
  await db.scoutingReportRecord.deleteMany({ where });
  await db.seriesScenarioRecord.deleteMany({ where });
  await db.selfScoutGameRecord.deleteMany({ where });
  await db.coachingObjectiveRecord.deleteMany({ where });
  await db.playerRecord.deleteMany({ where });
  await db.playbookStrategyRecord.deleteMany({ where });
  await db.practiceSessionRecord.deleteMany({ where });
  await db.workspaceWatchlistRecord.deleteMany({ where });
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

async function readJson(response: Response) {
  return { status: response.status, json: await response.json() };
}

const context = <T extends Record<string, string>>(params: T) => ({ params: Promise.resolve(params) });

describe("playbook API", () => {
  it("creates, lists, updates and deletes workspace-scoped strategies", async () => {
    const created = await readJson(
      await playbookPOST(
        request(tokenA, "/api/playbook", "POST", {
          name: "Hailshop Dive",
          category: "early-spike",
          status: "ready",
          comp: "Wukong · Vi · Orianna · Jinx · Lulu",
          winCondition: "Level-6 mid-jungle spike",
          keyTimings: "6:00 dive window",
          steps: ["Ban Kayn", "Orianna first rotation"],
          tags: ["dive-comp", "BO1"],
        }),
      ),
    );
    expect(created.status).toBe(200);
    expect(created.json.success).toBe(true);
    const strategy = created.json.data.strategy;
    expect(strategy.steps).toEqual(["Ban Kayn", "Orianna first rotation"]);
    expect(strategy.tags).toEqual(["dive-comp", "BO1"]);

    const listed = await readJson(await playbookGET(request(tokenA, "/api/playbook", "GET")));
    expect(listed.status).toBe(200);
    expect(listed.json.data.strategies.map((s: { id: string }) => s.id)).toContain(strategy.id);

    const patched = await readJson(
      await playbookPATCH(
        request(tokenA, `/api/playbook/${strategy.id}`, "PATCH", { status: "retired", name: "Hailshop Dive v2" }),
        context({ strategyId: strategy.id }),
      ),
    );
    expect(patched.status).toBe(200);
    expect(patched.json.data.strategy.status).toBe("retired");
    expect(patched.json.data.strategy.name).toBe("Hailshop Dive v2");

    const removed = await readJson(
      await playbookDELETE(request(tokenA, `/api/playbook/${strategy.id}`, "DELETE"), context({ strategyId: strategy.id })),
    );
    expect(removed.status).toBe(200);
    expect(removed.json.data.removed).toBe(true);

    const after = await readJson(await playbookGET(request(tokenA, "/api/playbook", "GET")));
    expect(after.json.data.strategies.some((s: { id: string }) => s.id === strategy.id)).toBe(false);
  });

  it("rejects invalid playbook payloads", async () => {
    const missingComp = await readJson(
      await playbookPOST(request(tokenA, "/api/playbook", "POST", { name: "No comp", category: "early-spike" })),
    );
    expect(missingComp.status).toBe(400);
    expect(missingComp.json.error.code).toBe("VALIDATION_ERROR");

    const badCategory = await readJson(
      await playbookPOST(request(tokenA, "/api/playbook", "POST", { name: "Bad cat", category: "nope", comp: "A · B · C · D · E" })),
    );
    expect(badCategory.status).toBe(400);
    expect(badCategory.json.error.code).toBe("VALIDATION_ERROR");
  });

  it("does not leak playbook strategies across workspaces", async () => {
    const created = await readJson(
      await playbookPOST(
        request(tokenA, "/api/playbook", "POST", {
          name: "Private plan",
          category: "scaling",
          comp: "Ornn · Sejuani · Azir · Zeri · Milio",
        }),
      ),
    );
    const id = created.json.data.strategy.id;

    const otherList = await readJson(await playbookGET(request(tokenB, "/api/playbook", "GET")));
    expect(otherList.json.data.strategies.some((s: { id: string }) => s.id === id)).toBe(false);

    const otherPatch = await readJson(
      await playbookPATCH(request(tokenB, `/api/playbook/${id}`, "PATCH", { name: "Hijacked" }), context({ strategyId: id })),
    );
    expect(otherPatch.status).toBe(404);
    expect(otherPatch.json.error.code).toBe("NOT_FOUND");

    const otherDelete = await readJson(
      await playbookDELETE(request(tokenB, `/api/playbook/${id}`, "DELETE"), context({ strategyId: id })),
    );
    expect(otherDelete.status).toBe(404);

    const ownerRow = await db.playbookStrategyRecord.findUniqueOrThrow({ where: { id } });
    expect(ownerRow.name).toBe("Private plan");
    expect(ownerRow.workspaceId).toBe(wsA);
    await db.playbookStrategyRecord.delete({ where: { id } });
  });
});

describe("players and objectives API", () => {
  it("creates players, rejects duplicate keys, and manages objectives", async () => {
    const created = await readJson(
      await playersPOST(
        request(tokenA, "/api/players", "POST", {
          playerKey: "p-driftt",
          handle: "Driftt",
          role: "TOP",
          champions: ["wukong", "camille"],
          form: 78,
          confidence: 84,
          availability: "available",
          notes: "Strong side-lane hold",
        }),
      ),
    );
    expect(created.status).toBe(200);
    const player = created.json.data.player;
    expect(player.champions).toEqual(["wukong", "camille"]);
    expect(player.objectives).toEqual([]);

    const duplicate = await readJson(
      await playersPOST(
        request(tokenA, "/api/players", "POST", { playerKey: "p-driftt", handle: "Duplicate", role: "MID" }),
      ),
    );
    expect(duplicate.status).toBe(400);
    expect(duplicate.json.error.code).toBe("VALIDATION_ERROR");
    expect(duplicate.json.error.message).toContain("already exists");

    const badRole = await readJson(
      await playersPOST(
        request(tokenA, "/api/players", "POST", { playerKey: "p-bad", handle: "Bad", role: "CARRY" }),
      ),
    );
    expect(badRole.status).toBe(400);

    const objectiveCreated = await readJson(
      await objectivePOST(
        request(tokenA, `/api/players/${player.id}/objectives`, "POST", {
          title: "Cut deaths before 14:00",
          owner: "Coach",
          target: "< 1.2 per game",
          dueDate: "2026-11-21",
        }),
        context({ playerId: player.id }),
      ),
    );
    expect(objectiveCreated.status).toBe(200);
    const objective = objectiveCreated.json.data.objective;
    expect(objective.status).toBe("open");

    const toggled = await readJson(
      await objectivePATCH(
        request(tokenA, `/api/objectives/${objective.id}`, "PATCH", { status: "done" }),
        context({ objectiveId: objective.id }),
      ),
    );
    expect(toggled.status).toBe(200);
    expect(toggled.json.data.objective.status).toBe("done");

    const listed = await readJson(await playersGET(request(tokenA, "/api/players", "GET")));
    const row = listed.json.data.players.find((p: { id: string }) => p.id === player.id);
    expect(row.objectives).toHaveLength(1);
    expect(row.objectives[0].status).toBe("done");

    const playerPatched = await readJson(
      await playerPATCH(
        request(tokenA, `/api/players/${player.id}`, "PATCH", { availability: "questionable", notes: "Wrist strain" }),
        context({ playerId: player.id }),
      ),
    );
    expect(playerPatched.status).toBe(200);
    expect(playerPatched.json.data.player.availability).toBe("questionable");
    expect(playerPatched.json.data.player.notes).toBe("Wrist strain");

    const objectiveRemoved = await readJson(
      await objectiveDELETE(
        request(tokenA, `/api/objectives/${objective.id}`, "DELETE"),
        context({ objectiveId: objective.id }),
      ),
    );
    expect(objectiveRemoved.status).toBe(200);

    const removed = await readJson(
      await playerDELETE(request(tokenA, `/api/players/${player.id}`, "DELETE"), context({ playerId: player.id })),
    );
    expect(removed.status).toBe(200);
  });

  it("scopes players and objectives to their workspace", async () => {
    const created = await readJson(
      await playersPOST(
        request(tokenA, "/api/players", "POST", { playerKey: "p-private", handle: "Private", role: "JUNGLE" }),
      ),
    );
    const playerId = created.json.data.player.id;
    const objective = await readJson(
      await objectivePOST(
        request(tokenA, `/api/players/${playerId}/objectives`, "POST", { title: "Private goal" }),
        context({ playerId }),
      ),
    );
    const objectiveId = objective.json.data.objective.id;

    const otherList = await readJson(await playersGET(request(tokenB, "/api/players", "GET")));
    expect(otherList.json.data.players.some((p: { id: string }) => p.id === playerId)).toBe(false);

    const otherPatch = await readJson(
      await playerPATCH(
        request(tokenB, `/api/players/${playerId}`, "PATCH", { handle: "Hijacked" }),
        context({ playerId }),
      ),
    );
    expect(otherPatch.status).toBe(404);

    const otherObjective = await readJson(
      await objectivePATCH(
        request(tokenB, `/api/objectives/${objectiveId}`, "PATCH", { status: "done" }),
        context({ objectiveId }),
      ),
    );
    expect(otherObjective.status).toBe(404);

    const otherPlayerObjective = await readJson(
      await objectivePOST(
        request(tokenB, `/api/players/${playerId}/objectives`, "POST", { title: "Injected" }),
        context({ playerId }),
      ),
    );
    expect(otherPlayerObjective.status).toBe(404);

    const ownerPlayer = await db.playerRecord.findUniqueOrThrow({ where: { id: playerId } });
    expect(ownerPlayer.handle).toBe("Private");
    const ownerObjective = await db.coachingObjectiveRecord.findUniqueOrThrow({ where: { id: objectiveId } });
    expect(ownerObjective.status).toBe("open");

    await db.coachingObjectiveRecord.deleteMany({ where: { playerId } });
    await db.playerRecord.delete({ where: { id: playerId } });
  });
});

describe("practice planner API", () => {
  it("creates, updates and deletes practice sessions with validation", async () => {
    const created = await readJson(
      await practicePOST(
        request(tokenA, "/api/practice", "POST", {
          kind: "scrim",
          date: "2026-11-18",
          time: "18:00",
          opponent: "NVX",
          focus: "Draft phase 1 review",
          notes: "Best of five block",
        }),
      ),
    );
    expect(created.status).toBe(200);
    const session = created.json.data.session;
    expect(session.status).toBe("scheduled");

    const listed = await readJson(await practiceGET(request(tokenA, "/api/practice", "GET")));
    expect(listed.json.data.sessions.some((s: { id: string }) => s.id === session.id)).toBe(true);

    const patched = await readJson(
      await practicePATCH(
        request(tokenA, `/api/practice/${session.id}`, "PATCH", { status: "done", result: "win" }),
        context({ practiceId: session.id }),
      ),
    );
    expect(patched.status).toBe(200);
    expect(patched.json.data.session.status).toBe("done");
    expect(patched.json.data.session.result).toBe("win");

    const invalid = await readJson(
      await practicePOST(request(tokenA, "/api/practice", "POST", { kind: "party", date: "18/11/2026", time: "6pm" })),
    );
    expect(invalid.status).toBe(400);
    expect(invalid.json.error.code).toBe("VALIDATION_ERROR");

    const otherList = await readJson(await practiceGET(request(tokenB, "/api/practice", "GET")));
    expect(otherList.json.data.sessions.some((s: { id: string }) => s.id === session.id)).toBe(false);
    const otherDelete = await readJson(
      await practiceDELETE(request(tokenB, `/api/practice/${session.id}`, "DELETE"), context({ practiceId: session.id })),
    );
    expect(otherDelete.status).toBe(404);

    const removed = await readJson(
      await practiceDELETE(request(tokenA, `/api/practice/${session.id}`, "DELETE"), context({ practiceId: session.id })),
    );
    expect(removed.status).toBe(200);
  });
});

describe("VOD reviews API", () => {
  it("creates reviews with reference validation and workspace scoping", async () => {
    const created = await readJson(
      await vodReviewsPOST(
        request(tokenA, "/api/vod/reviews", "POST", {
          title: "SGT vs NVX — Game 2",
          videoRef: "https://example.com/vod/g2",
          gameContext: "Game 2 review",
        }),
      ),
    );
    expect(created.status).toBe(200);
    const review = created.json.data.review;
    expect(review.title).toBe("SGT vs NVX — Game 2");

    for (const badRef of ["javascript:alert(1)", "data:text/html,<script>x</script>", `https://example.com/${"a".repeat(2050)}`]) {
      const bad = await readJson(
        await vodReviewsPOST(request(tokenA, "/api/vod/reviews", "POST", { title: "Bad ref", videoRef: badRef })),
      );
      expect(bad.status).toBe(400);
      expect(bad.json.error.code).toBe("VALIDATION_ERROR");
    }

    const listed = await readJson(await vodReviewsGET(request(tokenA, "/api/vod/reviews", "GET")));
    expect(listed.status).toBe(200);
    expect(listed.json.data.reviews.some((r: { id: string }) => r.id === review.id)).toBe(true);

    const otherList = await readJson(await vodReviewsGET(request(tokenB, "/api/vod/reviews", "GET")));
    expect(otherList.json.data.reviews.some((r: { id: string }) => r.id === review.id)).toBe(false);

    const otherPatch = await readJson(
      await vodReviewPATCH(
        request(tokenB, `/api/vod/reviews/${review.id}`, "PATCH", { title: "Hijacked" }),
        context({ reviewId: review.id }),
      ),
    );
    expect(otherPatch.status).toBe(404);

    const patched = await readJson(
      await vodReviewPATCH(
        request(tokenA, `/api/vod/reviews/${review.id}`, "PATCH", { title: "Game 2 review", status: "reviewed" }),
        context({ reviewId: review.id }),
      ),
    );
    expect(patched.status).toBe(200);
    expect(patched.json.data.review.status).toBe("reviewed");

    const otherDelete = await readJson(
      await vodReviewDELETE(request(tokenB, `/api/vod/reviews/${review.id}`, "DELETE"), context({ reviewId: review.id })),
    );
    expect(otherDelete.status).toBe(404);

    const removed = await readJson(
      await vodReviewDELETE(request(tokenA, `/api/vod/reviews/${review.id}`, "DELETE"), context({ reviewId: review.id })),
    );
    expect(removed.status).toBe(200);
  });

  it("validates annotations, sorts by timestamp and requires real evidence ids", async () => {
    const reviewCreated = await readJson(
      await vodReviewsPOST(request(tokenA, "/api/vod/reviews", "POST", { title: "Evidence review", videoRef: "local-review-ref-1" })),
    );
    const reviewId = reviewCreated.json.data.review.id;

    const badEvidence = await readJson(
      await annotationsPOST(
        request(tokenA, `/api/vod/reviews/${reviewId}/annotations`, "POST", {
          timestampMs: 1000,
          category: "evidence",
          content: "Unknown evidence link",
          evidenceId: "EV-DOES-NOT-EXIST",
        }),
        context({ reviewId }),
      ),
    );
    expect(badEvidence.status).toBe(400);
    expect(badEvidence.json.error.code).toBe("VALIDATION_ERROR");

    const badCategory = await readJson(
      await annotationsPOST(
        request(tokenA, `/api/vod/reviews/${reviewId}/annotations`, "POST", {
          timestampMs: 1000,
          category: "invalid",
          content: "Bad category",
        }),
        context({ reviewId }),
      ),
    );
    expect(badCategory.status).toBe(400);

    const badTimestamp = await readJson(
      await annotationsPOST(
        request(tokenA, `/api/vod/reviews/${reviewId}/annotations`, "POST", {
          timestampMs: 21_600_001,
          category: "note",
          content: "Too late",
        }),
        context({ reviewId }),
      ),
    );
    expect(badTimestamp.status).toBe(400);

    const evidenceResponse = await readJson(
      await evidenceListGET(request(tokenA, "/api/evidence/all", "GET"), context({ evidenceId: "all" })),
    );
    const evidenceId = evidenceResponse.json.data[0]?.id as string;
    expect(evidenceId).toMatch(/^EV-/);

    const later = await readJson(
      await annotationsPOST(
        request(tokenA, `/api/vod/reviews/${reviewId}/annotations`, "POST", {
          timestampMs: 822_000,
          category: "evidence",
          content: "Herald fight",
          evidenceId,
        }),
        context({ reviewId }),
      ),
    );
    expect(later.status).toBe(200);
    const annotation = later.json.data.annotation;
    expect(annotation.evidenceId).toBe(evidenceId);

    const earlier = await readJson(
      await annotationsPOST(
        request(tokenA, `/api/vod/reviews/${reviewId}/annotations`, "POST", {
          timestampMs: 60_000,
          category: "note",
          content: "Opening draft",
        }),
        context({ reviewId }),
      ),
    );
    expect(earlier.status).toBe(200);

    const sorted = await readJson(
      await annotationsGET(request(tokenA, `/api/vod/reviews/${reviewId}/annotations`, "GET"), context({ reviewId })),
    );
    expect(sorted.status).toBe(200);
    expect(sorted.json.data.annotations.map((a: { timestampMs: number }) => a.timestampMs)).toEqual([60_000, 822_000]);

    const otherPost = await readJson(
      await annotationsPOST(
        request(tokenB, `/api/vod/reviews/${reviewId}/annotations`, "POST", {
          timestampMs: 1000,
          category: "note",
          content: "Cross workspace",
        }),
        context({ reviewId }),
      ),
    );
    expect(otherPost.status).toBe(404);

    const otherAnnotationPatch = await readJson(
      await annotationPATCH(
        request(tokenB, `/api/vod/annotations/${annotation.id}`, "PATCH", { content: "Hijacked" }),
        context({ annotationId: annotation.id }),
      ),
    );
    expect(otherAnnotationPatch.status).toBe(404);

    const patched = await readJson(
      await annotationPATCH(
        request(tokenA, `/api/vod/annotations/${annotation.id}`, "PATCH", { content: "Herald fight (updated)" }),
        context({ annotationId: annotation.id }),
      ),
    );
    expect(patched.status).toBe(200);
    expect(patched.json.data.annotation.content).toBe("Herald fight (updated)");

    const removed = await readJson(
      await annotationDELETE(
        request(tokenA, `/api/vod/annotations/${annotation.id}`, "DELETE"),
        context({ annotationId: annotation.id }),
      ),
    );
    expect(removed.status).toBe(200);

    const deletedReview = await readJson(
      await vodReviewDELETE(request(tokenA, `/api/vod/reviews/${reviewId}`, "DELETE"), context({ reviewId })),
    );
    expect(deletedReview.status).toBe(200);
    expect(await db.vodAnnotationRecord.count({ where: { reviewId } })).toBe(0);
  });
});

describe("self-scout games API", () => {
  it("creates, filters and deletes self-scout games with validation", async () => {
    const created = await readJson(
      await gamesPOST(
        request(tokenA, "/api/self-scout/games", "POST", {
          date: "2026-10-20",
          source: "scrim",
          opponent: "NVX",
          result: "win",
          notes: "Scrim block",
          picks: [
            { playerId: "p-top", championId: "aatrox", role: "TOP", result: "win" },
            { playerId: "p-jgl", championId: "leesin", role: "JUNGLE", result: "loss" },
          ],
        }),
      ),
    );
    expect(created.status).toBe(200);
    const game = created.json.data.game;
    expect(game.picks).toHaveLength(2);
    expect(game.source).toBe("scrim");

    const badChampion = await readJson(
      await gamesPOST(
        request(tokenA, "/api/self-scout/games", "POST", {
          date: "2026-10-20",
          source: "scrim",
          picks: [{ playerId: "p-top", championId: "not-a-champion", role: "TOP", result: "win" }],
        }),
      ),
    );
    expect(badChampion.status).toBe(400);
    expect(badChampion.json.error.code).toBe("VALIDATION_ERROR");

    const badRole = await readJson(
      await gamesPOST(
        request(tokenA, "/api/self-scout/games", "POST", {
          date: "2026-10-20",
          source: "scrim",
          picks: [{ playerId: "p-top", championId: "aatrox", role: "CARRY", result: "win" }],
        }),
      ),
    );
    expect(badRole.status).toBe(400);

    const badDate = await readJson(
      await gamesPOST(
        request(tokenA, "/api/self-scout/games", "POST", {
          date: "20/10/2026",
          source: "scrim",
          picks: [{ playerId: "p-top", championId: "aatrox", role: "TOP", result: "win" }],
        }),
      ),
    );
    expect(badDate.status).toBe(400);

    const emptyPicks = await readJson(
      await gamesPOST(request(tokenA, "/api/self-scout/games", "POST", { date: "2026-10-20", source: "scrim", picks: [] })),
    );
    expect(emptyPicks.status).toBe(400);

    const listed = await readJson(await gamesGET(request(tokenA, "/api/self-scout/games?playerId=p-top", "GET")));
    expect(listed.status).toBe(200);
    expect(listed.json.data.games.some((row: { id: string }) => row.id === game.id)).toBe(true);

    const missingPlayer = await readJson(await gamesGET(request(tokenA, "/api/self-scout/games?playerId=p-nobody", "GET")));
    expect(missingPlayer.json.data.games.some((row: { id: string }) => row.id === game.id)).toBe(false);

    const otherDelete = await readJson(
      await gameDELETE(request(tokenB, `/api/self-scout/games/${game.id}`, "DELETE"), context({ gameId: game.id })),
    );
    expect(otherDelete.status).toBe(404);

    const removed = await readJson(
      await gameDELETE(request(tokenA, `/api/self-scout/games/${game.id}`, "DELETE"), context({ gameId: game.id })),
    );
    expect(removed.status).toBe(200);
  });

  it("imports valid CSV grouped by game and inserts nothing on invalid input", async () => {
    const header = "gameId,date,source,opponent,result,playerId,championId,role";
    const validCsv = [
      header,
      "g-1,2026-10-20,official,NVX,win,p-top,aatrox,TOP",
      "g-1,2026-10-20,official,NVX,win,p-jgl,leesin,JUNGLE",
      "g-2,2026-10-21,scrim,NVX,loss,p-top,gwen,TOP",
      "g-2,2026-10-21,scrim,NVX,loss,p-mid,ahri,MID",
    ].join("\n");
    const before = await db.selfScoutGameRecord.count({ where: { workspaceId: wsA } });
    const imported = await readJson(await importPOST(request(tokenA, "/api/self-scout/games/import", "POST", { csv: validCsv })));
    expect(imported.status).toBe(200);
    expect(imported.json.data.importedGames).toBe(2);
    expect(imported.json.data.importedPicks).toBe(4);
    expect(await db.selfScoutGameRecord.count({ where: { workspaceId: wsA } })).toBe(before + 2);

    const badHeader = await readJson(
      await importPOST(request(tokenA, "/api/self-scout/games/import", "POST", { csv: "gameId,date\nx,2026-10-20" })),
    );
    expect(badHeader.status).toBe(400);
    expect(badHeader.json.error.code).toBe("VALIDATION_ERROR");

    const inconsistent = [
      header,
      "g-x,2026-10-20,official,NVX,win,p-top,aatrox,TOP",
      "g-x,2026-10-21,official,NVX,win,p-mid,ahri,MID",
    ].join("\n");
    const badConsistency = await readJson(
      await importPOST(request(tokenA, "/api/self-scout/games/import", "POST", { csv: inconsistent })),
    );
    expect(badConsistency.status).toBe(400);
    expect(badConsistency.json.error.code).toBe("VALIDATION_ERROR");

    const badChampionRow = [
      header,
      "g-y,2026-10-20,official,NVX,win,p-top,not-a-champion,TOP",
    ].join("\n");
    const badRow = await readJson(
      await importPOST(request(tokenA, "/api/self-scout/games/import", "POST", { csv: badChampionRow })),
    );
    expect(badRow.status).toBe(400);

    const oversized = `${header}\n${"x".repeat(512_001)}`;
    const tooBig = await readJson(
      await importPOST(request(tokenA, "/api/self-scout/games/import", "POST", { csv: oversized })),
    );
    expect(tooBig.status).toBe(400);
    expect(tooBig.json.error.code).toBe("VALIDATION_ERROR");
    expect(tooBig.json.error.message).toContain("512");

    expect(await db.selfScoutGameRecord.count({ where: { workspaceId: wsA } })).toBe(before + 2);
    await db.selfScoutGameRecord.deleteMany({ where: { workspaceId: wsA } });
  });
});

describe("watchlist API", () => {
  it("upserts by workspace and team, then deletes", async () => {
    const created = await readJson(
      await watchlistPOST(request(tokenA, "/api/watchlist", "POST", { teamId: "NVX", label: "Nova Vanguard" })),
    );
    expect(created.status).toBe(200);
    const item = created.json.data.item;
    expect(item.teamId).toBe("NVX");

    const updated = await readJson(
      await watchlistPOST(request(tokenA, "/api/watchlist", "POST", { teamId: "NVX", label: "Nova Vanguard (focus)" })),
    );
    expect(updated.status).toBe(200);
    expect(updated.json.data.item.id).toBe(item.id);
    expect(updated.json.data.item.label).toBe("Nova Vanguard (focus)");

    const listed = await readJson(await watchlistGET(request(tokenA, "/api/watchlist", "GET")));
    expect(listed.json.data.watchlist).toHaveLength(1);

    const otherList = await readJson(await watchlistGET(request(tokenB, "/api/watchlist", "GET")));
    expect(otherList.json.data.watchlist).toHaveLength(0);

    const otherDelete = await readJson(
      await watchlistDELETE(request(tokenB, `/api/watchlist/${item.id}`, "DELETE"), context({ watchId: item.id })),
    );
    expect(otherDelete.status).toBe(404);

    const removed = await readJson(
      await watchlistDELETE(request(tokenA, `/api/watchlist/${item.id}`, "DELETE"), context({ watchId: item.id })),
    );
    expect(removed.status).toBe(200);

    const empty = await readJson(await watchlistGET(request(tokenA, "/api/watchlist", "GET")));
    expect(empty.json.data.watchlist).toHaveLength(0);
  });
});
