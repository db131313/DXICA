import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

process.env.DXICA_DATA_DIR = mkdtempSync(path.join(tmpdir(), "dxica-runs-"));

const cardsFor = (query: string) => [
  {
    sourceType: "serper-images",
    externalId: query,
    kind: "image" as const,
    url: `https://example.com/${encodeURIComponent(query)}`,
    title: query,
    by: "studio",
    img: "https://img.example/x.jpg",
    thumb: "",
    ar: 1,
  },
];

describe("overlapping searches", () => {
  beforeAll(async () => {
    vi.resetModules();
    vi.doMock("@/search/run", async () => {
      const actual = await vi.importActual<typeof import("@/search/run")>("@/search/run");
      return {
        ...actual,
        async *runSearch(query: string, options: { signal?: AbortSignal } = {}) {
          yield { type: "status" as const, message: "Searching" };
          if (query === "old query") {
            await new Promise((resolve) => setTimeout(resolve, 80));
            if (options.signal?.aborted) return;
            yield { type: "cards" as const, cards: cardsFor(query), source: "mock" };
            await new Promise((resolve) => setTimeout(resolve, 80));
            if (options.signal?.aborted) return;
            yield { type: "done" as const, reports: [{ name: "mock", ok: true, count: 1 }] };
            return;
          }
          yield { type: "cards" as const, cards: cardsFor(query), source: "mock" };
          if (query === "cut short") return;
          yield { type: "done" as const, reports: [{ name: "mock", ok: true, count: 1 }] };
        },
      };
    });
    const { boot } = await import("./boot");
    await boot();
  });

  afterAll(async () => {
    vi.doUnmock("@/search/run");
    vi.resetModules();
    const { resetDbForTests } = await import("./db");
    await resetDbForTests();
  });

  it("does not save results or status from an older run after a new search starts", async () => {
    const { requireDb } = await import("./db/holder");
    const { items, pages, user } = await import("./db/schema");
    const { searchPage } = await import("./run-search");
    const db = requireDb();
    const now = new Date();
    await db.insert(user).values({ id: "run-owner", name: "R", email: "r@example.com", emailVerified: true, createdAt: now, updatedAt: now });
    await db.insert(pages).values({
      id: "page-run",
      ownerUserId: "run-owner",
      keywords: "old query",
      query: "old query",
      status: "draft",
      layout: "bento",
      design: { layout: "bento", bg: "#123456" },
      styleTouched: true,
      createdAt: now,
      updatedAt: now,
    });

    const first = searchPage("page-run", "old query");
    await new Promise((resolve) => setTimeout(resolve, 20));
    const second = searchPage("page-run", "new query");
    await Promise.all([first, second]);
    await new Promise((resolve) => setTimeout(resolve, 120));

    const rows = await db.select().from(items);
    expect(rows.map((row) => row.title)).toEqual(["new query"]);
    const [page] = await db.select().from(pages);
    expect(page?.searchStatus).toBe("done");
    expect(page?.searchMessage).toContain("1 results");
    expect(page?.layout).toBe("bento");
    expect(page?.styleTouched).toBe(true);
    expect(page?.design).toMatchObject({ layout: "bento", bg: "#123456" });
    expect(rows.some((row) => row.title === "old query")).toBe(false);
  });

  it("stops when another server has started a newer search for the page", async () => {
    const { requireDb } = await import("./db/holder");
    const { items, pages } = await import("./db/schema");
    const { searchPage } = await import("./run-search");
    const db = requireDb();
    const run = searchPage("page-run", "old query");
    await new Promise((resolve) => setTimeout(resolve, 40));
    await db.update(pages).set({ searchRunId: "search-on-another-server", searchMessage: "Theirs" });
    await run;
    const [page] = await db.select().from(pages);
    expect(page?.searchMessage).toBe("Theirs");
    expect((await db.select().from(items)).some((row) => row.title === "old query")).toBe(false);
  });

  it("keeps what was found when the time limit ends a search", async () => {
    const { requireDb } = await import("./db/holder");
    const { pages } = await import("./db/schema");
    const { searchPage } = await import("./run-search");
    await searchPage("page-run", "cut short");
    const [page] = await requireDb().select().from(pages);
    expect(page?.searchStatus).toBe("done");
    expect(page?.searchMessage).toBe("1 results");
  });
});
