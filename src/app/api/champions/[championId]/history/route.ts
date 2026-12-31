/**
 * Champion history — GET /api/champions/[championId]/history?teamId=...
 * Observed pick/ban record, side dependence, patch split and recent games for
 * one champion from the selected dataset. Never invents samples.
 */
import type { NextRequest } from "next/server";
import { ok, handler, parseQuery } from "@/lib/api/respond";
import { z } from "zod";
import { ERRORS } from "@/domain/errors";
import { getChampion } from "@/fixtures/champions";
import { ScoutingContext, datasetTeams } from "@/domain/analytics/scouting-context";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  teamId: z.string().min(2).max(40).optional(),
});

export const GET = handler(async (req: NextRequest, { params }: { params: Promise<{ championId: string }> }) => {
  const { championId } = await params;
  const q = parseQuery(req, querySchema);
  const champion = getChampion(championId);
  if (!champion) throw ERRORS.notFound(`Champion ${championId}`);
  const teamId = q.teamId ?? "SGT";
  if (!datasetTeams().some((t) => t.id === teamId)) throw ERRORS.unknownTeam(teamId);

  const ctx = new ScoutingContext(teamId, {});
  const usage = ctx.usageFor(championId) ?? null;
  const sideDependence = ctx.sideDependence(championId);
  const games = ctx.draftGames.filter((g) =>
    [...g.draft.picks, ...g.draft.bans].some((p) => p.teamId === teamId && p.championId === championId),
  );
  const patchDistribution: Record<string, { games: number; picks: number; bans: number }> = {};
  for (const g of games) {
    const entry = (patchDistribution[g.patch] ??= { games: 0, picks: 0, bans: 0 });
    entry.games += 1;
    entry.picks += g.draft.picks.filter((p) => p.teamId === teamId && p.championId === championId).length;
    entry.bans += g.draft.bans.filter((p) => p.teamId === teamId && p.championId === championId).length;
  }
  const recentGames = [...games]
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, 10)
    .map((g) => ({
      gameId: g.id,
      gameNumber: g.gameNumber,
      patch: g.patch,
      startedAt: g.startedAt,
      picks: g.draft.picks
        .filter((p) => p.championId === championId)
        .map((p) => ({ teamId: p.teamId, side: p.side, role: p.role, order: p.order, playerId: p.playerId })),
      bans: g.draft.bans
        .filter((p) => p.championId === championId)
        .map((p) => ({ teamId: p.teamId, side: p.side, order: p.order })),
    }));

  return ok(
    {
      champion: {
        id: champion.id,
        displayName: champion.displayName,
        primaryRole: champion.primaryRole,
        flexRoles: champion.flexRoles,
      },
      teamId,
      usage,
      sideDependence,
      patchDistribution,
      recentGames,
      dataset: { provider: ctx.dataset.provider, label: ctx.dataset.label },
    },
    req,
  );
});
