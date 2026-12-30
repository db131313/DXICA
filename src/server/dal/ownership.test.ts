import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.env.DXICA_DATA_DIR = mkdtempSync(path.join(tmpdir(), "dxica-"));

describe("ownership", () => {
  beforeAll(async () => {
    const { boot } = await import("../boot");
    await boot();
  });

  afterAll(async () => {
    const { resetDbForTests } = await import("../db");
    await resetDbForTests();
  });

  it("stops user A from reading user B's page", async () => {
    const { createDraftPage, getOwnedPage, getPageBundle } = await import("./pages");
    const a = { kind: "user" as const, userId: "user-a", email: "a@example.com" };
    const b = { kind: "user" as const, userId: "user-b", email: "b@example.com" };
    const { requireDb } = await import("../db/holder");
    const { user } = await import("../db/schema");
    const db = requireDb();
    const now = new Date();
    await db.insert(user).values([
      { id: "user-a", name: "A", email: "a@example.com", emailVerified: true, createdAt: now, updatedAt: now },
      { id: "user-b", name: "B", email: "b@example.com", emailVerified: true, createdAt: now, updatedAt: now },
    ]);
    const created = await createDraftPage({ keywords: "Alpha", owner: a });
    expect(await getOwnedPage(created.pageId, a)).toBeTruthy();
    expect(await getOwnedPage(created.pageId, b)).toBeNull();
    expect(await getPageBundle(created.pageId, b)).toBeNull();
  });

  it("stops one anonymous draft from opening another", async () => {
    const { createDraftPage, getOwnedPage } = await import("./pages");
    const one = { kind: "draft" as const, token: "one", tokenHash: "hash-one" };
    const two = { kind: "draft" as const, token: "two", tokenHash: "hash-two" };
    const created = await createDraftPage({ keywords: "Beta", owner: one });
    expect(await getOwnedPage(created.pageId, one)).toBeTruthy();
    expect(await getOwnedPage(created.pageId, two)).toBeNull();
  });

  it("stops user A from reading or changing user B's source, item, block, or domain", async () => {
    const { createDraftPage, getOwnedBlock, getOwnedDomain, getOwnedItem, getOwnedSource, updateItemOverrides, updatePageDesign } = await import("./pages");
    const { requireDb } = await import("../db/holder");
    const { blocks, domains, items, sources, user } = await import("../db/schema");
    const { newId } = await import("../ids");
    const db = requireDb();
    const now = new Date();
    await db.insert(user).values([
      { id: "user-c", name: "C", email: "c@example.com", emailVerified: true, createdAt: now, updatedAt: now },
      { id: "user-d", name: "D", email: "d@example.com", emailVerified: true, createdAt: now, updatedAt: now },
    ]);
    const owner = { kind: "user" as const, userId: "user-c", email: "c@example.com" };
    const stranger = { kind: "user" as const, userId: "user-d", email: "d@example.com" };
    const created = await createDraftPage({ keywords: "Owned", owner });
    const [source] = await db.select().from(sources).where((await import("drizzle-orm")).eq(sources.pageId, created.pageId));
    const [block] = await db.select().from(blocks).where((await import("drizzle-orm")).eq(blocks.pageId, created.pageId));
    const itemId = newId("item");
    await db.insert(items).values({
      id: itemId,
      pageId: created.pageId,
      sourceId: source!.id,
      sourceType: "keyword",
      externalId: "owned-1",
      kind: "article",
      url: "https://example.com/owned",
      canonicalUrl: "https://example.com/owned",
      title: "Owned item",
      media: [],
      createdAt: now,
      updatedAt: now,
    });
    const domainId = newId("dom");
    await db.insert(domains).values({
      id: domainId,
      pageId: created.pageId,
      domain: "owned.example",
      status: "pending",
      dnsRecords: [],
      createdAt: now,
    });

    expect(await getOwnedSource(created.pageId, source!.id, owner)).toBeTruthy();
    expect(await getOwnedSource(created.pageId, source!.id, stranger)).toBeNull();
    expect(await getOwnedItem(created.pageId, itemId, stranger)).toBeNull();
    expect(await getOwnedBlock(created.pageId, block!.id, stranger)).toBeNull();
    expect(await getOwnedDomain(created.pageId, domainId, stranger)).toBeNull();
    expect(await updateItemOverrides(created.pageId, itemId, stranger, { title: "Stolen" })).toBeNull();
    expect(await updatePageDesign(created.pageId, stranger, { keywords: "Stolen" })).toBeNull();
    const [unchanged] = await db.select().from(items).where((await import("drizzle-orm")).eq(items.id, itemId));
    expect((unchanged?.overrides as { title?: string } | null)?.title).toBeUndefined();
  });
});
