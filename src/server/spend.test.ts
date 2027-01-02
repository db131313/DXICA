import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

process.env.DXICA_DATA_DIR = mkdtempSync(path.join(tmpdir(), "dxica-spend-"));
vi.mock("@/search/images", async () => ({ ...(await vi.importActual<object>("@/search/images")), prepareCardImage: async (card: unknown) => ({ card, replace: false }), enrichCardImage: async (card: unknown) => card }));
vi.mock("@/search/keyless", async () => {
  const actual = await vi.importActual<object>("@/search/keyless");
  const none = async () => [];
  return { ...actual, searchWikimedia: async () => [{ sourceType: "wikimedia", externalId: "w", kind: "image", url: "https://c.example/ocean", title: "ocean", by: "", img: "https://c.example/o.jpg", thumb: "", ar: 1 }], searchWikipediaImages: none, searchOpenverse: none, searchGdelt: none, searchMastodon: none };
});

describe("spending", () => {
  const fetchMock = vi.fn();
  const load = async () => ({ ...(await import("./spend")), ...(await import("@/search/run")), db: (await import("./db/holder")).requireDb(), ...(await import("./db/schema")) });
  const setBudget = async (usd?: string) => {
    if (usd === undefined) delete process.env.SCRAPE_MONTHLY_BUDGET_USD;
    else process.env.SCRAPE_MONTHLY_BUDGET_USD = usd;
    (await import("./env")).resetEnvForTests();
  };
  const search = async (query: string, options = {}) => {
    const { runSearch } = await load();
    const events = [];
    for await (const event of runSearch(query, options)) events.push(event);
    const last = [...events].reverse().find((event) => event.type === "cards");
    const end = events.at(-1);
    return { cards: last?.type === "cards" ? last.cards : [], note: end?.type === "done" ? end.note ?? "" : "" };
  };

  beforeAll(async () => {
    process.env.SERPER_API_KEY = "k";
    await (await import("./boot")).boot();
  });
  beforeEach(async () => {
    await setBudget();
    const { db, scrapeRuns, searchCache } = await load();
    await db.delete(scrapeRuns);
    await db.delete(searchCache);
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    delete process.env.SERPER_API_KEY;
    await setBudget();
    await (await import("./db")).resetDbForTests();
  });
  const google = (extra = {}) => fetchMock.mockImplementation(async (url: string) => Response.json({ ...(url.endsWith("/news") ? { news: [{ title: "ocean news", link: "https://n.example/1" }] } : {}), ...extra }));

  it("allows 10 dollars a month unless told otherwise, and ignores nonsense", async () => {
    const { monthlyBudgetUsd } = await import("./env");
    expect(monthlyBudgetUsd()).toBe(10);
    await setBudget("25");
    expect(monthlyBudgetUsd()).toBe(25);
    await setBudget("0");
    expect(monthlyBudgetUsd()).toBe(0);
    await setBudget("-3");
    expect(monthlyBudgetUsd()).toBe(10);
  });

  it("counts every Serper request of one search, with picture requests at two credits", async () => {
    google();
    await search("ocean");
    const sent = fetchMock.mock.calls.map(([url]) => String(url));
    const { spentThisMonth } = await load();
    expect(await spentThisMonth()).toBeCloseTo(sent.reduce((sum, url) => sum + (url.endsWith("/images") ? 0.002 : 0.001), 0), 6);
    expect(sent.length).toBeGreaterThan(3);
  });

  it("uses the credits Serper reports", async () => {
    google({ credits: 3 });
    await search("ocean");
    expect(await (await load()).spentThisMonth()).toBeCloseTo(fetchMock.mock.calls.length * 0.003, 6);
  });

  it("counts requests that fail or are stopped, but not ones Serper refuses for lack of credits", async () => {
    const { spentThisMonth, paidRequest, db, scrapeRuns } = await load();
    await expect(paidRequest("serper", 0.002, async () => { throw new Error("stopped"); })).rejects.toThrow("stopped");
    expect(await spentThisMonth()).toBeCloseTo(0.002, 6);
    await db.delete(scrapeRuns);
    fetchMock.mockImplementation(async () => new Response("Not enough credits", { status: 400 }));
    await search("ocean");
    expect(await spentThisMonth()).toBe(0);
  });

  it("starts again each month", async () => {
    const { spentThisMonth, db, scrapeRuns } = await load();
    await db.insert(scrapeRuns).values({ id: "old", status: "ok", costUsd: 9, startedAt: new Date("2026-12-31T23:59:00Z") });
    expect(await spentThisMonth(new Date("2027-01-15T00:00:00Z"))).toBe(0);
  });

  it("never passes the budget, even with many requests at once", async () => {
    await setBudget("0.005");
    const { paidRequest, spentThisMonth } = await load();
    const send = vi.fn(async () => "ok");
    await Promise.allSettled(Array.from({ length: 20 }, () => paidRequest("serper", 0.001, send)));
    expect(send.mock.calls.length).toBeLessThanOrEqual(5);
    expect(await spentThisMonth()).toBeLessThanOrEqual(0.005001);
  });

  it("keeps working without paying once the budget is used up", async () => {
    google();
    await search("ocean");
    const { db, searchCache } = await load();
    await db.update(searchCache).set({ createdAt: new Date(Date.now() - 90 * 86400_000) });
    await setBudget("0");
    fetchMock.mockClear();
    expect((await search("ocean")).cards.map((card) => card.title)).toContain("ocean news"); // Saved, however old.
    await db.delete(searchCache);
    const fresh = await search("ocean");
    expect(fresh.cards.map((card) => card.sourceType)).toEqual(["wikimedia"]);
    expect(fresh.note).toContain("Monthly search budget reached");
    expect((await search("ocean", { since: "qdr:w", skipCache: true })).cards).toEqual([]); // An update waits.
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
