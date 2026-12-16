/**
 * Watchlist service — persistent opponent watchlist scoped per workspace.
 */
import { db } from "@/lib/db";
import { currentWorkspace } from "@/lib/auth";
import { ERRORS } from "@/domain/errors";

export interface WatchlistItemDto {
  id: string;
  teamId: string;
  label: string;
  createdAt: string;
}

export async function listWatchlist(): Promise<WatchlistItemDto[]> {
  const workspaceId = currentWorkspace();
  const rows = await db.workspaceWatchlistRecord.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((row) => ({
    id: row.id,
    teamId: row.teamId,
    label: row.label,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function upsertWatchlistItem(teamId: string, label: string): Promise<WatchlistItemDto> {
  const workspaceId = currentWorkspace();
  const row = await db.workspaceWatchlistRecord.upsert({
    where: { workspaceId_teamId: { workspaceId, teamId: teamId.trim() } },
    create: { workspaceId, teamId: teamId.trim(), label: label.trim() },
    update: { label: label.trim() },
  });
  return { id: row.id, teamId: row.teamId, label: row.label, createdAt: row.createdAt.toISOString() };
}

export async function deleteWatchlistItem(watchId: string): Promise<void> {
  const workspaceId = currentWorkspace();
  const result = await db.workspaceWatchlistRecord.deleteMany({ where: { id: watchId, workspaceId } });
  if (result.count === 0) throw ERRORS.notFound(`Watchlist item ${watchId}`);
}
