import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { originForDomain } from "./hosts";

const optional = z.string().optional().transform((value) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
});

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_DOMAIN: optional,
  PAGES_DOMAIN: optional,
  APP_URL: optional,
  BETTER_AUTH_SECRET: optional,
  BETTER_AUTH_URL: optional,
  DRAFT_COOKIE_SECRET: optional,
  DATABASE_URL: optional,
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
  FIRECRAWL_API_KEY: optional,
  YOUTUBE_API_KEY: optional,
  APIFY_TOKEN: optional,
  X_BEARER_TOKEN: optional,
  GITHUB_TOKEN: optional,
  STRIPE_SECRET_KEY: optional,
  STRIPE_WEBHOOK_SECRET: optional,
  STRIPE_PRICE_MONTHLY: optional,
  STRIPE_PRICE_YEARLY: optional,
  VERCEL_TOKEN: optional,
  VERCEL_PROJECT_ID: optional,
  VERCEL_TEAM_ID: optional,
  BLOB_READ_WRITE_TOKEN: optional,
  RESEND_API_KEY: optional,
  EMAIL_FROM: optional,
  INNGEST_EVENT_KEY: optional,
  INNGEST_SIGNING_KEY: optional,
  ADMIN_EMAIL: optional,
  SCRAPE_MONTHLY_BUDGET_USD: optional,
  DXICA_DATA_DIR: optional,
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function env(): Env {
  if (!cached) {
    cached = schema.parse(process.env);
  }
  return cached;
}

export function isProduction(): boolean {
  return env().NODE_ENV === "production";
}

/** Local stand-ins may run only outside production. */
export function allowLocalServices(): boolean {
  return !isProduction();
}

/**
 * A production process with no database URL and no auth secret is a no-key preview.
 * It can show the start page and labelled sample results.
 */
export function isKeylessPreview(): boolean {
  return isProduction() && !env().DATABASE_URL && !env().BETTER_AUTH_SECRET;
}

export function appDomain(): string {
  return env().APP_DOMAIN ?? "localhost:3000";
}

export function pagesDomain(): string {
  return env().PAGES_DOMAIN ?? "localhost:3000";
}

export function appUrl(): string {
  return env().APP_URL ?? env().BETTER_AUTH_URL ?? originForDomain(appDomain());
}

export function dataDir(): string {
  return env().DXICA_DATA_DIR ?? ".data";
}

function generatedSigningSecret(): string {
  const dir = path.resolve(process.cwd(), dataDir());
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "signing-secret");
  try {
    const existing = readFileSync(file, "utf8").trim();
    if (existing.length >= 32) return existing;
  } catch {
    // The first local or preview start creates the file.
  }
  const created = randomBytes(32).toString("hex");
  writeFileSync(file, created, { mode: 0o600 });
  return created;
}

export function authSecret(): string {
  const secret = env().BETTER_AUTH_SECRET ?? env().DRAFT_COOKIE_SECRET;
  if (secret) return secret;
  if (isProduction() && !isKeylessPreview()) {
    throw new Error("BETTER_AUTH_SECRET is required in production.");
  }
  return generatedSigningSecret();
}

export function draftSecret(): string {
  return env().DRAFT_COOKIE_SECRET ?? authSecret();
}

export function monthlyBudgetUsd(): number {
  const raw = env().SCRAPE_MONTHLY_BUDGET_USD;
  const parsed = raw ? Number(raw) : 50;
  return Number.isFinite(parsed) ? parsed : 50;
}

export function featureFlags() {
  const production = isProduction();
  const stripe = Boolean(env().STRIPE_SECRET_KEY && env().STRIPE_WEBHOOK_SECRET);
  const domains = Boolean(env().VERCEL_TOKEN && env().VERCEL_PROJECT_ID);
  const google = Boolean(env().GOOGLE_CLIENT_ID && env().GOOGLE_CLIENT_SECRET);
  const email = Boolean(env().RESEND_API_KEY);
  const blob = Boolean(env().BLOB_READ_WRITE_TOKEN);
  const firecrawl = Boolean(env().FIRECRAWL_API_KEY);
  const youtube = Boolean(env().YOUTUBE_API_KEY);
  const apify = Boolean(env().APIFY_TOKEN);
  const x = Boolean(env().X_BEARER_TOKEN);

  if (production) {
    const missing: string[] = [];
    if (!stripe) missing.push("Stripe billing");
    if (!domains) missing.push("custom domains");
    if (!email) missing.push("email");
    if (!blob) missing.push("Vercel Blob");
    if (!firecrawl) missing.push("Firecrawl search");
    if (missing.length) {
      console.error(`DXICA: missing production keys, hiding features: ${missing.join(", ")}`);
    }
  }

  return {
    production,
    local: allowLocalServices(),
    stripe: stripe || allowLocalServices(),
    domains: domains || allowLocalServices(),
    google,
    email,
    blob,
    firecrawl,
    youtube,
    apify,
    x,
    sampleData: !firecrawl && (allowLocalServices() || isKeylessPreview()),
    localBilling: !stripe && allowLocalServices(),
    localDomains: !domains && allowLocalServices(),
  };
}
