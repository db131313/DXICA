import { and, eq } from "drizzle-orm";
import { LIMITS, refreshIntervalMs } from "@/config/limits";
import { canonicalizeUrl, connectorFor, placementForScore, rankKeywordItems, scoreIdentity } from "@/scraper";
import { fetchPublic } from "@/scraper/fetcher";
import { isSafeHttpUrl, safeImageSrc } from "@/lib/safe-url";
import type { FetchKeys, NormalizedItem, SourceType } from "@/scraper/types";
import { requireDb } from "./db/holder";
import { items, pages, scrapeRuns, searchCache, sources } from "./db/schema";
import { env, featureFlags, monthlyBudgetUsd } from "./env";
import { newId, sha256 } from "./ids";
import { storeBytes } from "./services/storage";
import { sendEmail } from "./services/email";

export function scraperKeys(): FetchKeys {
  const flags = featureFlags();
  return {
    firecrawl: env().FIRECRAWL_API_KEY,
    youtube: env().YOUTUBE_API_KEY,
    apify: env().APIFY_TOKEN,
    x: env().X_BEARER_TOKEN,
    github: env().GITHUB_TOKEN,
    allowFixtures: flags.sampleData || flags.local,
  };
}

async function monthSpend(): Promise<number> {
  const db = requireDb();
  const rows = await db.select().from(scrapeRuns);
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  return rows.filter((row) => row.startedAt >= start).reduce((sum, row) => sum + (row.costUsd ?? 0), 0);
}

async function copyImage(url: string): Promise<string> {
  if (url.startsWith("/") || url.startsWith("data:image/")) return url;
  if (!isSafeHttpUrl(url)) return "";
  try {
    const fetched = await fetchPublic(url, AbortSignal.timeout(8000));
    if (fetched.status < 200 || fetched.status >= 300) return url;
    const sharp = (await import("sharp")).default;
    const webp = await sharp(fetched.body).rotate().resize({ width: 1400, withoutEnlargement: true }).webp({ quality: 74 }).toBuffer();
    return storeBytes(webp, "image/webp", "webp");
  } catch {
    return url;
  }
}

function storedItemUrl(url: string): string | null {
  return isSafeHttpUrl(url) ? url : null;
}

export async function runSource(sourceId: string, opts?: { manual?: boolean }): Promise<{ changed: boolean; count: number }> {
  const db = requireDb();
  const [source] = await db.select().from(sources).where(eq(sources.id, sourceId));
  if (!source) return { changed: false, count: 0 };
  const [page] = await db.select().from(pages).where(eq(pages.id, source.pageId));
  if (!page) return { changed: false, count: 0 };

  const keys = scraperKeys();
  const connector = connectorFor(source.sourceType as SourceType, keys);
  const cost = connector.estimateCost(LIMITS.paidItemLimit);
  const spend = await monthSpend();
  if (cost > 0 && spend + cost >= monthlyBudgetUsd()) {
    if (env().ADMIN_EMAIL) {
      await sendEmail(env().ADMIN_EMAIL!, "DXICA scrape budget reached", "Paid sources are paused for the rest of the month.");
    }
    return { changed: false, count: 0 };
  }

  const runId = newId("run");
  const started = new Date();
  await db.insert(scrapeRuns).values({
    id: runId,
    sourceId,
    pageId: page.id,
    status: "running",
    costUsd: cost,
    startedAt: started,
    sampleData: Boolean(keys.allowFixtures && cost === 0 && !keys.firecrawl),
  });

  try {
    const cacheKey = sha256(`${source.sourceType}:${source.input}:${source.lastExternalId ?? ""}`);
    let fetched;
    if (source.sourceType === "keyword") {
      const [cached] = await db.select().from(searchCache).where(eq(searchCache.queryHash, cacheKey));
      if (cached && Date.now() - cached.createdAt.getTime() < LIMITS.searchCacheHours * 3600_000) {
        fetched = cached.results as { items: NormalizedItem[]; profile?: { name?: string; bio?: string; avatarUrl?: string }; cursor?: string };
      }
    }
    if (!fetched) {
      fetched = await connector.fetch(
        {
          id: source.id,
          sourceType: source.sourceType as SourceType,
          input: source.input,
          handle: source.handle,
          url: source.url,
          lastExternalId: source.lastExternalId,
        },
        {
          limit: source.sourceType === "instagram" || source.sourceType === "tiktok" ? LIMITS.paidItemLimit : 24,
          signal: AbortSignal.timeout(20000),
          cursor: source.cursor ?? undefined,
          sinceId: source.lastExternalId,
        },
      );
      if (source.sourceType === "keyword") {
        await db
          .insert(searchCache)
          .values({ id: newId("cache"), queryHash: cacheKey, results: fetched, createdAt: new Date() })
          .onConflictDoUpdate({ target: searchCache.queryHash, set: { results: fetched, createdAt: new Date() } });
      }
    }

    if (fetched.profile) {
      const profile = { ...(page.profile as Record<string, unknown>), ...fetched.profile };
      if (typeof profile.avatarUrl === "string") {
        profile.avatarUrl = safeImageSrc(profile.avatarUrl) ?? "";
      }
      await db.update(pages).set({ profile, updatedAt: new Date() }).where(eq(pages.id, page.id));
    }

    let incoming: NormalizedItem[] = fetched.items.map((item) => ({
      ...item,
      canonicalUrl: canonicalizeUrl(item.canonicalUrl || item.url),
    }));

    if (page.kind === "keyword") {
      incoming = rankKeywordItems(incoming, page.keywords, LIMITS.keywordPageSize);
    }

    if (!incoming.length) {
      await finishRun(runId, "empty", 0, null);
      await db
        .update(sources)
        .set({ consecutiveFailures: 0, lastError: null, nextRefreshAt: nextRefresh(page.plan, source.sourceType) })
        .where(eq(sources.id, source.id));
      return { changed: false, count: 0 };
    }

    const existing = await db.select().from(items).where(eq(items.pageId, page.id));
    const byExternal = new Map(existing.map((row) => [`${row.sourceType}:${row.externalId}`, row]));
    const byCanonical = new Map(existing.map((row) => [row.canonicalUrl, row]));
    let changed = false;
    let newest = source.lastExternalId;

    const profile = page.profile as { name?: string };
    const identityProfile = {
      name: profile.name || page.keywords,
      handles: (await db.select().from(sources).where(eq(sources.pageId, page.id))).map((row) => row.handle).filter(Boolean),
      sites: (await db.select().from(sources).where(eq(sources.pageId, page.id))).map((row) => row.url).filter(Boolean),
      whatYouDo: page.whatYouDo,
      keywords: page.keywords,
      feedback: page.identityFeedback as { domains?: Record<string, number>; keywords?: Record<string, number> },
    };

    for (const item of incoming) {
      const itemUrl = storedItemUrl(item.url);
      if (!itemUrl) continue;
      const media = [];
      for (const entry of item.media) {
        if (entry.type === "image" && (item.sourceType === "instagram" || item.sourceType === "tiktok" || entry.url.startsWith("http"))) {
          media.push({ ...entry, url: await copyImage(entry.url) });
        } else if (entry.url.startsWith("/") || isSafeHttpUrl(entry.url) || entry.url.startsWith("data:image/")) {
          media.push(entry);
        }
      }
      const owned = source.sourceType !== "keyword" && source.sourceType !== "mentions";
      let placement = "page";
      let score: number | null = null;
      if (page.kind === "personal" && !owned) {
        score = scoreIdentity(
          { title: item.title, text: item.text, url: item.url, author: item.author, fromOwnedHandle: false },
          identityProfile,
        );
        placement = placementForScore(score);
        if (placement === "discard") continue;
      } else if (owned) {
        score = 1;
      }

      const found = byExternal.get(`${item.sourceType}:${item.externalId}`) ?? byCanonical.get(item.canonicalUrl);
      const now = new Date();
      if (found) {
        await db
          .update(items)
          .set({
            title: item.title,
            text: item.text,
            author: item.author,
            media,
            metrics: item.metrics,
            raw: item.raw,
            url: itemUrl,
            canonicalUrl: item.canonicalUrl,
            identityScore: score,
            updatedAt: now,
          })
          .where(eq(items.id, found.id));
        changed = true;
      } else {
        const pending = page.approveNewItems && page.status === "published";
        await db.insert(items).values({
          id: newId("item"),
          pageId: page.id,
          sourceId: source.id,
          sourceType: item.sourceType,
          externalId: item.externalId,
          kind: item.kind,
          url: itemUrl,
          canonicalUrl: item.canonicalUrl,
          title: item.title,
          text: item.text,
          author: item.author,
          publishedAt: item.publishedAt ? new Date(item.publishedAt) : null,
          media,
          metrics: item.metrics,
          raw: item.raw,
          identityScore: score,
          placement,
          pendingApproval: pending,
          overrides: {},
          createdAt: now,
          updatedAt: now,
        });
        changed = true;
      }
      newest = item.externalId;
    }

    if (page.kind === "personal") {
      for (const row of existing) {
        const overrides = row.overrides as { pinned?: boolean; title?: string; text?: string; hidden?: boolean };
        if (overrides.pinned || overrides.title || overrides.text) continue;
        if (row.sourceType !== "keyword" && row.sourceType !== "mentions") continue;
        const score = scoreIdentity(
          { title: row.title, text: row.text, url: row.url, author: row.author, fromOwnedHandle: false },
          identityProfile,
        );
        const placement = placementForScore(score);
        if (placement !== row.placement) {
          await db.update(items).set({ identityScore: score, placement, updatedAt: new Date() }).where(eq(items.id, row.id));
          changed = true;
        }
      }
    }

    const sample = Boolean(keys.allowFixtures && !env().FIRECRAWL_API_KEY && source.sourceType === "keyword");
    await db
      .update(sources)
      .set({
        consecutiveFailures: 0,
        lastError: null,
        lastExternalId: newest,
        cursor: fetched.cursor ?? source.cursor,
        sampleData: sample,
        nextRefreshAt: nextRefresh(page.plan, source.sourceType),
      })
      .where(eq(sources.id, source.id));
    await db
      .update(pages)
      .set({
        searchStatus: "done",
        searchMessage: sample ? `Found ${incoming.length} results. Sample data.` : `Found ${incoming.length} results.`,
        updatedAt: new Date(),
      })
      .where(eq(pages.id, page.id));
    await finishRun(runId, "ok", incoming.length, null);
    if (changed && page.status === "published" && page.handle) {
      try {
        const { revalidatePath } = await import("next/cache");
        const pagesHost = (process.env.PAGES_DOMAIN ?? "localhost:3000").split(":")[0] ?? "localhost";
        revalidatePath(`/sites/${page.handle}.${pagesHost}`);
      } catch {
        // Tests run the pipeline outside the Next.js request cache.
      }
    }
    void opts;
    return { changed, count: incoming.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Fetch failed.";
    const failures = source.consecutiveFailures + 1;
    const paused = failures >= LIMITS.sourcePauseAfterFailures;
    await db
      .update(sources)
      .set({ consecutiveFailures: failures, lastError: message, paused })
      .where(eq(sources.id, source.id));
    await db
      .update(pages)
      .set({
        searchStatus: page.searchStatus === "running" ? "done" : page.searchStatus,
        searchMessage: paused ? `${source.sourceType} paused. Reconnect to try again.` : message,
        updatedAt: new Date(),
      })
      .where(eq(pages.id, page.id));
    await finishRun(runId, "error", 0, message);
    return { changed: false, count: 0 };
  }
}

function nextRefresh(plan: string, sourceType: string) {
  const ms = refreshIntervalMs(plan === "pro" ? "pro" : "free", sourceType);
  if (!ms) return null;
  const jitter = Math.floor(Math.random() * 10 * 60 * 1000);
  return new Date(Date.now() + ms + jitter);
}

async function finishRun(id: string, status: string, itemsFound: number, error: string | null) {
  const db = requireDb();
  await db.update(scrapeRuns).set({ status, itemsFound, error, finishedAt: new Date() }).where(eq(scrapeRuns.id, id));
}

export async function runPageSearch(pageId: string) {
  const db = requireDb();
  const pageSources = await db.select().from(sources).where(and(eq(sources.pageId, pageId), eq(sources.paused, false)));
  for (const source of pageSources) {
    if (source.pendingSignup) continue;
    await runSource(source.id);
  }
}
