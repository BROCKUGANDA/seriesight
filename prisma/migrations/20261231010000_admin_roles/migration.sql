-- System role for admin-only routes. Existing coaches default to normal user
-- access; promote an account explicitly with scripts/admin-role.mjs.
ALTER TABLE "AuthUserRecord" ADD COLUMN IF NOT EXISTS "systemRole" TEXT NOT NULL DEFAULT 'user';
