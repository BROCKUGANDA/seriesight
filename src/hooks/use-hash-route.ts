"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  ALL_ROUTES,
  MARKETING_ROUTES as MARKETING_IDS,
  PUBLIC_ROUTES as PUBLIC_IDS,
  type WorkspaceRoute,
} from "@/lib/workspace-routes";

export type { WorkspaceRoute };

/** Every navigable hash route (workspace + marketing/legal + sign-in). */
export const ROUTES: readonly WorkspaceRoute[] = ALL_ROUTES;

/** Commercial (marketing/legal) destinations rendered outside the app shell. */
export const MARKETING_ROUTES: readonly WorkspaceRoute[] = MARKETING_IDS;

/** The sign-in gateway is public but rendered outside the marketing chrome. */
export const PUBLIC_ROUTES: readonly WorkspaceRoute[] = PUBLIC_IDS;

export function isMarketingRoute(route: WorkspaceRoute): boolean {
  return MARKETING_ROUTES.includes(route);
}

const ROUTE_LOOKUP = new Set<string>(ALL_ROUTES);

export function routeFromHash(hash: string): WorkspaceRoute {
  const base = hash.replace(/^#\/?/, "").split(/[/?]/, 1)[0];
  return (ROUTE_LOOKUP.has(base) ? base : "home") as WorkspaceRoute;
}

function currentRoute(): WorkspaceRoute {
  return routeFromHash(window.location.hash);
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

/**
 * Hash-based routing via useSyncExternalStore: keeps deep-linkability while the
 * sandbox exposes only `/`, and never cascades renders from an effect.
 * Unrecognised hashes resolve to the commercial landing page (`home`).
 */
export function useHashRoute(): [WorkspaceRoute, (r: WorkspaceRoute) => void] {
  const route = useSyncExternalStore(
    subscribe,
    currentRoute,
    () => "home" as WorkspaceRoute,
  );
  const navigate = useCallback((r: WorkspaceRoute) => {
    window.location.hash = `/${r}`;
  }, []);
  return [route, navigate];
}
