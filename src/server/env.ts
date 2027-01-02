import { z } from "zod";
import { LIMITS } from "@/config/limits";
import { originForDomain } from "./hosts";
import { configuredAppDomain, onNetlify } from "./platform";

const optional = z.string().optional().transform((value) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
});

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_DOMAIN: optional,
  APP_URL: optional,
  BETTER_AUTH_SECRET: optional,
  BETTER_AUTH_URL: optional,
  DRAFT_COOKIE_SECRET: optional,
  DATABASE_URL: optional,
  NETLIFY_DB_URL: optional,
  NETLIFY: optional,
  NETLIFY_SITE_ID: optional,
  SITE_ID: optional,
  NETLIFY_AUTH_TOKEN: optional,
  NETLIFY_SITE_NAME: optional,
  SITE_NAME: optional,
  SERPER_API_KEY: optional,
  GITHUB_TOKEN: optional,
  YOUTUBE_API_KEY: optional,
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
  STRIPE_SECRET_KEY: optional,
  STRIPE_WEBHOOK_SECRET: optional,
  STRIPE_PRICE_MONTHLY: optional,
  STRIPE_PRICE_YEARLY: optional,
  RESEND_API_KEY: optional,
  EMAIL_FROM: optional,
  ADMIN_EMAIL: optional,
  SCRAPE_MONTHLY_BUDGET_USD: optional,
  SEARCH_LIMITS_OFF: optional,
  JOB_SECRET: optional,
  DXICA_DATA_DIR: optional,
  URL: optional,
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function env(): Env {
  if (!cached) {
    cached = schema.parse(process.env);
  }
  return cached;
}

export function resetEnvForTests() {
  cached = null;
}

export function isProduction(): boolean {
  return env().NODE_ENV === "production";
}

export function allowLocalServices(): boolean {
  return !isProduction();
}

export function isPublishedApp(): boolean {
  return (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
}

export function isKeylessPreview(): boolean {
  return isProduction() && !databaseUrl() && !env().BETTER_AUTH_SECRET && !isPublishedApp();
}

export function databaseUrl(): string | undefined {
  return env().NETLIFY_DB_URL ?? env().DATABASE_URL;
}

export function appDomain(): string {
  return configuredAppDomain();
}

export function appUrl(): string {
  const explicit = env().APP_URL ?? env().BETTER_AUTH_URL;
  if (explicit) return explicit;
  if (onNetlify()) return originForDomain(appDomain());
  return env().URL ?? originForDomain(appDomain());
}

export function dataDir(): string {
  return env().DXICA_DATA_DIR ?? ".data";
}

const secretCache = globalThis as unknown as { dxicaSigningSecret?: string; dxicaJobSecret?: string };

export function setSigningSecret(secret: string) {
  secretCache.dxicaSigningSecret = secret;
}

export function setJobSecret(secret: string) {
  secretCache.dxicaJobSecret = secret;
}

export function authSecret(): string {
  const secret = env().BETTER_AUTH_SECRET ?? env().DRAFT_COOKIE_SECRET;
  if (secret) return secret;
  if (secretCache.dxicaSigningSecret) return secretCache.dxicaSigningSecret;
  if (isProduction() && !isKeylessPreview() && !isPublishedApp()) {
    throw new Error("BETTER_AUTH_SECRET is required in production.");
  }
  throw new Error("Signing secret is not ready. Call boot() first.");
}

export function draftSecret(): string {
  return env().DRAFT_COOKIE_SECRET ?? authSecret();
}

export function jobSecret(): string {
  const secret = env().JOB_SECRET ?? secretCache.dxicaJobSecret ?? env().BETTER_AUTH_SECRET ?? secretCache.dxicaSigningSecret;
  if (secret) return secret;
  throw new Error("Job secret is not ready. Call boot() first.");
}

export function monthlyBudgetUsd(): number {
  const raw = env().SCRAPE_MONTHLY_BUDGET_USD;
  const parsed = raw ? Number(raw) : LIMITS.monthlyBudgetUsd;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : LIMITS.monthlyBudgetUsd;
}

export function featureFlags() {
  const production = isProduction();
  const stripe = Boolean(env().STRIPE_SECRET_KEY && env().STRIPE_WEBHOOK_SECRET);
  const domains = Boolean((env().NETLIFY_AUTH_TOKEN && (env().NETLIFY_SITE_ID || env().SITE_ID)));
  const email = Boolean(env().RESEND_API_KEY);
  const serper = Boolean(env().SERPER_API_KEY);
  const google = Boolean(env().GOOGLE_CLIENT_ID && env().GOOGLE_CLIENT_SECRET);

  if (production) {
    const missing: string[] = [];
    if (!stripe) missing.push("Stripe billing");
    if (!domains) missing.push("custom domains");
    if (!email) missing.push("email");
    if (missing.length) {
      console.error(`DXICA: missing production keys, hiding features: ${missing.join(", ")}`);
    }
  }

  return {
    production,
    local: allowLocalServices(),
    stripe: stripe || allowLocalServices(),
    domains: domains || allowLocalServices(),
    email,
    serper,
    google,
    localBilling: !stripe && allowLocalServices(),
    localDomains: !domains && allowLocalServices(),
  };
}
