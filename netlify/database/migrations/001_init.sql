CREATE TABLE IF NOT EXISTS "user" (
  "id" text PRIMARY KEY,
  "name" text NOT NULL,
  "email" text NOT NULL UNIQUE,
  "emailVerified" boolean NOT NULL,
  "image" text,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL,
  "lastSignInAt" timestamptz
);
CREATE TABLE IF NOT EXISTS "session" (
  "id" text PRIMARY KEY,
  "expiresAt" timestamptz NOT NULL,
  "token" text NOT NULL UNIQUE,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL,
  "ipAddress" text,
  "userAgent" text,
  "userId" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS "account" (
  "id" text PRIMARY KEY,
  "accountId" text NOT NULL,
  "providerId" text NOT NULL,
  "userId" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  "scope" text,
  "password" text,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS "verification" (
  "id" text PRIMARY KEY,
  "identifier" text NOT NULL,
  "value" text NOT NULL,
  "expiresAt" timestamptz NOT NULL,
  "createdAt" timestamptz,
  "updatedAt" timestamptz
);
CREATE TABLE IF NOT EXISTS "pages" (
  "id" text PRIMARY KEY,
  "ownerUserId" text REFERENCES "user"("id") ON DELETE CASCADE,
  "draftTokenHash" text,
  "handle" text UNIQUE,
  "keywords" text NOT NULL DEFAULT '',
  "whatYouDo" text NOT NULL DEFAULT '',
  "kind" text NOT NULL DEFAULT 'keyword',
  "plan" text NOT NULL DEFAULT 'free',
  "approveNewItems" boolean NOT NULL DEFAULT false,
  "hideFromSearch" boolean NOT NULL DEFAULT false,
  "status" text NOT NULL DEFAULT 'draft',
  "layout" text NOT NULL DEFAULT 'rows',
  "themeId" text NOT NULL DEFAULT 'dxica',
  "design" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "profile" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "identityFeedback" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "searchStatus" text NOT NULL DEFAULT 'idle',
  "searchMessage" text NOT NULL DEFAULT '',
  "publishedVersionId" text,
  "customCss" text NOT NULL DEFAULT '',
  "hideBadge" boolean NOT NULL DEFAULT false,
  "refreshPaused" boolean NOT NULL DEFAULT false,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS "sources" (
  "id" text PRIMARY KEY,
  "pageId" text NOT NULL REFERENCES "pages"("id") ON DELETE CASCADE,
  "sourceType" text NOT NULL,
  "input" text NOT NULL,
  "handle" text NOT NULL DEFAULT '',
  "url" text NOT NULL DEFAULT '',
  "cursor" text,
  "lastExternalId" text,
  "nextRefreshAt" timestamptz,
  "consecutiveFailures" integer NOT NULL DEFAULT 0,
  "paused" boolean NOT NULL DEFAULT false,
  "lastError" text,
  "sampleData" boolean NOT NULL DEFAULT false,
  "pendingSignup" boolean NOT NULL DEFAULT false,
  "createdAt" timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS "items" (
  "id" text PRIMARY KEY,
  "pageId" text NOT NULL REFERENCES "pages"("id") ON DELETE CASCADE,
  "sourceId" text REFERENCES "sources"("id") ON DELETE SET NULL,
  "sourceType" text NOT NULL,
  "externalId" text NOT NULL,
  "kind" text NOT NULL,
  "url" text NOT NULL,
  "canonicalUrl" text NOT NULL,
  "title" text,
  "text" text,
  "author" text,
  "publishedAt" timestamptz,
  "media" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "metrics" jsonb,
  "raw" jsonb,
  "identityScore" real,
  "placement" text NOT NULL DEFAULT 'page',
  "pendingApproval" boolean NOT NULL DEFAULT false,
  "overrides" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "items_page_source_external" ON "items" ("pageId", "sourceType", "externalId");
CREATE TABLE IF NOT EXISTS "blocks" (
  "id" text PRIMARY KEY,
  "pageId" text NOT NULL REFERENCES "pages"("id") ON DELETE CASCADE,
  "type" text NOT NULL,
  "itemId" text,
  "rule" jsonb,
  "sortOrder" integer NOT NULL DEFAULT 0,
  "content" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "styles" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "createdAt" timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS "page_versions" (
  "id" text PRIMARY KEY,
  "pageId" text NOT NULL REFERENCES "pages"("id") ON DELETE CASCADE,
  "snapshot" jsonb NOT NULL,
  "createdAt" timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS "domains" (
  "id" text PRIMARY KEY,
  "pageId" text NOT NULL REFERENCES "pages"("id") ON DELETE CASCADE,
  "domain" text NOT NULL UNIQUE,
  "status" text NOT NULL DEFAULT 'pending',
  "dnsRecords" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "checkCount" integer NOT NULL DEFAULT 0,
  "lastCheckedAt" timestamptz,
  "createdAt" timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS "subscriptions" (
  "id" text PRIMARY KEY,
  "userId" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "stripeCustomerId" text,
  "stripeSubscriptionId" text,
  "status" text NOT NULL DEFAULT 'inactive',
  "interval" text NOT NULL DEFAULT 'month',
  "graceEndsAt" timestamptz,
  "currentPeriodEnd" timestamptz,
  "updatedAt" timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS "scrape_runs" (
  "id" text PRIMARY KEY,
  "sourceId" text,
  "pageId" text,
  "status" text NOT NULL,
  "costUsd" real NOT NULL DEFAULT 0,
  "itemsFound" integer NOT NULL DEFAULT 0,
  "error" text,
  "sampleData" boolean NOT NULL DEFAULT false,
  "startedAt" timestamptz NOT NULL,
  "finishedAt" timestamptz
);
CREATE TABLE IF NOT EXISTS "reports" (
  "id" text PRIMARY KEY,
  "pageId" text,
  "pageUrl" text NOT NULL,
  "reason" text NOT NULL,
  "email" text,
  "status" text NOT NULL DEFAULT 'open',
  "createdAt" timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS "stripe_events" (
  "id" text PRIMARY KEY,
  "type" text NOT NULL,
  "processedAt" timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS "search_cache" (
  "id" text PRIMARY KEY,
  "queryHash" text NOT NULL UNIQUE,
  "results" jsonb NOT NULL,
  "createdAt" timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS "rate_limits" (
  "id" text PRIMARY KEY,
  "bucket" text NOT NULL,
  "count" integer NOT NULL DEFAULT 0,
  "resetAt" timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS "app_settings" (
  "key" text PRIMARY KEY,
  "value" text NOT NULL
);
CREATE TABLE IF NOT EXISTS "uploads" (
  "name" text PRIMARY KEY,
  "contentType" text NOT NULL,
  "bytes" text NOT NULL,
  "createdAt" timestamptz NOT NULL
);
