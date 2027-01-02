import {
  boolean,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("emailVerified").notNull(),
  image: text("image"),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull(),
  lastSignInAt: timestamp("lastSignInAt", { withTimezone: true }),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull(),
  ipAddress: text("ipAddress"),
  userAgent: text("userAgent"),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("accountId").notNull(),
  providerId: text("providerId").notNull(),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  idToken: text("idToken"),
  accessTokenExpiresAt: timestamp("accessTokenExpiresAt", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  createdAt: timestamp("createdAt", { withTimezone: true }),
  updatedAt: timestamp("updatedAt", { withTimezone: true }),
});

export const pages = pgTable("pages", {
  id: text("id").primaryKey(),
  ownerUserId: text("ownerUserId").references(() => user.id, { onDelete: "cascade" }),
  draftTokenHash: text("draftTokenHash"),
  handle: text("handle").unique(),
  keywords: text("keywords").notNull().default(""),
  whatYouDo: text("whatYouDo").notNull().default(""),
  kind: text("kind").notNull().default("keyword"),
  plan: text("plan").notNull().default("free"),
  approveNewItems: boolean("approveNewItems").notNull().default(false),
  hideFromSearch: boolean("hideFromSearch").notNull().default(false),
  status: text("status").notNull().default("draft"),
  layout: text("layout").notNull().default("grid"),
  themeId: text("themeId").notNull().default("swiss"),
  design: jsonb("design").notNull().$type<Record<string, unknown>>().default({}),
  profile: jsonb("profile").notNull().$type<Record<string, unknown>>().default({}),
  identityFeedback: jsonb("identityFeedback").notNull().$type<Record<string, unknown>>().default({}),
  searchStatus: text("searchStatus").notNull().default("idle"),
  searchMessage: text("searchMessage").notNull().default(""),
  searchRunId: text("searchRunId").notNull().default(""),
  publishedVersionId: text("publishedVersionId"),
  customCss: text("customCss").notNull().default(""),
  hideBadge: boolean("hideBadge").notNull().default(false),
  refreshPaused: boolean("refreshPaused").notNull().default(false),
  query: text("query").notNull().default(""),
  pageTitle: text("pageTitle").notNull().default(""),
  styleTouched: boolean("styleTouched").notNull().default(false),
  cardOrder: jsonb("cardOrder").notNull().$type<string[]>().default([]),
  lastRefreshAt: timestamp("lastRefreshAt", { withTimezone: true }),
  refreshEvery: text("refreshEvery").notNull().default("week"),
  nextRefreshAt: timestamp("nextRefreshAt", { withTimezone: true }),
  lastManualSearchAt: timestamp("lastManualSearchAt", { withTimezone: true }),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull(),
});

export const sources = pgTable("sources", {
  id: text("id").primaryKey(),
  pageId: text("pageId")
    .notNull()
    .references(() => pages.id, { onDelete: "cascade" }),
  sourceType: text("sourceType").notNull(),
  input: text("input").notNull(),
  handle: text("handle").notNull().default(""),
  url: text("url").notNull().default(""),
  cursor: text("cursor"),
  lastExternalId: text("lastExternalId"),
  nextRefreshAt: timestamp("nextRefreshAt", { withTimezone: true }),
  consecutiveFailures: integer("consecutiveFailures").notNull().default(0),
  paused: boolean("paused").notNull().default(false),
  lastError: text("lastError"),
  sampleData: boolean("sampleData").notNull().default(false),
  pendingSignup: boolean("pendingSignup").notNull().default(false),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull(),
});

export const items = pgTable(
  "items",
  {
    id: text("id").primaryKey(),
    pageId: text("pageId")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    sourceId: text("sourceId").references(() => sources.id, { onDelete: "set null" }),
    sourceType: text("sourceType").notNull(),
    externalId: text("externalId").notNull(),
    kind: text("kind").notNull(),
    url: text("url").notNull(),
    canonicalUrl: text("canonicalUrl").notNull(),
    title: text("title"),
    text: text("text"),
    author: text("author"),
    publishedAt: timestamp("publishedAt", { withTimezone: true }),
    media: jsonb("media").notNull().$type<unknown[]>().default([]),
    metrics: jsonb("metrics").$type<Record<string, number>>(),
    raw: jsonb("raw"),
    identityScore: real("identityScore"),
    placement: text("placement").notNull().default("page"),
    pendingApproval: boolean("pendingApproval").notNull().default(false),
    overrides: jsonb("overrides").notNull().$type<Record<string, unknown>>().default({}),
    imageUrl: text("imageUrl").notNull().default(""),
    thumbUrl: text("thumbUrl").notNull().default(""),
    imageWidth: integer("imageWidth"),
    imageHeight: integer("imageHeight"),
    aspect: real("aspect").notNull().default(1),
    hidden: boolean("hidden").notNull().default(false),
    /** Deleted by the owner. The row stays, so an update knows not to bring the card back. */
    trashedAt: timestamp("trashedAt", { withTimezone: true }),
    /** Set when an update adds the card, cleared once the owner has looked at it. */
    arrivedAt: timestamp("arrivedAt", { withTimezone: true }),
    sortOrder: integer("sortOrder").notNull().default(0),
    styleOverrides: jsonb("styleOverrides").notNull().$type<Record<string, unknown>>().default({}),
    imageHash: text("imageHash").notNull().default(""),
    createdAt: timestamp("createdAt", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull(),
  },
  (table) => [uniqueIndex("items_page_source_external").on(table.pageId, table.sourceType, table.externalId)],
);

export const blocks = pgTable("blocks", {
  id: text("id").primaryKey(),
  pageId: text("pageId")
    .notNull()
    .references(() => pages.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  itemId: text("itemId"),
  rule: jsonb("rule").$type<Record<string, unknown>>(),
  sortOrder: integer("sortOrder").notNull().default(0),
  content: jsonb("content").notNull().$type<Record<string, unknown>>().default({}),
  styles: jsonb("styles").notNull().$type<Record<string, unknown>>().default({}),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull(),
});

export const pageVersions = pgTable("page_versions", {
  id: text("id").primaryKey(),
  pageId: text("pageId")
    .notNull()
    .references(() => pages.id, { onDelete: "cascade" }),
  snapshot: jsonb("snapshot").notNull().$type<Record<string, unknown>>(),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull(),
});

export const domains = pgTable("domains", {
  id: text("id").primaryKey(),
  pageId: text("pageId")
    .notNull()
    .references(() => pages.id, { onDelete: "cascade" }),
  domain: text("domain").notNull().unique(),
  status: text("status").notNull().default("pending"),
  dnsRecords: jsonb("dnsRecords").notNull().$type<unknown[]>().default([]),
  checkCount: integer("checkCount").notNull().default(0),
  lastCheckedAt: timestamp("lastCheckedAt", { withTimezone: true }),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull(),
});

export const subscriptions = pgTable("subscriptions", {
  id: text("id").primaryKey(),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  stripeCustomerId: text("stripeCustomerId"),
  stripeSubscriptionId: text("stripeSubscriptionId"),
  status: text("status").notNull().default("inactive"),
  interval: text("interval").notNull().default("month"),
  graceEndsAt: timestamp("graceEndsAt", { withTimezone: true }),
  currentPeriodEnd: timestamp("currentPeriodEnd", { withTimezone: true }),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull(),
});

export const scrapeRuns = pgTable("scrape_runs", {
  id: text("id").primaryKey(),
  sourceId: text("sourceId"),
  pageId: text("pageId"),
  status: text("status").notNull(),
  costUsd: real("costUsd").notNull().default(0),
  itemsFound: integer("itemsFound").notNull().default(0),
  error: text("error"),
  sampleData: boolean("sampleData").notNull().default(false),
  startedAt: timestamp("startedAt", { withTimezone: true }).notNull(),
  finishedAt: timestamp("finishedAt", { withTimezone: true }),
});

export const reports = pgTable("reports", {
  id: text("id").primaryKey(),
  pageId: text("pageId"),
  pageUrl: text("pageUrl").notNull(),
  reason: text("reason").notNull(),
  email: text("email"),
  status: text("status").notNull().default("open"),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull(),
});

export const stripeEvents = pgTable("stripe_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  processedAt: timestamp("processedAt", { withTimezone: true }).notNull(),
});

export const searchCache = pgTable("search_cache", {
  id: text("id").primaryKey(),
  queryHash: text("queryHash").notNull().unique(),
  results: jsonb("results").notNull().$type<unknown>(),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull(),
});

export const rateLimits = pgTable("rate_limits", {
  id: text("id").primaryKey(),
  bucket: text("bucket").notNull(),
  count: integer("count").notNull().default(0),
  resetAt: timestamp("resetAt", { withTimezone: true }).notNull(),
});

export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const uploads = pgTable("uploads", {
  name: text("name").primaryKey(),
  contentType: text("contentType").notNull(),
  bytes: text("bytes").notNull(),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull(),
});

export const schema = {
  user,
  session,
  account,
  verification,
  pages,
  sources,
  items,
  blocks,
  pageVersions,
  domains,
  subscriptions,
  scrapeRuns,
  reports,
  stripeEvents,
  searchCache,
  rateLimits,
  appSettings,
  uploads,
};
