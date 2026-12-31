-- Fullstack completion fields:
--  - DraftActionRecord.teamId: explicit team on the clock for each action event.
--  - IngestionJobRecord persistence is workspace-scoped with a typed error code.
ALTER TABLE "DraftActionRecord" ADD COLUMN IF NOT EXISTS "teamId" TEXT NOT NULL DEFAULT '';
ALTER TABLE "IngestionJobRecord" ADD COLUMN IF NOT EXISTS "workspaceId" TEXT NOT NULL DEFAULT 'ws-demo';
ALTER TABLE "IngestionJobRecord" ADD COLUMN IF NOT EXISTS "errorCode" TEXT;
CREATE INDEX IF NOT EXISTS "IngestionJobRecord_workspaceId_createdAt_idx" ON "IngestionJobRecord"("workspaceId", "createdAt");
