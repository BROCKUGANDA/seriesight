import { describe, it, expect } from "vitest";
import { championHistory, winRate, trendSlope, roleProfile } from "@/domain/selfscout/analytics";
import type { Role } from "@/domain/types";

function pick(playerId: string, championId: string, role: Role, result: string) {
  return { playerId, championId, role, result };
}

describe("championHistory", () => {
  const games = [
    {
      id: "g1",
      date: "2026-10-20",
      picks: [pick("p1", "aatrox", "TOP", "win"), pick("p2", "lee_sin", "JUNGLE", "loss")],
    },
    {
      id: "g2",
      date: "2026-10-22",
      picks: [pick("p1", "aatrox", "TOP", "loss"), pick("p1", "gwen", "TOP", "win")],
    },
  ];

  it("aggregates picks per player per champion", () => {
    const h = championHistory(games, "p1");
    expect(h.length).toBe(2);
    const aatrox = h.find((x) => x.championId === "aatrox")!;
    expect(aatrox.games).toBe(2);
    expect(aatrox.wins).toBe(1);
    expect(aatrox.roles.TOP).toBe(2);
  });

  it("returns empty for unknown player", () => {
    expect(championHistory(games, "nope").length).toBe(0);
  });
});

describe("winRate", () => {
  it("computes overall win rate", () => {
    const h = [
      { championId: "a", games: 4, wins: 3, roles: { TOP: 4, JUNGLE: 0, MID: 0, BOT: 0, SUPPORT: 0 } },
      { championId: "b", games: 6, wins: 2, roles: { TOP: 0, JUNGLE: 6, MID: 0, BOT: 0, SUPPORT: 0 } },
    ];
    expect(winRate(h)).toBe(5 / 10);
    expect(winRate([])).toBe(0);
  });
});

describe("trendSlope", () => {
  it("returns 0 for fewer than 2 points", () => {
    expect(trendSlope([])).toBe(0);
    expect(trendSlope([{ date: "2026-01-01", value: 5 }])).toBe(0);
  });

  it("computes positive slope for increasing series", () => {
    expect(trendSlope([{ date: "d1", value: 1 }, { date: "d2", value: 2 }, { date: "d3", value: 3 }])).toBeGreaterThan(0);
  });
});

describe("roleProfile", () => {
  it("aggregates champions used by role players", () => {
    const p = roleProfile("TOP", [
      { playerId: "p1", championsUsed: ["aatrox", "gwen"] },
      { playerId: "p2", championsUsed: ["gwen", "gnar"] },
    ]);
    expect(p.championsUsed.sort()).toEqual(["aatrox", "gnar", "gwen"]);
    expect(p.players).toEqual(["p1", "p2"]);
  });
});
