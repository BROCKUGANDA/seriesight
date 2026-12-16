/**
 * Evidence graph service — builds a deterministic Team → Player → Champion →
 * Tournament → Series → Game → Insight → Evidence graph from the active
 * workspace dataset. No synthetic nodes.
 */
import { ERRORS } from "@/domain/errors";
import { datasetTeams, datasetTournaments, ScoutingContext, buildInsights } from "@/domain/analytics/scouting-context";
import type { GraphEdge, GraphNode } from "@/domain/evidence/graph";
import { OUR_TEAM_ID } from "@/fixtures/teams";
import { getChampion } from "@/fixtures/champions";
import { registerLedgerRecords } from "@/services/evidence";

export interface EvidenceGraphPayload {
  nodes: GraphNode[];
  edges: GraphEdge[];
  stats: { teams: number; players: number; champions: number; games: number; insights: number; evidence: number };
}

const MAX_GAME_NODES = 30;

export function buildEvidenceGraph(teamId?: string): EvidenceGraphPayload {
  const teams = datasetTeams();
  const focus = teamId
    ? teams.find((team) => team.id === teamId)
    : (teams.find((team) => team.id !== OUR_TEAM_ID) ?? teams[0]);
  if (!focus) throw ERRORS.unknownTeam(teamId ?? "unknown");

  const ctx = new ScoutingContext(focus.id);
  const insights = buildInsights(ctx);
  for (const insight of insights) {
    const record = ctx.ledger.get(insight.evidenceId);
    if (record) record.insightId = insight.id;
  }
  registerLedgerRecords(ctx.ledger);

  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const edgeKeys = new Set<string>();

  const addNode = (node: GraphNode) => {
    if (!nodes.has(node.id)) nodes.set(node.id, node);
  };
  const addEdge = (from: string, to: string, relation: string) => {
    if (!nodes.has(from) || !nodes.has(to)) return;
    const key = `${from}|${to}|${relation}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ from, to, relation });
  };
  const ensureChampion = (championId: string): string => {
    const id = `champion:${championId}`;
    if (!nodes.has(id)) {
      const champion = getChampion(championId);
      addNode({ id, kind: "champion", label: champion?.displayName ?? championId, meta: { primaryRole: champion?.primaryRole } });
    }
    return id;
  };

  for (const team of teams) {
    addNode({
      id: `team:${team.id}`,
      kind: "team",
      label: `${team.name} (${team.shortName})`,
      meta: { region: team.region, focus: team.id === focus.id },
    });
  }

  const tournaments = datasetTournaments();
  for (const tournament of tournaments) {
    addNode({
      id: `tournament:${tournament.id}`,
      kind: "tournament",
      label: tournament.title,
      meta: { tier: tournament.tier, region: tournament.region },
    });
  }

  const seriesIds = [...new Set(ctx.eligibleGames.map((game) => game.seriesId))];
  for (const seriesId of seriesIds) {
    const series = ctx.seriesIndex.get(seriesId);
    if (!series) continue;
    addNode({
      id: `series:${series.id}`,
      kind: "series",
      label: `Series ${series.id} · ${series.format}`,
      meta: { patch: series.patch, format: series.format, startedAt: series.startedAt },
    });
    addEdge(`team:${focus.id}`, `series:${series.id}`, "plays-in");
    if (series.tournamentId) addEdge(`tournament:${series.tournamentId}`, `series:${series.id}`, "contains");
  }

  for (const player of ctx.playerPools()) {
    const playerNodeId = `player:${player.playerId}`;
    addNode({
      id: playerNodeId,
      kind: "player",
      label: player.handle,
      meta: { role: player.role, flexRoles: player.flexRoles, games: player.games },
    });
    addEdge(`team:${focus.id}`, playerNodeId, "roster");
    for (const champion of player.champions) {
      const championNodeId = ensureChampion(champion.championId);
      addEdge(playerNodeId, championNodeId, "plays-in");
    }
  }

  for (const usage of ctx.usageList(1)) {
    const championNodeId = ensureChampion(usage.championId);
    addEdge(`team:${focus.id}`, championNodeId, "uses");
  }

  const recentGames = [...ctx.eligibleGames]
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, MAX_GAME_NODES);
  for (const game of recentGames) {
    const gameNodeId = `game:${game.id}`;
    addNode({
      id: gameNodeId,
      kind: "game",
      label: `Game ${game.gameNumber} · ${game.patch}`,
      meta: {
        seriesId: game.seriesId,
        blueTeamId: game.blueTeamId,
        redTeamId: game.redTeamId,
        durationSec: game.durationSec,
        draftCovered: game.coverage.draft,
      },
    });
    addEdge(`series:${game.seriesId}`, gameNodeId, "contains");
    if (!game.coverage.draft) continue;
    for (const pick of game.draft.picks) {
      const championNodeId = ensureChampion(pick.championId);
      addEdge(gameNodeId, championNodeId, "picks");
      if (pick.playerId) addEdge(gameNodeId, `player:${pick.playerId}`, "uses");
    }
    for (const ban of game.draft.bans) {
      const championNodeId = ensureChampion(ban.championId);
      addEdge(gameNodeId, championNodeId, "bans");
    }
  }

  const linkedEvidence = new Set<string>();
  for (const insight of insights) {
    const insightNodeId = `insight:${insight.id}`;
    addNode({
      id: insightNodeId,
      kind: "insight",
      label: insight.title,
      meta: {
        insightType: insight.insightType,
        sampleSize: insight.metric.sampleSize,
        patchContext: insight.patchContext,
        evidenceId: insight.evidenceId,
      },
    });
    addEdge(`team:${focus.id}`, insightNodeId, "has-insight");
    const record = ctx.ledger.get(insight.evidenceId);
    if (record) {
      const evidenceNodeId = `evidence:${record.id}`;
      addNode({
        id: evidenceNodeId,
        kind: "evidence",
        label: `${record.id} · ${record.metricDefinition}`,
        meta: {
          numerator: record.numerator,
          denominator: record.denominator,
          sampleCount: record.sampleCount,
          patch: record.patch,
        },
      });
      addEdge(insightNodeId, evidenceNodeId, "derived-from");
      addEdge(evidenceNodeId, insightNodeId, "supports");
      linkedEvidence.add(record.id);
    }
  }

  for (const record of ctx.ledger.all()) {
    if (linkedEvidence.has(record.id)) continue;
    const evidenceNodeId = `evidence:${record.id}`;
    addNode({
      id: evidenceNodeId,
      kind: "evidence",
      label: `${record.id} · ${record.metricDefinition}`,
      meta: {
        numerator: record.numerator,
        denominator: record.denominator,
        sampleCount: record.sampleCount,
        patch: record.patch,
      },
    });
    addEdge(`team:${focus.id}`, evidenceNodeId, "uses");
  }

  const allNodes = [...nodes.values()];
  const countKind = (kind: GraphNode["kind"]) => allNodes.filter((node) => node.kind === kind).length;
  return {
    nodes: allNodes,
    edges,
    stats: {
      teams: countKind("team"),
      players: countKind("player"),
      champions: countKind("champion"),
      games: countKind("game"),
      insights: countKind("insight"),
      evidence: countKind("evidence"),
    },
  };
}
