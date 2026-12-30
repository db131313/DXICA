import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

process.env.DXICA_DATA_DIR = mkdtempSync(path.join(tmpdir(), "dxica-google-"));
process.env.SERPER_API_KEY = "test-serper-key";

vi.mock("./images", () => ({
  enrichCardImage: async (card: { img: string }) => card,
  prepareCardImage: async (card: { img: string }) => ({ card, replace: false }),
}));

vi.mock("./keyless", async () => {
  const actual = await vi.importActual<typeof import("./keyless")>("./keyless");
  return {
    ...actual,
    searchWikimedia: async () => [{ sourceType: "wikimedia", externalId: "free-1", kind: "image" as const, url: "https://commons.example/cj-hendry", title: "CJ Hendry drawing", by: "Wiki", img: "https://img.example/f.jpg", thumb: "", ar: 1 }],
    searchWikipediaImages: async () => [{ sourceType: "wikipedia", externalId: "wiki-hugh", kind: "article" as const, url: "https://en.wikipedia.org/wiki/Hugh_Pool", title: "Hugh Pool", by: "Wikipedia", img: "", thumb: "", ar: 1.4, text: "He records at his Brooklyn studio, Excello Recording." }],
    searchOpenverse: async () => [],
    searchGdelt: async () => [],
    searchMastodon: async () => [],
  };
});

const FREE_HOSTS = ["wikimedia.org", "wikipedia.org", "openverse.org", "gdeltproject.org", "mastodon.social", "api.github.com"];

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("google-only keyword search", () => {
  const fetchMock = vi.fn();

  beforeAll(async () => {
    const { resetEnvForTests } = await import("@/server/env");
    resetEnvForTests();
    const { boot } = await import("@/server/boot");
    await boot();
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    const { resetDbForTests } = await import("@/server/db");
    await resetDbForTests();
    delete process.env.SERPER_API_KEY;
    const { resetEnvForTests } = await import("@/server/env");
    resetEnvForTests();
  });

  it("uses only Serper for keyword searches and keeps Google ranking", async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) as { q?: string; num?: number; tbs?: string } : {};
      if (url.includes("/images")) {
        expect(body.num).toBe(100);
        expect(body.q).toBe("hugh pool excello");
        if (body.tbs) expect(body.tbs).toBe("isz:l");
        return jsonResponse({
          images: [
            { title: "Hugh Pool Excello 2", imageUrl: "https://img.example/2.jpg", link: "https://studio.example/2", domain: "studio.example" },
            { title: "Hugh Pool Excello 1", imageUrl: "https://img.example/1.jpg", link: "https://studio.example/1", domain: "studio.example" },
          ],
        });
      }
      if (url.includes("/news")) {
        expect(body.num).toBe(10);
        return jsonResponse({ news: [{ title: "Hugh Pool news", link: "https://news.example/hugh", imageUrl: "https://img.example/n.jpg", source: "News" }] });
      }
      if (url.includes("/videos")) {
        expect(body.num).toBe(10);
        return jsonResponse({ videos: [{ title: "Hugh Pool video", link: "https://video.example/hugh", imageUrl: "https://img.example/v.jpg", source: "YouTube" }] });
      }
      if (url.endsWith("/search")) {
        expect(body.num).toBe(10);
        return jsonResponse({ organic: [{ title: "Hugh Pool site", link: "https://hugh.example", snippet: "Excello studio" }] });
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const { runSearch } = await import("./run");
    const events = [];
    for await (const event of runSearch("hugh pool, excello", { skipCache: true })) events.push(event);
    const cards = [...events].reverse().find((event) => event.type === "cards");
    expect(cards?.type).toBe("cards");
    if (cards?.type !== "cards") throw new Error("missing cards");
    expect(cards.cards.map((item) => item.sourceType)).toEqual(["serper-images", "serper-images", "serper-news", "serper-videos", "serper-web"]);
    expect(cards.cards.slice(0, 2).map((item) => item.title)).toEqual(["Hugh Pool Excello 2", "Hugh Pool Excello 1"]);
    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls.every((url) => url.includes("google.serper.dev"))).toBe(true);
    expect(urls.some((url) => FREE_HOSTS.some((host) => url.includes(host)))).toBe(false);
  });

  it("does not cache results that came only from the free sources", async () => {
    const { resetEnvForTests } = await import("@/server/env");
    delete process.env.SERPER_API_KEY;
    resetEnvForTests();
    const { searchCacheKey, runSearch, GOOGLE_OFF } = await import("./run");
    const { requireDb } = await import("@/server/db/holder");
    const { searchCache } = await import("@/server/db/schema");
    const { eq } = await import("drizzle-orm");

    await requireDb().delete(searchCache);
    const events = [];
    for await (const event of runSearch("hugh pool, excello", { skipCache: true })) events.push(event);
    const done = events.find((event) => event.type === "done");
    expect(done?.type === "done" ? done.note : "").toContain(GOOGLE_OFF.missing);
    const cards = [...events].reverse().find((event) => event.type === "cards");
    expect(cards?.type === "cards" ? cards.cards.map((item) => item.title).sort() : []).toEqual(["Hugh Pool"]);
    const [row] = await requireDb().select().from(searchCache).where(eq(searchCache.queryHash, searchCacheKey("hugh pool, excello")));
    expect(row).toBeUndefined();

    process.env.SERPER_API_KEY = "test-serper-key";
    resetEnvForTests();
  });
});
