-- Custom tournament rulesets: store the resolved ruleset definition on each
-- draft session so custom sequences survive reloads and API restarts.
ALTER TABLE "DraftSessionRecord" ADD COLUMN IF NOT EXISTS "rulesetJson" TEXT;
