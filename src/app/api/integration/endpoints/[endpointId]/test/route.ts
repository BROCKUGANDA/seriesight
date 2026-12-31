/**
 * Endpoint test — POST /api/integration/endpoints/[endpointId]/test
 * Publishes a signed integration.ping event and journals delivery to the
 * selected endpoint only, returning the delivery outcome for the Hub UI.
 */
import type { NextRequest } from "next/server";
import { ok, handler } from "@/lib/api/respond";
import { db } from "@/lib/db";
import { identityContext } from "@/lib/auth";
import { ERRORS } from "@/domain/errors";
import { ensureBusBootstrapped } from "@/lib/integration/bootstrap";
import { publish } from "@/lib/integration/bus";
import { deliverEventToEndpoint } from "@/lib/integration/sinks/webhook-sink";

export const dynamic = "force-dynamic";

export const POST = handler(async (req: NextRequest, { params }: { params: Promise<{ endpointId: string }> }) => {
  ensureBusBootstrapped();
  const { endpointId } = await params;
  const workspaceId = identityContext.getStore()?.workspaceId ?? "global";
  const endpoint = await db.integrationEndpointRecord.findFirst({
    where: { id: endpointId, workspaceId },
  });
  if (!endpoint) throw ERRORS.notFound("Integration endpoint");

  const event = await publish({
    topic: "integration.ping",
    source: "integration-hub:test",
    payload: {
      message: "Connectivity ping from the Seriesight Integration Hub.",
      endpointId,
    },
  });
  const delivery = await deliverEventToEndpoint(event, endpoint);
  await db.integrationEventRecord.update({
    where: { id: event.id },
    data: {
      status: delivery.status === "delivered" ? "delivered" : "dead",
      attempts: 1,
      processedAt: new Date(),
      lastError: delivery.status === "delivered" ? null : delivery.lastError,
    },
  });

  return ok({ eventId: event.id, delivery }, req);
});
