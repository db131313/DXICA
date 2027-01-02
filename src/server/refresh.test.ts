import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.env.DXICA_DATA_DIR = mkdtempSync(path.join(tmpdir(), "dxica-refresh-"));

describe("refresh keeps user work", () => {
  beforeAll(async () => {
    const { boot } = await import("./boot");
    await boot();
  });
  afterAll(async () => {
    const { resetDbForTests } = await import("./db");
    await resetDbForTests();
  });

  it("does not bring a hidden card back or drop an edit", async () => {
    const { requireDb } = await import("./db/holder");
    const { items, pages, user } = await import("./db/schema");
    const { saveFoundCards } = await import("./persist");
    const db = requireDb();
    const now = new Date();
    await db.insert(user).values({ id: "owner", name: "O", email: "o@example.com", emailVerified: true, createdAt: now, updatedAt: now });
    await db.insert(pages).values({ id: "page-1", ownerUserId: "owner", keywords: "ocean", query: "ocean", status: "published", plan: "pro", createdAt: now, updatedAt: now });
    await saveFoundCards("page-1", [{ sourceType: "wikimedia", externalId: "a", kind: "image", url: "https://example.com/a", title: "A", by: "Wiki", img: "https://example.com/a.jpg", thumb: "", ar: 1 }], "refresh");
    const [row] = await db.select().from(items);
    await db.update(items).set({ hidden: true, overrides: { title: "Kept" } }).where((await import("drizzle-orm")).eq(items.id, row!.id));
    await saveFoundCards("page-1", [{ sourceType: "wikimedia", externalId: "a", kind: "image", url: "https://example.com/a", title: "New title", by: "Wiki", img: "https://example.com/a.jpg", thumb: "", ar: 1 }], "refresh");
    const [after] = await db.select().from(items);
    expect(after?.hidden).toBe(true);
    expect((after?.overrides as { title?: string }).title).toBe("Kept");
  });

  it("keeps both pictures when one page appears twice in a search", async () => {
    const { requireDb } = await import("./db/holder");
    const { items, pages, user } = await import("./db/schema");
    const { saveFoundCards } = await import("./persist");
    const db = requireDb();
    const now = new Date();
    await db.insert(user).values({ id: "owner-dup", name: "O", email: "dup@example.com", emailVerified: true, createdAt: now, updatedAt: now });
    await db.insert(pages).values({ id: "page-dup", ownerUserId: "owner-dup", keywords: "cj hendry", query: "cj hendry", status: "draft", plan: "free", createdAt: now, updatedAt: now });
    const page = "https://example.com/cj-hendry";
    await saveFoundCards("page-dup", [
      { sourceType: "serper-images", externalId: "https://img.example/one.jpg", kind: "image", url: page, title: "One", by: "example.com", img: "https://img.example/one.jpg", thumb: "", ar: 1 },
      { sourceType: "serper-images", externalId: "https://img.example/two.jpg", kind: "image", url: page, title: "Two", by: "example.com", img: "https://img.example/two.jpg", thumb: "", ar: 1 },
      { sourceType: "serper-images", externalId: "https://img.example/one.jpg", kind: "image", url: page, title: "One again", by: "example.com", img: "https://img.example/one.jpg", thumb: "", ar: 1 },
    ], "replace");
    const rows = await db.select().from(items);
    expect(rows.filter((row) => row.pageId === "page-dup")).toHaveLength(2);
    expect(rows.find((row) => row.externalId === "https://img.example/one.jpg")?.title).toBe("One again");
  });

  it("does not schedule a free published page", async () => {
    const { requireDb } = await import("./db/holder");
    const { pages, user } = await import("./db/schema");
    const { listDuePages, refreshPublishedPage } = await import("./jobs");
    const db = requireDb();
    const now = new Date();
    await db.insert(user).values({ id: "free-owner", name: "F", email: "f@example.com", emailVerified: true, createdAt: now, updatedAt: now });
    await db.insert(pages).values({ id: "page-free", ownerUserId: "free-owner", keywords: "ocean", query: "ocean", status: "published", plan: "free", createdAt: now, updatedAt: now });
    const due = await listDuePages();
    expect(due.some((page) => page.id === "page-free")).toBe(false);
    expect(await refreshPublishedPage("page-free")).toEqual({ skipped: true });
  });
});
