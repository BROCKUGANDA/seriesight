import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { randomBytes, randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { identityContext, SESSION_COOKIE, tokenDigest, type Identity } from "@/lib/auth";
import { ALL_ROLES, type DraftSession, type Side } from "@/domain/types";
import { CHAMPIONS, getChampion } from "@/fixtures/champions";
import { rulesetById } from "@/domain/draft/rulesets";
import {
  applyDraftAction,
  assignPickRole,
  counterfactual,
  createSession,
  finalizeCurrentGame,
  getSession,
  seriesRestrictions,
  startNextGame,
} from "@/services/draft";
import { GET as scenariosGET, POST as scenariosPOST } from "@/app/api/series-lab/scenarios/route";
import { POST as branchPOST } from "@/app/api/series-lab/scenarios/[scenarioId]/branch/route";
import { DELETE as scenarioDELETE } from "@/app/api/series-lab/scenarios/[scenarioId]/route";
import { GET as riskGET } from "@/app/api/draft/sessions/[sessionId]/risk/route";
import { POST as draftSessionPOST } from "@/app/api/draft/sessions/route";

const wsA = `test-scenario-a-${randomUUID()}`;
const wsB = `test-scenario-b-${randomUUID()}`;
const tokenA = randomBytes(32).toString("hex");
const tokenB = randomBytes(32).toString("hex");

const identityA: Identity = {
  userId: null,
  workspaceId: wsA,
  name: "Scenario Test A",
  email: "scenario-a@test.invalid",
  kind: "judge",
  role: "Test sandbox",
  signedInAt: new Date().toISOString(),
  isAdmin: false,
};

function asA<T>(fn: () => Promise<T>): Promise<T> {
  return identityContext.run(identityA, fn);
}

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
  await db.seriesScenarioRecord.deleteMany({ where });
  await db.draftSessionRecord.deleteMany({ where });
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

interface ScenarioView {
  id: string;
  parentId: string | null;
  name: string;
  gameNumber: number;
  ruleset: { id: string; mode: string; scope: string };
  snapshotPicks: Record<string, { blue: string[]; red: string[] }>;
  restrictionsForNextGame: { blue: string[]; red: string[] };
  remainingPoolForNextGame: { blue: string[]; red: string[] };
}

async function completeGame(sessionId: string): Promise<DraftSession> {
  let session = await getSession(sessionId);
  const ruleset = rulesetById(session.rulesetId)!;

  const reserved = new Set<string>();
  const reserve: Record<Side, { champId: string; role: string }[]> = { BLUE: [], RED: [] };
  for (const side of ["BLUE", "RED"] as const) {
    for (const role of ALL_ROLES) {
      const champion = CHAMPIONS.find((champ) => champ.primaryRole === role && !reserved.has(champ.id));
      if (!champion) throw new Error(`No champion available for ${role}`);
      reserved.add(champion.id);
      reserve[side].push({ champId: champion.id, role });
    }
  }
  const usedBans = new Set<string>();
  const pickCounts: Record<Side, number> = { BLUE: 0, RED: 0 };
  for (const slot of ruleset.actionSequence) {
    let championId: string;
    if (slot.type === "pick") {
      championId = reserve[slot.side][pickCounts[slot.side]].champId;
      pickCounts[slot.side] += 1;
    } else {
      const champion = CHAMPIONS.find((champ) => !reserved.has(champ.id) && !usedBans.has(champ.id));
      if (!champion) throw new Error("No champion available for ban");
      usedBans.add(champion.id);
      championId = champion.id;
    }
    const result = await applyDraftAction(sessionId, {
      type: slot.type,
      championId,
      expectedStateVersion: session.stateVersion,
    });
    session = result.session;
  }
  for (const side of ["BLUE", "RED"] as const) {
    for (let i = 0; i < 5; i++) {
      const role = ALL_ROLES[i];
      const result = await assignPickRole(sessionId, {
        side,
        pickIndex: i,
        role,
        expectedStateVersion: session.stateVersion,
      });
      session = result.session;
    }
  }
  const finalized = await finalizeCurrentGame(sessionId, session.stateVersion);
  return finalized.session;
}

async function setupFinalizedSeries(rulesetId: string): Promise<DraftSession> {
  return asA(async () => {
    const created = await createSession({ opponentTeamId: "NVX", format: "BO5", rulesetId });
    await completeGame(created.id);
    const advanced = await startNextGame(created.id, (await getSession(created.id)).stateVersion);
    return advanced.session;
  });
}

describe("series scenario engine", () => {
  it("rejects root creation before any game is finalized", async () => {
    const created = await asA(() => createSession({ opponentTeamId: "NVX", format: "BO5", rulesetId: "ff-hard-bo5" }));
    const response = await readJson(
      await scenariosPOST(request(tokenA, "/api/series-lab/scenarios", "POST", { sessionId: created.id })),
    );
    expect(response.status).toBe(400);
    expect(response.json.error.code).toBe("SCENARIO_INVALID_TRANSITION");
    await db.draftSessionRecord.delete({ where: { id: created.id } });
  });

  it("branches Hard Fearless scenarios immutably, enforces limits, and leaves the session untouched", async () => {
    const session = await setupFinalizedSeries("ff-hard-bo5");
    const beforeRow = await db.draftSessionRecord.findUniqueOrThrow({ where: { id: session.id } });
    const game1 = session.games.find((game) => game.gameNumber === 1)!;
    const bluePicks = game1.blue.picks.map((pick) => pick.championId);
    const redPicks = game1.red.picks.map((pick) => pick.championId);
    const banned = [
      ...game1.blue.bans.filter((c): c is string => Boolean(c)),
      ...game1.red.bans.filter((c): c is string => Boolean(c)),
    ];
    const used = new Set([...bluePicks, ...redPicks, ...banned]);
    const removeChampion = bluePicks[0];
    const addChampion = session.pool.find((id) => !used.has(id) && getChampion(id))!;
    expect(addChampion).toBeTruthy();

    const rootResponse = await readJson(
      await scenariosPOST(request(tokenA, "/api/series-lab/scenarios", "POST", { sessionId: session.id })),
    );
    expect(rootResponse.status).toBe(200);
    const root = rootResponse.json.data.scenario as ScenarioView;
    expect(root.parentId).toBeNull();
    expect(root.gameNumber).toBe(1);
    expect(root.ruleset.mode).toBe("hard");
    expect(root.snapshotPicks["1"].blue).toEqual(bluePicks);
    expect(root.snapshotPicks["1"].red).toEqual(redPicks);
    expect(root.restrictionsForNextGame.blue).toEqual(expect.arrayContaining([...bluePicks, ...redPicks]));
    expect(root.remainingPoolForNextGame.blue).not.toContain(removeChampion);
    expect(root.remainingPoolForNextGame.blue).toContain(addChampion);

    const branchResponse = await readJson(
      await branchPOST(
        request(tokenA, `/api/series-lab/scenarios/${root.id}/branch`, "POST", {
          name: "Swap first blue pick",
          gameNumber: 1,
          removeChampionId: removeChampion,
          addChampionId: addChampion,
        }),
        context({ scenarioId: root.id }),
      ),
    );
    expect(branchResponse.status).toBe(200);
    const branch = branchResponse.json.data.scenario as ScenarioView;
    expect(branch.parentId).toBe(root.id);
    expect(branch.snapshotPicks["1"].blue).toContain(addChampion);
    expect(branch.snapshotPicks["1"].blue).not.toContain(removeChampion);
    expect(branch.restrictionsForNextGame.blue).toContain(addChampion);
    expect(branch.restrictionsForNextGame.blue).not.toContain(removeChampion);
    expect(branch.restrictionsForNextGame.red).toContain(addChampion);
    expect(branch.restrictionsForNextGame.red).not.toContain(removeChampion);
    expect(branch.remainingPoolForNextGame.blue).toContain(removeChampion);
    expect(branch.remainingPoolForNextGame.blue).not.toContain(addChampion);

    // Session persistence is untouched by scenario branching.
    const afterRow = await db.draftSessionRecord.findUniqueOrThrow({ where: { id: session.id } });
    expect(afterRow.gamesJson).toBe(beforeRow.gamesJson);
    expect(afterRow.stateVersion).toBe(beforeRow.stateVersion);
    const sourceSession = await asA(() => getSession(session.id));
    const rows = seriesRestrictions(sourceSession);
    const latestRestrictions = rows[rows.length - 1].restrictedNext;
    expect(latestRestrictions).toContain(removeChampion);
    expect(latestRestrictions).not.toContain(addChampion);

    const listed = await readJson(
      await scenariosGET(request(tokenA, `/api/series-lab/scenarios?sessionId=${session.id}`, "GET")),
    );
    expect(listed.status).toBe(200);
    expect(listed.json.data.scenarios.map((s: ScenarioView) => s.id)).toEqual(
      expect.arrayContaining([root.id, branch.id]),
    );

    const rootDelete = await readJson(
      await scenarioDELETE(request(tokenA, `/api/series-lab/scenarios/${root.id}`, "DELETE"), context({ scenarioId: root.id })),
    );
    expect(rootDelete.status).toBe(400);
    expect(rootDelete.json.error.code).toBe("SCENARIO_ROOT_IMMUTABLE");

    // 4 children allowed; 5th hits the limit (branch already occupies one child slot).
    for (let i = 2; i <= 4; i++) {
      const extra = await readJson(
        await branchPOST(
          request(tokenA, `/api/series-lab/scenarios/${root.id}/branch`, "POST", {
            name: `Branch ${i}`,
            gameNumber: 1,
            removeChampionId: removeChampion,
            addChampionId: addChampion,
          }),
          context({ scenarioId: root.id }),
        ),
      );
      expect(extra.status).toBe(200);
    }
    const fifth = await readJson(
      await branchPOST(
        request(tokenA, `/api/series-lab/scenarios/${root.id}/branch`, "POST", {
          name: "Branch 5",
          gameNumber: 1,
          removeChampionId: removeChampion,
          addChampionId: addChampion,
        }),
        context({ scenarioId: root.id }),
      ),
    );
    expect(fifth.status).toBe(409);
    expect(fifth.json.error.code).toBe("SCENARIO_LIMIT_REACHED");

    const otherBranch = await readJson(
      await branchPOST(
        request(tokenB, `/api/series-lab/scenarios/${root.id}/branch`, "POST", {
          name: "Cross workspace",
          gameNumber: 1,
          removeChampionId: removeChampion,
          addChampionId: addChampion,
        }),
        context({ scenarioId: root.id }),
      ),
    );
    expect(otherBranch.status).toBe(404);
    const otherList = await readJson(
      await scenariosGET(request(tokenB, `/api/series-lab/scenarios?sessionId=${session.id}`, "GET")),
    );
    expect(otherList.status).toBe(404);
    const otherDelete = await readJson(
      await scenarioDELETE(request(tokenB, `/api/series-lab/scenarios/${branch.id}`, "DELETE"), context({ scenarioId: branch.id })),
    );
    expect(otherDelete.status).toBe(404);

    const removedBranch = await readJson(
      await scenarioDELETE(request(tokenA, `/api/series-lab/scenarios/${branch.id}`, "DELETE"), context({ scenarioId: branch.id })),
    );
    expect(removedBranch.status).toBe(200);
    expect(await db.seriesScenarioRecord.findUnique({ where: { id: branch.id } })).toBeNull();
  });

  it("propagates Soft Fearless restrictions per team in branches and counterfactuals", async () => {
    const session = await setupFinalizedSeries("ff-soft-bo5");
    const game1 = session.games.find((game) => game.gameNumber === 1)!;
    const blueTeamId = game1.blueTeamId;
    const redTeamId = game1.redTeamId;
    const bluePicks = game1.blue.picks.map((pick) => pick.championId);
    const redPicks = game1.red.picks.map((pick) => pick.championId);
    const banned = [
      ...game1.blue.bans.filter((c): c is string => Boolean(c)),
      ...game1.red.bans.filter((c): c is string => Boolean(c)),
    ];
    const used = new Set([...bluePicks, ...redPicks, ...banned]);
    const removeChampion = bluePicks[0];
    const addChampion = session.pool.find((id) => !used.has(id) && getChampion(id))!;

    const rootResponse = await readJson(
      await scenariosPOST(request(tokenA, "/api/series-lab/scenarios", "POST", { sessionId: session.id })),
    );
    expect(rootResponse.status).toBe(200);
    const root = rootResponse.json.data.scenario as ScenarioView;
    expect(root.restrictionsForNextGame.blue).toEqual([...bluePicks].sort());
    expect(root.restrictionsForNextGame.red).toEqual([...redPicks].sort());

    const branchResponse = await readJson(
      await branchPOST(
        request(tokenA, `/api/series-lab/scenarios/${root.id}/branch`, "POST", {
          name: "Soft swap",
          gameNumber: 1,
          removeChampionId: removeChampion,
          addChampionId: addChampion,
        }),
        context({ scenarioId: root.id }),
      ),
    );
    expect(branchResponse.status).toBe(200);
    const branch = branchResponse.json.data.scenario as ScenarioView;
    expect(branch.restrictionsForNextGame.blue).toContain(addChampion);
    expect(branch.restrictionsForNextGame.blue).not.toContain(removeChampion);
    expect(branch.restrictionsForNextGame.red).not.toContain(addChampion);
    expect(branch.restrictionsForNextGame.red).not.toContain(removeChampion);
    expect(branch.restrictionsForNextGame.red).toEqual([...redPicks].sort());

    const cf = await asA(async () => {
      const s = await getSession(session.id);
      return counterfactual(s, { baseGameNumber: 1, removeChampionId: removeChampion, addChampionId: addChampion });
    });
    expect(cf.base.restrictedForNext).toEqual(expect.arrayContaining(bluePicks));
    expect(cf.variant.restrictedForNext).toContain(addChampion);
    expect(cf.variant.restrictedForNext).not.toContain(removeChampion);
    expect(cf.base.restrictedByTeam[blueTeamId]).toEqual(expect.arrayContaining(bluePicks));
    expect(cf.variant.restrictedByTeam[blueTeamId]).toContain(addChampion);
    expect(cf.variant.restrictedByTeam[redTeamId]).not.toContain(addChampion);
    expect(cf.base.restrictedByTeam[redTeamId]).toEqual(expect.arrayContaining(redPicks));
    expect(cf.base.poolRemaining).toBe(session.pool.length - cf.base.restrictedForNext.length);

    // Session pool size is respected by seriesRestrictions (not a hardcoded default pool).
    const smallPool = CHAMPIONS.slice(0, 40).map((champ) => champ.id);
    const pooled = await asA(() => createSession({ opponentTeamId: "NVX", format: "BO5", rulesetId: "ff-hard-bo5", pool: smallPool }));
    const pooledRows = await asA(async () => seriesRestrictions(await getSession(pooled.id)));
    expect(pooledRows[0].poolRemaining).toBe(40);
    await db.draftSessionRecord.delete({ where: { id: pooled.id } });
  });

  it("serves live risk findings by session and returns none for a fresh empty board", async () => {
    const sessionResponse = await readJson(
      await draftSessionPOST(request(tokenA, "/api/draft/sessions", "POST", { opponentTeamId: "NVX", format: "BO5", rulesetId: "ff-hard-bo5" })),
    );
    expect(sessionResponse.status).toBe(200);
    const freshId = sessionResponse.json.data.id as string;
    const freshRisk = await readJson(
      await riskGET(request(tokenA, `/api/draft/sessions/${freshId}/risk`, "GET"), context({ sessionId: freshId })),
    );
    expect(freshRisk.status).toBe(200);
    expect(freshRisk.json.data.findings).toEqual([]);

    const pool = [
      "aatrox",
      "sejuani", "vi", "leesin", "xinzhao", "nocturne",
      "ahri", "orianna", "azir", "syndra", "leblanc",
      "jinx", "kaisa", "ashe", "caitlyn", "zeri",
      "lulu", "milio", "rakan", "thresh",
    ];
    const lowPoolSession = await asA(() =>
      createSession({ opponentTeamId: "NVX", format: "BO5", rulesetId: "ff-hard-bo5", pool }),
    );
    const lowRisk = await readJson(
      await riskGET(request(tokenA, `/api/draft/sessions/${lowPoolSession.id}/risk`, "GET"), context({ sessionId: lowPoolSession.id })),
    );
    expect(lowRisk.status).toBe(200);
    const roleFinding = lowRisk.json.data.findings.find((finding: { id: string }) => finding.id === "role-pool-TOP");
    expect(roleFinding).toBeDefined();
    expect(roleFinding.severity).toBe("high");
    expect(roleFinding.formula).toContain("<= 1");
    expect(roleFinding.mitigation.length).toBeGreaterThan(5);

    const otherRisk = await readJson(
      await riskGET(request(tokenB, `/api/draft/sessions/${lowPoolSession.id}/risk`, "GET"), context({ sessionId: lowPoolSession.id })),
    );
    expect(otherRisk.status).toBe(404);

    await db.draftSessionRecord.delete({ where: { id: lowPoolSession.id } });
  });
});
