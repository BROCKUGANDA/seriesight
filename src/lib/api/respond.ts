/**
 * Uniform API response envelope (PRD Part J) + route helpers.
 * Request IDs are generated per request; stack traces never leave this module.
 */
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { ZodError, ZodType } from "zod";
import { AppError, type ErrorCode } from "@/domain/errors";
import { assertSameOrigin, authError, identityContext, resolveIdentity } from "@/lib/auth";
import { consumeRateLimit, rateLimitPolicy, trustedClientAddress } from "@/lib/rate-limit";
import { logError } from "@/lib/observability";
import { withSelectedDataset } from "@/services/dataset";

export interface ApiEnvelope<T> {
  success: boolean;
  data: T | null;
  meta: { requestId: string; generatedAt: string; [k: string]: unknown };
  error: ApiErrorBody | null;
}

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  retryable: boolean;
  recovery: string;
  details?: Record<string, unknown>;
}

function requestIdFrom(req: NextRequest | Request): string {
  return req.headers.get("x-request-id") ?? randomUUID();
}

export function ok<T>(data: T, req: NextRequest | Request, meta?: Record<string, unknown>): NextResponse {
  const body: ApiEnvelope<T> = {
    success: true,
    data,
    meta: { requestId: requestIdFrom(req), generatedAt: new Date().toISOString(), ...meta },
    error: null,
  };
  return NextResponse.json(body, { headers: { "cache-control": "no-store" } });
}

export function fail(
  error: ApiErrorBody,
  req: NextRequest | Request,
  status = 400,
  meta?: Record<string, unknown>,
): NextResponse {
  const body: ApiEnvelope<null> = {
    success: false,
    data: null,
    meta: { requestId: requestIdFrom(req), generatedAt: new Date().toISOString(), ...meta },
    error,
  };
  const retryAfter = typeof error.details?.retryAfterSec === "number"
    ? String(Math.max(1, Math.ceil(error.details.retryAfterSec)))
    : undefined;
  return NextResponse.json(body, {
    status,
    headers: {
      "cache-control": "no-store",
      ...(retryAfter ? { "retry-after": retryAfter } : {}),
    },
  });
}

const STATUS_BY_CODE: Partial<Record<ErrorCode, number>> = {
  VALIDATION_ERROR: 400,
  SESSION_EXPIRED: 401,
  ACCESS_DENIED: 403,
  NOT_FOUND: 404,
  DRAFT_STALE_VERSION: 409,
  DRAFT_SESSION_COMPLETED: 409,
  DRAFT_DUPLICATE_PICK: 409,
  SCENARIO_LIMIT_REACHED: 409,
  SCENARIO_INVALID_TRANSITION: 400,
  SCENARIO_ROOT_IMMUTABLE: 400,
  GRID_RATE_LIMITED: 429,
  RATE_LIMITED: 429,
  GRID_UNAUTHORIZED: 401,
  GRID_FORBIDDEN: 403,
  GRID_TIMEOUT: 504,
  GRID_UNAVAILABLE: 503,
  WEBHOOK_SIGNATURE_INVALID: 401,
  WEBHOOK_TOPIC_UNSUPPORTED: 404,
  WEBHOOK_PAYLOAD_INVALID: 422,
  INTEGRATION_ENDPOINT_UNREACHABLE: 502,
  INTEGRATION_ENDPOINT_BLOCKED: 400,
  INTEGRATION_EVENT_NOT_REPLAYABLE: 409,
  SERVICE_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
};

export function statusForCode(code: ErrorCode): number {
  return STATUS_BY_CODE[code] ?? 400;
}

/** Wrap a route handler: converts AppError/ZodError/unknown into the uniform envelope. */
export function handler<A extends unknown[]>(
  fn: (req: NextRequest, ...rest: A) => Promise<NextResponse>,
): (req: NextRequest, ...rest: A) => Promise<NextResponse> {
  return async (req: NextRequest, ...rest: A) => {
    const path = req.nextUrl.pathname;
    try {
      assertSameOrigin(req);
      // Health is exempt from throttling so orchestrators can always probe it.
      if (path === "/api/health") return await fn(req, ...rest);

      const isPublic = path === "/api/leads" || path.startsWith("/api/auth/");
      const identity = isPublic ? null : await resolveIdentity(req);
      if (!isPublic && !identity) throw authError();

      const policy = rateLimitPolicy(path);
      const limiterIdentity = identity
        ? `${identity.kind}:${identity.workspaceId}:${trustedClientAddress(req)}`
        : trustedClientAddress(req);
      await consumeRateLimit({ scope: policy.scope, identity: limiterIdentity, limit: policy.limit });

      if (!identity) return await fn(req, ...rest);

      if (
        identity.kind === "coach" &&
        process.env.REQUIRE_EMAIL_VERIFICATION === "true" &&
        identity.emailVerified === false
      ) {
        throw authError("Verify your email before using the workspace.", true);
      }

      // Integration management APIs remain opt-in until webhook egress and
      // inbound adapter authorization have been reviewed in the target deployment.
      if (path.startsWith("/api/integration/") && process.env.INTEGRATION_APIS_ENABLED !== "true") {
        throw authError("Integration management APIs are not enabled on this deployment.", true);
      }
      if (identity.kind !== "coach" && ((path === "/api/data-sources" && req.method !== "GET") || path.startsWith("/api/ingestion/"))) {
        throw authError("Only authenticated coaches can import provider data.", true);
      }
      return await identityContext.run(identity, () => withSelectedDataset(() => fn(req, ...rest)));
    } catch (err) {
      if (err instanceof AppError) {
        return fail(
          {
            code: err.code,
            message: err.message,
            retryable: err.retryable,
            recovery: err.recovery,
            details: err.details,
          },
          req,
          statusForCode(err.code),
        );
      }
      if (err instanceof ZodError) {
        return fail(
          {
            code: "VALIDATION_ERROR",
            message: "Request payload failed validation.",
            retryable: false,
            recovery: "Correct the highlighted fields and retry.",
            details: { issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
          },
          req,
          400,
        );
      }
      // Unknown error: log server-side, return a generic message.
      logError(err, { requestId: requestIdFrom(req), path, method: req.method });
      return fail(
        {
          code: "INTERNAL_ERROR",
          message: "An unexpected error occurred while processing the request.",
          retryable: true,
          recovery: "Retry the action. If it persists, reload the workspace.",
        },
        req,
        500,
      );
    }
  };
}

/** Parse + validate a JSON body with a Zod schema. */
export async function parseBody<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new AppError({
      code: "VALIDATION_ERROR",
      message: "Request body must be valid JSON.",
      retryable: false,
      recovery: "Send a JSON payload with a valid Content-Type header.",
    });
  }
  return schema.parse(raw);
}

/** Parse + validate an OPTIONAL JSON body; empty/absent bodies become undefined. */
export async function parseOptionalBody<T>(req: NextRequest, schema: ZodType<T>): Promise<T | undefined> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return undefined;
  }
  if (raw === null || raw === undefined || (typeof raw === "object" && Object.keys(raw as object).length === 0)) {
    return schema.parse({}) as T | undefined;
  }
  return schema.parse(raw);
}

/** Parse + validate query params with a Zod schema. */
export function parseQuery<T>(req: NextRequest, schema: ZodType<T>): T {
  const params = Object.fromEntries(req.nextUrl.searchParams.entries());
  return schema.parse(params);
}
