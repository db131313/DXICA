import { canonicalizeUrl } from "../canonicalize";
import { fetchJson, safeFetch } from "../fetcher";
import { handleFixtures } from "../fixtures";
import { extractJsonLd, extractLinks, extractMeta } from "../html";
import { toPlainText } from "../text";
import type { Connector, FetchKeys, FetchResult, NormalizedItem, Source, SourceType } from "../types";

function xmlItems(xml: string, sourceType: SourceType, base: string): NormalizedItem[] {
  const chunks = xml.split(/<item[\s>]|<entry[\s>]/i).slice(1);
  return chunks.slice(0, 30).map((chunk, index) => {
    const title = toPlainText(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(chunk)?.[1] ?? `Item ${index + 1}`);
    const link =
      /<link[^>]*href=["']([^"']+)["']/i.exec(chunk)?.[1] ??
      toPlainText(/<link[^>]*>([\s\S]*?)<\/link>/i.exec(chunk)?.[1] ?? "") ??
      base;
    const guid = toPlainText(/<guid[^>]*>([\s\S]*?)<\/guid>/i.exec(chunk)?.[1] ?? /<id[^>]*>([\s\S]*?)<\/id>/i.exec(chunk)?.[1] ?? link);
    const text = toPlainText(/<description[^>]*>([\s\S]*?)<\/description>/i.exec(chunk)?.[1] ?? /<summary[^>]*>([\s\S]*?)<\/summary>/i.exec(chunk)?.[1] ?? "");
    const date = toPlainText(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i.exec(chunk)?.[1] ?? /<updated[^>]*>([\s\S]*?)<\/updated>/i.exec(chunk)?.[1] ?? "");
    const image = /<media:thumbnail[^>]*url=["']([^"']+)["']/i.exec(chunk)?.[1] ?? /<enclosure[^>]*url=["']([^"']+)["']/i.exec(chunk)?.[1];
    let absolute = link;
    try {
      absolute = new URL(link, base).toString();
    } catch {
      absolute = base;
    }
    return {
      externalId: guid || absolute,
      sourceType,
      kind: sourceType === "podcast" ? "audio" : "article",
      url: absolute,
      canonicalUrl: canonicalizeUrl(absolute),
      title,
      text,
      publishedAt: date ? new Date(date).toISOString() : undefined,
      media: image ? [{ type: "image" as const, url: image }] : [],
      raw: { guid },
    };
  });
}

async function fetchFeed(url: string, sourceType: SourceType, signal: AbortSignal): Promise<FetchResult> {
  const page = await safeFetch(url, signal);
  return { items: xmlItems(page.text, sourceType, url) };
}

async function discoverFeed(site: string, signal: AbortSignal): Promise<string | null> {
  const home = await safeFetch(site, signal);
  const links = extractLinks(home.text, home.url);
  const feed = links.find((link) => /alternate/i.test(link.rel) && /(rss|atom|json)/i.test(`${link.type} ${link.href}`));
  if (feed) return feed.href;
  for (const path of ["/feed", "/rss", "/rss.xml", "/atom.xml", "/feed.xml", "/index.xml"]) {
    try {
      const candidate = new URL(path, home.url).toString();
      const result = await safeFetch(candidate, signal);
      if (result.status < 400 && /<(rss|feed|rdf)/i.test(result.text)) return candidate;
    } catch {
      // try next path
    }
  }
  return null;
}

export function websiteConnector(): Connector {
  return {
    id: "website",
    match(input) {
      if (/^https?:\/\//i.test(input.trim())) return { handle: "", url: input.trim() };
      return null;
    },
    estimateCost: () => 0,
    async fetch(source, ctx) {
      const feed = await discoverFeed(source.url, ctx.signal);
      if (feed) {
        const result = await fetchFeed(feed, "website", ctx.signal);
        if (result.items.length) return result;
      }
      try {
        const sitemap = await safeFetch(new URL("/sitemap.xml", source.url).toString(), ctx.signal);
        const locs = [...sitemap.text.matchAll(/<loc>([^<]+)<\/loc>/gi)].map((match) => match[1]!).slice(0, ctx.limit);
        if (locs.length) {
          return {
            items: locs.map((loc) => ({
              externalId: loc,
              sourceType: "website" as const,
              kind: "article" as const,
              url: loc,
              canonicalUrl: canonicalizeUrl(loc),
              title: loc,
              media: [],
              raw: { loc },
            })),
          };
        }
      } catch {
        // fall through to page tags
      }
      const page = await safeFetch(source.url, ctx.signal);
      const meta = extractMeta(page.text);
      const jsonld = extractJsonLd(page.text);
      const title = meta["og:title"] ?? meta.title ?? source.url;
      const image = meta["og:image"];
      return {
        profile: { name: title, bio: meta["og:description"] ?? meta.description, avatarUrl: image },
        items: [
          {
            externalId: canonicalizeUrl(page.url),
            sourceType: "website",
            kind: "article",
            url: page.url,
            canonicalUrl: canonicalizeUrl(page.url),
            title,
            text: toPlainText(meta["og:description"] ?? meta.description ?? ""),
            media: image ? [{ type: "image", url: image }] : [],
            raw: { meta, jsonld },
          },
        ],
      };
    },
  };
}

function feedConnector(id: SourceType, toFeed: (source: Source) => string): Connector {
  return {
    id,
    match(input) {
      return { handle: input, url: input };
    },
    estimateCost: () => 0,
    async fetch(source, ctx) {
      return fetchFeed(toFeed(source), id, ctx.signal);
    },
  };
}

export const rssConnector = feedConnector("rss", (source) => source.url);
export const substackConnector = feedConnector("substack", (source) => `https://${source.handle}.substack.com/feed`);
export const mediumConnector = feedConnector("medium", (source) => `https://medium.com/feed/@${source.handle.replace(/^@/, "")}`);

export function podcastConnector(): Connector {
  return {
    id: "podcast",
    match(input) {
      return { handle: input, url: input };
    },
    estimateCost: () => 0,
    async fetch(source, ctx) {
      if (/^https?:\/\//i.test(source.url) && /rss|feed|xml/i.test(source.url)) {
        return fetchFeed(source.url, "podcast", ctx.signal);
      }
      const lookup = await fetchJson<{ results?: { feedUrl?: string; collectionName?: string; artworkUrl600?: string }[] }>(
        `https://itunes.apple.com/search?media=podcast&term=${encodeURIComponent(source.input)}`,
        ctx.signal,
      );
      const first = lookup.results?.find((row) => row.feedUrl);
      if (!first?.feedUrl) return { items: [] };
      const result = await fetchFeed(first.feedUrl, "podcast", ctx.signal);
      return {
        profile: { name: first.collectionName, avatarUrl: first.artworkUrl600 },
        items: result.items,
      };
    },
  };
}

export function blueskyConnector(keys: FetchKeys): Connector {
  return {
    id: "bluesky",
    match(input) {
      return { handle: input, url: `https://bsky.app/profile/${input}` };
    },
    estimateCost: () => 0,
    async fetch(source, ctx) {
      if (keys.allowFixtures && !source.handle.includes(".")) {
        // Real public API is preferred; fixtures only if the call fails below.
      }
      try {
        const actor = source.handle;
        const profile = await fetchJson<{ displayName?: string; description?: string; avatar?: string }>(
          `https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(actor)}`,
          ctx.signal,
        );
        const feed = await fetchJson<{
          feed?: { post?: { uri?: string; author?: { handle?: string }; record?: { text?: string; createdAt?: string }; likeCount?: number; replyCount?: number } }[];
          cursor?: string;
        }>(
          `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(actor)}&limit=${ctx.limit}`,
          ctx.signal,
        );
        const items: NormalizedItem[] = (feed.feed ?? []).map((entry, index) => {
          const uri = entry.post?.uri ?? `${actor}-${index}`;
          const text = entry.post?.record?.text ?? "";
          const url = `https://bsky.app/profile/${actor}`;
          return {
            externalId: uri,
            sourceType: "bluesky",
            kind: "post",
            url,
            canonicalUrl: canonicalizeUrl(url + "#" + uri),
            title: text.slice(0, 80) || actor,
            text: toPlainText(text),
            author: entry.post?.author?.handle ?? actor,
            publishedAt: entry.post?.record?.createdAt,
            media: [],
            metrics: { likes: entry.post?.likeCount, comments: entry.post?.replyCount },
            raw: entry,
          };
        });
        return {
          profile: { name: profile.displayName, bio: profile.description, avatarUrl: profile.avatar },
          items,
          cursor: feed.cursor,
        };
      } catch (error) {
        if (keys.allowFixtures) return handleFixtures("bluesky", source.handle || source.input);
        throw error;
      }
    },
  };
}

export function mastodonConnector(keys: FetchKeys): Connector {
  return {
    id: "mastodon",
    match(input) {
      return { handle: input, url: input };
    },
    estimateCost: () => 0,
    async fetch(source, ctx) {
      try {
        const [user, host] = source.handle.split("@");
        if (!user || !host) throw new Error("Mastodon handle must look like name@host.");
        const account = await fetchJson<{ id: string; display_name?: string; note?: string; avatar?: string; url?: string }>(
          `https://${host}/api/v1/accounts/lookup?acct=${encodeURIComponent(user)}`,
          ctx.signal,
        );
        const statuses = await fetchJson<{ id: string; url?: string; content?: string; created_at?: string; favourites_count?: number }[]>(
          `https://${host}/api/v1/accounts/${account.id}/statuses?limit=${ctx.limit}`,
          ctx.signal,
        );
        return {
          profile: { name: account.display_name, bio: toPlainText(account.note), avatarUrl: account.avatar },
          items: statuses.map((status) => ({
            externalId: status.id,
            sourceType: "mastodon" as const,
            kind: "post" as const,
            url: status.url ?? account.url ?? source.url,
            canonicalUrl: canonicalizeUrl(status.url ?? source.url),
            title: toPlainText(status.content).slice(0, 80),
            text: toPlainText(status.content),
            publishedAt: status.created_at,
            media: [],
            metrics: { likes: status.favourites_count },
            raw: status,
          })),
        };
      } catch (error) {
        if (keys.allowFixtures) return handleFixtures("mastodon", source.handle || source.input);
        throw error;
      }
    },
  };
}

export function githubConnector(keys: FetchKeys): Connector {
  return {
    id: "github",
    match(input) {
      return { handle: input, url: `https://github.com/${input}` };
    },
    estimateCost: () => 0,
    async fetch(source, ctx) {
      if (keys.allowFixtures && source.handle === "empty-source") return handleFixtures("github", source.handle);
      try {
        const headers = keys.github ? { Authorization: `Bearer ${keys.github}` } : undefined;
        const profile = await fetchJson<{ name?: string; bio?: string; avatar_url?: string; blog?: string }>(
          `https://api.github.com/users/${encodeURIComponent(source.handle)}`,
          ctx.signal,
          headers,
        );
        const repos = await fetchJson<{ id: number; html_url: string; name: string; description?: string; pushed_at?: string; stargazers_count?: number }[]>(
          `https://api.github.com/users/${encodeURIComponent(source.handle)}/repos?sort=updated&per_page=${ctx.limit}`,
          ctx.signal,
          headers,
        );
        return {
          profile: { name: profile.name ?? source.handle, bio: profile.bio ?? undefined, avatarUrl: profile.avatar_url, links: profile.blog ? [profile.blog] : [] },
          items: repos.map((repo) => ({
            externalId: String(repo.id),
            sourceType: "github" as const,
            kind: "repo" as const,
            url: repo.html_url,
            canonicalUrl: canonicalizeUrl(repo.html_url),
            title: repo.name,
            text: repo.description ?? "",
            publishedAt: repo.pushed_at,
            media: [],
            metrics: { likes: repo.stargazers_count },
            raw: repo,
          })),
        };
      } catch (error) {
        if (keys.allowFixtures) return handleFixtures("github", source.handle || source.input);
        throw error;
      }
    },
  };
}

export function youtubeConnector(keys: FetchKeys): Connector {
  return {
    id: "youtube",
    match(input) {
      return { handle: input.replace(/^@/, ""), url: `https://youtube.com/@${input.replace(/^@/, "")}` };
    },
    estimateCost: () => 0,
    async fetch(source, ctx) {
      if (!keys.youtube) {
        if (keys.allowFixtures) return handleFixtures("youtube", source.handle || source.input);
        throw new Error("YouTube is not configured.");
      }
      const handle = source.handle.replace(/^@/, "");
      const channel = await fetchJson<{ items?: { id?: string; snippet?: { title?: string; description?: string; thumbnails?: { high?: { url?: string } } }; contentDetails?: { relatedPlaylists?: { uploads?: string } } }[] }>(
        `https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails&forHandle=${encodeURIComponent(handle)}&key=${keys.youtube}`,
        ctx.signal,
      );
      const first = channel.items?.[0];
      const uploads = first?.contentDetails?.relatedPlaylists?.uploads;
      if (!uploads) return { items: [] };
      const playlist = await fetchJson<{
        items?: { id?: string; snippet?: { title?: string; description?: string; publishedAt?: string; resourceId?: { videoId?: string }; thumbnails?: { high?: { url?: string; width?: number; height?: number } } } }[];
        nextPageToken?: string;
      }>(
        `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId=${encodeURIComponent(uploads)}&maxResults=${Math.min(ctx.limit, 50)}&key=${keys.youtube}${ctx.cursor ? `&pageToken=${ctx.cursor}` : ""}`,
        ctx.signal,
      );
      return {
        profile: {
          name: first?.snippet?.title,
          bio: first?.snippet?.description,
          avatarUrl: first?.snippet?.thumbnails?.high?.url,
        },
        cursor: playlist.nextPageToken,
        items: (playlist.items ?? []).map((entry) => {
          const videoId = entry.snippet?.resourceId?.videoId ?? entry.id ?? "";
          const url = `https://www.youtube.com/watch?v=${videoId}`;
          const thumb = entry.snippet?.thumbnails?.high;
          return {
            externalId: videoId,
            sourceType: "youtube" as const,
            kind: "video" as const,
            url,
            canonicalUrl: canonicalizeUrl(url),
            title: entry.snippet?.title,
            text: entry.snippet?.description,
            publishedAt: entry.snippet?.publishedAt,
            media: [
              ...(thumb?.url ? [{ type: "image" as const, url: thumb.url, width: thumb.width, height: thumb.height }] : []),
              { type: "video" as const, url },
            ],
            raw: entry,
          };
        }),
      };
    },
  };
}

export function linkConnector(): Connector {
  return {
    id: "link",
    match(input) {
      return { handle: input, url: input };
    },
    estimateCost: () => 0,
    async fetch(source) {
      return {
        items: [
          {
            externalId: source.url || source.input,
            sourceType: "link",
            kind: "link",
            url: source.url || source.input,
            canonicalUrl: canonicalizeUrl(source.url || source.input),
            title: source.handle || source.input,
            text: "We link to this one. Paste a post to feature it.",
            media: [],
            raw: { linkOnly: true },
          },
        ],
      };
    },
  };
}
