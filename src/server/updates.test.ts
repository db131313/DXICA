import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FoundCard } from "@/search/types";

process.env.DXICA_DATA_DIR = mkdtempSync(path.join(tmpdir(), "dxica-updates-"));

const DAY = 86400_000;
const found = vi.hoisted(() => ({ cards: [] as unknown[], ok: true, since: [] as (string | undefined)[] }));

vi.mock("@/search/run", async () => {
  const actual = await vi.importActual<typeof import("@/search/run")>("@/search/run");
  return {
    ...actual,
    async *runSearch(_query: string, options: { since?: string } = {}) {
      found.since.push(options.since);
      if (found.cards.length) yield { type: "cards" as const, cards: found.cards, source: "mock" };
      yield { type: "done" as const, reports: [{ name: "mock", ok: found.ok, count: found.cards.length }] };
    },
  };
});

const picture = (name: string): FoundCard => ({ sourceType: "serper-images", externalId: `https://img.example/${name}.jpg`, kind: "image", url: `https://site.example/${name}`, title: name, by: "site", img: `https://img.example/${name}.jpg`, thumb: "", ar: 1 });
const news = (name: string, sourceType = "serper-news"): FoundCard => ({ sourceType, externalId: `${sourceType}:${name}`, kind: sourceType === "serper-news" ? "news" : "article", url: `https://paper.example/${name}`, title: name, by: "paper", img: "", thumb: "", ar: 1 });

describe("scheduled updates", () => {
  async function tools() {
    const { requireDb } = await import("./db/holder");
    const schema = await import("./db/schema");
    const jobs = await import("./jobs");
    const { saveFoundCards } = await import("./persist");
    return { db: requireDb(), ...schema, ...jobs, saveFoundCards };
  }
  async function page(id: string, set: Record<string, unknown> = {}) {
    const { db, pages } = await tools();
    const old = new Date(Date.now() - 8 * DAY);
    await db.insert(pages).values({ id, ownerUserId: "u", handle: id, keywords: "ocean", query: "ocean", status: "published", plan: "pro", createdAt: old, updatedAt: old, ...set });
  }
  const rows = async (id: string) => {
    const { db, items } = await tools();
    return (await db.select().from(items).where(eq(items.pageId, id))).sort((a, b) => a.sortOrder - b.sortOrder);
  };

  beforeAll(async () => {
    const { boot } = await import("./boot");
    await boot();
    const { db, user } = await tools();
    const now = new Date();
    await db.insert(user).values({ id: "u", name: "U", email: "u@example.com", emailVerified: true, createdAt: now, updatedAt: now });
  });
  beforeEach(() => {
    found.cards = [];
    found.ok = true;
    found.since = [];
  });
  afterAll(async () => {
    const { resetDbForTests } = await import("./db");
    await resetDbForTests();
  });

  it("runs weekly, every two weeks, monthly or not at all", async () => {
    await page("due-week");
    await page("due-two", { refreshEvery: "2weeks" });
    await page("due-month", { refreshEvery: "month" });
    await page("due-off", { refreshEvery: "off" });
    await page("due-free", { plan: "free" });
    const { listDuePages } = await tools();
    const due = async (days: number) => (await listDuePages(Date.now() + days * DAY)).map((row) => row.id).filter((id) => id.startsWith("due-")).sort();
    expect(await due(-2)).toEqual([]);
    expect(await due(0)).toEqual(["due-week"]);
    expect(await due(7)).toEqual(["due-two", "due-week"]);
    expect(await due(24)).toEqual(["due-month", "due-two", "due-week"]);
  });

  it("adds new cards in front, marks them as new and leaves the rest alone", async () => {
    await page("add");
    const { saveFoundCards, refreshPublishedPage, db, pages } = await tools();
    await saveFoundCards("add", [picture("a"), picture("b")], "replace");
    found.cards = [picture("b"), picture("c"), picture("d")];
    expect(await refreshPublishedPage("add")).toEqual({ skipped: false });
    const after = await rows("add");
    expect(after.map((row) => row.title)).toEqual(["c", "d", "a", "b"]);
    expect(after.map((row) => Boolean(row.arrivedAt))).toEqual([true, true, false, false]);
    expect(found.since).toEqual(["qdr:w2"]);
    const [saved] = await db.select().from(pages).where(eq(pages.id, "add"));
    expect(saved?.searchMessage).toBe("2 new cards");
    expect(await refreshPublishedPage("add")).toEqual({ skipped: true });
  });

  it("never brings a deleted card back, even from another source or a repeated search", async () => {
    await page("trash");
    const { saveFoundCards, refreshPublishedPage, db, items } = await tools();
    const { clearCards } = await import("./persist");
    await saveFoundCards("trash", [picture("a"), news("story")], "replace");
    await db.update(items).set({ trashedAt: new Date() }).where(eq(items.pageId, "trash"));
    found.cards = [picture("a"), news("story"), news("story", "serper-web")];
    await refreshPublishedPage("trash");
    await clearCards("trash", false);
    await saveFoundCards("trash", found.cards as FoundCard[], "replace");
    const after = await rows("trash");
    expect(after).toHaveLength(2);
    expect(after.every((row) => row.trashedAt)).toBe(true);
    await clearCards("trash", true);
    expect(await rows("trash")).toHaveLength(0);
  });

  it("keeps deleted and waiting cards away from visitors", async () => {
    await page("ask", { approveNewItems: true });
    const { saveFoundCards, refreshPublishedPage, db, items } = await tools();
    const { getPublishedByHandle, newCardsFor } = await import("./dal/pages");
    await saveFoundCards("ask", [picture("a"), picture("gone")], "replace");
    await db.update(items).set({ trashedAt: new Date() }).where(eq(items.title, "gone"));
    found.cards = [picture("waiting")];
    await refreshPublishedPage("ask");
    expect((await rows("ask")).find((row) => row.title === "waiting")?.pendingApproval).toBe(true);
    expect((await getPublishedByHandle("ask"))?.items.map((row) => row.title)).toEqual(["a"]);
    expect(await newCardsFor({ kind: "user", userId: "u", email: "u@example.com" })).not.toBeNull();
  });

  it("waits a day before trying again when no source answers", async () => {
    await page("down");
    const { refreshPublishedPage, listDuePages } = await tools();
    found.ok = false;
    expect(await refreshPublishedPage("down")).toEqual({ skipped: false, kept: true });
    expect((await listDuePages()).some((row) => row.id === "down")).toBe(false);
    expect((await listDuePages(Date.now() + 1.1 * DAY)).some((row) => row.id === "down")).toBe(true);
  });

  it("updates a page once when two workers start together, and adds 20 cards at most", async () => {
    await page("twice");
    const { refreshPublishedPage } = await tools();
    found.cards = Array.from({ length: 30 }, (_, i) => picture(`n${i}`));
    const both = await Promise.all([refreshPublishedPage("twice"), refreshPublishedPage("twice")]);
    expect(both.filter((row) => row.skipped)).toHaveLength(1);
    expect(found.since).toHaveLength(1);
    expect(await rows("twice")).toHaveLength(20);
  });
});
