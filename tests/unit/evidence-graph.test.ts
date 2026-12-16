import { describe, expect, it } from "vitest";
import { buildEvidenceGraph } from "@/services/evidence-graph";
import { AppError } from "@/domain/errors";

describe("evidence graph service", () => {
  it("builds a real workspace graph with resolved edge endpoints and no synthetic labels", () => {
    const graph = buildEvidenceGraph("NVX");
    expect(graph.nodes.length).toBeGreaterThan(10);
    expect(graph.nodes.some((node) => node.kind === "team" && /Nova Vanguard/.test(node.label))).toBe(true);
    expect(graph.nodes.some((node) => node.kind === "champion")).toBe(true);
    expect(graph.nodes.some((node) => node.kind === "insight")).toBe(true);
    expect(graph.nodes.some((node) => node.kind === "evidence")).toBe(true);
    expect(graph.nodes.some((node) => node.kind === "game")).toBe(true);

    const labels = graph.nodes.map((node) => node.label).join(" ");
    expect(labels).not.toContain("Team A");
    expect(labels).not.toContain("Player X");
    expect(labels).not.toContain("Champion Y");

    const ids = new Set(graph.nodes.map((node) => node.id));
    for (const edge of graph.edges) {
      expect(ids.has(edge.from)).toBe(true);
      expect(ids.has(edge.to)).toBe(true);
    }
    const relations = new Set(graph.edges.map((edge) => edge.relation));
    expect(relations.has("roster")).toBe(true);
    expect(relations.has("contains")).toBe(true);
    expect(relations.has("has-insight")).toBe(true);
    expect(relations.has("derived-from")).toBe(true);

    const gameNodes = graph.nodes.filter((node) => node.kind === "game");
    expect(gameNodes.length).toBeLessThanOrEqual(30);
    expect(graph.stats.teams).toBe(graph.nodes.filter((node) => node.kind === "team").length);
    expect(graph.stats.players).toBe(graph.nodes.filter((node) => node.kind === "player").length);
    expect(graph.stats.champions).toBe(graph.nodes.filter((node) => node.kind === "champion").length);
    expect(graph.stats.games).toBe(gameNodes.length);
    expect(graph.stats.insights).toBe(graph.nodes.filter((node) => node.kind === "insight").length);
    expect(graph.stats.evidence).toBe(graph.nodes.filter((node) => node.kind === "evidence").length);
  });

  it("rejects an unknown team id", () => {
    expect(() => buildEvidenceGraph("ZZZ")).toThrowError(AppError);
  });
});
