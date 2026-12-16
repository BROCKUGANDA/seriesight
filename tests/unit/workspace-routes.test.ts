import { describe, expect, it } from "vitest";
import {
  ALL_ROUTES,
  MARKETING_ROUTES,
  WORKSPACE_ROUTE_DEFS,
  WORKSPACE_ROUTE_IDS,
  type WorkspaceRoute,
} from "@/lib/workspace-routes";
import { PUBLIC_ROUTES, isMarketingRoute, routeFromHash } from "@/hooks/use-hash-route";
import { WORKSPACE_VIEWS } from "@/components/shell/workspace-views";

const FLAGSHIP_IDS = [
  "dashboard",
  "scouting",
  "players",
  "macro",
  "self-scout",
  "draft",
  "series-lab",
  "risk-radar",
  "playbook",
  "vod",
  "practice",
  "reports",
  "ai-analyst",
  "evidence",
  "data-sources",
  "collaboration",
  "integration",
  "settings",
];

describe("workspace route registry", () => {
  it("defines exactly the 18 flagship workspace routes", () => {
    expect([...WORKSPACE_ROUTE_IDS].sort()).toEqual([...FLAGSHIP_IDS].sort());
    expect(WORKSPACE_ROUTE_DEFS).toHaveLength(18);
  });

  it("keeps registry ids, labels, hints and groups unique and valid", () => {
    expect(new Set(WORKSPACE_ROUTE_IDS).size).toBe(WORKSPACE_ROUTE_IDS.length);
    const validGroups: Record<string, true> = { Prepare: true, Compete: true, Review: true, Operate: true };
    for (const def of WORKSPACE_ROUTE_DEFS) {
      expect(def.label.length).toBeGreaterThan(2);
      expect(def.hint.length).toBeGreaterThan(2);
      expect(def.glyph.length).toBeGreaterThan(2);
      expect(validGroups[def.group]).toBe(true);
    }
  });

  it("includes every workspace route plus marketing routes in ALL_ROUTES", () => {
    for (const id of WORKSPACE_ROUTE_IDS) expect(ALL_ROUTES).toContain(id);
    for (const id of MARKETING_ROUTES) expect(ALL_ROUTES).toContain(id);
    expect(PUBLIC_ROUTES).toContain("signin");
    expect(PUBLIC_ROUTES).toContain("home");
    expect(PUBLIC_ROUTES).not.toContain("dashboard");
    expect(isMarketingRoute("home")).toBe(true);
    expect(isMarketingRoute("signin")).toBe(false);
    expect(isMarketingRoute("dashboard")).toBe(false);
    expect(routeFromHash("#/signin")).toBe("signin");
  });

  it("parses every registry route from its hash and falls back to home for unknown hashes", () => {
    for (const id of WORKSPACE_ROUTE_IDS) {
      expect(routeFromHash(`#/${id}`)).toBe(id);
      expect(routeFromHash(`#/${id}?tab=1`)).toBe(id);
    }
    expect(routeFromHash("")).toBe("home");
    expect(routeFromHash("#/does-not-exist")).toBe("home");
    expect(routeFromHash("#/macro-2")).toBe("home");
  });

  it("parses marketing routes from hashes", () => {
    for (const id of MARKETING_ROUTES) {
      expect(routeFromHash(`#/${id}` as `#/${string}`)).toBe(id);
    }
  });

  it("maps every registry route to a renderable component and no removed routes", () => {
    for (const id of WORKSPACE_ROUTE_IDS) {
      expect(WORKSPACE_VIEWS[id as (typeof WORKSPACE_ROUTE_IDS)[number]]).toBeDefined();
    }
    expect(Object.keys(WORKSPACE_VIEWS).sort()).toEqual([...FLAGSHIP_IDS].sort());
    const removed = ["macro-2", "evidence-graph", "series-tree", "counterfactual", "retention", "vod-links", "vod-studio"];
    for (const id of removed) {
      expect(ALL_ROUTES as readonly WorkspaceRoute[]).not.toContain(id as WorkspaceRoute);
    }
  });
});
