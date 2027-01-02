import { LIMITS } from "@/config/limits";
import { safeFetch } from "@/scraper/fetcher";
import { getJson, hostOf, plainText } from "./http";
import { meaningfulWords } from "./relevance";
import type { FoundCard } from "./types";

type WikiPage = {
  title?: string;
  index?: number;
  imageinfo?: { thumburl?: string; url?: string; descriptionurl?: string; width?: number; height?: number; mime?: string; extmetadata?: { Artist?: { value?: string } } }[];
};

export async function searchWikimedia(query: string, signal: AbortSignal): Promise<FoundCard[]> {
  const url =
    "https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=40&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1600&gsrsearch=" +
    encodeURIComponent(`${query} filetype:bitmap`);
  let data = await getJson<{ error?: { info?: string }; query?: { pages?: Record<string, WikiPage> } }>(url, signal);
  for (let attempt = 0; data.error && /too busy/i.test(data.error.info ?? "") && attempt < 4; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
    data = await getJson<{ error?: { info?: string }; query?: { pages?: Record<string, WikiPage> } }>(url, signal);
  }
  if (data.error) throw new Error(data.error.info ?? "Wikimedia search failed.");
  return Object.values(data.query?.pages ?? {})
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map((page) => ({ page, info: page.imageinfo?.[0] }))
    .filter((row) => row.info && /jpe?g|png|webp/.test(row.info.mime ?? "") && (row.info.width ?? 0) > 400)
    .map(({ page, info }) => ({
      sourceType: "wikimedia",
      externalId: info!.descriptionurl ?? page.title ?? info!.thumburl ?? "",
      kind: "image" as const,
      url: info!.descriptionurl ?? info!.url ?? "",
      title: (page.title ?? "Image").replace(/^File:/, "").replace(/\.\w+$/, "").replace(/_/g, " "),
      by: plainText(info!.extmetadata?.Artist?.value ?? "") || "Wikimedia Commons",
      img: info!.url ?? info!.thumburl ?? "",
      thumb: info!.thumburl ?? info!.url ?? "",
      width: info!.width,
      height: info!.height,
      ar: info!.width && info!.height ? info!.width / info!.height : 1,
    }));
}

export async function searchWikipediaImages(query: string, signal: AbortSignal): Promise<FoundCard[]> {
  const url =
    "https://en.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=20&prop=pageimages|info&inprop=url&piprop=thumbnail|original&pithumbsize=1600&gsrsearch=" +
    encodeURIComponent(query);
  const data = await getJson<{
    query?: {
      pages?: Record<
        string,
        { pageid?: number; title?: string; fullurl?: string; thumbnail?: { source?: string; width?: number; height?: number }; original?: { source?: string; width?: number; height?: number } }
      >;
    };
  }>(url, signal);
  const pages = Object.values(data.query?.pages ?? {});
  const words = meaningfulWords(query);
  const extracts = new Map<number, string>();
  for (const page of pages) {
    if (!page.pageid) continue;
    const identity = `${page.title ?? ""} ${page.fullurl ?? ""}`.toLowerCase();
    if (words.length && !words.some((word) => identity.includes(word))) continue;
    const extractUrl = `https://en.wikipedia.org/w/api.php?action=query&format=json&prop=extracts&explaintext=1&pageids=${page.pageid}`;
    type WikiExtractResponse = { query?: { pages?: Record<string, { extract?: string }> } };
    const extractData = await getJson<WikiExtractResponse>(extractUrl, signal).catch((): WikiExtractResponse => ({ query: { pages: {} } }));
    const extract = Object.values(extractData.query?.pages ?? {})[0]?.extract;
    if (extract) extracts.set(page.pageid, extract);
  }
  return pages.map((page) => {
    const img = page.original?.source ?? page.thumbnail?.source ?? "";
    const width = page.original?.width ?? page.thumbnail?.width;
    const height = page.original?.height ?? page.thumbnail?.height;
    return {
      sourceType: "wikipedia",
      externalId: page.fullurl ?? page.title ?? img,
      kind: img ? "image" as const : "article" as const,
      url: page.fullurl ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title ?? "")}`,
      title: page.title ?? query,
      by: "Wikipedia",
      img,
      thumb: img,
      width,
      height,
      ar: width && height ? width / height : 1.4,
      text: (page.pageid && extracts.get(page.pageid)) || "",
    };
  });
}

export async function searchOpenverse(query: string, signal: AbortSignal): Promise<FoundCard[]> {
  const url = `https://api.openverse.org/v1/images/?page_size=20&q=${encodeURIComponent(query)}`;
  let data: {
    results?: { id?: string; title?: string; url?: string; thumbnail?: string; width?: number; height?: number; creator?: string; source?: string; foreign_landing_url?: string }[];
  } | undefined;
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      data = await getJson(url, signal);
      break;
    } catch (error) {
      lastError = error;
      if (signal.aborted || attempt === 2) break;
      await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
    }
  }
  if (!data) throw lastError instanceof Error ? lastError : new Error("Openverse search failed.");
  return (data.results ?? [])
    .filter((row) => row.width && row.height && (row.thumbnail || row.url) && row.foreign_landing_url)
    .map((row) => ({
      sourceType: "openverse",
      externalId: row.id ?? row.foreign_landing_url ?? row.url ?? "",
      kind: "image" as const,
      url: row.foreign_landing_url ?? row.url ?? "",
      title: row.title || query,
      by: [row.creator, row.source].filter(Boolean).join(", "),
      img: row.url || row.thumbnail || "",
      thumb: row.thumbnail || row.url || "",
      width: row.width,
      height: row.height,
      ar: row.width && row.height ? row.width / row.height : 1,
    }));
}

export async function searchGdelt(query: string, signal: AbortSignal): Promise<FoundCard[]> {
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(query)}&mode=ArtList&format=json&maxrecords=20&timespan=1w`;
  const data = await getJson<{ articles?: { url?: string; title?: string; socialimage?: string; domain?: string; seendate?: string }[] }>(url, signal);
  return (data.articles ?? [])
    .filter((row) => row.url && row.title)
    .map((row) => ({
      sourceType: "gdelt",
      externalId: row.url ?? "",
      kind: "news" as const,
      url: row.url ?? "",
      title: row.title ?? query,
      by: row.domain ?? hostOf(row.url ?? ""),
      img: row.socialimage ?? "",
      thumb: row.socialimage ?? "",
      ar: 1.6,
    }));
}

export async function searchBluesky(actor: string, signal: AbortSignal): Promise<FoundCard[]> {
  let handle = actor.replace(/^@/, "");
  if (!handle.includes(".")) handle += ".bsky.social";
  const data = await getJson<{
    feed?: { reason?: unknown; post?: { uri?: string; author?: { did?: string; handle?: string }; record?: { text?: string; createdAt?: string }; embed?: Record<string, unknown> } }[];
  }>(`https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?limit=60&filter=posts_no_replies&actor=${encodeURIComponent(handle)}`, signal);
  const cards: FoundCard[] = [];
  for (const row of data.feed ?? []) {
    const post = row.post;
    if (row.reason || !post?.uri || !post.author?.did) continue; // A reason means someone else's post, shared again.
    const embed = (post.embed ?? {}) as {
      images?: { thumb?: string; fullsize?: string; aspectRatio?: { width: number; height: number } }[];
      media?: { images?: { thumb?: string; fullsize?: string; aspectRatio?: { width: number; height: number } }[]; external?: { thumb?: string; title?: string } };
      external?: { thumb?: string; title?: string };
    };
    const media = embed.media ?? embed;
    const link = `https://bsky.app/profile/${post.author.did}/post/${post.uri.split("/").pop()}`;
    const base = {
      sourceType: "bluesky",
      kind: "post" as const,
      url: link,
      title: post.record?.text || "Post",
      by: `@${post.author.handle ?? handle}`,
      publishedAt: post.record?.createdAt,
    };
    if (media.images?.length) {
      for (const image of media.images) {
        const ar = image.aspectRatio ? image.aspectRatio.width / image.aspectRatio.height : 1;
        cards.push({
          ...base,
          externalId: `${post.uri}:${image.thumb ?? image.fullsize ?? ""}`,
          img: image.fullsize ?? image.thumb ?? "",
          thumb: image.thumb ?? image.fullsize ?? "",
          ar,
        });
      }
    } else if (media.external?.thumb) {
      cards.push({ ...base, externalId: post.uri, img: media.external.thumb, thumb: media.external.thumb, ar: 1.6, title: media.external.title || base.title });
    } else if (post.record?.text) {
      cards.push({ ...base, externalId: post.uri, img: "", thumb: "", ar: 1 });
    }
  }
  return cards;
}

export async function searchMastodon(query: string, signal: AbortSignal): Promise<FoundCard[]> {
  const data = await getJson<{
    statuses?: { id?: string; url?: string; content?: string; account?: { acct?: string }; media_attachments?: { type?: string; url?: string; preview_url?: string; meta?: { original?: { width?: number; height?: number } } }[] }[];
  }>(`https://mastodon.social/api/v2/search?q=${encodeURIComponent(query)}&type=statuses&limit=20&resolve=false`, signal);
  const statuses = data.statuses ?? [];
  const cards: FoundCard[] = [];
  for (const status of statuses) {
    const media = status.media_attachments?.find((item) => item.type === "image" || item.preview_url);
    cards.push({
      sourceType: "mastodon",
      externalId: status.id ?? status.url ?? "",
      kind: "post",
      url: status.url ?? "",
      title: plainText(status.content ?? "") || "Post",
      by: status.account?.acct ? `@${status.account.acct}` : "Mastodon",
      img: media?.url ?? media?.preview_url ?? "",
      thumb: media?.preview_url ?? media?.url ?? "",
      width: media?.meta?.original?.width,
      height: media?.meta?.original?.height,
      ar: media?.meta?.original?.width && media.meta.original.height ? media.meta.original.width / media.meta.original.height : 1,
      text: plainText(status.content ?? ""),
    });
  }
  return cards.filter((card) => card.url);
}

export async function searchGithub(query: string, signal: AbortSignal, token?: string): Promise<FoundCard[]> {
  const headers: Record<string, string> = { Accept: "application/vnd.github+json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const data = await getJson<{ items?: { id?: number; html_url?: string; full_name?: string; description?: string; owner?: { avatar_url?: string } }[] }>(
    `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&per_page=12`,
    signal,
    headers,
  );
  return (data.items ?? []).map((repo) => ({
    sourceType: "github",
    externalId: String(repo.id ?? repo.html_url ?? ""),
    kind: "repo" as const,
    url: repo.html_url ?? "",
    title: repo.full_name ?? query,
    by: repo.description ?? "GitHub",
    img: repo.owner?.avatar_url ?? "",
    thumb: repo.owner?.avatar_url ?? "",
    ar: 1,
  }));
}

export async function searchGithubUser(handle: string, signal: AbortSignal, token?: string): Promise<FoundCard[]> {
  const headers: Record<string, string> = { Accept: "application/vnd.github+json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const repos = await getJson<{ html_url?: string; full_name?: string; description?: string; id?: number; owner?: { avatar_url?: string } }[]>(
    `https://api.github.com/users/${encodeURIComponent(handle)}/repos?per_page=24&sort=updated`,
    signal,
    headers,
  );
  return repos.map((repo) => ({
    sourceType: "github",
    externalId: String(repo.id ?? repo.html_url ?? ""),
    kind: "repo" as const,
    url: repo.html_url ?? "",
    title: repo.full_name ?? handle,
    by: repo.description ?? `@${handle}`,
    img: repo.owner?.avatar_url ?? "",
    thumb: repo.owner?.avatar_url ?? "",
    ar: 1,
  }));
}

function extractOg(html: string, pageUrl: string): FoundCard | null {
  const pick = (prop: string) => {
    const match = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, "i"))
      ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, "i"));
    return match?.[1];
  };
  const title = pick("og:title") ?? html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ?? pageUrl;
  const img = pick("og:image") ?? pick("twitter:image") ?? "";
  const abs = img ? new URL(img, pageUrl).toString() : "";
  return {
    sourceType: "web",
    externalId: pageUrl,
    kind: abs ? "article" : "link",
    url: pageUrl,
    title: plainText(title),
    by: hostOf(pageUrl),
    img: abs,
    thumb: abs,
    ar: 1.6,
  };
}

export async function searchWebsite(rawUrl: string, signal: AbortSignal): Promise<FoundCard[]> {
  const fetched = await safeFetch(rawUrl, signal);
  if (fetched.status < 200 || fetched.status >= 400) throw new Error(`Site returned ${fetched.status}.`);
  const html = fetched.text;
  const feed = html.match(/<link[^>]+type=["']application\/(?:rss|atom)\+xml["'][^>]+href=["']([^"']+)["']/i)
    ?? html.match(/<link[^>]+href=["']([^"']+)["'][^>]+type=["']application\/(?:rss|atom)\+xml["']/i);
  if (feed?.[1]) {
    const feedUrl = new URL(feed[1], fetched.url).toString();
    const cards = await searchFeed(feedUrl, signal);
    if (cards.length) return cards;
  }
  const card = extractOg(html, fetched.url);
  return card ? [card] : [];
}

export async function searchFeed(feedUrl: string, signal: AbortSignal): Promise<FoundCard[]> {
  const fetched = await safeFetch(feedUrl, signal);
  const xml = fetched.text;
  const items = [...xml.matchAll(/<item[\s\S]*?<\/item>|<entry[\s\S]*?<\/entry>/gi)].slice(0, LIMITS.keywordImageLimit);
  return items.map((match, index) => {
    const block = match[0];
    const title = plainText(block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "Article");
    const link = block.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1] ?? plainText(block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] ?? "");
    const img = block.match(/<media:content[^>]+url=["']([^"']+)["']/i)?.[1]
      ?? block.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i)?.[1]
      ?? block.match(/<enclosure[^>]+url=["']([^"']+)["'][^>]+type=["']image\//i)?.[1]
      ?? block.match(/(?:<|&lt;)img[^>]+?src=(?:["']|&quot;)([^"'&]+)/i)?.[1]
      ?? "";
    const absLink = link ? new URL(link, fetched.url).toString() : fetched.url;
    const absImg = img ? new URL(img, fetched.url).toString() : "";
    const date = block.match(/<(?:pubDate|published|updated|dc:date)[^>]*>([^<]+)</i)?.[1];
    const made = date ? new Date(date.trim()) : null;
    return {
      sourceType: "rss",
      externalId: absLink || `${feedUrl}:${index}`,
      kind: "article" as const,
      url: absLink,
      title,
      by: hostOf(fetched.url),
      img: absImg,
      thumb: absImg,
      ar: 1.6,
      publishedAt: made && !Number.isNaN(made.getTime()) ? made.toISOString() : undefined,
    };
  }).filter((card) => card.url);
}

export async function searchMastodonAccount(handle: string, signal: AbortSignal): Promise<FoundCard[]> {
  // Ask the server the account lives on. Others only know some of its posts.
  const [acct = handle, server = "mastodon.social"] = handle.split("@");
  const lookup = await getJson<{ id?: string }>(`https://${server}/api/v1/accounts/lookup?acct=${encodeURIComponent(acct)}`, signal);
  if (!lookup.id) return [];
  const statuses = await getJson<{ id?: string; url?: string; created_at?: string; content?: string; account?: { acct?: string }; media_attachments?: { preview_url?: string; url?: string; meta?: { original?: { width?: number; height?: number } } }[] }[]>(
    `https://${server}/api/v1/accounts/${lookup.id}/statuses?limit=24&exclude_replies=true&exclude_reblogs=true`,
    signal,
  );
  return statuses.map((status) => {
    const media = status.media_attachments?.[0];
    return {
      sourceType: "mastodon",
      externalId: status.id ?? status.url ?? "",
      kind: "post" as const,
      url: status.url ?? "",
      title: plainText(status.content ?? "") || "Post",
      by: status.account?.acct ? `@${status.account.acct}` : `@${handle}`,
      img: media?.url ?? media?.preview_url ?? "",
      thumb: media?.preview_url ?? media?.url ?? "",
      ar: media?.meta?.original?.width && media.meta.original.height ? media.meta.original.width / media.meta.original.height : 1,
      publishedAt: status.created_at,
    };
  }).filter((card) => card.url);
}

export async function fetchOgImage(pageUrl: string, signal: AbortSignal): Promise<string> {
  try {
    const page = await safeFetch(pageUrl, signal);
    const images = [
      ...page.text.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image(?::url|:secure_url)?|twitter:image(?::src)?)["'][^>]+content=["']([^"']+)["']/gi),
      ...page.text.matchAll(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image(?::url|:secure_url)?|twitter:image(?::src)?)["']/gi),
    ];
    const first = images[0]?.[1];
    return first ? new URL(first, page.url).toString() : "";
  } catch {
    return "";
  }
}
