/**
 * Admin user role control — PATCH /api/admin/users/[userId]
 * Grants or revokes the system-wide administrator role while preventing the
 * final administrator from being demoted.
 */
import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, handler, parseBody } from "@/lib/api/respond";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { ERRORS } from "@/domain/errors";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  systemRole: z.enum(["user", "admin"]),
});

export const PATCH = handler(async (req: NextRequest, { params }: { params: Promise<{ userId: string }> }) => {
  const actor = requireAdmin();
  const { userId } = await params;
  const body = await parseBody(req, bodySchema);
  const target = await db.authUserRecord.findUnique({
    where: { id: userId },
    select: { id: true, email: true, systemRole: true },
  });
  if (!target) throw ERRORS.notFound("User");

  if (target.systemRole === "admin" && body.systemRole === "user") {
    if (actor.userId === target.id) {
      throw ERRORS.validation("You cannot remove your own administrator role.", { reason: "self_demotion" });
    }
    const adminCount = await db.authUserRecord.count({ where: { systemRole: "admin" } });
    if (adminCount <= 1) {
      throw ERRORS.validation("At least one administrator must remain.", { reason: "last_admin" });
    }
  }

  const user = await db.authUserRecord.update({
    where: { id: userId },
    data: { systemRole: body.systemRole },
    select: {
      id: true,
      email: true,
      name: true,
      systemRole: true,
      emailVerifiedAt: true,
      createdAt: true,
      workspaceId: true,
    },
  });

  return ok(
    {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        systemRole: user.systemRole === "admin" ? "admin" : "user",
        emailVerified: user.emailVerifiedAt !== null,
        createdAt: user.createdAt.toISOString(),
        workspaceId: user.workspaceId,
      },
    },
    req,
  );
});
