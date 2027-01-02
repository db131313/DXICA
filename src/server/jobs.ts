import { and, eq, isNull, lte } from "drizzle-orm";
import { LIMITS } from "@/config/limits";
import { googleSince, nextUpdateAt } from "@/config/schedule";
import { accountsOf, pagesWithAccounts } from "./dal/accounts";
import { requireDb } from "./db/holder";
import { domains, pages } from "./db/schema";
import { allowLocalServices, jobSecret } from "./env";
import { onNetlify } from "./platform";
import { refreshPage } from "./run-search";
import { renewYoutubeCards } from "./youtube-cards";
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
  await renewYoutubeCards().catch((error) => console.error("DXICA: could not renew YouTube cards", error));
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

export async function listDuePages(now = Date.now()) {
  const rows = await requireDb().select().from(pages).where(and(eq(pages.status, "published"), eq(pages.plan, "pro")));
  const withAccounts = await pagesWithAccounts();
  return rows.filter((page) => {
    const next = nextUpdateAt(page);
    return Boolean(next && next.getTime() <= now && (page.query || page.keywords || withAccounts.has(page.id)));
  });
}

/**
 * Updates one page if it is due, or right away when its owner asks. The page is claimed first by moving its next date,
 * so two workers cannot update it together and a failing search is not repeated every few minutes.
 */
export async function refreshPublishedPage(pageId: string, options: { now?: boolean; runId?: string } = {}) {
  const db = requireDb();
  const [page] = await db.select().from(pages).where(eq(pages.id, pageId));
  if (!page || page.plan !== "pro" || page.status !== "published") return { skipped: true };
  const query = page.query || page.keywords;
  if (!query && !(await accountsOf(pageId)).length) return { skipped: true };
  const next = nextUpdateAt(page);
  if (!options.now && (!next || next.getTime() > Date.now())) return { skipped: true };
  const claimed = await db
    .update(pages)
    .set({ nextRefreshAt: new Date(Date.now() + LIMITS.refreshRetryHours * 3600_000) })
    .where(and(eq(pages.id, pageId), page.nextRefreshAt ? eq(pages.nextRefreshAt, page.nextRefreshAt) : isNull(pages.nextRefreshAt)))
    .returning({ id: pages.id });
  if (!claimed.length) return { skipped: true };
  const last = Math.max(page.lastRefreshAt?.getTime() ?? 0, page.lastManualSearchAt?.getTime() ?? 0, page.createdAt.getTime());
  const ok = await refreshPage(pageId, query, { platform: String(page.profile.platform ?? "") || undefined, since: googleSince(new Date(last)), ask: page.approveNewItems, runId: options.runId });
  return ok ? { skipped: false } : { skipped: false, kept: true };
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

