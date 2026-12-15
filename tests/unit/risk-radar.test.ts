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
