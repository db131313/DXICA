import { LIMITS } from "@/config/limits";
import { env } from "@/server/env";
import { onNetlify } from "@/server/platform";
import { monthlyBudgetUsd } from "@/server/env";
import { requireDb } from "@/server/db/holder";
import { scrapeRuns, searchCache } from "@/server/db/schema";
import { newId, sha256 } from "@/server/ids";
import { eq } from "drizzle-orm";
import {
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
import { mixCards, rankGoogleCards } from "./dedupe";
import { enrichCardImage, prepareCardImage } from "./images";
import { GOOD_IMAGE_TARGET, MIN_IMAGE_LONG, largeFilterLooksReal, rankImageCards, reportedLong, splitSoftPreviews } from "./image-rank";
import { mapPool } from "./pool";
import { parseQuery, type ParsedPart } from "./query";
import { keepRelevantCards } from "./relevance";
import { SEARCH_LIMIT_MESSAGES } from "@/server/search-limit";
import { accountQuery, belongsToAccount, SERPER_CREDITS_ERROR, serperImages, serperNews, serperVideos, serperWeb } from "./serper";
import type { FoundCard, SearchKeys, SourceReport } from "./types";

export type SearchEvent =
  | { type: "status"; message: string }
  | { type: "cards"; cards: FoundCard[]; source: string }
  | { type: "done"; reports: SourceReport[]; note?: string };

export const SEARCH_CACHE_VERSION = "hires-webp-v7";

export const GOOGLE_OFF = {
  missing: "Google search is off: Serper key missing",
  credits: "Google search is off: Serper is out of credits",
  budget: "Google search is off: Monthly search budget reached",
  failed: "Google search is off: Serper did not answer",
} as const;

export function searchCacheKey(query: string, platform?: string): string {
  return sha256(`${SEARCH_CACHE_VERSION}|${query.trim().toLowerCase()}|${platform ?? ""}`);
}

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

async function cached(query: string, platform?: string): Promise<FoundCard[] | null> {
  const db = requireDb();
  const hash = searchCacheKey(query, platform);
  const [row] = await db.select().from(searchCache).where(eq(searchCache.queryHash, hash));
  if (!row) return null;
  if (Date.now() - row.createdAt.getTime() > LIMITS.searchCacheHours * 3600_000) return null;
  return Array.isArray(row.results) ? (row.results as FoundCard[]) : null;
}

async function writeCache(query: string, cards: FoundCard[], platform?: string) {
  const db = requireDb();
  const hash = searchCacheKey(query, platform);
  await db
    .insert(searchCache)
    .values({ id: newId("cache"), queryHash: hash, results: cards, createdAt: new Date() })
    .onConflictDoUpdate({ target: searchCache.queryHash, set: { results: cards, createdAt: new Date() } });
}

/** Large enough to show before we have made our own copies. Google's small previews never are. */
export function showsWell(card: FoundCard): boolean {
  return card.img.startsWith("https:") && reportedLong(card) >= MIN_IMAGE_LONG;
}

function firstLook(cards: FoundCard[]): FoundCard[] {
  return rankImageCards(cards.filter((card) => card.kind === "image" && showsWell(card))).slice(0, LIMITS.keywordImageLimit);
}

const FEW_IMAGES = 20;

async function prepareCards(cards: FoundCard[], signal: AbortSignal): Promise<FoundCard[]> {
  const images = cards.filter((card) => card.kind === "image" || card.sourceType === "serper-images" || card.sourceType === "wikimedia" || card.sourceType === "openverse");
  const rest = cards.filter((card) => !images.includes(card));
  const queue = rankImageCards(images);
  const kept: { card: FoundCard; at: number }[] = [];
  const missed: { card: FoundCard; at: number }[] = [];
  // Every slot takes the next picture in rank order until there are enough, so one slow site never holds up the rest.
  await mapPool(queue, LIMITS.imageFetchConcurrency, async (card, at) => {
    if (kept.length >= LIMITS.keywordImageLimit || signal.aborted) {
      if (signal.aborted && showsWell(card)) missed.push({ card, at });
      return;
    }
    const row = await prepareCardImage(card, signal).catch(() => ({ card, replace: true }));
    if (!row.replace) kept.push({ card: row.card, at });
    else if (showsWell(card)) missed.push({ card, at });
  });
  // Some sites answer browsers but not servers. When too few copies worked, use those originals directly.
  if (kept.length < FEW_IMAGES) kept.push(...missed.sort((a, b) => a.at - b.at).slice(0, FEW_IMAGES - kept.length));
  const sharp = kept.sort((a, b) => a.at - b.at).slice(0, Math.max(LIMITS.keywordImageLimit, FEW_IMAGES)).map((row) => row.card);
  const others = await mapPool(rest, LIMITS.imageFetchConcurrency, (card) => enrichCardImage(card, signal).catch(() => card));
  return splitSoftPreviews(dropMeasuredSmall([...sharp, ...others]));
}

/** Trust measured pixels. Drop images under 800px when 20 sharper cards remain. */
function dropMeasuredSmall(cards: FoundCard[]): FoundCard[] {
  const kept = cards.filter((card) => {
    if (card.kind !== "image" && card.sourceType !== "serper-images" && card.sourceType !== "wikimedia" && card.sourceType !== "openverse") return true;
    const long = card.width && card.height ? Math.max(card.width, card.height) : 0;
    return !long || long >= 800;
  });
  return kept.length >= 20 ? kept : cards;
}

async function keywordImages(query: string, key: string, signal: AbortSignal, since = ""): Promise<FoundCard[]> {
  const large = await serperImages(query, key, signal, true, since);
  let pool = large;
  if (!largeFilterLooksReal(large)) {
    pool = await serperImages(query, key, signal, false, since);
  }
  let ranked = rankImageCards(pool);
  if (ranked.length < GOOD_IMAGE_TARGET) {
    const extra = largeFilterLooksReal(large) ? await serperImages(query, key, signal, false, since) : [];
    ranked = rankImageCards([...ranked, ...extra]);
  }
  return ranked;
}

type SourceJob = { name: string; run: () => Promise<FoundCard[]> };

const SERPER_JOBS = new Set(["Serper images", "Serper news", "Serper videos", "Serper web"]);

function serperKeywordJobs(query: string, signal: AbortSignal, key: string, since?: string): SourceJob[] {
  return [
    { name: "Serper images", run: () => keywordImages(query, key, signal, since) },
    { name: "Serper news", run: () => serperNews(query, key, signal, since) },
    { name: "Serper videos", run: () => serperVideos(query, key, signal, since) },
    { name: "Serper web", run: () => serperWeb(query, key, signal, since) },
  ];
}

function freeKeywordJobs(query: string, signal: AbortSignal): SourceJob[] {
  return [
    { name: "Wikimedia Commons", run: () => searchWikimedia(query, signal) },
    { name: "Wikipedia", run: () => searchWikipediaImages(query, signal) },
    { name: "Openverse", run: () => searchOpenverse(query, signal) },
    { name: "GDELT", run: () => searchGdelt(query, signal) },
    { name: "Mastodon", run: () => searchMastodon(query, signal) },
  ];
}

async function jobsForPart(part: ParsedPart, platform: string | undefined, signal: AbortSignal, k: SearchKeys, paid: boolean, since?: string): Promise<{ jobs: SourceJob[]; note?: string; background?: SourceJob[] }> {
  if (part.type === "keyword") return { jobs: [] };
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
        run: async () => (await serperImages(accountQuery(chosen, handle), k.serper!, signal, false, since)).filter((card) => belongsToAccount(card, chosen, handle)),
      });
      if (!k.apify) note = "Showing posts Google has found. The newest may be missing.";
    } else if (!k.serper) {
      note = GOOGLE_OFF.missing;
    }
  }
  return { jobs, note, background };
}

function combineSignal(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(onNetlify() ? LIMITS.searchTimeoutNetlifyMs : LIMITS.searchTimeoutMs);
  if (!signal) return timeout;
  return AbortSignal.any([timeout, signal]);
}

function googleOffReason(k: SearchKeys, paid: boolean): string | undefined {
  if (!k.serper) return GOOGLE_OFF.missing;
  if (!paid) return GOOGLE_OFF.budget;
  return undefined;
}

async function runJobs(
  planned: SourceJob[],
  signal: AbortSignal,
  collected: FoundCard[][],
  reports: SourceReport[],
  notes: string[],
  onCards: (cards: FoundCard[], source: string) => SearchEvent,
  rank: () => FoundCard[],
  stopped: () => boolean,
  filter?: (cards: FoundCard[]) => FoundCard[],
): Promise<AsyncGenerator<SearchEvent>> {
  async function* generate() {
    type Settled = { name: string; cards: FoundCard[]; error: string };
    const fetching = new Map(
      planned.map((job, index) => [
        index,
        job
          .run()
          .then((cards) => ({ name: job.name, cards: filter ? filter(cards) : cards, error: "" }) satisfies Settled)
          .catch((error: unknown) => ({
            name: job.name,
            cards: [] as FoundCard[],
            error: error instanceof Error ? error.message : "failed",
          })),
      ]),
    );
    const preparing = new Map<number, Promise<Settled>>();
    const batchAt = new Map<number, number>();
    while (fetching.size || preparing.size) {
      if (stopped()) return;
      const finished = await Promise.race([
        ...[...fetching.entries()].map(async ([index, pending]) => ({ kind: "fetch" as const, index, result: await pending })),
        ...[...preparing.entries()].map(async ([index, pending]) => ({ kind: "prepare" as const, index, result: await pending })),
      ]);
      if (finished.kind === "fetch") {
        fetching.delete(finished.index);
        if (finished.result.error) {
          console.error(`DXICA: ${finished.result.name} skipped: ${finished.result.error}`);
          reports.push({ name: finished.result.name, ok: false, count: 0, error: finished.result.error });
          if (finished.result.error === SERPER_CREDITS_ERROR && !notes.includes(GOOGLE_OFF.credits)) {
            notes.push(GOOGLE_OFF.credits);
          }
          continue;
        }
        batchAt.set(finished.index, collected.length);
        // Until pictures are checked, show only the ones that are already large.
        const first = firstLook(finished.result.cards);
        collected.push(first);
        const mixed = rank();
        if (first.length && mixed.length) yield onCards(mixed, finished.result.name);
        preparing.set(
          finished.index,
          prepareCards(finished.result.cards, signal)
            .then((cards) => ({ name: finished.result.name, cards, error: "" }) satisfies Settled)
            .catch(() => ({ name: finished.result.name, cards: finished.result.cards, error: "" }) satisfies Settled),
        );
        continue;
      }
      preparing.delete(finished.index);
      const slot = batchAt.get(finished.index);
      if (slot !== undefined) collected[slot] = finished.result.cards;
      reports.push({ name: finished.result.name, ok: true, count: finished.result.cards.length });
      const mixed = rank();
      if (mixed.length) yield onCards(mixed, finished.result.name);
    }
  }
  return generate();
}

export async function* runSearch(query: string, options: { platform?: string; skipCache?: boolean; signal?: AbortSignal; /** Google date filter, such as "qdr:w". Only newer results come back. */ since?: string } = {}): AsyncGenerator<SearchEvent> {
  const parsed = parseQuery(query);
  const signal = combineSignal(options.signal);
  const k = keys();
  const paid = await budgetAllowsPaid();
  const notes: string[] = [];
  const keywordPart = parsed.parts.find((part) => part.type === "keyword");
  const keywordQuery = keywordPart?.value ?? "";
  const serperUsable = Boolean(k.serper && paid);
  let googleOff = googleOffReason(k, paid);
  if (googleOff) notes.push(googleOff);
  if (!paid && k.apify && !notes.includes(SEARCH_LIMIT_MESSAGES.monthly)) notes.push(SEARCH_LIMIT_MESSAGES.monthly);

  if (!options.skipCache) {
    const hit = await cached(query, options.platform);
    if (hit?.length) {
      yield { type: "cards", cards: hit, source: "cache" };
      yield { type: "done", reports: [{ name: "cache", ok: true, count: hit.length }] };
      return;
    }
  }

  yield { type: "status", message: googleOff ? `Searching. ${googleOff}` : "Searching" };
  const reports: SourceReport[] = [];
  const collected: FoundCard[][] = [];
  // A newer search stops this one. Running out of time does not: whatever is ready stays and gets saved.
  const stopped = () => Boolean(options.signal?.aborted);
  const background: SourceJob[] = [];
  let usedGoogle = Boolean(serperUsable && keywordQuery);
  let serperAttempted = false;
  let serperSucceeded = false;
  let serperCredits = false;

  if (!k.serper) reports.push({ name: "Serper", ok: false, count: 0, missingKey: "SERPER_API_KEY" });
  if (!k.apify) reports.push({ name: "Apify", ok: false, count: 0, missingKey: "APIFY_TOKEN" });

  const rank = () => (usedGoogle ? rankGoogleCards(collected.flat()) : mixCards(collected));

  const planned: SourceJob[] = [];
  if (keywordQuery) {
    if (serperUsable) {
      planned.push(...serperKeywordJobs(keywordQuery, signal, k.serper!, options.since));
      serperAttempted = true;
    } else {
      planned.push(...freeKeywordJobs(keywordQuery, signal));
    }
  }
  for (const part of parsed.parts) {
    if (part.type === "keyword") continue;
    const plan = await jobsForPart(part, options.platform, signal, k, paid, options.since);
    planned.push(...plan.jobs);
    if (plan.background) background.push(...plan.background);
    if (plan.note && !notes.includes(plan.note)) notes.push(plan.note);
  }

  const keywordJobs = planned.filter((job) => SERPER_JOBS.has(job.name) || ["Wikimedia Commons", "Wikipedia", "Openverse", "GDELT", "Mastodon"].includes(job.name));
  const otherJobs = planned.filter((job) => !keywordJobs.includes(job));
  const keywordFallbackFilter = keywordQuery && !serperUsable ? (cards: FoundCard[]) => keepRelevantCards(cards, keywordQuery) : undefined;

  const firstPass = await runJobs(keywordJobs, signal, collected, reports, notes, (cards, source) => ({ type: "cards", cards, source }), rank, stopped, keywordFallbackFilter);
  for await (const event of firstPass) {
    if (stopped()) return;
    yield event;
  }
  const otherPass = await runJobs(otherJobs, signal, collected, reports, notes, (cards, source) => ({ type: "cards", cards, source }), rank, stopped);
  for await (const event of otherPass) {
    if (stopped()) return;
    yield event;
  }

  if (serperAttempted) {
    const serperReports = reports.filter((report) => SERPER_JOBS.has(report.name));
    serperSucceeded = serperReports.some((report) => report.ok);
    serperCredits = serperReports.some((report) => report.error === SERPER_CREDITS_ERROR);
    if (serperSucceeded) {
      usedGoogle = true;
    } else {
      usedGoogle = false;
      googleOff = serperCredits ? GOOGLE_OFF.credits : GOOGLE_OFF.failed;
      if (!notes.includes(googleOff)) notes.push(googleOff);
      yield { type: "status", message: `Searching. ${googleOff}` };
      const fallback = freeKeywordJobs(keywordQuery, signal);
      const fallbackPass = await runJobs(
        fallback,
        signal,
        collected,
        reports,
        notes,
        (cards, source) => ({ type: "cards", cards, source }),
        () => mixCards(collected),
        stopped,
        (cards) => keepRelevantCards(cards, keywordQuery),
      );
      for await (const event of fallbackPass) {
        if (stopped()) return;
        yield event;
      }
    }
  }

  if (background.length) {
    yield { type: "status", message: "Looking up the newest posts" };
    for (const job of background) {
      try {
        const cards = await job.run();
        const ready = await prepareCards(cards, signal);
        collected.push(ready);
        reports.push({ name: job.name, ok: true, count: ready.length });
        yield { type: "cards", cards: usedGoogle ? rankGoogleCards(collected.flat()) : mixCards(collected), source: job.name };
      } catch (error) {
        const message = error instanceof Error ? error.message : "failed";
        console.error(`DXICA: ${job.name} skipped: ${message}`);
        reports.push({ name: job.name, ok: false, count: 0, error: message });
        if (message === SERPER_CREDITS_ERROR && !notes.includes(GOOGLE_OFF.credits)) {
          notes.push(GOOGLE_OFF.credits);
        }
      }
    }
  }

  if (stopped()) return;
  const finalCards = usedGoogle ? rankGoogleCards(collected.flat()) : mixCards(collected);
  if (usedGoogle && finalCards.length && !options.since) await writeCache(query, finalCards, options.platform);
  if (k.serper && paid && serperAttempted) {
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
