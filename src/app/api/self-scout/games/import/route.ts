import { NextRequest } from "next/server";
import { z } from "zod";
import { handler, ok, parseBody } from "@/lib/api/respond";
import { importSelfScoutCsv } from "@/services/self-scout";

export const dynamic = "force-dynamic";

const importSchema = z.object({
  csv: z.string(),
});

export const POST = handler(async (req: NextRequest) => {
  const body = await parseBody(req, importSchema);
  const result = await importSelfScoutCsv(body.csv);
  return ok(result, req);
});
