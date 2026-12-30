import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

process.env.DXICA_DATA_DIR = mkdtempSync(path.join(tmpdir(), "dxica-first-"));
process.env.SERPER_API_KEY = "test-serper-key";

vi.mock("./images", () => ({
  enrichCardImage: async (card: object) => {
    await new Promise((resolve) => setTimeout(resolve, 60));
    return { ...card, img: "/api/uploads/big.webp", width: 1600, height: 900 };
  },
  prepareCardImage: async (card: { title: string }) => {
    // One site never answers in time. It must not hold back or remove the others.
    await new Promise((resolve) => setTimeout(resolve, card.title === "Picture 0" ? 1500 : 20));
    return card.title === "Picture 0" ? { card, replace: true } : { card: { ...card, img: "/api/uploads/copy.webp" }, replace: false };
  },
}));

describe("what a search shows first", () => {
  beforeAll(async () => {
    const { resetEnvForTests } = await import("@/server/env");
    resetEnvForTests();
    const { boot } = await import("@/server/boot");
    await boot();
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    const { resetDbForTests } = await import("@/server/db");
    await resetDbForTests();
    delete process.env.SERPER_API_KEY;
    const { resetEnvForTests } = await import("@/server/env");
    resetEnvForTests();
  });

  it("never shows Google's small previews, and still finishes when a site is slow", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.includes("/images")
        ? { images: Array.from({ length: 30 }, (_, i) => ({ title: `Picture ${i}`, link: `https://site.example/${i}`, imageUrl: `https://img.example/${i}.jpg`, imageWidth: i % 3 === 2 ? 190 : 1800, imageHeight: i % 3 === 2 ? 140 : 1200 })) }
        : url.includes("/news")
          ? { news: [{ title: "Story", link: "https://news.example/a", imageUrl: "https://tbn.example/small.jpg", source: "News" }] }
          : {};
      return new Response(JSON.stringify(body), { status: 200 });
    });
    const { runSearch } = await import("./run");
    let done = false;
    let last: string[] = [];
    for await (const event of runSearch("quiet harbour", { skipCache: true })) {
      if (event.type === "done") done = true;
      if (event.type !== "cards") continue;
      last = event.cards.map((card) => card.title);
      for (const card of event.cards) {
        expect(card.img, card.title).not.toContain("tbn.example");
        expect(Math.max(card.width ?? 0, card.height ?? 0), card.title).toBeGreaterThanOrEqual(800);
      }
    }
    expect(done).toBe(true);
    expect(last).toContain("Story");
    expect(last).toContain("Picture 1");
  });
});
