/**
 * Admin operations overview — GET /api/admin/overview
 * Admin-only aggregate of accounts, workspaces, drafts, leads and the
 * integration outbox. No password hashes or session tokens are returned.
 */
import type { NextRequest } from "next/server";
import { ok, handler } from "@/lib/api/respond";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export const GET = handler(async (req: NextRequest) => {
  requireAdmin();
  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [
    users,
    userCount,
    adminCount,
    activeSessions,
    organizationCount,
    workspaceCount,
    draftCount,
    activeDraftCount,
    completedDraftCount,
    leadCount,
    newLeadCount,
    recentLeadCount,
    ingestionCount,
    failedIngestionCount,
    pendingIntegrationCount,
    deadIntegrationCount,
    deliveredIntegrationCount,
  ] = await Promise.all([
    db.authUserRecord.findMany({
      orderBy: [{ createdAt: "desc" }],
      take: 200,
      select: {
        id: true,
        email: true,
        name: true,
        systemRole: true,
        emailVerifiedAt: true,
        createdAt: true,
        workspaceId: true,
      },
    }),
    db.authUserRecord.count(),
    db.authUserRecord.count({ where: { systemRole: "admin" } }),
    db.authSessionRecord.count({ where: { expiresAt: { gt: now } } }),
    db.organizationRecord.count(),
    db.workspaceRecord.count(),
    db.draftSessionRecord.count(),
    db.draftSessionRecord.count({ where: { status: "active" } }),
    db.draftSessionRecord.count({ where: { status: "completed" } }),
    db.leadRecord.count(),
    db.leadRecord.count({ where: { status: "new" } }),
    db.leadRecord.count({ where: { createdAt: { gte: sevenDaysAgo } } }),
    db.ingestionJobRecord.count(),
    db.ingestionJobRecord.count({ where: { status: "failed" } }),
    db.integrationEventRecord.count({ where: { status: "pending" } }),
    db.integrationEventRecord.count({ where: { status: "dead" } }),
    db.integrationEventRecord.count({ where: { status: "delivered" } }),
  ]);

  return ok(
    {
      generatedAt: now.toISOString(),
      totals: {
        users: userCount,
        admins: adminCount,
        activeSessions,
        organizations: organizationCount,
        workspaces: workspaceCount,
        draftSessions: draftCount,
        activeDraftSessions: activeDraftCount,
        completedDraftSessions: completedDraftCount,
        leads: leadCount,
        newLeads: newLeadCount,
        leadsLast7Days: recentLeadCount,
        ingestionJobs: ingestionCount,
        failedIngestionJobs: failedIngestionCount,
        integrationEvents: {
          pending: pendingIntegrationCount,
          dead: deadIntegrationCount,
          delivered: deliveredIntegrationCount,
        },
      },
      users: users.map((user) => ({
        id: user.id,
        email: user.email,
        name: user.name,
        systemRole: user.systemRole === "admin" ? "admin" : "user",
        emailVerified: user.emailVerifiedAt !== null,
        createdAt: user.createdAt.toISOString(),
        workspaceId: user.workspaceId,
      })),
    },
    req,
  );
});
