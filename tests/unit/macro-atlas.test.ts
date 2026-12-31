import { describe, it, expect } from "vitest";
import { eventRate, phaseStats, gameDuration } from "@/domain/macro/metrics";
import { findSequences, topSequences, STANDARD_PATTERNS } from "@/domain/macro/sequences";
import { getMacroAnalysis } from "@/services/macro";

describe("eventRate", () => {
  const events = [
    { gameId: "g1", type: "dragon", at: 300_000 },
    { gameId: "g2", type: "dragon", at: 400_000 },
    { gameId: "g3", type: "baron", at: 800_000 },
  ];

  it("computes rate with numerator and denominator", () => {
    const s = eventRate(events, "dragon", 3, "dragons / games");
    expect(s.numerator).toBe(2);
    expect(s.denominator).toBe(3);
    expect(s.rate).toBe(2 / 3);
    expect(s.confidence).toBe("low");
  });

  it("reports high confidence for large samples", () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ gameId: `g${i}`, type: "dragon", at: 100_000 }));
    const s = eventRate(many, "dragon", 25, "x");
    expect(s.confidence).toBe("high");
  });

  it("handles zero eligible games", () => {
    const s = eventRate([], "dragon", 0, "x");
    expect(s.rate).toBe(0);
    expect(s.confidence).toBe("low");
  });

  it("counts missing fields including NaN timestamps", () => {
    const bad = [{ gameId: "g1", type: "dragon", at: NaN }];
    const s = eventRate(bad, "dragon", 1, "x");
    // NaN is counted as missing by the domain logic
    expect(s.missingFields).toBe(1);
  });
});

describe("phaseStats", () => {
  const events = [
    { gameId: "g1", type: "dragon", at: 5 * 60_000 },
    { gameId: "g1", type: "dragon", at: 15 * 60_000 },
    { gameId: "g1", type: "dragon", at: 35 * 60_000 },
  ];

  it("counts events per phase bucket", () => {
    const phases = [
      { label: "0–10", startMin: 0, endMin: 10 },
      { label: "10–20", startMin: 10, endMin: 20 },
      { label: "30+", startMin: 30 },
    ];
    const r = phaseStats(events, "dragon", phases);
    expect(r.find((x) => x.label === "0–10")!.count).toBe(1);
    expect(r.find((x) => x.label === "10–20")!.count).toBe(1);
    expect(r.find((x) => x.label === "30+")!.count).toBe(1);
  });
});

describe("gameDuration", () => {
  it("averages valid durations", () => {
    expect(gameDuration([{ durationMs: 2000 }, { durationMs: 4000 }])).toEqual({ avgMs: 3000, count: 2 });
  });

  it("returns zero when no valid durations", () => {
    expect(gameDuration([{ durationMs: undefined }])).toEqual({ avgMs: 0, count: 0 });
  });
});

describe("macro analysis sequences", () => {
  it("derives strategic sequences from the real fixture timeline only", async () => {
    const analysis = await getMacroAnalysis("NVX", {});
    expect(analysis.modules).toHaveLength(10);
    expect(analysis.modules.map((m) => m.id)).toEqual(expect.arrayContaining([
      "first-dragon", "herald-control", "baron-control", "first-turret", "objective-sequence",
      "early-kills", "side-macro", "performance-over-time", "duration", "economy",
    ]));
    expect(analysis.scope).toBeTruthy();
    expect(Array.isArray(analysis.sequences)).toBe(true);
    expect(analysis.sequences.length).toBeGreaterThan(0);
    const timelineGameIds = new Set(analysis.timeline.map((game) => game.gameId));
    const patternKeys = STANDARD_PATTERNS.map((pattern) => pattern.join(">"));
    for (const sequence of analysis.sequences) {
      expect(sequence.occurrences).toBeGreaterThanOrEqual(2);
      expect(sequence.gameIds.length).toBe(sequence.occurrences);
      for (const gameId of sequence.gameIds) expect(timelineGameIds.has(gameId)).toBe(true);
      expect(patternKeys).toContain(sequence.pattern.join(">"));
    }
  });
});

describe("findSequences", () => {
  const events = [
    { gameId: "g1", type: "kill", at: 100_000 },
    { gameId: "g1", type: "turret", at: 200_000 },
    { gameId: "g2", type: "kill", at: 100_000 },
    { gameId: "g2", type: "turret", at: 200_000 },
  ];

  it("finds contiguous ordered patterns across games", () => {
    const m = findSequences(events, ["kill", "turret"], 2);
    expect(m.occurrences).toBe(2);
    expect(m.pattern).toEqual(["kill", "turret"]);
  });

  it("respects minimum occurrence threshold", () => {
    const m = findSequences(events, ["kill", "turret"], 3);
    expect(m.occurrences).toBe(2);
    expect(topSequences(events, [["kill", "turret"]], 2).length).toBe(1);
  });
});