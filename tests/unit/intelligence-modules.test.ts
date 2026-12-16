import { describe, it, expect } from "vitest";
import { createGraph, addNode, addEdge, search, shortestPath, neighbors } from "@/domain/evidence/graph";
import { findSequences, topSequences } from "@/domain/macro/sequences";
import { Orchestrator, RETRIEVE_EVIDENCE, type ToolContext } from "@/domain/ai/orchestrator";
import { linkEvidenceToVod, linksForEvidence, formatTimestamp } from "@/domain/vod/links";
import { snapshotFromSession, replacePickInSnapshot, restrictionsForNextGame } from "@/domain/simulation/decision-tree";
import { rulesetById } from "@/domain/draft/rulesets";
import type { DraftSession } from "@/domain/types";

describe("evidence graph", () => {
  it("adds nodes/edges and finds shortest path", () => {
    const g = createGraph();
    addNode(g, { id: "a", kind: "team", label: "A" });
    addNode(g, { id: "b", kind: "player", label: "B" });
    addNode(g, { id: "c", kind: "evidence", label: "C" });
    addEdge(g, "a", "b", "roster");
    addEdge(g, "b", "c", "supports");
    expect(shortestPath(g, "a", "c")).toEqual(["a", "b", "c"]);
    expect(neighbors(g, "b").map((n) => n.id).sort()).toEqual(["a", "c"]);
    expect(search(g, "c").length).toBe(1);
  });
});

describe("macro sequences", () => {
  it("finds recurring ordered patterns", () => {
    const events = [
      { gameId: "g1", type: "kill", at: 1000 },
      { gameId: "g1", type: "turret", at: 2000 },
      { gameId: "g2", type: "kill", at: 1000 },
      { gameId: "g2", type: "turret", at: 2000 },
    ];
    const m = findSequences(events, ["kill", "turret"], 2);
    expect(m.occurrences).toBe(2);
    expect(topSequences(events, [["kill", "turret"]], 2).length).toBe(1);
  });
});

describe("ai orchestrator", () => {
  it("only runs permitted tools and grounds answers", async () => {
    const ctx: ToolContext = { permissions: new Set(["read:evidence"]), evidence: [{ id: "e1", label: "x", text: "alpha beta" }] };
    const o = new Orchestrator([RETRIEVE_EVIDENCE]);
    const r = await o.ask("alpha", ctx);
    expect(r.ok).toBe(true);
    expect(r.citations).toContain("e1");
    const noPerm: ToolContext = { permissions: new Set(), evidence: [] };
    const r2 = await o.ask("alpha", noPerm);
    expect(r2.ok).toBe(false);
  });
});

describe("vod links", () => {
  it("links evidence to timestamps and formats", () => {
    const l = linkEvidenceToVod({ evidenceId: "e1", videoRef: "v1", timestampMs: 65000 });
    expect(linksForEvidence([l], "e1").length).toBe(1);
    expect(formatTimestamp(65000)).toBe("1:05");
  });
});

describe("series decision tree helpers", () => {
  it("clones snapshots immutably and computes next-game restrictions", () => {
    const ruleset = rulesetById("ff-hard-bo5")!;
    const session = {
      id: "s",
      ourTeamId: "b",
      opponentTeamId: "r",
      pool: ["aatrox", "gwen", "ahri"],
      rulesetId: ruleset.id,
      mode: "hard",
      restrictionsScope: "both",
      games: [
        {
          gameNumber: 1,
          status: "finalized",
          blueTeamId: "b",
          redTeamId: "r",
          blue: { teamId: "b", picks: [{ championId: "aatrox", playerId: null, role: "TOP" }], bans: [] },
          red: { teamId: "r", picks: [{ championId: "ahri", playerId: null, role: "MID" }], bans: [] },
          actions: [],
        },
      ],
    } as unknown as DraftSession;
    const snapshot = snapshotFromSession(session);
    const variant = replacePickInSnapshot(snapshot, {
      gameNumber: 1,
      removeChampionId: "aatrox",
      addChampionId: "gwen",
    });
    expect(variant.games[0].bluePicks).toContain("gwen");
    expect(snapshot.games[0].bluePicks).toContain("aatrox");
    const base = restrictionsForNextGame(snapshot, ruleset);
    const alt = restrictionsForNextGame(variant, ruleset);
    expect(base.blue).toContain("aatrox");
    expect(alt.blue).toContain("gwen");
    expect(alt.blue).not.toContain("aatrox");
    expect(alt.red).toContain("gwen");
  });
});
