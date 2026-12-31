import { afterAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { SESSION_COOKIE, tokenDigest } from "@/lib/auth";
import { proxy } from "@/proxy";
import { GET as authGET, POST as authPOST } from "@/app/api/auth/session/route";
import { GET as adminOverviewGET } from "@/app/api/admin/overview/route";
import { PATCH as adminUserPATCH } from "@/app/api/admin/users/[userId]/route";

process.env.AUTH_INVITE_CODE = "admin-test-invite-not-for-deployment";

const userIds: string[] = [];
const tokens: string[] = [];

const request = (path: string, method = "GET", body?: unknown, cookie?: string) => new NextRequest(`http://localhost:3000${path}`, {
  method,
  headers: {
    origin: "http://localhost:3000",
    "content-type": "application/json",
    ...(cookie ? { cookie } : {}),
  },
  ...(body ? { body: JSON.stringify(body) } : {}),
});

async function registerCoach(name: string) {
  const email = `${randomUUID()}@example.test`;
  const response = await authPOST(request("/api/auth/session", "POST", {
    action: "register",
    email,
    name,
    password: "admin-access-password",
    inviteCode: process.env.AUTH_INVITE_CODE,
  }));
  expect(response.status).toBe(200);
  const token = response.cookies.get(SESSION_COOKIE)?.value;
  expect(token).toMatch(/^[a-f0-9]{64}$/);
  const cookie = `${SESSION_COOKIE}=${token}`;
  tokens.push(tokenDigest(token!));
  const user = await db.authUserRecord.findUniqueOrThrow({ where: { email } });
  userIds.push(user.id);
  return { cookie, email, user, setCookie: response.headers.get("set-cookie") ?? "" };
}

afterAll(async () => {
  await db.authSessionRecord.deleteMany({ where: { tokenHash: { in: tokens } } });
  const organizations = await db.organizationRecord.findMany({
    where: { ownerUserId: { in: userIds } },
    select: { id: true },
  });
  await db.organizationRecord.deleteMany({ where: { id: { in: organizations.map((o) => o.id) } } });
  await db.authUserRecord.deleteMany({ where: { id: { in: userIds } } });
});

describe("admin route protection", () => {
  it("issues an opaque HttpOnly session cookie and exposes the admin flag from the server", async () => {
    const coach = await registerCoach("Cookie Coach");
    const lower = coach.setCookie.toLowerCase();
    expect(lower).toContain("httponly");
    expect(lower).toContain("samesite=lax");
    expect(lower).toContain("path=/");
    expect(lower).toContain("max-age=43200");
    expect(coach.setCookie).not.toContain("admin");

    const me = await (await authGET(request("/api/auth/session", "GET", undefined, coach.cookie))).json();
    expect(me.data).toMatchObject({ kind: "coach", isAdmin: false });
  });

  it("bootstraps an admin role from ADMIN_EMAILS and keeps normal coaches non-admin", async () => {
    const normal = await registerCoach("Normal Coach");
    expect(normal.user.systemRole).toBe("user");

    const adminEmail = `${randomUUID()}@example.test`;
    process.env.ADMIN_EMAILS = adminEmail;
    try {
      const response = await authPOST(request("/api/auth/session", "POST", {
        action: "register",
        email: adminEmail,
        name: "Bootstrap Admin",
        password: "admin-access-password",
        inviteCode: process.env.AUTH_INVITE_CODE,
      }));
      expect(response.status).toBe(200);
      const token = response.cookies.get(SESSION_COOKIE)!.value;
      tokens.push(tokenDigest(token));
      const cookie = `${SESSION_COOKIE}=${token}`;
      const user = await db.authUserRecord.findUniqueOrThrow({ where: { email: adminEmail } });
      userIds.push(user.id);
      expect(user.systemRole).toBe("admin");
      const me = await (await authGET(request("/api/auth/session", "GET", undefined, cookie))).json();
      expect(me.data).toMatchObject({ kind: "coach", isAdmin: true });
    } finally {
      delete process.env.ADMIN_EMAILS;
    }
  });

  it("blocks unauthenticated and fixture demo requests in middleware", async () => {
    const anonymousPage = await proxy(new NextRequest("http://localhost:3000/admin"));
    expect(anonymousPage.status).toBe(307);
    const login = new URL(anonymousPage.headers.get("location")!);
    expect(login.pathname).toBe("/signin");
    expect(login.searchParams.get("next")).toBe("/admin");

    const anonymousApi = await proxy(new NextRequest("http://localhost:3000/api/admin/overview"));
    expect(anonymousApi.status).toBe(401);
    expect((await anonymousApi.json()).error.code).toBe("SESSION_EXPIRED");

    const demo = await authPOST(request("/api/auth/session", "POST", { action: "demo" }));
    expect(demo.status).toBe(200);
    const token = demo.cookies.get(SESSION_COOKIE)!.value;
    tokens.push(tokenDigest(token));
    const cookie = `${SESSION_COOKIE}=${token}`;

    const demoPage = await proxy(request("/admin", "GET", undefined, cookie));
    expect(demoPage.status).toBe(307);
    const denied = new URL(demoPage.headers.get("location")!);
    expect(denied.pathname).toBe("/dashboard");
    expect(denied.searchParams.get("access")).toBe("admin_required");

    const demoApi = await proxy(request("/api/admin/overview", "GET", undefined, cookie));
    expect(demoApi.status).toBe(403);
    expect((await demoApi.json()).error.code).toBe("ACCESS_DENIED");
  });

  it("blocks a normal coach from admin pages and APIs and rejects forged cookies", async () => {
    const coach = await registerCoach("Regular Coach");
    const forged = `${SESSION_COOKIE}=${"b".repeat(64)}`;

    const forgedPage = await proxy(request("/admin", "GET", undefined, forged));
    expect(forgedPage.status).toBe(307);
    expect(new URL(forgedPage.headers.get("location")!).pathname).toBe("/signin");

    const page = await proxy(request("/admin", "GET", undefined, coach.cookie));
    expect(page.status).toBe(307);
    expect(new URL(page.headers.get("location")!).pathname).toBe("/dashboard");

    const middlewareApi = await proxy(request("/api/admin/overview", "GET", undefined, coach.cookie));
    expect(middlewareApi.status).toBe(403);

    const directApi = await adminOverviewGET(request("/api/admin/overview", "GET", undefined, coach.cookie));
    expect(directApi.status).toBe(403);
    expect((await directApi.json()).error.code).toBe("ACCESS_DENIED");
  });

  it("allows an admin through middleware and API, and manages other accounts safely", async () => {
    const admin = await registerCoach("System Admin");
    await db.authUserRecord.update({ where: { id: admin.user.id }, data: { systemRole: "admin" } });
    const target = await registerCoach("Target Coach");

    const allowedPage = await proxy(request("/admin", "GET", undefined, admin.cookie));
    expect(allowedPage.status).toBe(200);

    const allowedMiddlewareApi = await proxy(request("/api/admin/overview", "GET", undefined, admin.cookie));
    expect(allowedMiddlewareApi.status).toBe(200);

    const overview = await adminOverviewGET(request("/api/admin/overview", "GET", undefined, admin.cookie));
    expect(overview.status).toBe(200);
    const overviewBody = await overview.json();
    expect(overviewBody.data.totals.admins).toBeGreaterThanOrEqual(1);
    const listed = overviewBody.data.users.find((u: { email: string }) => u.email === admin.email);
    expect(listed).toMatchObject({ email: admin.email, systemRole: "admin" });
    expect(listed.passwordHash).toBeUndefined();

    const deniedPatch = await adminUserPATCH(
      request(`/api/admin/users/${target.user.id}`, "PATCH", { systemRole: "admin" }, target.cookie),
      { params: Promise.resolve({ userId: target.user.id }) },
    );
    expect(deniedPatch.status).toBe(403);

    const promoted = await adminUserPATCH(
      request(`/api/admin/users/${target.user.id}`, "PATCH", { systemRole: "admin" }, admin.cookie),
      { params: Promise.resolve({ userId: target.user.id }) },
    );
    expect(promoted.status).toBe(200);
    expect((await promoted.json()).data.user.systemRole).toBe("admin");

    const demoted = await adminUserPATCH(
      request(`/api/admin/users/${target.user.id}`, "PATCH", { systemRole: "user" }, admin.cookie),
      { params: Promise.resolve({ userId: target.user.id }) },
    );
    expect(demoted.status).toBe(200);
    expect((await demoted.json()).data.user.systemRole).toBe("user");

    const selfDemotion = await adminUserPATCH(
      request(`/api/admin/users/${admin.user.id}`, "PATCH", { systemRole: "user" }, admin.cookie),
      { params: Promise.resolve({ userId: admin.user.id }) },
    );
    expect(selfDemotion.status).toBe(400);
    expect((await selfDemotion.json()).error.details.reason).toBe("self_demotion");
  });
});
