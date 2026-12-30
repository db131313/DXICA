import { and, eq, lte } from "drizzle-orm";
import { boot } from "@/server/boot";
import { requireDb } from "@/server/db/holder";
import { domains, pages, sources, user } from "@/server/db/schema";
import { checkDomain } from "@/server/services/domains";
import { expireGracePeriods } from "@/server/services/billing";
import { runSource } from "@/server/pipeline";
import { LIMITS } from "@/config/limits";
import { inngest } from "./client";

export const refreshDueSources = inngest.createFunction(
  {
    id: "refresh-due-sources",
    triggers: [{ cron: `*/${LIMITS.cronEveryMinutes} * * * *` }],
    concurrency: 4,
  },
  async ({ step }) => {
    await boot();
    const db = requireDb();
    const due = await db
      .select()
      .from(sources)
      .where(and(eq(sources.paused, false), lte(sources.nextRefreshAt, new Date())));
    for (const source of due) {
      await step.run(`refresh-${source.id}`, async () => {
        const [page] = await db.select().from(pages).where(eq(pages.id, source.pageId));
        if (!page || page.refreshPaused) return;
        if (page.plan === "free" && page.ownerUserId) {
          const [owner] = await db.select().from(user).where(eq(user.id, page.ownerUserId));
          const last = owner?.lastSignInAt?.getTime() ?? owner?.updatedAt.getTime() ?? Date.now();
          if (Date.now() - last > LIMITS.freeIdlePauseDays * 86400000) {
            await db.update(pages).set({ refreshPaused: true }).where(eq(pages.id, page.id));
            return;
          }
        }
        await runSource(source.id);
      });
    }
    return { count: due.length };
  },
);

export const refreshOneSource = inngest.createFunction(
  { id: "refresh-one-source", triggers: [{ event: "dxica/source.refresh" }], concurrency: 4 },
  async ({ event, step }) => {
    await boot();
    const sourceId = String(event.data.sourceId ?? "");
    if (event.data.apify) {
      await step.sleep("wait-apify", "5s");
    }
    return runSource(sourceId);
  },
);

export const checkDomains = inngest.createFunction(
  { id: "check-domains", triggers: [{ cron: "*/20 * * * *" }] },
  async ({ step }) => {
    await boot();
    const db = requireDb();
    const rows = await db.select().from(domains);
    for (const row of rows) {
      if (row.status === "live") continue;
      const age = Date.now() - row.createdAt.getTime();
      if (age > LIMITS.domainCheckHours * 3600_000) continue;
      await step.run(`domain-${row.id}`, () => checkDomain(row.id));
    }
    await step.run("expire-grace", () => expireGracePeriods());
  },
);

export const cleanupDrafts = inngest.createFunction(
  { id: "cleanup-drafts", triggers: [{ cron: "0 4 * * *" }] },
  async () => {
    await boot();
    const db = requireDb();
    const rows = await db.select().from(pages);
    const cutoff = Date.now() - LIMITS.unclaimedDraftDays * 86400000;
    for (const page of rows) {
      if (!page.ownerUserId && page.createdAt.getTime() < cutoff) {
        await db.delete(pages).where(eq(pages.id, page.id));
      }
    }
  },
);

export const functions = [refreshDueSources, refreshOneSource, checkDomains, cleanupDrafts];
