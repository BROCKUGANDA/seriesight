// Assign or revoke the system-wide admin role for a coach account.
// Usage:
//   node scripts/admin-role.mjs admin@example.com admin
//   node scripts/admin-role.mjs admin@example.com user
//   node scripts/admin-role.mjs --list
//
// Production: load /etc/seriesight/seriesight.env first so PROD_DATABASE_URL
// and the generated PostgreSQL Prisma client are used.
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient({ log: ["error"] });
const [targetEmail, requestedRole] = process.argv.slice(2).filter((arg) => arg !== "--list");
const wantsList = process.argv.includes("--list");

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

try {
  if (wantsList || !targetEmail) {
    const users = await db.authUserRecord.findMany({
      select: { email: true, name: true, systemRole: true, createdAt: true },
      orderBy: [{ systemRole: "asc" }, { createdAt: "asc" }],
    });
    for (const user of users) {
      console.log(`${user.systemRole === "admin" ? "admin" : "user"}\t${user.email}\t${user.name}`);
    }
  } else {
    if (requestedRole !== "admin" && requestedRole !== "user") {
      fail("Usage: node scripts/admin-role.mjs <email> <admin|user>");
    } else {
      const email = targetEmail.trim().toLowerCase();
      const user = await db.authUserRecord.findUnique({ where: { email }, select: { id: true, systemRole: true } });
      if (!user) {
        fail(`No coach account found for ${email}. Register at /signin first.`);
      } else {
        await db.authUserRecord.update({ where: { id: user.id }, data: { systemRole: requestedRole } });
        console.log(`${email}: ${user.systemRole} -> ${requestedRole}. Existing sessions pick up the change on the next request.`);
      }
    }
  }
} finally {
  await db.$disconnect();
}
