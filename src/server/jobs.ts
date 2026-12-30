import { and, eq, lte } from "drizzle-orm";
import { LIMITS, refreshIntervalMs, type PlanId } from "@/config/limits";
import { requireDb } from "./db/holder";
import { domains, pages, sources } from "./db/schema";
import { allowLocalServices, jobSecret } from "./env";
import { onNetlify } from "./platform";
import { searchPage } from "./run-search";
import { expireGracePeriods } from "./services/billing";
import { checkDomain } from "./services/domains";

const globalJobs = globalThis as unknown as { dxicaScheduler?: boolean };

export function startLocalScheduler() {
  if (!allowLocalServices() || globalJobs.dxicaScheduler || process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.NODE_ENV === "test") return;
  globalJobs.dxicaScheduler = true;
  setInterval(() => {
    void runDueJobs().catch((error) => console.error("DXICA: local jobs failed", error));
  }, 60_000).unref?.();
}

export async function runHousekeeping() {
  await deleteOldDrafts();
  await expireGracePeriods();
  const pending = await requireDb().select().from(domains);
  for (const row of pending) {
    if (row.status !== "live") await checkDomain(row.id).catch((error) => console.error("DXICA: domain check failed", error));
  }
}

export async function runDueJobs() {
  await runHousekeeping();
  const due = await listDuePages();
  for (const page of due) {
    await refreshPublishedPage(page.id);
  }
}

export async function listDuePages() {
  const db = requireDb();
  const rows = await db.select().from(pages).where(and(eq(pages.status, "published"), eq(pages.plan, "pro")));
  const now = Date.now();
  const due = [];
  for (const page of rows) {
    const [source] = await db.select().from(sources).where(eq(sources.pageId, page.id));
    const interval = refreshIntervalMs(page.plan as PlanId, source?.sourceType ?? "search");
    if (!interval) continue;
    const last = page.lastRefreshAt?.getTime() ?? 0;
    if (now - last >= interval) due.push(page);
  }
  return due;
}

export async function refreshPublishedPage(pageId: string) {
  const db = requireDb();
  const [page] = await db.select().from(pages).where(eq(pages.id, pageId));
  if (!page || page.plan !== "pro" || page.status !== "published") return { skipped: true };
  const query = page.query || page.keywords;
  if (!query) return { skipped: true };
  const before = await db.select().from(pages).where(eq(pages.id, pageId));
  await searchPage(pageId, query, undefined, "refresh");
  const [after] = await db.select().from(pages).where(eq(pages.id, pageId));
  if (before[0] && after && after.searchStatus === "error") return { skipped: false, kept: true };
  return { skipped: false };
}

export async function deleteOldDrafts() {
  const db = requireDb();
  const cutoff = new Date(Date.now() - LIMITS.unclaimedDraftDays * 86400_000);
  const rows = await db.select().from(pages).where(and(eq(pages.status, "draft"), lte(pages.updatedAt, cutoff)));
  for (const page of rows) {
    if (!page.ownerUserId) await db.delete(pages).where(eq(pages.id, page.id));
  }
}

export function assertJobSecret(header: string | null) {
  return Boolean(header && header === jobSecret());
}

export async function invokeBackgroundRefresh(pageId: string, origin: string) {
  if (onNetlify()) {
    await fetch(`${origin}/.netlify/functions/refresh-background`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-dxica-job": jobSecret() },
      body: JSON.stringify({ pageId }),
    }).catch((error) => console.error("DXICA: could not start background refresh", error));
    return;
  }
  await refreshPublishedPage(pageId);
}

