import { eq } from "drizzle-orm";
import { LIMITS } from "@/config/limits";
import { requireDb } from "../db/holder";
import { domains, pages } from "../db/schema";
import { allowLocalServices, appDomain, env, isProduction } from "../env";
import { newId } from "../ids";
import { sendEmail } from "./email";

export type DnsRecord = { type: string; name: string; value: string };

export interface DomainProvider {
  add(domain: string): Promise<DnsRecord[]>;
  remove(domain: string): Promise<void>;
  check(domain: string): Promise<"pending" | "verifying" | "live">;
}

const lock = globalThis as unknown as { dxicaDomainLock?: Promise<void> };

async function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const previous = lock.dxicaDomainLock ?? Promise.resolve();
  let release: () => void = () => undefined;
  lock.dxicaDomainLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await fn();
  } finally {
    release();
  }
}

function netlifyReady() {
  return Boolean(env().NETLIFY_AUTH_TOKEN && (env().NETLIFY_SITE_ID || env().SITE_ID));
}

function siteId() {
  return env().NETLIFY_SITE_ID ?? env().SITE_ID ?? "";
}

async function netlify(path: string, init?: RequestInit) {
  const response = await fetch(`https://api.netlify.com/api/v1${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${env().NETLIFY_AUTH_TOKEN}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!response.ok) throw new Error(`Netlify API failed (${response.status}).`);
  return response.json() as Promise<Record<string, unknown>>;
}

export function netlifyRecords(domain: string): DnsRecord[] {
  const site = env().NETLIFY_SITE_NAME ?? env().SITE_NAME ?? "YOUR-SITE.netlify.app";
  if (domain.split(".").length === 2) {
    return [
      { type: "ALIAS", name: "@", value: "apex-loadbalancer.netlify.com" },
      { type: "A", name: "@", value: "75.2.60.5" },
      { type: "CNAME", name: "www", value: site.endsWith(".netlify.app") ? site : `${site}.netlify.app` },
    ];
  }
  return [{ type: "CNAME", name: domain.split(".")[0] ?? domain, value: site.endsWith(".netlify.app") ? site : `${site}.netlify.app` }];
}

const netlifyProvider: DomainProvider = {
  async add(domain) {
    return withLock(async () => {
      const site = await netlify(`/sites/${siteId()}`);
      const aliases = Array.isArray(site.domain_aliases) ? (site.domain_aliases as string[]) : [];
      if (aliases.length >= LIMITS.domainAliasLimit && !aliases.includes(domain)) {
        const admin = env().ADMIN_EMAIL;
        if (admin) await sendEmail(admin, "DXICA domain alias limit", `This site already has ${aliases.length} aliases. Netlify advises at most 50.`);
        throw new Error("This site cannot take another custom domain right now.");
      }
      const next = aliases.includes(domain) ? aliases : [...aliases, domain];
      await netlify(`/sites/${siteId()}`, { method: "PATCH", body: JSON.stringify({ domain_aliases: next }) });
      return netlifyRecords(domain);
    });
  },
  async remove(domain) {
    await withLock(async () => {
      const site = await netlify(`/sites/${siteId()}`);
      const aliases = Array.isArray(site.domain_aliases) ? (site.domain_aliases as string[]) : [];
      await netlify(`/sites/${siteId()}`, { method: "PATCH", body: JSON.stringify({ domain_aliases: aliases.filter((item) => item !== domain) }) });
    });
  },
  async check(domain) {
    const { lookup } = await import("node:dns/promises");
    try {
      const cname = await lookup(domain, { all: false }).catch(() => null);
      if (!cname) return "pending";
      return "live";
    } catch {
      return "verifying";
    }
  },
};

const localProvider: DomainProvider = {
  async add(domain) {
    if (isProduction() || !allowLocalServices()) throw new Error("Custom domains are not configured.");
    return netlifyRecords(domain).map((record) => ({ ...record, value: record.value.replace("YOUR-SITE.netlify.app", "local-simulated.netlify.app") }));
  },
  async remove() {
    if (isProduction() || !allowLocalServices()) throw new Error("Custom domains are not configured.");
  },
  async check() {
    if (isProduction() || !allowLocalServices()) throw new Error("Custom domains are not configured.");
    return "live";
  },
};

function provider(): DomainProvider {
  return netlifyReady() ? netlifyProvider : localProvider;
}

export function normalizeDomain(input: string): string {
  return input.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
}

export async function addDomain(pageId: string, raw: string) {
  const domain = normalizeDomain(raw);
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) throw new Error("Enter a domain like example.com.");
  const ours = [appDomain().split(":")[0], "localhost"];
  if (ours.some((host) => domain === host || domain.endsWith(`.${host}`))) throw new Error("That domain belongs to DXICA. Choose your own domain.");
  const db = requireDb();
  const [taken] = await db.select().from(domains).where(eq(domains.domain, domain));
  if (taken && taken.pageId !== pageId) throw new Error("That domain is already in use.");
  const records = await provider().add(domain);
  const now = new Date();
  if (taken) {
    await db.update(domains).set({ status: "pending", dnsRecords: records, lastCheckedAt: now }).where(eq(domains.id, taken.id));
  } else {
    await db.insert(domains).values({ id: newId("dom"), pageId, domain, status: "pending", dnsRecords: records, checkCount: 0, createdAt: now });
  }
  return { domain, records, status: "pending" };
}

export async function checkDomain(domainId: string): Promise<string> {
  const db = requireDb();
  const [row] = await db.select().from(domains).where(eq(domains.id, domainId));
  if (!row) throw new Error("Domain not found.");
  const nextCount = row.checkCount + 1;
  let status = row.status;
  if (netlifyReady()) {
    const checked = await provider().check(row.domain);
    status = checked === "live" ? "live" : nextCount > 1 ? "verifying" : "pending";
  } else {
    if (isProduction() || !allowLocalServices()) throw new Error("Custom domains are not configured.");
    status = nextCount === 1 ? "verifying" : "live";
  }
  await db.update(domains).set({ status, checkCount: nextCount, lastCheckedAt: new Date() }).where(eq(domains.id, domainId));
  if (status === "live" && row.status !== "live") {
    const [page] = await db.select().from(pages).where(eq(pages.id, row.pageId));
    if (page?.ownerUserId) await sendEmail("owner", `${row.domain} is live`, `${row.domain} now points at your DXICA page.`);
  }
  return status;
}

export async function removeDomain(pageId: string): Promise<void> {
  const db = requireDb();
  const rows = await db.select().from(domains).where(eq(domains.pageId, pageId));
  for (const row of rows) {
    try {
      await provider().remove(row.domain);
    } catch (error) {
      console.error("DXICA: failed to remove domain", error);
    }
    await db.delete(domains).where(eq(domains.id, row.id));
  }
}
