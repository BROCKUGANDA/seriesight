-- Flagship workspaces. Additive and idempotent: creates the workspace-scoped
-- artifact tables (roster, objectives, playbook, practice, self-scout games,
-- VOD reviews/annotations, reports, watchlist, series scenarios) without
-- altering or dropping existing draft/organization/billing rows.

-- ---------------------------------------------------------------------------
-- PlayerRecord + CoachingObjectiveRecord
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "PlayerRecord" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "playerKey" TEXT NOT NULL,
  "handle" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "form" INTEGER,
  "confidence" INTEGER,
  "availability" TEXT NOT NULL DEFAULT 'available',
  "championsJson" TEXT NOT NULL DEFAULT '[]',
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PlayerRecord_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PlayerRecord_workspaceId_playerKey_key" ON "PlayerRecord"("workspaceId", "playerKey");
CREATE INDEX IF NOT EXISTS "PlayerRecord_workspaceId_role_idx" ON "PlayerRecord"("workspaceId", "role");

CREATE TABLE IF NOT EXISTS "CoachingObjectiveRecord" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "playerId" TEXT,
  "title" TEXT NOT NULL,
  "owner" TEXT NOT NULL DEFAULT 'Coach',
  "status" TEXT NOT NULL DEFAULT 'open',
  "target" TEXT NOT NULL DEFAULT '',
  "dueDate" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CoachingObjectiveRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "CoachingObjectiveRecord_workspaceId_status_idx" ON "CoachingObjectiveRecord"("workspaceId", "status");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CoachingObjectiveRecord_playerId_fkey') THEN
    ALTER TABLE "CoachingObjectiveRecord" ADD CONSTRAINT "CoachingObjectiveRecord_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "PlayerRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- PlaybookStrategyRecord
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "PlaybookStrategyRecord" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "comp" TEXT NOT NULL,
  "winCondition" TEXT NOT NULL DEFAULT '',
  "keyTimings" TEXT NOT NULL DEFAULT '',
  "stepsJson" TEXT NOT NULL DEFAULT '[]',
  "tagsJson" TEXT NOT NULL DEFAULT '[]',
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PlaybookStrategyRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PlaybookStrategyRecord_workspaceId_status_idx" ON "PlaybookStrategyRecord"("workspaceId", "status");

-- ---------------------------------------------------------------------------
-- PracticeSessionRecord
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "PracticeSessionRecord" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "time" TEXT NOT NULL,
  "opponent" TEXT NOT NULL DEFAULT '',
  "focus" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'scheduled',
  "result" TEXT,
  "notes" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PracticeSessionRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PracticeSessionRecord_workspaceId_date_idx" ON "PracticeSessionRecord"("workspaceId", "date");

-- ---------------------------------------------------------------------------
-- SelfScoutGameRecord
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "SelfScoutGameRecord" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "opponent" TEXT NOT NULL DEFAULT '',
  "result" TEXT,
  "notes" TEXT NOT NULL DEFAULT '',
  "picksJson" TEXT NOT NULL DEFAULT '[]',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SelfScoutGameRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SelfScoutGameRecord_workspaceId_date_idx" ON "SelfScoutGameRecord"("workspaceId", "date");

-- ---------------------------------------------------------------------------
-- VodReviewRecord + VodAnnotationRecord
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "VodReviewRecord" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "videoRef" TEXT NOT NULL,
  "sourceType" TEXT NOT NULL DEFAULT 'url',
  "gameContext" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'open',
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VodReviewRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "VodReviewRecord_workspaceId_createdAt_idx" ON "VodReviewRecord"("workspaceId", "createdAt");

CREATE TABLE IF NOT EXISTS "VodAnnotationRecord" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "reviewId" TEXT NOT NULL,
  "timestampMs" INTEGER NOT NULL,
  "category" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "evidenceId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VodAnnotationRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "VodAnnotationRecord_reviewId_timestampMs_idx" ON "VodAnnotationRecord"("reviewId", "timestampMs");
CREATE INDEX IF NOT EXISTS "VodAnnotationRecord_workspaceId_idx" ON "VodAnnotationRecord"("workspaceId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'VodAnnotationRecord_reviewId_fkey') THEN
    ALTER TABLE "VodAnnotationRecord" ADD CONSTRAINT "VodAnnotationRecord_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "VodReviewRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- ScoutingReportRecord
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "ScoutingReportRecord" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "subjectId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "version" INTEGER NOT NULL DEFAULT 1,
  "contentJson" TEXT NOT NULL,
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ScoutingReportRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ScoutingReportRecord_workspaceId_createdAt_idx" ON "ScoutingReportRecord"("workspaceId", "createdAt");

-- ---------------------------------------------------------------------------
-- WorkspaceWatchlistRecord
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "WorkspaceWatchlistRecord" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "teamId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WorkspaceWatchlistRecord_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "WorkspaceWatchlistRecord_workspaceId_teamId_key" ON "WorkspaceWatchlistRecord"("workspaceId", "teamId");
CREATE INDEX IF NOT EXISTS "WorkspaceWatchlistRecord_workspaceId_idx" ON "WorkspaceWatchlistRecord"("workspaceId");

-- ---------------------------------------------------------------------------
-- SeriesScenarioRecord (immutable branching over finalized series snapshots)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "SeriesScenarioRecord" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "parentId" TEXT,
  "name" TEXT NOT NULL,
  "gameNumber" INTEGER NOT NULL,
  "rulesetId" TEXT NOT NULL,
  "rulesetMode" TEXT NOT NULL,
  "rulesetScope" TEXT NOT NULL,
  "snapshotJson" TEXT NOT NULL,
  "restrictionsJson" TEXT NOT NULL,
  "remainingPoolJson" TEXT NOT NULL,
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SeriesScenarioRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SeriesScenarioRecord_sessionId_idx" ON "SeriesScenarioRecord"("sessionId");
CREATE INDEX IF NOT EXISTS "SeriesScenarioRecord_workspaceId_sessionId_idx" ON "SeriesScenarioRecord"("workspaceId", "sessionId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SeriesScenarioRecord_sessionId_fkey') THEN
    ALTER TABLE "SeriesScenarioRecord" ADD CONSTRAINT "SeriesScenarioRecord_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "DraftSessionRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SeriesScenarioRecord_parentId_fkey') THEN
    ALTER TABLE "SeriesScenarioRecord" ADD CONSTRAINT "SeriesScenarioRecord_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "SeriesScenarioRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
