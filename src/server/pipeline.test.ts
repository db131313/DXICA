import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

process.env.DXICA_DATA_DIR = mkdtempSync(path.join(tmpdir(), "dxica-pipe-"));

describe("pipeline", () => {
  it("keeps overrides after a refresh and leaves items when a source is empty", async () => {
    const { boot } = await import("./boot");
    await boot();
    const { createDraftPage, updateItemOverrides } = await import("./dal/pages");
    const { runPageSearch, runSource } = await import("./pipeline");
    const { requireDb } = await import("./db/holder");
    const { items, sources } = await import("./db/schema");
    const owner = { kind: "draft" as const, token: "t", tokenHash: "pipe-hash" };
    const created = await createDraftPage({ keywords: "Refresh Case", owner });
    await runPageSearch(created.pageId);
    const db = requireDb();
    const rows = await db.select().from(items).where(eq(items.pageId, created.pageId));
    expect(rows.length).toBeGreaterThan(0);
    const first = rows[0]!;
    await updateItemOverrides(created.pageId, first.id, owner, { title: "Edited title", hidden: true });
    await runSource(created.sourceId);
    const [again] = await db.select().from(items).where(eq(items.id, first.id));
    expect((again?.overrides as { title?: string }).title).toBe("Edited title");
    expect((again?.overrides as { hidden?: boolean }).hidden).toBe(true);

    const before = (await db.select().from(items).where(eq(items.pageId, created.pageId))).length;
    await db.update(sources).set({ sourceType: "rss", url: "https://127.0.0.1/feed" }).where(eq(sources.id, created.sourceId));
    await runSource(created.sourceId);
    const after = (await db.select().from(items).where(eq(items.pageId, created.pageId))).length;
    expect(after).toBe(before);
  });

  it("leaves the page intact when a source returns nothing", async () => {
    const { createDraftPage } = await import("./dal/pages");
    const { runPageSearch, runSource } = await import("./pipeline");
    const { requireDb } = await import("./db/holder");
    const { items, sources } = await import("./db/schema");
    const { newId } = await import("./ids");
    const owner = { kind: "draft" as const, token: "empty", tokenHash: "empty-hash" };
    const created = await createDraftPage({ keywords: "Empty Case", owner });
    await runPageSearch(created.pageId);
    const db = requireDb();
    const before = await db.select().from(items).where(eq(items.pageId, created.pageId));
    expect(before.length).toBeGreaterThan(0);
    const sourceId = newId("src");
    await db.insert(sources).values({
      id: sourceId,
      pageId: created.pageId,
      sourceType: "github",
      input: "empty-source",
      handle: "empty-source",
      url: "https://github.com/empty-source",
      createdAt: new Date(),
    });
    await runSource(sourceId);
    const after = await db.select().from(items).where(eq(items.pageId, created.pageId));
    expect(after.length).toBe(before.length);
    expect(after.map((row) => row.id).sort()).toEqual(before.map((row) => row.id).sort());
  });
});
