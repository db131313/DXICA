import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PLATFORMS, readAccount } from "@/config/accounts";
import { EMBED_HOSTS, embedOf, offLimits } from "@/config/networks";

process.env.DXICA_DATA_DIR = mkdtempSync(path.join(tmpdir(), "dxica-accounts-"));

vi.mock("./keyless", async () => ({ ...(await vi.importActual<object>("./keyless")), searchBluesky: async () => { throw new Error("down"); } }));
vi.mock("./images", async () => {
  const actual = await vi.importActual<typeof import("./images")>("./images");
  return { ...actual, downloadImage: async () => null, enrichCardImage: async (card: unknown) => card };
});

const CHANNEL = "UC1234567890123456789012";
const signal = () => AbortSignal.timeout(5000);
type Video = { id: string; title: string; date: string };
const entry = (id: string, title: string, date: string): Video => ({ id, title, date });
let videos: Video[] = [];
const channel = (...list: Video[]) => void (videos = list);
/** Stands in for the YouTube Data API. Everything else gets `other`, or fails the test. */
function youtubeApi(other?: (url: string, init: RequestInit) => Response) {
  return async (url: string, init: RequestInit) => {
    if (!url.startsWith("https://www.googleapis.com/youtube/v3/")) {
      if (other) return other(url, init);
      throw new Error(`asked ${url}`);
    }
    expect(url).not.toContain("secret");
    expect((init.headers as Record<string, string>)["X-Goog-Api-Key"]).toBe("secret");
    if (url.includes("/channels")) return Response.json(url.includes("oceantv") ? { items: [{ contentDetails: { relatedPlaylists: { uploads: "UU1" } } }] } : {});
    if (url.includes("/videos")) return Response.json({ items: videos.filter((row) => url.includes(row.id)).map((row) => ({ id: row.id, snippet: { title: row.title, channelTitle: "Ocean TV" } })) });
    return Response.json({ items: videos.map((row) => ({ snippet: { title: row.title, channelTitle: "Ocean TV", resourceId: { videoId: row.id } }, contentDetails: { videoPublishedAt: row.date } })) });
  };
}

describe("account names", () => {
  it("reads names, @names and pasted profile addresses", () => {
    const read = (platform: string, value: string) => readAccount(platform, value).account?.handle;
    expect(read("youtube", " @MrBeast ")).toBe("MrBeast");
    expect(read("youtube", "https://www.youtube.com/@MrBeast/videos")).toBe("MrBeast");
    expect(read("youtube", `youtube.com/channel/${CHANNEL}`)).toBe(CHANNEL);
    expect(read("instagram", "instagram.com/nasa/?hl=en")).toBe("nasa");
    expect(read("instagram", "nat.geo_1")).toBe("nat.geo_1");
    expect(read("tiktok", "https://www.tiktok.com/@nasa?lang=en")).toBe("nasa");
    expect(read("x", "https://twitter.com/NASA")).toBe("NASA");
    expect(read("threads", "threads.com/@nasa")).toBe("nasa");
    expect(read("bluesky", "https://bsky.app/profile/nasa.gov")).toBe("nasa.gov");
    expect(read("mastodon", "https://social.coop/@ada")).toBe("ada@social.coop");
    expect(read("mastodon", "@ada@social.coop")).toBe("ada@social.coop");
    expect(read("site", "example.com/blog")).toBe("https://example.com/blog");
  });
  it("says what is wrong, and leaves an empty field alone", () => {
    expect(readAccount("instagram", "  ")).toEqual({});
    expect(readAccount("instagram", "https://www.tiktok.com/@nasa").error).toBe("That is a TikTok address.");
    expect(readAccount("instagram", "https://www.instagram.com/p/ABC/").error).toContain("not of a post");
    expect(readAccount("youtube", "Mr Beast").error).toContain("without spaces");
    expect(readAccount("x", "a-b").error).toBeTruthy();
    expect(readAccount("site", "https://www.instagram.com/nasa").error).toBe("Add Instagram with its own field.");
    expect(readAccount("site", "nothing").error).toBeTruthy();
    expect(readAccount("site", "javascript:alert(1)").error).toBeTruthy();
  });
  it("links every network to a real address", () => {
    for (const row of PLATFORMS) expect(URL.canParse(row.url(row.id === "site" ? "https://example.com" : "name"))).toBe(true);
  });
});

describe("accounts", () => {
  const fetchMock = vi.fn();
  async function tools() {
    const { requireDb } = await import("@/server/db/holder");
    const schema = await import("@/server/db/schema");
    const accounts = await import("@/server/dal/accounts");
    const run = await import("@/server/run-search");
    const jobs = await import("@/server/jobs");
    return { db: requireDb(), ...schema, ...accounts, ...run, ...jobs };
  }
  const setKeys = async (keys: Record<string, string>) => {
    for (const name of ["SERPER_API_KEY", "YOUTUBE_API_KEY"]) delete process.env[name];
    Object.assign(process.env, keys);
    (await import("@/server/env")).resetEnvForTests();
  };
  const page = async (id: string, set: Record<string, unknown> = {}) => {
    const { db, pages } = await tools();
    const old = new Date(Date.now() - 8 * 86400_000);
    await db.insert(pages).values({ id, handle: id, status: "published", plan: "pro", createdAt: old, updatedAt: old, ...set });
  };
  const rows = async (id: string) => {
    const { db, items } = await tools();
    return (await db.select().from(items).where(eq(items.pageId, id))).sort((a, b) => a.sortOrder - b.sortOrder);
  };
  const message = async (id: string) => {
    const { db, pages } = await tools();
    return (await db.select().from(pages).where(eq(pages.id, id)))[0]!.searchMessage;
  };

  beforeAll(async () => {
    await (await import("@/server/boot")).boot();
  });
  beforeEach(async () => {
    channel();
    fetchMock.mockReset();
    fetchMock.mockImplementation(youtubeApi());
    vi.stubGlobal("fetch", fetchMock);
    await setKeys({ YOUTUBE_API_KEY: "secret" });
    const { db, searchCache } = await tools();
    await db.delete(searchCache);
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    await setKeys({});
    await (await import("@/server/db")).resetDbForTests();
  });

  it("reads a YouTube channel through the official API, and leaves its stills on YouTube", async () => {
    channel(entry("aaaaaaaaaaa", "Tides", "2026-12-30T10:00:00Z"), entry("bbbbbbbbbbb", "Reefs", "2026-12-31T10:00:00Z"));
    const { lookAtAccount, copyPictures } = await import("./accounts");
    const look = await lookAtAccount({ platform: "youtube", handle: "oceantv" }, { keys: { youtube: "secret" }, signal: signal() });
    expect(look.cards.map((card) => [card.externalId, card.title, card.by])).toEqual([["bbbbbbbbbbb", "Reefs", "Ocean TV"], ["aaaaaaaaaaa", "Tides", "Ocean TV"]]);
    expect((await copyPictures(look.cards, signal()))[0]!.img).toBe("https://i.ytimg.com/vi/bbbbbbbbbbb/maxresdefault.jpg");
    await expect(lookAtAccount({ platform: "youtube", handle: "nobody" }, { keys: { youtube: "secret" }, signal: signal() })).rejects.toThrow("There is no YouTube channel called @nobody.");
  });

  it("links to profiles that may not be read, and asks nobody anything", async () => {
    await setKeys({ SERPER_API_KEY: "k" });
    const { accountLook } = await import("./run");
    for (const row of PLATFORMS.filter((item) => !item.posts)) {
      const look = await accountLook({ platform: row.id, handle: "nasa" }, { signal: signal() });
      expect(look).toMatchObject({ error: "", cards: [{ kind: "link", url: row.url("nasa"), title: `@nasa on ${row.label}`, img: "" }] });
      expect(offLimits(look.cards[0]!.url)).toBe(row.label);
    }
    const youtube = await accountLook({ platform: "youtube", handle: "oceantv" }, { signal: signal() });
    expect(youtube.cards[0]!.url).toBe("https://www.youtube.com/@oceantv");
    expect(youtube.error).toContain("not switched on");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never opens a network that forbids it, also not by name of a picture server", async () => {
    const { safeFetch, fetchPublic, fetchJson } = await import("@/scraper/fetcher");
    for (const url of ["https://www.instagram.com/nasa/", "https://scontent-lhr8-1.cdninstagram.com/a.jpg", "https://lookaside.fbsbx.com/a", "https://scontent.xx.fbcdn.net/a.jpg", "https://p16-sign.tiktokcdn-us.com/a.jpeg", "https://pbs.twimg.com/a.jpg", "https://x.com/nasa", "https://www.youtube.com/feeds/videos.xml", "https://i.ytimg.com/vi/a/hqdefault.jpg", "https://www.pinterest.co.uk/nasa/feed.rss", "https://i.pinimg.com/a.jpg"]) {
      for (const read of [safeFetch, fetchPublic, fetchJson]) await expect(read(url, signal()), url).rejects.toThrow("does not allow automated reading");
    }
    for (const url of ["https://example.com", "https://netflix.com", "https://notinstagram.com", "https://public.api.bsky.app", "https://www.googleapis.com"]) expect(offLimits(url), url).toBeNull();
  });

  it("shows a single post in the network's own player", () => {
    const src = (url: string) => embedOf(url)?.src;
    expect(src("https://www.instagram.com/nasa/reel/AbC-1/?igsh=x")).toBe("https://www.instagram.com/p/AbC-1/embed/");
    expect(src("https://www.tiktok.com/@nasa/video/7012345")).toBeUndefined();
    expect(src("https://twitter.com/NASA/status/123")).toContain("Tweet.html?id=123");
    expect(src("https://www.facebook.com/NASA/posts/12?a=b&c=d")).toContain("plugins/post.php?href=https%3A%2F%2Fwww.facebook.com%2FNASA%2Fposts%2F12%3Fa%3Db%26c%3Dd");
    expect(src("https://youtu.be/aaaaaaaaaaa?t=3")).toBe("https://www.youtube-nocookie.com/embed/aaaaaaaaaaa");
    for (const url of ["https://www.instagram.com/nasa/", "https://x.com/nasa", "https://example.com/p/abc/", "https://www.tiktok.com/@nasa/video/7012345", "nope"]) expect(src(url)).toBeUndefined();
    for (const url of ["https://www.instagram.com/p/A/", "https://youtu.be/aaaaaaaaaaa", "https://x.com/a/status/1", "https://www.facebook.com/a/posts/1"]) expect(EMBED_HOSTS).toContain(new URL(src(url)!).origin);
  });

  it("renews YouTube details within 30 days, removes videos that are gone, and drops details it cannot renew", async () => {
    const { db, items, jobs } = { ...(await tools()), jobs: await import("@/server/youtube-cards") };
    await page("old");
    channel(entry("aaaaaaaaaaa", "New name", "2026-12-30T10:00:00Z"));
    const at = new Date();
    const add = (externalId: string, days: number) => db.insert(items).values({ id: externalId, pageId: "old", sourceType: "youtube", externalId, kind: "video", url: `https://www.youtube.com/watch?v=${externalId}`, canonicalUrl: "", title: "Old name", author: "A", overrides: { title: "Mine" }, raw: { readAt: new Date(Date.now() - days * 86400_000).toISOString() }, createdAt: at, updatedAt: at });
    await add("aaaaaaaaaaa", 26);
    await add("ggggggggggg", 26);
    await add("fffffffffff", 2);
    await jobs.renewYoutubeCards();
    const titles = async () => Object.fromEntries((await rows("old")).map((row) => [row.id, row.title]));
    expect(await titles()).toEqual({ aaaaaaaaaaa: "New name", fffffffffff: "Old name" });
    fetchMock.mockImplementation(async () => new Response("", { status: 500 }));
    await jobs.renewYoutubeCards(Date.now() + 28 * 86400_000);
    expect(await titles()).toEqual({ aaaaaaaaaaa: "New name", fffffffffff: "YouTube video" });
    expect((await rows("old"))[0]!.overrides).toEqual({ title: "Mine" });
  });

  it("puts accounts and words on one page, and one failing account does not stop the rest", async () => {
    channel(entry("aaaaaaaaaaa", "Tides", "2026-12-30T10:00:00+00:00"));
    await setKeys({ SERPER_API_KEY: "k", YOUTUBE_API_KEY: "secret" });
    fetchMock.mockImplementation(youtubeApi((url) => Response.json(url.includes("/videos") ? { videos: [{ title: "Tides", link: "https://www.youtube.com/watch?v=aaaaaaaaaaa" }, { title: "Waves", link: "https://v.example/waves" }] } : {})));
    const { setAccounts, accountsOf, searchPage, db, sources } = await tools();
    await page("both");
    await setAccounts("both", [{ platform: "youtube", handle: "oceantv" }, { platform: "tiktok", handle: "oceantv" }, { platform: "bluesky", handle: "oceantv" }]);
    await searchPage("both", "ocean");
    const found = await rows("both");
    expect(found.map((row) => [row.sourceType, row.title])).toEqual([["youtube", "Tides"], ["tiktok", "@oceantv on TikTok"], ["serper-videos", "Waves"]]);
    expect(found[0]!.publishedAt?.toISOString()).toBe("2026-12-30T10:00:00.000Z");
    expect(await message("both")).toContain("Bluesky did not answer.");
    const saved = await db.select().from(sources).where(eq(sources.pageId, "both"));
    expect(saved.find((row) => row.sourceType === "bluesky")!.lastError).toContain("Bluesky");
    const [youtube, , bluesky] = await accountsOf("both");
    expect(youtube!.since).toBeInstanceOf(Date);
    expect(bluesky!.since).toBeUndefined();
  });

  it("updates a page that has only accounts, with new posts only", async () => {
    const at = (days: number) => new Date(Date.now() - days * 86400_000).toISOString();
    channel(entry("aaaaaaaaaaa", "First", at(20)));
    const { setAccounts, searchPage, refreshPublishedPage, listDuePages, db, sources, items } = await tools();
    await page("only");
    await setAccounts("only", [{ platform: "youtube", handle: "oceantv" }]);
    await searchPage("only", "");
    await db.update(sources).set({ cursor: at(8) }).where(eq(sources.pageId, "only"));
    await db.update(items).set({ trashedAt: new Date() }).where(eq(items.pageId, "only"));
    expect((await listDuePages()).map((row) => row.id)).toContain("only");
    channel(entry("ccccccccccc", "New", at(1)), entry("ddddddddddd", "Missed long ago", at(30)), entry("aaaaaaaaaaa", "First", at(20)));
    expect(await refreshPublishedPage("only")).toEqual({ skipped: false });
    const after = await rows("only");
    expect(after.map((row) => [row.title, Boolean(row.arrivedAt), Boolean(row.trashedAt)])).toEqual([["New", true, false], ["First", false, true]]);
  });

  it("adding an account leaves other cards alone, and removing it takes its cards along", async () => {
    const { setAccounts, refreshPage, db, items } = await tools();
    await page("edit", { approveNewItems: true });
    const now = new Date();
    await db.insert(items).values({ id: "mine", pageId: "edit", sourceType: "user", externalId: "mine", kind: "link", url: "https://example.com", canonicalUrl: "https://example.com", title: "Mine", createdAt: now, updatedAt: now });
    channel(...Array.from({ length: 12 }, (_, i) => entry(`video${String(i).padStart(6, "0")}`, `V${i}`, now.toISOString())));
    const added = await setAccounts("edit", [{ platform: "youtube", handle: "oceantv" }]);
    expect(await refreshPage("edit", "", { added })).toBe(true);
    const all = await rows("edit");
    expect(all).toHaveLength(13);
    expect(all.at(-1)!.title).toBe("Mine");
    expect(all.some((row) => row.arrivedAt || row.pendingApproval)).toBe(false);
    expect(await message("edit")).toBe("12 cards added.");
    expect(await setAccounts("edit", [])).toEqual([]);
    expect((await rows("edit")).map((row) => row.title)).toEqual(["Mine"]);
  });
});
