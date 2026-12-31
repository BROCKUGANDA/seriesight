import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { resolveIdentity } from "@/lib/auth";

/**
 * Request middleware (Next.js 16 `proxy.ts`) for the admin surface.
 *
 * The session cookie is opaque and HttpOnly; its digest is resolved against
 * the database on every admin request so a normal user, a fixture demo guest,
 * an expired session or a revoked session cannot open /admin or /api/admin.
 * The API handler and the server layout repeat the role check as
 * defence-in-depth.
 */
function adminApiError(
  req: NextRequest,
  status: number,
  code: "SESSION_EXPIRED" | "ACCESS_DENIED" | "SERVICE_UNAVAILABLE",
  message: string,
  recovery: string,
): NextResponse {
  return NextResponse.json(
    {
      success: false,
      data: null,
      meta: {
        requestId: req.headers.get("x-request-id") ?? randomUUID(),
        generatedAt: new Date().toISOString(),
      },
      error: { code, message, retryable: code === "SERVICE_UNAVAILABLE", recovery, details: {} },
    },
    { status, headers: { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" } },
  );
}

function signInRedirect(req: NextRequest): NextResponse {
  const url = req.nextUrl.clone();
  const next = `${req.nextUrl.pathname}${req.nextUrl.search}`;
  url.pathname = "/signin";
  url.search = "";
  url.searchParams.set("next", next);
  return NextResponse.redirect(url);
}

function forbiddenRedirect(req: NextRequest): NextResponse {
  const url = req.nextUrl.clone();
  url.pathname = "/dashboard";
  url.search = "";
  url.searchParams.set("access", "admin_required");
  return NextResponse.redirect(url);
}

export async function proxy(req: NextRequest): Promise<NextResponse> {
  const isApi = req.nextUrl.pathname.startsWith("/api/admin");

  let identity;
  try {
    identity = await resolveIdentity(req);
  } catch {
    // Fail closed: never let an admin route render when session resolution fails.
    if (isApi) {
      return adminApiError(
        req,
        503,
        "SERVICE_UNAVAILABLE",
        "Administrator access could not be verified.",
        "Retry shortly. If this persists, check the database connection.",
      );
    }
    return signInRedirect(req);
  }

  if (!identity) {
    if (isApi) {
      return adminApiError(
        req,
        401,
        "SESSION_EXPIRED",
        "Sign in to continue.",
        "Sign in with an administrator account or open a fixture demo.",
      );
    }
    return signInRedirect(req);
  }

  if (!identity.isAdmin) {
    if (isApi) {
      return adminApiError(
        req,
        403,
        "ACCESS_DENIED",
        "Administrator access required.",
        "Ask an administrator to grant admin access to your coach account.",
      );
    }
    return forbiddenRedirect(req);
  }

  const response = NextResponse.next();
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = {
  matcher: ["/admin", "/admin/:path*", "/api/admin", "/api/admin/:path*"],
};
