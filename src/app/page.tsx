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
import { CommandCenter } from "@/components/workspaces/command-center";
import { OpponentIntelligence } from "@/components/workspaces/scouting";
import { MacroAtlas } from "@/components/workspaces/macro-atlas";
import { DraftRoom } from "@/components/workspaces/draft-room";
import { SeriesLab } from "@/components/workspaces/series-lab";
import { EvidenceLedger } from "@/components/workspaces/evidence-ledger";
import { DataSources } from "@/components/workspaces/data-sources";
import { IntegrationHub } from "@/components/workspaces/integration-hub";
import { Settings } from "@/components/workspaces/settings";
import { PlaybookWorkspace } from "@/components/workspaces/playbook";
import { PlayerHub } from "@/components/workspaces/player-hub";
import { VodReview } from "@/components/workspaces/vod-review";
import { PracticePlanner } from "@/components/workspaces/practice-planner";
import { RiskRadar } from "@/components/workspaces/risk-radar";
import { SelfScout } from "@/components/workspaces/self-scout";
import { AiAnalyst } from "@/components/workspaces/ai-analyst";
import { Collaboration } from "@/components/workspaces/collaboration";
import { ReportStudio } from "@/components/workspaces/report-studio";
import { EvidenceGraphView } from "@/components/workspaces/evidence-graph";
import { SeriesDecisionTree } from "@/components/workspaces/series-decision-tree";
import { Counterfactual } from "@/components/workspaces/counterfactual";
import { Retention } from "@/components/workspaces/retention";
import { VodLinks } from "@/components/workspaces/vod-links";
import { VodStudio } from "@/components/workspaces/vod-studio";
import { MacroAtlas2 } from "@/components/workspaces/macro-atlas-2";
import { LandingPage } from "@/components/marketing/landing";
import { PricingPage } from "@/components/marketing/pricing";
import { LegalPage } from "@/components/marketing/legal";
import { SignInScreen } from "@/components/auth/signin";
import { useHashRoute, isMarketingRoute, PUBLIC_ROUTES } from "@/hooks/use-hash-route";
import { PageTransition } from "@/components/fx/motion";
import { ApertureLoader, SignalSweep } from "@/components/loading/loaders";

function WorkspaceView({ route }: { route: string }) {
  switch (route) {
    case "scouting":
      return <OpponentIntelligence />;
    case "macro":
    case "macro-2":
      return <MacroAtlas2 />;
      return <MacroAtlas />;
    case "macro-2":
      return <MacroAtlas2 />;
    case "draft":
      return <DraftRoom />;
    case "series-lab":
      return <SeriesLab />;
    case "evidence":
      return <EvidenceLedger />;
    case "data-sources":
      return <DataSources />;
    case "integration":
      return <IntegrationHub />;
    case "playbook":
      return <PlaybookWorkspace />;
    case "players":
      return <PlayerHub />;
    case "vod":
      return <VodReview />;
    case "practice":
      return <PracticePlanner />;
    case "risk-radar":
      return <RiskRadar />;
    case "self-scout":
      return <SelfScout />;
    case "ai-analyst":
      return <AiAnalyst />;
    case "collaboration":
      return <Collaboration />;
    case "reports":
      return <ReportStudio />;
    case "evidence-graph":
      return <EvidenceGraphView />;
    case "series-tree":
      return <SeriesDecisionTree />;
    case "counterfactual":
      return <Counterfactual />;
    case "retention":
      return <Retention />;
    case "vod-links":
      return <VodLinks />;
    case "vod-studio":
      return <VodStudio />;
    case "macro-2":
      return <MacroAtlas2 />;
    case "settings":
    default:
      return <CommandCenter />;
  }
}

function MarketingView({ route }: { route: string }) {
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
import { SignInScreen } from '@/components/auth/signin';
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
  if (PUBLIC_ROUTES.includes(route as never)) {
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
        <WorkspaceView route={route} />
      </PageTransition>
    </AppShell>
  );
}
