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
});
