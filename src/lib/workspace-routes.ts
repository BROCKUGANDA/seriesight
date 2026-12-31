/**
 * Canonical workspace route registry. Single source of truth for hash routing,
 * navigation, command palette, mobile tabs and workspace view mapping.
 * Marketing/legal destinations are separate public routes.
 */
export type WorkspaceGlyphKey =
  | "aperture"
  | "radar"
  | "team"
  | "timeline"
  | "composition"
  | "pick"
  | "series"
  | "risk"
  | "book"
  | "film"
  | "calendar"
  | "evidence"
  | "import"
  | "confidence"
  | "seam";

export type WorkspaceGroup = "Prepare" | "Compete" | "Review" | "Operate";

export interface WorkspaceRouteDef {
  id: string;
  label: string;
  group: WorkspaceGroup;
  hint: string;
  glyph: WorkspaceGlyphKey;
}

export const WORKSPACE_ROUTE_DEFS = [
  { id: "dashboard", label: "Command Center", group: "Prepare", hint: "Preparation overview", glyph: "aperture" },
  { id: "scouting", label: "Opponent Intelligence", group: "Prepare", hint: "Tendencies and profiles", glyph: "radar" },
  { id: "players", label: "Player Hub", group: "Prepare", hint: "Roster form and goals", glyph: "team" },
  { id: "macro", label: "Macro Atlas", group: "Prepare", hint: "Objectives, timeline, sequences", glyph: "timeline" },
  { id: "self-scout", label: "Self-Scout", group: "Prepare", hint: "Own-team intelligence", glyph: "composition" },
  { id: "draft", label: "Draft Room", group: "Compete", hint: "Pick/ban workspace", glyph: "pick" },
  { id: "series-lab", label: "Series Lab", group: "Compete", hint: "Fearless series simulation", glyph: "series" },
  { id: "risk-radar", label: "Draft Risk Radar", group: "Compete", hint: "Live draft risks", glyph: "risk" },
  { id: "playbook", label: "Playbook", group: "Compete", hint: "Strategies and match briefs", glyph: "book" },
  { id: "vod", label: "VOD Review", group: "Review", hint: "Reviews, annotations, evidence links", glyph: "film" },
  { id: "practice", label: "Practice Planner", group: "Review", hint: "Scrims, drills, veto meetings", glyph: "calendar" },
  { id: "reports", label: "Report Studio", group: "Review", hint: "Evidence-backed coaching reports", glyph: "evidence" },
  { id: "ai-analyst", label: "AI Analyst", group: "Review", hint: "Grounded evidence Q&A", glyph: "confidence" },
  { id: "evidence", label: "Evidence Ledger", group: "Operate", hint: "Provenance and evidence graph", glyph: "evidence" },
  { id: "data-sources", label: "Data Sources", group: "Operate", hint: "GRID and fixture connections", glyph: "import" },
  { id: "collaboration", label: "Team Workspace", group: "Operate", hint: "Organizations, members, workspaces", glyph: "team" },
  { id: "integration", label: "Integration Hub", group: "Operate", hint: "Controllers, consumers, sinks", glyph: "seam" },
  { id: "settings", label: "Workspace Settings", group: "Operate", hint: "Roles, haptics, retention", glyph: "composition" },
] as const satisfies readonly WorkspaceRouteDef[];

export type WorkspaceRouteId = (typeof WORKSPACE_ROUTE_DEFS)[number]["id"];

export const WORKSPACE_GROUPS: readonly WorkspaceGroup[] = ["Prepare", "Compete", "Review", "Operate"];

export const MARKETING_ROUTES = ["home", "pricing", "terms", "privacy"] as const;
export type MarketingRoute = (typeof MARKETING_ROUTES)[number];

export const AUTH_ROUTES = ["signin"] as const;

export const WORKSPACE_ROUTE_IDS: readonly WorkspaceRouteId[] = WORKSPACE_ROUTE_DEFS.map((r) => r.id);

export const PUBLIC_ROUTES = [...MARKETING_ROUTES, ...AUTH_ROUTES] as const;

export const ALL_ROUTES = [...WORKSPACE_ROUTE_IDS, ...MARKETING_ROUTES, ...AUTH_ROUTES] as const;
export type WorkspaceRoute = (typeof ALL_ROUTES)[number];

const ROUTE_LOOKUP = new Set<string>(ALL_ROUTES);

/** Resolve the active route from a Next.js pathname (`/`, `/dashboard`, ...). */
export function routeFromPath(pathname: string): WorkspaceRoute {
  const base = pathname.replace(/^\/+|\/+$/g, "").split(/[/?]/, 1)[0];
  return (base && ROUTE_LOOKUP.has(base) ? base : "home") as WorkspaceRoute;
}

/** Canonical href for a route — the single source for links and redirects. */
export function routeHref(route: WorkspaceRoute): string {
  return route === "home" ? "/" : `/${route}`;
}

/** True for authenticated workspace destinations rendered inside the app shell. */
export function isWorkspaceRoute(route: WorkspaceRoute): route is WorkspaceRouteId {
  return (WORKSPACE_ROUTE_IDS as readonly string[]).includes(route);
}

/** True for public commercial destinations rendered outside the app shell. */
export function isMarketingRoute(route: WorkspaceRoute): boolean {
  return (MARKETING_ROUTES as readonly string[]).includes(route);
}
