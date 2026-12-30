import { postJson } from "./http";
import type { FoundCard } from "./types";

function largestTweetImage(url: string): string {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    parsed.searchParams.set("name", "orig");
    return parsed.toString();
  } catch {
    return url;
  }
}

async function runActor<T>(actor: string, input: unknown, token: string, signal: AbortSignal): Promise<T[]> {
  const url = `https://api.apify.com/v2/acts/${encodeURIComponent(actor)}/run-sync-get-dataset-items?token=${encodeURIComponent(token)}`;
  const data = await postJson<T[] | { error?: { message?: string } }>(url, input, signal, {});
  if (!Array.isArray(data)) throw new Error("Apify did not return posts.");
  return data;
}

export async function apifyInstagram(handle: string, token: string, signal: AbortSignal): Promise<FoundCard[]> {
  const rows = await runActor<{ id?: string; url?: string; shortCode?: string; caption?: string; displayUrl?: string; ownerUsername?: string; dimensionsWidth?: number; dimensionsHeight?: number }>(
    "apify/instagram-scraper",
    { directUrls: [`https://www.instagram.com/${handle}/`], resultsType: "posts", resultsLimit: 24 },
    token,
    signal,
  );
  return rows.map((row) => ({
    sourceType: "instagram",
    externalId: row.id ?? row.shortCode ?? row.url ?? "",
    kind: "post" as const,
    url: row.url ?? (row.shortCode ? `https://www.instagram.com/p/${row.shortCode}/` : ""),
    title: row.caption || "Post",
    by: `@${row.ownerUsername ?? handle}`,
    img: row.displayUrl ?? "",
    thumb: row.displayUrl ?? "",
    width: row.dimensionsWidth,
    height: row.dimensionsHeight,
    ar: row.dimensionsWidth && row.dimensionsHeight ? row.dimensionsWidth / row.dimensionsHeight : 1,
  })).filter((card) => card.url);
}

export async function apifyTiktok(handle: string, token: string, signal: AbortSignal): Promise<FoundCard[]> {
  const rows = await runActor<{ id?: string; webVideoUrl?: string; text?: string; authorMeta?: { name?: string }; videoMeta?: { coverUrl?: string } }>(
    "clockworks/tiktok-scraper",
    { profiles: [handle], resultsPerPage: 24 },
    token,
    signal,
  );
  return rows.map((row) => ({
    sourceType: "tiktok",
    externalId: row.id ?? row.webVideoUrl ?? "",
    kind: "video" as const,
    url: row.webVideoUrl ?? "",
    title: row.text || "Video",
    by: `@${row.authorMeta?.name ?? handle}`,
    img: row.videoMeta?.coverUrl ?? "",
    thumb: row.videoMeta?.coverUrl ?? "",
    ar: 0.75,
  })).filter((card) => card.url);
}

export async function apifyX(handle: string, token: string, signal: AbortSignal): Promise<FoundCard[]> {
  const rows = await runActor<{ id?: string; url?: string; twitterUrl?: string; text?: string; author?: { userName?: string }; media?: { media_url_https?: string }[] }>(
    "apidojo/tweet-scraper",
    { twitterHandles: [handle], maxItems: 24 },
    token,
    signal,
  );
  return rows.map((row) => ({
    sourceType: "x",
    externalId: row.id ?? row.url ?? "",
    kind: "post" as const,
    url: row.url ?? row.twitterUrl ?? "",
    title: row.text || "Post",
    by: `@${row.author?.userName ?? handle}`,
    img: largestTweetImage(row.media?.[0]?.media_url_https ?? ""),
    thumb: row.media?.[0]?.media_url_https ?? "",
    ar: 1.4,
  })).filter((card) => card.url);
}
