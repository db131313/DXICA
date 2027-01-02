ALTER TABLE "pages" ADD COLUMN IF NOT EXISTS "refreshEvery" text NOT NULL DEFAULT 'week';
ALTER TABLE "pages" ADD COLUMN IF NOT EXISTS "nextRefreshAt" timestamptz;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "trashedAt" timestamptz;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "arrivedAt" timestamptz;
