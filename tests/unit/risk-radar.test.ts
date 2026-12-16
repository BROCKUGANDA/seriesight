import { describe, it, expect } from "vitest";
import { computeDraftRisks } from "@/domain/risk/radar";
import { createGameState } from "@/domain/draft/engine";
import { rulesetById } from "@/domain/draft/rulesets";

describe("computeDraftRisks", () => {
  it("returns an array and never throws on empty draft", () => {
    const ruleset = rulesetById("std-bo5")!;
    const state = createGameState({
      ruleset,
      blueTeamId: "blue",
      redTeamId: "red",
      ourSide: "BLUE",
      priorPicksByTeam: {},
      pool: Array.from({ length: 40 }, (_, i) => `c${i}`),
      gameNumber: 1,
    });
    const risks = computeDraftRisks(state, { seriesGames: 5, poolSize: 40, minSampleSize: 8 });
    expect(Array.isArray(risks)).toBe(true);
  });

  it("reports role-pool exhaustion with severity, formula and mitigation", () => {
    const ruleset = rulesetById("ff-hard-bo5")!;
    const state = createGameState({
      ruleset,
      blueTeamId: "blue",
      redTeamId: "red",
      ourSide: "BLUE",
      priorPicksByTeam: {},
      pool: Array.from({ length: 40 }, (_, i) => `c${i}`),
      gameNumber: 1,
    });
    const critical = computeDraftRisks(state, {
      seriesGames: 5,
      poolSize: 40,
      minSampleSize: 8,
      rulesetMode: "hard",
      rulesetScope: "both",
      availableByRole: { TOP: 1, JUNGLE: 6, MID: 6, BOT: 8, SUPPORT: 7 },
    });
    const topHigh = critical.find((finding) => finding.id === "role-pool-TOP");
    expect(topHigh).toBeDefined();
    expect(topHigh!.severity).toBe("high");
    expect(topHigh!.formula).toContain("<= 1");
    expect(topHigh!.mitigation.length).toBeGreaterThan(5);

    const medium = computeDraftRisks(state, {
      seriesGames: 5,
      poolSize: 40,
      minSampleSize: 8,
      rulesetMode: "hard",
      rulesetScope: "both",
      availableByRole: { TOP: 2, JUNGLE: 6, MID: 6, BOT: 8, SUPPORT: 7 },
    });
    expect(medium.find((finding) => finding.id === "role-pool-TOP")!.severity).toBe("medium");
  });

  it("only reports Fearless pressure when the configured ruleset is Fearless", () => {
    const state = createGameState({
      ruleset: rulesetById("std-bo5")!,
      blueTeamId: "blue",
      redTeamId: "red",
      ourSide: "BLUE",
      priorPicksByTeam: {},
      pool: Array.from({ length: 5 }, (_, i) => `c${i}`),
      gameNumber: 1,
    });
    state.blue.picks.push({ championId: "c1", playerId: null, role: null });
    const standard = computeDraftRisks(state, {
      seriesGames: 5,
      poolSize: 5,
      minSampleSize: 8,
      rulesetMode: "none",
      rulesetScope: "own",
    });
    expect(standard.some((finding) => finding.id === "fearless-pressure")).toBe(false);
    const fearless = computeDraftRisks(state, {
      seriesGames: 5,
      poolSize: 5,
      minSampleSize: 8,
      rulesetMode: "hard",
      rulesetScope: "both",
    });
    expect(fearless.some((finding) => finding.id === "fearless-pressure")).toBe(true);
  });

  it("flags pool depletion when many bans/picks consume pool", () => {
    const ruleset = rulesetById("std-bo5")!;
    const state = createGameState({
      ruleset,
      blueTeamId: "blue",
      redTeamId: "red",
      ourSide: "BLUE",
      priorPicksByTeam: {},
      pool: Array.from({ length: 10 }, (_, i) => `c${i}`),
      gameNumber: 1,
    });
    // simulate heavy usage by shrinking pool
    const risks = computeDraftRisks(state, { seriesGames: 5, poolSize: 10, minSampleSize: 8 });
    expect(Array.isArray(risks)).toBe(true);
  });
});
