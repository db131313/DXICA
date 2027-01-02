import { accountLabel, platformOf, type Account } from "@/config/accounts";
import { LIMITS } from "@/config/limits";
import { offLimits } from "@/config/networks";
import { downloadImage, enrichCardImage, storeImageVariants, youtubeId } from "./images";
import { searchBluesky, searchFeed, searchGithubUser, searchMastodonAccount, searchWebsite } from "./keyless";
import { mapPool } from "./pool";
import type { FoundCard, SearchKeys } from "./types";
import { YoutubeMissing, youtubeChannelVideos } from "./youtube";

/** `note` is set when the cards are only a stand-in, so the account is read in full next time. */
export type AccountLook = { cards: FoundCard[]; note?: string };
type Options = { keys: SearchKeys; signal: AbortSignal; /** Only posts after this. */ since?: Date };

/** One message a person can act on. Everything else is logged and shown as "did not answer". */
export class AccountError extends Error {}

const DAY = 86400_000;

/**
 * Every post has one id, wherever it was found, so the same post from an account and from a search is one card.
 * The owner is known only when the address holds it.
 */
export function postOf(platform: string, raw: string): { id: string; owner?: string } | null {
  if (!URL.canParse(raw)) return null;
  const url = new URL(raw);
  const host = url.hostname.toLowerCase().replace(/^(www|m|mobile)\./, "");
  const path = url.pathname;
  const match = (pattern: RegExp) => path.match(pattern);
  if (platform === "youtube") {
    const id = youtubeId(raw);
    return id ? { id } : null;
  }
  if (platform === "instagram" && host === "instagram.com") {
    const hit = match(/^(?:\/([\w.]+))?\/(?:p|reels?|tv)\/([\w-]+)/);
    return hit ? { id: hit[2]!, owner: hit[1] } : null;
  }
  if (platform === "tiktok" && host === "tiktok.com") {
    const hit = match(/^\/@([\w.]+)\/(?:video|photo)\/(\d+)/);
    return hit ? { id: hit[2]!, owner: hit[1] } : null;
  }
  if (platform === "x" && (host === "x.com" || host === "twitter.com")) {
    const hit = match(/^\/(\w+)\/status\/(\d+)/);
    return hit ? { id: hit[2]!, owner: hit[1] === "i" ? undefined : hit[1] } : null;
  }
  if (platform === "facebook" && host === "facebook.com") {
    const hit = match(/^\/([\w.-]+)\/(?:posts|videos|photos|reels?)\/(?:.*\/)?([\w-]+)\/?$/);
    return hit ? { id: hit[2]!, owner: hit[1] } : null;
  }
  if (platform === "threads" && (host === "threads.net" || host === "threads.com")) {
    const hit = match(/^\/@([\w.]+)\/post\/([\w-]+)/);
    return hit ? { id: hit[2]!, owner: hit[1] } : null;
  }
  if (platform === "pinterest" && /^(?:\w+\.)?pinterest\.[a-z.]+$/.test(host)) {
    const hit = match(/^\/pin\/(?:[^/]*--)?(\d+)/);
    return hit ? { id: hit[1]! } : null;
  }
  return null;
}


/** A card that only links to a profile or post. Nothing is read from the network to make it. */
export function linkCard(sourceType: string, url: string, title: string): FoundCard {
  return { sourceType, externalId: `link:${url.toLowerCase()}`, kind: "link", url, title, by: "", img: "", thumb: "", ar: 1 };
}

/** Every way here is the network's official public API, or a website that allows it in its robots.txt. */
function readPosts({ platform, handle }: Account, { keys, signal }: Options): Promise<FoundCard[]> {
  if (platform === "youtube") return youtubeChannelVideos(handle, keys.youtube!, signal);
  if (platform === "bluesky") return searchBluesky(handle, signal);
  if (platform === "mastodon") return searchMastodonAccount(handle, signal);
  if (platform === "github") return searchGithubUser(handle, signal, keys.github);
  return /\.(rss|xml|atom)(\?|$)|\/feed\/?$/i.test(handle) ? searchFeed(handle, signal) : searchWebsite(handle, signal);
}

const when = (card: FoundCard) => (card.publishedAt ? new Date(card.publishedAt).getTime() || 0 : 0);

/** The public posts of one account, newest first, or a link to the profile when its network does not let us read posts. Pictures are not copied yet. */
export async function lookAtAccount(account: Account, options: Options): Promise<AccountLook> {
  const { platform, handle } = account;
  const row = platformOf(platform)!;
  const label = row.label;
  const link = linkCard(platform, row.url(handle), `${accountLabel(account)} on ${label}`);
  if (!row.posts) return { cards: [link] };
  if (platform === "youtube" && !options.keys.youtube) return { cards: [link], note: "YouTube videos are not switched on yet, so this links to the channel." };
  const found = await readPosts(account, options).catch((error: unknown) => {
    if (error instanceof YoutubeMissing) throw new AccountError(`There is no YouTube channel called @${handle}.`);
    console.error(`DXICA: ${label} skipped: ${error instanceof Error ? error.message : "failed"}`);
    throw new AccountError(`${label} did not answer. Check the name, or try again later.`);
  });
  const after = options.since ? options.since.getTime() - DAY : 0;
  const seen = new Set<string>();
  const cards = found
    .map((card) => ({ ...card, sourceType: platform, externalId: postOf(platform, card.url)?.id ?? card.externalId, by: card.by || accountLabel(account) }))
    .filter((card) => !(after && when(card) && when(card) < after) && !seen.has(card.externalId) && seen.add(card.externalId))
    .sort((a, b) => when(b) - when(a))
    .slice(0, LIMITS.accountPosts);
  if (!cards.length && !options.since) throw new AccountError(`No public ${label} posts found for ${accountLabel(account)}.`);
  return { cards };
}

/** Copies each post's picture. The post's own picture is used, never another one from its page, unless it has none. */
export async function copyPictures(cards: FoundCard[], signal: AbortSignal): Promise<FoundCard[]> {
  return mapPool(cards, LIMITS.imageFetchConcurrency, async (card) => {
    if (offLimits(card.url)) return card; // A link card, or a YouTube video whose still comes from YouTube itself.
    try {
      if (!card.img) return card.sourceType === "site" || card.kind === "article" ? await enrichCardImage(card, signal) : card;
      for (const url of new Set([card.img, card.thumb])) {
        const picture = await downloadImage(url, signal);
        if (picture) return { ...card, ...(await storeImageVariants(picture)) };
      }
    } catch (error) {
      console.error("DXICA: could not copy a picture", card.sourceType, error);
    }
    return card;
  });
}
