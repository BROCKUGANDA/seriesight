"use client";

import type { ComponentType } from "react";
import type { WorkspaceRouteId } from "@/lib/workspace-routes";
import { CommandCenter } from "@/components/workspaces/command-center";
import { OpponentIntelligence } from "@/components/workspaces/scouting";
import { PlayerHub } from "@/components/workspaces/player-hub";
import { MacroAtlas } from "@/components/workspaces/macro-atlas";
import { SelfScout } from "@/components/workspaces/self-scout";
import { DraftRoom } from "@/components/workspaces/draft-room";
import { SeriesLab } from "@/components/workspaces/series-lab";
import { RiskRadar } from "@/components/workspaces/risk-radar";
import { PlaybookWorkspace } from "@/components/workspaces/playbook";
import { VodReview } from "@/components/workspaces/vod-review";
import { PracticePlanner } from "@/components/workspaces/practice-planner";
import { ReportStudio } from "@/components/workspaces/report-studio";
import { AiAnalyst } from "@/components/workspaces/ai-analyst";
import { EvidenceLedger } from "@/components/workspaces/evidence-ledger";
import { DataSources } from "@/components/workspaces/data-sources";
import { Collaboration } from "@/components/workspaces/collaboration";
import { IntegrationHub } from "@/components/workspaces/integration-hub";
import { Settings } from "@/components/workspaces/settings";

/** Exhaustive workspace view map — every registry route resolves to a real view. */
export const WORKSPACE_VIEWS: Record<WorkspaceRouteId, ComponentType> = {
  dashboard: CommandCenter,
  scouting: OpponentIntelligence,
  players: PlayerHub,
  macro: MacroAtlas,
  "self-scout": SelfScout,
  draft: DraftRoom,
  "series-lab": SeriesLab,
  "risk-radar": RiskRadar,
  playbook: PlaybookWorkspace,
  vod: VodReview,
  practice: PracticePlanner,
  reports: ReportStudio,
  "ai-analyst": AiAnalyst,
  evidence: EvidenceLedger,
  "data-sources": DataSources,
  collaboration: Collaboration,
  integration: IntegrationHub,
  settings: Settings,
};

export function WorkspaceView({ route }: { route: WorkspaceRouteId }) {
  const View = WORKSPACE_VIEWS[route];
  return <View />;
}
