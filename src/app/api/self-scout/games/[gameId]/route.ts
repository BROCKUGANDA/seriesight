import { NextRequest } from "next/server";
import { handler, ok } from "@/lib/api/respond";
import { deleteSelfScoutGame } from "@/services/self-scout";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ gameId: string }> };

export const DELETE = handler(async (req: NextRequest, { params }: Context) => {
  const { gameId } = await params;
  await deleteSelfScoutGame(gameId);
  return ok({ removed: true }, req);
});
