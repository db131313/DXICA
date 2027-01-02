import { LIMITS } from "@/config/limits";
import { offLimits } from "@/config/networks";
import { env } from "@/server/env";
import { onNetlify } from "@/server/platform";
import { BUDGET_ERROR, budgetLeft } from "@/server/spend";
import { requireDb } from "@/server/db/holder";
import { searchCache } from "@/server/db/schema";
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
import { AccountError, copyPictures, linkCard, lookAtAccount } from "./accounts";
import { accountKey, accountLabel, platformOf, readAccount, type Account } from "@/config/accounts";
import { mixCards, rankGoogleCards } from "./dedupe";
import { enrichCardImage, prepareCardImage } from "./images";
import { GOOD_IMAGE_TARGET, MIN_IMAGE_LONG, largeFilterLooksReal, rankImageCards, reportedLong, splitSoftPreviews } from "./image-rank";
import { mapPool } from "./pool";
import { parseQuery, type ParsedPart } from "./query";
import { keepRelevantCards } from "./relevance";
import { SERPER_CREDITS_ERROR, serperImages, serperNews, serperVideos, serperWeb } from "./serper";
import type { FoundCard, SearchKeys, SourceReport } from "./types";
import { youtubeChannelVideos } from "./youtube";

export type SearchEvent =
  | { type: "status"; message: string }
  | { type: "cards"; cards: FoundCard[]; source: string }
  | { type: "done"; reports: SourceReport[]; note?: string };

export const SEARCH_CACHE_VERSION = "hires-webp-v8";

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
  return { serper: env().SERPER_API_KEY, github: env().GITHUB_TOKEN, youtube: env().YOUTUBE_API_KEY };
}

/** Saved results. Once the budget is used up, old ones are better than none. */
async function cached(query: string, platform?: string, anyAge = false): Promise<FoundCard[] | null> {
  const db = requireDb();
  const hash = searchCacheKey(query, platform);
  const [row] = await db.select().from(searchCache).where(eq(searchCache.queryHash, hash));
  if (!row) return null;
  if (!anyAge && Date.now() - row.createdAt.getTime() > LIMITS.searchCacheHours * 3600_000) return null;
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

/**
 * One account's cards with their pictures copied, ready to save. Never throws: a network that fails must not stop the others.
 * A first look is kept for a few hours. YouTube's rules limit how long its data may be kept, so that is not saved here.
 */
export async function accountLook(account: Account, options: { signal: AbortSignal; since?: Date; /** Skips the saved copy. */ fresh?: boolean }): Promise<{ cards: FoundCard[]; error: string }> {
  const cacheKey = `account ${accountKey(account)}`;
  const label = platformOf(account.platform)?.label ?? account.platform;
  const keep = Boolean(platformOf(account.platform)?.posts) && account.platform !== "youtube";
  try {
    const hit = !keep || options.since || options.fresh ? null : await cached(cacheKey);
    if (hit?.length) return { cards: hit, error: "" };
    const look = await lookAtAccount(account, { keys: keys(), signal: options.signal, since: options.since });
    const cards = await copyPictures(look.cards, options.signal);
    if (keep && !options.since && cards.length && !options.signal.aborted) await writeCache(cacheKey, cards);
    return { cards, error: look.note ?? "" };
  } catch (error) {
    if (error instanceof AccountError) return { cards: [], error: error.message };
    console.error(`DXICA: ${label} ${accountLabel(account)} skipped: ${error instanceof Error ? error.message : "failed"}`);
    return { cards: [], error: `${label} did not answer. Try again later.` };
  }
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

async function jobsForPart(part: ParsedPart, platform: string | undefined, signal: AbortSignal, k: SearchKeys, fresh?: boolean): Promise<{ jobs: SourceJob[]; note?: string }> {
  if (part.type === "keyword") return { jobs: [] };
  if (part.type === "url") {
    const network = offLimits(part.value);
    if (network) return { jobs: [{ name: network, run: async () => [linkCard("web", part.value, `${network} post`)] }] };
    if (/\.(rss|xml|atom)(\?|$)/i.test(part.value) || /\/feed\/?$/i.test(part.value)) {
      return { jobs: [{ name: "RSS", run: () => searchFeed(part.value, signal) }] };
    }
    return { jobs: [{ name: "Website", run: () => searchWebsite(part.value, signal) }] };
  }
  const handle = part.value.replace(/^@/, "");
  const chosen = part.type === "profile" ? part.platform : platform;
  const jobs: SourceJob[] = [];
  let note: string | undefined;
  if (!chosen || chosen === "bluesky") jobs.push({ name: "Bluesky", run: () => searchBluesky(handle, signal) });
  if (!chosen || chosen === "github") jobs.push({ name: "GitHub", run: () => searchGithubUser(handle, signal, k.github) });
  if (!chosen || chosen === "mastodon") jobs.push({ name: "Mastodon", run: () => searchMastodonAccount(handle, signal) });
  if (chosen && ["instagram", "tiktok", "x", "youtube", "pinterest"].includes(chosen)) {
    const account = readAccount(chosen, handle).account;
    if (account) {
      jobs.push({
        name: platformOf(chosen)?.label ?? chosen,
        run: async () => {
          const look = await accountLook(account, { signal, fresh });
          if (look.error && !look.cards.length) throw new Error(look.error);
          return look.cards;
        },
      });
      if (!platformOf(chosen)?.posts) note = `${platformOf(chosen)?.label} does not let other sites read posts by name, so this links to the profile.`;
    }
  }
  return { jobs, note };
}

/** Ends a search before the server would be cut off. */
export function searchSignal(signal?: AbortSignal): AbortSignal {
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
          const off = finished.result.error === SERPER_CREDITS_ERROR ? GOOGLE_OFF.credits : finished.result.error === BUDGET_ERROR ? GOOGLE_OFF.budget : "";
          if (off && !notes.includes(off)) notes.push(off);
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
  const signal = searchSignal(options.signal);
  const k = keys();
  const paid = await budgetLeft();
  const notes: string[] = [];
  const keywordPart = parsed.parts.find((part) => part.type === "keyword");
  const keywordQuery = keywordPart?.value ?? "";
  const serperUsable = Boolean(k.serper && paid);
  let googleOff = googleOffReason(k, paid);
  if (googleOff) notes.push(googleOff);

  if (!options.skipCache) {
    const hit = await cached(query, options.platform, Boolean(k.serper) && !paid);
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
  let usedGoogle = Boolean(serperUsable && keywordQuery);
  let serperAttempted = false;
  let serperSucceeded = false;
  let serperCredits = false;

  if (!k.serper) reports.push({ name: "Serper", ok: false, count: 0, missingKey: "SERPER_API_KEY" });

  const rank = () => (usedGoogle ? rankGoogleCards(collected.flat()) : mixCards(collected));

  const planned: SourceJob[] = [];
  if (keywordQuery) {
    if (serperUsable) {
      planned.push(...serperKeywordJobs(keywordQuery, signal, k.serper!, options.since));
      serperAttempted = true;
    } else if (options.since && k.serper) {
      // An update of a Google page waits for the next budget instead of filling the page with other sources.
      reports.push({ name: "Google", ok: false, count: 0, error: BUDGET_ERROR });
    } else {
      planned.push(...freeKeywordJobs(keywordQuery, signal));
    }
  }
  for (const part of parsed.parts) {
    if (part.type === "keyword") continue;
    const plan = await jobsForPart(part, options.platform, signal, k, options.skipCache);
    planned.push(...plan.jobs);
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
      googleOff = serperCredits ? GOOGLE_OFF.credits : serperReports.some((report) => report.error === BUDGET_ERROR) ? GOOGLE_OFF.budget : GOOGLE_OFF.failed;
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

  if (stopped()) return;
  const finalCards = usedGoogle ? rankGoogleCards(collected.flat()) : mixCards(collected);
  if (usedGoogle && finalCards.length && !options.since) await writeCache(query, finalCards, options.platform);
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
  if (k.youtube) checks.push({ name: "YouTube", run: () => youtubeChannelVideos("YouTube", k.youtube!, signal) });
  else checks.push({ name: "YouTube", missing: "YOUTUBE_API_KEY", run: async () => [] });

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
