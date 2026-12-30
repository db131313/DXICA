import { canonicalizeUrl } from "../canonicalize";
import { fetchJson, safeFetch } from "../fetcher";
import { handleFixtures, keywordFixtures } from "../fixtures";
import { extractMeta } from "../html";
import { toPlainText } from "../text";
import type { Connector, FetchKeys, FetchResult, NormalizedItem } from "../types";

async function fillOg(item: NormalizedItem, signal: AbortSignal): Promise<NormalizedItem> {
  if (item.media.some((media) => media.type === "image")) return item;
  try {
    const page = await safeFetch(item.url, signal);
    const meta = extractMeta(page.text);
    if (meta["og:image"]) {
      return { ...item, media: [{ type: "image", url: meta["og:image"] }], title: item.title ?? meta["og:title"] };
    }
  } catch {
    // keep the original item
  }
  return item;
}

export function keywordConnector(keys: FetchKeys): Connector {
  return {
    id: "keyword",
    match(input) {
      return { handle: "", url: input };
    },
    estimateCost: (limit) => (keys.firecrawl ? 0.002 * limit : 0),
    async fetch(source, ctx) {
      if (!keys.firecrawl) {
        if (keys.allowFixtures) return keywordFixtures(source.input, Boolean(source.lastExternalId));
        throw new Error("Keyword search is not configured.");
      }
      const queries = [source.input, `site:youtube.com ${source.input}`, `site:github.com ${source.input}`];
      const items: NormalizedItem[] = [];
      for (const query of queries) {
        const response = await fetch("https://api.firecrawl.dev/v2/search", {
          method: "POST",
          signal: ctx.signal,
          headers: { Authorization: `Bearer ${keys.firecrawl}`, "Content-Type": "application/json" },
          body: JSON.stringify({ query, sources: ["web", "news", "images"], limit: Math.min(ctx.limit, 10) }),
        });
        if (!response.ok) throw new Error(`Search failed (${response.status}).`);
        const json = (await response.json()) as {
          data?: {
            web?: { url?: string; title?: string; description?: string }[];
            news?: { url?: string; title?: string; snippet?: string }[];
            images?: { url?: string; imageUrl?: string; title?: string; imageWidth?: number; imageHeight?: number }[];
          };
        };
        for (const row of json.data?.web ?? []) {
          if (!row.url) continue;
          items.push({
            externalId: row.url,
            sourceType: "keyword",
            kind: "article",
            url: row.url,
            canonicalUrl: canonicalizeUrl(row.url),
            title: row.title,
            text: toPlainText(row.description),
            media: [],
            raw: row,
          });
        }
        for (const row of json.data?.news ?? []) {
          if (!row.url) continue;
          items.push({
            externalId: row.url,
            sourceType: "keyword",
            kind: "mention",
            url: row.url,
            canonicalUrl: canonicalizeUrl(row.url),
            title: row.title,
            text: toPlainText(row.snippet),
            media: [],
            raw: row,
          });
        }
        for (const row of json.data?.images ?? []) {
          const url = row.url ?? row.imageUrl;
          if (!url || !row.imageUrl) continue;
          items.push({
            externalId: row.imageUrl,
            sourceType: "keyword",
            kind: "image",
            url,
            canonicalUrl: canonicalizeUrl(url),
            title: row.title,
            media: [{ type: "image", url: row.imageUrl, width: row.imageWidth, height: row.imageHeight }],
            raw: row,
          });
        }
      }
      const filled: NormalizedItem[] = [];
      for (const item of items) filled.push(await fillOg(item, ctx.signal));
      return { items: filled };
    },
  };
}

async function apifyRun(token: string, actor: string, input: unknown, signal: AbortSignal): Promise<unknown[]> {
  const start = await fetch(`https://api.apify.com/v2/acts/${encodeURIComponent(actor)}/runs?token=${token}`, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!start.ok) throw new Error(`Apify start failed (${start.status}).`);
  const started = (await start.json()) as { data?: { id?: string; defaultDatasetId?: string } };
  const runId = started.data?.id;
  if (!runId) throw new Error("Apify did not return a run id.");
  for (let i = 0; i < 40; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const statusRes = await fetch(`https://api.apify.com/v2/actor-runs/${runId}?token=${token}`, { signal });
    const statusJson = (await statusRes.json()) as { data?: { status?: string; defaultDatasetId?: string } };
    if (statusJson.data?.status === "SUCCEEDED") {
      const dataset = statusJson.data.defaultDatasetId ?? started.data?.defaultDatasetId;
      const itemsRes = await fetch(`https://api.apify.com/v2/datasets/${dataset}/items?token=${token}`, { signal });
      return (await itemsRes.json()) as unknown[];
    }
    if (statusJson.data?.status === "FAILED" || statusJson.data?.status === "ABORTED") {
      throw new Error("Apify run failed.");
    }
  }
  throw new Error("Apify run timed out.");
}

export function instagramConnector(keys: FetchKeys): Connector {
  return {
    id: "instagram",
    match(input) {
      return { handle: input.replace(/^@/, ""), url: `https://instagram.com/${input.replace(/^@/, "")}` };
    },
    estimateCost: (limit) => 0.0023 * limit,
    async fetch(source, ctx) {
      if (!keys.apify) {
        if (keys.allowFixtures) return handleFixtures("instagram", source.handle);
        throw new Error("Instagram is not configured.");
      }
      const input: Record<string, unknown> = {
        directUrls: [`https://www.instagram.com/${source.handle}/`],
        resultsType: "posts",
        resultsLimit: ctx.limit,
      };
      if (ctx.sinceId) input.onlyPostsNewerThan = ctx.sinceId;
      const rows = (await apifyRun(keys.apify, "apify/instagram-scraper", input, ctx.signal)) as {
        id?: string;
        shortCode?: string;
        url?: string;
        caption?: string;
        displayUrl?: string;
        timestamp?: string;
        likesCount?: number;
        commentsCount?: number;
        ownerUsername?: string;
        type?: string;
      }[];
      return {
        items: rows.map((row) => {
          const url = row.url ?? `https://www.instagram.com/p/${row.shortCode ?? row.id}/`;
          return {
            externalId: String(row.id ?? row.shortCode ?? url),
            sourceType: "instagram" as const,
            kind: row.type === "Video" ? ("video" as const) : ("post" as const),
            url,
            canonicalUrl: canonicalizeUrl(url),
            title: toPlainText(row.caption).slice(0, 80),
            text: toPlainText(row.caption),
            author: row.ownerUsername,
            publishedAt: row.timestamp,
            media: row.displayUrl ? [{ type: "image" as const, url: row.displayUrl }] : [],
            metrics: { likes: row.likesCount, comments: row.commentsCount },
            raw: row,
          };
        }),
      };
    },
  };
}

export function tiktokConnector(keys: FetchKeys): Connector {
  return {
    id: "tiktok",
    match(input) {
      return { handle: input.replace(/^@/, ""), url: `https://tiktok.com/@${input.replace(/^@/, "")}` };
    },
    estimateCost: (limit) => 0.0017 * limit,
    async fetch(source, ctx) {
      if (!keys.apify) {
        if (keys.allowFixtures) return handleFixtures("tiktok", source.handle);
        throw new Error("TikTok is not configured.");
      }
      const rows = (await apifyRun(
        keys.apify,
        "clockworks/tiktok-scraper",
        { profiles: [source.handle], resultsPerPage: ctx.limit, profileSorting: "latest" },
        ctx.signal,
      )) as {
        id?: string;
        webVideoUrl?: string;
        text?: string;
        createTimeISO?: string;
        diggCount?: number;
        commentCount?: number;
        playCount?: number;
        videoMeta?: { coverUrl?: string };
        authorMeta?: { name?: string; nickName?: string; signature?: string; avatar?: string };
      }[];
      const first = rows[0]?.authorMeta;
      return {
        profile: { name: first?.nickName ?? first?.name, bio: first?.signature, avatarUrl: first?.avatar },
        items: rows.map((row) => {
          const url = row.webVideoUrl ?? `https://www.tiktok.com/@${source.handle}/video/${row.id}`;
          return {
            externalId: String(row.id ?? url),
            sourceType: "tiktok" as const,
            kind: "video" as const,
            url,
            canonicalUrl: canonicalizeUrl(url),
            title: toPlainText(row.text).slice(0, 80),
            text: toPlainText(row.text),
            publishedAt: row.createTimeISO,
            media: [
              ...(row.videoMeta?.coverUrl ? [{ type: "image" as const, url: row.videoMeta.coverUrl }] : []),
              { type: "video" as const, url },
            ],
            metrics: { likes: row.diggCount, comments: row.commentCount, views: row.playCount },
            raw: row,
          };
        }),
      };
    },
  };
}

export function xConnector(keys: FetchKeys): Connector {
  return {
    id: "x",
    match(input) {
      return { handle: input.replace(/^@/, ""), url: `https://x.com/${input.replace(/^@/, "")}` };
    },
    estimateCost: (limit) => 0.005 * limit,
    async fetch(source, ctx) {
      if (!keys.x) {
        if (keys.allowFixtures) return handleFixtures("x", source.handle);
        throw new Error("X is not configured.");
      }
      const user = await fetchJson<{ data?: { id: string; name?: string; description?: string; profile_image_url?: string } }>(
        `https://api.x.com/2/users/by/username/${encodeURIComponent(source.handle)}?user.fields=description,profile_image_url`,
        ctx.signal,
        { Authorization: `Bearer ${keys.x}` },
      );
      if (!user.data?.id) return { items: [] };
      const since = ctx.sinceId ? `&since_id=${encodeURIComponent(ctx.sinceId)}` : "";
      const tweets = await fetchJson<{
        data?: { id: string; text?: string; created_at?: string; public_metrics?: { like_count?: number; reply_count?: number } }[];
      }>(
        `https://api.x.com/2/users/${user.data.id}/tweets?max_results=${Math.min(Math.max(ctx.limit, 5), 100)}&tweet.fields=created_at,public_metrics${since}`,
        ctx.signal,
        { Authorization: `Bearer ${keys.x}` },
      );
      return {
        profile: { name: user.data.name, bio: user.data.description, avatarUrl: user.data.profile_image_url },
        items: (tweets.data ?? []).map((tweet) => {
          const url = `https://x.com/${source.handle}/status/${tweet.id}`;
          return {
            externalId: tweet.id,
            sourceType: "x" as const,
            kind: "post" as const,
            url,
            canonicalUrl: canonicalizeUrl(url),
            title: toPlainText(tweet.text).slice(0, 80),
            text: toPlainText(tweet.text),
            publishedAt: tweet.created_at,
            media: [],
            metrics: { likes: tweet.public_metrics?.like_count, comments: tweet.public_metrics?.reply_count },
            raw: tweet,
          };
        }),
      };
    },
  };
}

export async function oembedItem(url: string, signal: AbortSignal): Promise<FetchResult> {
  try {
    const page = await safeFetch(url, signal);
    const meta = extractMeta(page.text);
    return {
      items: [
        {
          externalId: canonicalizeUrl(url),
          sourceType: "oembed",
          kind: "post",
          url,
          canonicalUrl: canonicalizeUrl(url),
          title: meta["og:title"] ?? meta.title ?? url,
          text: toPlainText(meta["og:description"] ?? meta.description),
          media: meta["og:image"] ? [{ type: "image", url: meta["og:image"] }] : [],
          raw: meta,
        },
      ],
    };
  } catch {
    return {
      items: [
        {
          externalId: canonicalizeUrl(url),
          sourceType: "oembed",
          kind: "link",
          url,
          canonicalUrl: canonicalizeUrl(url),
          title: url,
          media: [],
          raw: {},
        },
      ],
    };
  }
}
