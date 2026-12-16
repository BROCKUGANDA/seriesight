"use client";

/**
 * Seriesight — fixture-based pre-match coaching demo. The public landing page,
 * demo entry, license notes and workspace destinations use hash routes inside
 * this client shell.
 *
 * Workspace identity is resolved from the server session; marketing stays public.
 */
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { WorkspaceView } from "@/components/shell/workspace-views";
import { LandingPage } from "@/components/marketing/landing";
import { PricingPage } from "@/components/marketing/pricing";
import { LegalPage } from "@/components/marketing/legal";
import { SignInScreen } from "@/components/auth/signin";
import { useAuthStore } from "@/store/auth";
import { useHashRoute, isMarketingRoute, PUBLIC_ROUTES } from "@/hooks/use-hash-route";
import { PageTransition } from "@/components/fx/motion";
import { ApertureLoader, SignalSweep } from "@/components/loading/loaders";
import type { WorkspaceRoute, WorkspaceRouteId } from "@/lib/workspace-routes";

function MarketingView({ route }: { route: WorkspaceRoute }) {
  switch (route) {
    case "pricing":
      return <PricingPage />;
    case "terms":
      return <LegalPage document="terms" />;
    case "privacy":
      return <LegalPage document="privacy" />;
    default:
      return <LandingPage />;
  }
}

export default function SeriesightApp() {
  const [route] = useHashRoute();
  const user = useAuthStore((s) => s.user);
  const hydrated = useAuthStore((s) => s.hydrated);
  const [booted, setBooted] = useState(false);
  const [bootPhase, setBootPhase] = useState(0);

  useEffect(() => {
    void useAuthStore.getState().refresh();
  }, []);

  // Brand boot sequence: aperture loader → content (PRD F5/F2 motion-hero window).
  useEffect(() => {
    const t1 = setTimeout(() => setBootPhase(1), 620);
    const t2 = setTimeout(() => setBooted(true), 860);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  if (!booted || !hydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-void)]">
        {bootPhase === 0 ? <ApertureLoader /> : <SignalSweep label="Connecting to Seriesight" className="w-64" />}
      </div>
    );
  }

  // Public destinations: marketing pages + the sign-in gateway.
  if (PUBLIC_ROUTES.includes(route)) {
    if (isMarketingRoute(route)) return <MarketingView route={route} />;
    return <SignInScreen />;
  }

  // Auth gate: any workspace route without a session lands on sign-in.
  if (!user) {
    return <SignInScreen />;
  }

  return (
    <AppShell>
      <PageTransition routeKey={route}>
        <WorkspaceView route={route as WorkspaceRouteId} />
      </PageTransition>
    </AppShell>
  );
}
