import { LIMITS } from "@/config/limits";
import { env } from "@/server/env";
import { monthlyBudgetUsd } from "@/server/env";
import { requireDb } from "@/server/db/holder";
import { scrapeRuns, searchCache } from "@/server/db/schema";
import { newId, sha256 } from "@/server/ids";
import { storeBytes } from "@/server/services/storage";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { fetchPublic } from "@/scraper/fetcher";
import {
  fetchOgImage,
  searchBluesky,
  searchFeed,
  searchGdelt,
  searchGithub,
  searchGithubUser,
  searchMastodon,
  searchMastodonAccount,
  searchOpenverse,
  searchWebsite,
  searchWikimedia,
  searchWikipediaImages,
} from "./keyless";
import { apifyInstagram, apifyTiktok, apifyX } from "./apify";
import { mixCards } from "./dedupe";
import { parseQuery, type ParsedPart } from "./query";
import { SEARCH_LIMIT_MESSAGES } from "@/server/search-limit";
import { accountQuery, belongsToAccount, SERPER_CREDITS_ERROR, serperImages, serperNews, serperVideos, serperWeb } from "./serper";
import type { FoundCard, SearchKeys, SourceReport } from "./types";

export type SearchEvent =
  | { type: "status"; message: string }
  | { type: "cards"; cards: FoundCard[]; source: string }
  | { type: "done"; reports: SourceReport[]; note?: string };

function keys(): SearchKeys {
  return { serper: env().SERPER_API_KEY, apify: env().APIFY_TOKEN, github: env().GITHUB_TOKEN };
}

async function budgetAllowsPaid(): Promise<boolean> {
  const db = requireDb();
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  const rows = await db.select().from(scrapeRuns);
  const spent = rows.filter((row) => row.startedAt >= start).reduce((sum, row) => sum + (row.costUsd ?? 0), 0);
  return spent < monthlyBudgetUsd();
}

async function cached(query: string): Promise<FoundCard[] | null> {
  const db = requireDb();
  const hash = sha256(query.trim().toLowerCase());
  const [row] = await db.select().from(searchCache).where(eq(searchCache.queryHash, hash));
  if (!row) return null;
  if (Date.now() - row.createdAt.getTime() > LIMITS.searchCacheHours * 3600_000) return null;
  return Array.isArray(row.results) ? (row.results as FoundCard[]) : null;
}

async function writeCache(query: string, cards: FoundCard[]) {
  const db = requireDb();
  const hash = sha256(query.trim().toLowerCase());
  await db
    .insert(searchCache)
    .values({ id: newId("cache"), queryHash: hash, results: cards, createdAt: new Date() })
    .onConflictDoUpdate({ target: searchCache.queryHash, set: { results: cards, createdAt: new Date() } });
}

async function copySocial(card: FoundCard, signal: AbortSignal): Promise<FoundCard> {
  const social = /instagram|tiktok|x|serper|bluesky|mastodon/.test(card.sourceType);
  if (!social || !card.img) return card;
  try {
    const fetched = await fetchPublic(card.img, signal);
    if (!fetched.contentType.startsWith("image/") || fetched.contentType.includes("svg")) return card;
    const webp = await sharp(fetched.body).rotate().webp({ quality: 78 }).toBuffer();
    const url = await storeBytes(webp, "image/webp", "webp");
    return { ...card, img: url, thumb: url };
  } catch (error) {
    console.error("DXICA: could not copy thumbnail", card.sourceType, error);
    return card;
  }
}

async function withImage(card: FoundCard, signal: AbortSignal): Promise<FoundCard> {
  if (card.img) return card;
  if (!/^https?:/.test(card.url)) return card;
  const img = await fetchOgImage(card.url, signal);
  return img ? { ...card, img, thumb: img } : card;
}

type SourceJob = { name: string; run: () => Promise<FoundCard[]> };

function keywordJobs(query: string, signal: AbortSignal, k: SearchKeys, paid: boolean): SourceJob[] {
  const jobs: SourceJob[] = [
    { name: "Wikimedia Commons", run: () => searchWikimedia(query, signal) },
    { name: "Wikipedia", run: () => searchWikipediaImages(query, signal) },
    { name: "Openverse", run: () => searchOpenverse(query, signal) },
    { name: "GDELT", run: () => searchGdelt(query, signal) },
    { name: "Mastodon", run: () => searchMastodon(query, signal) },
    { name: "GitHub", run: () => searchGithub(query, signal, k.github) },
  ];
  if (k.serper && paid) {
    jobs.unshift(
      { name: "Serper images", run: () => serperImages(query, k.serper!, signal) },
      { name: "Serper news", run: () => serperNews(query, k.serper!, signal) },
      { name: "Serper videos", run: () => serperVideos(query, k.serper!, signal) },
      { name: "Serper web", run: () => serperWeb(query, k.serper!, signal) },
    );
  }
  return jobs;
}

async function jobsForPart(part: ParsedPart, platform: string | undefined, signal: AbortSignal, k: SearchKeys, paid: boolean): Promise<{ jobs: SourceJob[]; note?: string; background?: SourceJob[] }> {
  if (part.type === "keyword") return { jobs: keywordJobs(part.value, signal, k, paid) };
  if (part.type === "url") {
    if (/\.(rss|xml|atom)(\?|$)/i.test(part.value) || /\/feed\/?$/i.test(part.value)) {
      return { jobs: [{ name: "RSS", run: () => searchFeed(part.value, signal) }] };
    }
    return { jobs: [{ name: "Website", run: () => searchWebsite(part.value, signal) }] };
  }
  const handle = part.value.replace(/^@/, "");
  const chosen = part.type === "profile" ? part.platform : platform;
  const jobs: SourceJob[] = [];
  const background: SourceJob[] = [];
  let note: string | undefined;
  if (!chosen || chosen === "bluesky") jobs.push({ name: "Bluesky", run: () => searchBluesky(handle, signal) });
  if (!chosen || chosen === "github") jobs.push({ name: "GitHub", run: () => searchGithubUser(handle, signal, k.github) });
  if (!chosen || chosen === "mastodon") jobs.push({ name: "Mastodon", run: () => searchMastodonAccount(handle, signal) });
  if (chosen && ["instagram", "tiktok", "x", "youtube", "pinterest", "reddit"].includes(chosen)) {
    if (k.apify && paid && (chosen === "instagram" || chosen === "tiktok" || chosen === "x")) {
      background.push({
        name: "Apify",
        run: () => (chosen === "instagram" ? apifyInstagram(handle, k.apify!, signal) : chosen === "tiktok" ? apifyTiktok(handle, k.apify!, signal) : apifyX(handle, k.apify!, signal)),
      });
    } else if (k.serper && paid) {
      jobs.push({
        name: "Serper account",
        run: async () => (await serperImages(accountQuery(chosen, handle), k.serper!, signal)).filter((card) => belongsToAccount(card, chosen, handle)),
      });
      if (!k.apify) note = "Showing posts Google has found. The newest may be missing.";
    } else if (!k.serper) {
      note = "Add SERPER_API_KEY to find Instagram, TikTok, X, YouTube, Pinterest and Reddit posts.";
    }
  }
  return { jobs, note, background };
}

export async function* runSearch(query: string, options: { platform?: string; skipCache?: boolean } = {}): AsyncGenerator<SearchEvent> {
  const parsed = parseQuery(query);
  const signal = AbortSignal.timeout(45_000);
  const k = keys();
  const paid = await budgetAllowsPaid();
  const notes: string[] = [];
  if (!paid && (k.serper || k.apify)) notes.push(SEARCH_LIMIT_MESSAGES.monthly);
  if (!options.skipCache) {
    const hit = await cached(`${query}|${options.platform ?? ""}`);
    if (hit?.length) {
      yield { type: "cards", cards: hit, source: "cache" };
      yield { type: "done", reports: [{ name: "cache", ok: true, count: hit.length }] };
      return;
    }
  }
  yield { type: "status", message: "Searching" };
  const reports: SourceReport[] = [];
  const collected: FoundCard[][] = [];
  const background: SourceJob[] = [];

  if (!k.serper) reports.push({ name: "Serper", ok: false, count: 0, missingKey: "SERPER_API_KEY" });
  if (!k.apify) reports.push({ name: "Apify", ok: false, count: 0, missingKey: "APIFY_TOKEN" });

  const planned: SourceJob[] = [];
  for (const part of parsed.parts) {
    const plan = await jobsForPart(part, options.platform, signal, k, paid);
    planned.push(...plan.jobs);
    if (plan.background) background.push(...plan.background);
    if (plan.note) notes.push(plan.note);
  }

  type Settled = { name: string; cards: FoundCard[]; error: string };
  const remaining = new Map(
    planned.map((job, index) => [
      index,
      job
        .run()
        .then(async (cards) => {
          const ready: FoundCard[] = [];
          for (const card of cards) {
            const filled = card.img ? card : await withImage(card, AbortSignal.timeout(4000)).catch(() => card);
            ready.push(await copySocial(filled, AbortSignal.timeout(4000)).catch(() => filled));
          }
          return { name: job.name, cards: ready, error: "" } satisfies Settled;
        })
        .catch((error: unknown) => ({
          name: job.name,
          cards: [] as FoundCard[],
          error: error instanceof Error ? error.message : "failed",
        })),
    ]),
  );
  while (remaining.size) {
    const finished = await Promise.race([...remaining.entries()].map(async ([index, pending]) => ({ index, result: await pending })));
    remaining.delete(finished.index);
    if (finished.result.error) {
      console.error(`DXICA: ${finished.result.name} skipped: ${finished.result.error}`);
      reports.push({ name: finished.result.name, ok: false, count: 0, error: finished.result.error });
      if (finished.result.error === SERPER_CREDITS_ERROR && !notes.includes(SEARCH_LIMIT_MESSAGES["serper-credits"])) {
        notes.push(SEARCH_LIMIT_MESSAGES["serper-credits"]);
      }
    } else {
      collected.push(finished.result.cards);
      reports.push({ name: finished.result.name, ok: true, count: finished.result.cards.length });
      const mixed = mixCards(collected);
      if (mixed.length) yield { type: "cards", cards: mixed, source: finished.result.name };
    }
  }

  if (background.length) {
    yield { type: "status", message: "Looking up the newest posts" };
    for (const job of background) {
      try {
        const cards = await job.run();
        const ready = [];
        for (const card of cards) ready.push(await copySocial(card, AbortSignal.timeout(10_000)).catch(() => card));
        collected.push(ready);
        reports.push({ name: job.name, ok: true, count: ready.length });
        yield { type: "cards", cards: mixCards([ready]), source: job.name };
      } catch (error) {
        const message = error instanceof Error ? error.message : "failed";
        console.error(`DXICA: ${job.name} skipped: ${message}`);
        reports.push({ name: job.name, ok: false, count: 0, error: message });
        if (message === SERPER_CREDITS_ERROR && !notes.includes(SEARCH_LIMIT_MESSAGES["serper-credits"])) {
          notes.push(SEARCH_LIMIT_MESSAGES["serper-credits"]);
        }
      }
    }
  }

  const finalCards = mixCards(collected);
  if (finalCards.length) await writeCache(`${query}|${options.platform ?? ""}`, finalCards);
  if (k.serper && paid) {
    await requireDb().insert(scrapeRuns).values({
      id: newId("run"),
      status: "ok",
      costUsd: LIMITS.serperCallUsd,
      itemsFound: finalCards.length,
      startedAt: new Date(),
      finishedAt: new Date(),
    });
  }
  yield { type: "done", reports, note: notes.join(" ") || undefined };
}

export async function probeSources(): Promise<SourceReport[]> {
  const signal = AbortSignal.timeout(20_000);
  const k = keys();
  const checks: { name: string; missing?: string; run: () => Promise<FoundCard[]> }[] = [
    { name: "Wikimedia Commons", run: () => searchWikimedia("ocean", signal) },
    { name: "Wikipedia", run: () => searchWikipediaImages("ocean", signal) },
    { name: "Openverse", run: () => searchOpenverse("ocean", signal) },
    { name: "GDELT", run: () => searchGdelt("ocean", signal) },
    { name: "Bluesky", run: () => searchBluesky("bsky.app", signal) },
    { name: "Mastodon", run: () => searchMastodon("ocean", signal) },
    { name: "GitHub", run: () => searchGithub("ocean", signal, k.github) },
  ];
  if (k.serper) checks.push({ name: "Serper", run: () => serperImages("ocean", k.serper!, signal) });
  else checks.push({ name: "Serper", missing: "SERPER_API_KEY", run: async () => [] });
  if (k.apify) checks.push({ name: "Apify", run: () => apifyInstagram("instagram", k.apify!, signal) });
  else checks.push({ name: "Apify", missing: "APIFY_TOKEN", run: async () => [] });

  const reports: SourceReport[] = [];
  for (const check of checks) {
    if (check.missing) {
      reports.push({ name: check.name, ok: false, count: 0, missingKey: check.missing });
      continue;
    }
    try {
      const cards = await check.run();
      reports.push({ name: check.name, ok: cards.length > 0, count: cards.length });
    } catch (error) {
      reports.push({ name: check.name, ok: false, count: 0, error: error instanceof Error ? error.message : "failed" });
    }
  }
  return reports;
}
