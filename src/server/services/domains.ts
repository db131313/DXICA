import { Vercel } from "@vercel/sdk";
import { eq } from "drizzle-orm";
import { requireDb } from "../db/holder";
import { domains, pages } from "../db/schema";
import { allowLocalServices, appDomain, env, isProduction, pagesDomain } from "../env";
import { newId } from "../ids";
import { sendEmail } from "./email";

export type DnsRecord = { type: string; name: string; value: string };

function vercelClient() {
  const token = env().VERCEL_TOKEN;
  if (!token) return null;
  return new Vercel({ bearerToken: token });
}

export function normalizeDomain(input: string): string {
  return input.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
}

export function isApex(domain: string): boolean {
  return domain.split(".").length === 2;
}

export async function addDomain(pageId: string, raw: string): Promise<{ domain: string; records: DnsRecord[]; status: string }> {
  const domain = normalizeDomain(raw);
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
    throw new Error("Enter a domain like example.com.");
  }
  const ours = [appDomain().split(":")[0], pagesDomain().split(":")[0], "localhost"];
  if (ours.some((host) => domain === host || domain.endsWith(`.${host}`))) {
    throw new Error("That domain belongs to DXICA. Choose your own domain.");
  }
  const db = requireDb();
  const [taken] = await db.select().from(domains).where(eq(domains.domain, domain));
  if (taken && taken.pageId !== pageId) throw new Error("That domain is already in use.");

  let records: DnsRecord[] = [];
  if (vercelClient()) {
    records = await addVercelDomain(domain);
  } else {
    if (isProduction() || !allowLocalServices()) throw new Error("Custom domains are not configured.");
    records = localRecords(domain);
  }

  const now = new Date();
  if (taken) {
    await db.update(domains).set({ status: "pending", dnsRecords: records, lastCheckedAt: now }).where(eq(domains.id, taken.id));
  } else {
    await db.insert(domains).values({
      id: newId("dom"),
      pageId,
      domain,
      status: "pending",
      dnsRecords: records,
      checkCount: 0,
      createdAt: now,
    });
  }
  return { domain, records, status: "pending" };
}

function localRecords(domain: string): DnsRecord[] {
  if (isApex(domain)) {
    return [
      { type: "A", name: "@", value: "local-simulated" },
      { type: "CNAME", name: "www", value: "local-simulated" },
    ];
  }
  return [{ type: "CNAME", name: domain.split(".")[0] ?? domain, value: "local-simulated" }];
}

async function addVercelDomain(domain: string): Promise<DnsRecord[]> {
  const vercel = vercelClient()!;
  const project = env().VERCEL_PROJECT_ID!;
  const teamId = env().VERCEL_TEAM_ID;
  const added = await vercel.projects.addProjectDomain({
    idOrName: project,
    teamId,
    requestBody: { name: domain },
  });
  if (isApex(domain)) {
    await vercel.projects.addProjectDomain({
      idOrName: project,
      teamId,
      requestBody: { name: `www.${domain}`, redirect: domain, redirectStatusCode: 307 },
    });
  }
  return readDns(domain, added.verified === false ? added.verification : undefined);
}

async function readDns(
  domain: string,
  verification?: { type: string; domain: string; value: string }[] | null,
): Promise<DnsRecord[]> {
  const vercel = vercelClient()!;
  const config = await vercel.domains.getDomainConfig({
    domain,
    teamId: env().VERCEL_TEAM_ID,
    projectIdOrName: env().VERCEL_PROJECT_ID,
  });
  const records: DnsRecord[] = [];
  if (isApex(domain)) {
    const ipv4 = config.recommendedIPv4.find((entry) => entry.rank === 1);
    for (const value of ipv4?.value ?? []) {
      records.push({ type: "A", name: "@", value });
    }
  } else {
    const cname = config.recommendedCNAME.find((entry) => entry.rank === 1);
    if (cname) records.push({ type: "CNAME", name: domain.split(".")[0] ?? domain, value: cname.value });
  }
  for (const challenge of verification ?? []) {
    records.push({ type: challenge.type, name: challenge.domain, value: challenge.value });
  }
  return records;
}

export async function checkDomain(domainId: string): Promise<string> {
  const db = requireDb();
  const [row] = await db.select().from(domains).where(eq(domains.id, domainId));
  if (!row) throw new Error("Domain not found.");
  const nextCount = row.checkCount + 1;
  let status = row.status;
  if (vercelClient()) {
    const config = await vercelClient()!.domains.getDomainConfig({
      domain: row.domain,
      teamId: env().VERCEL_TEAM_ID,
      projectIdOrName: env().VERCEL_PROJECT_ID,
    });
    status = config.misconfigured ? (nextCount > 1 ? "verifying" : "pending") : "live";
  } else {
    if (isProduction() || !allowLocalServices()) throw new Error("Custom domains are not configured.");
    status = nextCount === 1 ? "verifying" : "live";
  }
  await db
    .update(domains)
    .set({ status, checkCount: nextCount, lastCheckedAt: new Date() })
    .where(eq(domains.id, domainId));
  if (status === "live" && row.status !== "live") {
    const [page] = await db.select().from(pages).where(eq(pages.id, row.pageId));
    if (page?.ownerUserId) {
      await sendEmail("owner", `${row.domain} is live`, `${row.domain} now points at your DXICA page.`);
    }
  }
  return status;
}

export async function removeDomain(pageId: string): Promise<void> {
  const db = requireDb();
  const rows = await db.select().from(domains).where(eq(domains.pageId, pageId));
  for (const row of rows) {
    if (vercelClient()) {
      try {
        await vercelClient()!.projects.removeProjectDomain({
          idOrName: env().VERCEL_PROJECT_ID!,
          domain: row.domain,
          teamId: env().VERCEL_TEAM_ID,
        });
      } catch (error) {
        console.error("DXICA: failed to remove Vercel domain", error);
      }
    }
    await db.delete(domains).where(eq(domains.id, row.id));
  }
}
