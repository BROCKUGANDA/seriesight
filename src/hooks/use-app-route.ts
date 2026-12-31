"use client";

import { useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { routeFromPath, routeHref, type WorkspaceRoute } from "@/lib/workspace-routes";

export type { WorkspaceRoute };

/**
 * App Router-backed route state: the URL pathname is the single source of
 * truth and navigation goes through Next's client router.
 */
export function useAppRoute(): [WorkspaceRoute, (r: WorkspaceRoute) => void] {
  const pathname = usePathname();
  const router = useRouter();
  const route = routeFromPath(pathname ?? "/");
  const navigate = useCallback(
    (next: WorkspaceRoute) => {
      const href = routeHref(next);
      if ((pathname ?? "/") !== href) router.push(href);
    },
    [pathname, router],
  );
  return [route, navigate];
}
