import { NextRequest } from "next/server";
import { handler, ok } from "@/lib/api/respond";
import { deleteWatchlistItem } from "@/services/watchlist";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ watchId: string }> };

export const DELETE = handler(async (req: NextRequest, { params }: Context) => {
  const { watchId } = await params;
  await deleteWatchlistItem(watchId);
  return ok({ removed: true }, req);
});
