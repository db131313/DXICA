import { and, desc, eq } from "drizzle-orm";
import { requireDb } from "../db/holder";
import { blocks, items, pages, pageVersions, sources } from "../db/schema";
import { newId } from "../ids";
import { ownsPage, type Owner } from "../owner";

export async function getOwnedPage(pageId: string, owner: Owner) {
  const db = requireDb();
  const [page] = await db.select().from(pages).where(eq(pages.id, pageId));
  if (!page || !ownsPage(page, owner)) return null;
  return page;
}

export async function getPageBundle(pageId: string, owner: Owner) {
  const page = await getOwnedPage(pageId, owner);
  if (!page) return null;
  const db = requireDb();
  const pageItems = await db.select().from(items).where(eq(items.pageId, pageId));
  const pageBlocks = await db.select().from(blocks).where(eq(blocks.pageId, pageId));
  const pageSources = await db.select().from(sources).where(eq(sources.pageId, pageId));
  return { page, items: pageItems, blocks: pageBlocks.sort((a, b) => a.sortOrder - b.sortOrder), sources: pageSources };
}

export async function createDraftPage(input: { keywords: string; owner: Owner }) {
  const db = requireDb();
  const now = new Date();
  const id = newId("page");
  await db.insert(pages).values({
    id,
    ownerUserId: input.owner.kind === "user" ? input.owner.userId : null,
    draftTokenHash: input.owner.kind === "draft" ? input.owner.tokenHash : null,
    keywords: input.keywords,
    kind: "keyword",
    status: "draft",
    layout: "magazine",
    themeId: "swiss",
    design: { themeId: "swiss", layout: "magazine", page: {}, types: {}, blocks: {} },
    profile: { name: input.keywords, bio: "" },
    searchStatus: "running",
    searchMessage: "Searching",
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(blocks).values({
    id: newId("blk"),
    pageId: id,
    type: "header",
    sortOrder: 0,
    content: {},
    styles: {},
    createdAt: now,
  });
  await db.insert(blocks).values({
    id: newId("blk"),
    pageId: id,
    type: "feed",
    rule: { kind: "latest", limit: 24 },
    sortOrder: 1,
    content: {},
    styles: {},
    createdAt: now,
  });
  const sourceId = newId("src");
  await db.insert(sources).values({
    id: sourceId,
    pageId: id,
    sourceType: "keyword",
    input: input.keywords,
    createdAt: now,
  });
  return { pageId: id, sourceId };
}

export async function updatePageDesign(pageId: string, owner: Owner, patch: Partial<typeof pages.$inferInsert>) {
  const page = await getOwnedPage(pageId, owner);
  if (!page) return null;
  const db = requireDb();
  await db.update(pages).set({ ...patch, updatedAt: new Date() }).where(eq(pages.id, pageId));
  return getOwnedPage(pageId, owner);
}

export async function getOwnedSource(pageId: string, sourceId: string, owner: Owner) {
  if (!(await getOwnedPage(pageId, owner))) return null;
  const db = requireDb();
  const [row] = await db.select().from(sources).where(and(eq(sources.id, sourceId), eq(sources.pageId, pageId)));
  return row ?? null;
}

export async function getOwnedItem(pageId: string, itemId: string, owner: Owner) {
  if (!(await getOwnedPage(pageId, owner))) return null;
  const db = requireDb();
  const [row] = await db.select().from(items).where(and(eq(items.id, itemId), eq(items.pageId, pageId)));
  return row ?? null;
}

export async function getOwnedBlock(pageId: string, blockId: string, owner: Owner) {
  if (!(await getOwnedPage(pageId, owner))) return null;
  const db = requireDb();
  const [row] = await db.select().from(blocks).where(and(eq(blocks.id, blockId), eq(blocks.pageId, pageId)));
  return row ?? null;
}

export async function getOwnedDomain(pageId: string, domainId: string, owner: Owner) {
  if (!(await getOwnedPage(pageId, owner))) return null;
  const db = requireDb();
  const { domains } = await import("../db/schema");
  const [row] = await db.select().from(domains).where(and(eq(domains.id, domainId), eq(domains.pageId, pageId)));
  return row ?? null;
}

export async function updateItemOverrides(pageId: string, itemId: string, owner: Owner, overrides: Record<string, unknown>) {
  const page = await getOwnedPage(pageId, owner);
  if (!page) return null;
  const db = requireDb();
  const [item] = await db.select().from(items).where(and(eq(items.id, itemId), eq(items.pageId, pageId)));
  if (!item) return null;
  const next = { ...(item.overrides as Record<string, unknown>), ...overrides };
  await db.update(items).set({ overrides: next, updatedAt: new Date() }).where(eq(items.id, itemId));
  return next;
}

export async function claimDraft(pageId: string, draftHash: string, userId: string) {
  const db = requireDb();
  const [page] = await db.select().from(pages).where(eq(pages.id, pageId));
  if (!page || page.draftTokenHash !== draftHash || page.ownerUserId) return null;
  await db.update(pages).set({ ownerUserId: userId, draftTokenHash: null, updatedAt: new Date() }).where(eq(pages.id, pageId));
  return pageId;
}

export async function listVersions(pageId: string, owner: Owner) {
  const page = await getOwnedPage(pageId, owner);
  if (!page) return [];
  const db = requireDb();
  return db.select().from(pageVersions).where(eq(pageVersions.pageId, pageId)).orderBy(desc(pageVersions.createdAt));
}

export async function latestDraftFor(owner: Owner) {
  const db = requireDb();
  const rows = await db.select().from(pages).orderBy(desc(pages.updatedAt));
  return rows.find((page) => ownsPage(page, owner) && page.status === "draft") ?? null;
}

export async function restoreVersion(pageId: string, versionId: string, owner: Owner) {
  const page = await getOwnedPage(pageId, owner);
  if (!page) return null;
  const db = requireDb();
  const [version] = await db.select().from(pageVersions).where(and(eq(pageVersions.id, versionId), eq(pageVersions.pageId, pageId)));
  if (!version) return null;
  const snapshot = version.snapshot as { design?: unknown; layout?: string; themeId?: string; customCss?: string; hideBadge?: boolean };
  await db
    .update(pages)
    .set({
      design: (snapshot.design ?? page.design) as Record<string, unknown>,
      layout: snapshot.layout ?? page.layout,
      themeId: snapshot.themeId ?? page.themeId,
      customCss: snapshot.customCss ?? page.customCss,
      hideBadge: snapshot.hideBadge ?? page.hideBadge,
      publishedVersionId: version.id,
      updatedAt: new Date(),
    })
    .where(eq(pages.id, pageId));
  return version;
}

export async function liveDomainForPage(pageId: string) {
  const db = requireDb();
  const { domains } = await import("../db/schema");
  const [row] = await db.select().from(domains).where(eq(domains.pageId, pageId));
  return row?.status === "live" ? row.domain : null;
}

export async function getPublishedByHandle(handle: string) {
  const db = requireDb();
  const [page] = await db.select().from(pages).where(eq(pages.handle, handle));
  if (!page || page.status !== "published") return null;
  const pageItems = await db.select().from(items).where(eq(items.pageId, page.id));
  const pageBlocks = await db.select().from(blocks).where(eq(blocks.pageId, page.id));
  const [version] = page.publishedVersionId
    ? await db.select().from(pageVersions).where(eq(pageVersions.id, page.publishedVersionId))
    : [];
  return { page, items: pageItems, blocks: pageBlocks.sort((a, b) => a.sortOrder - b.sortOrder), version };
}

export async function getPublishedByDomain(domain: string) {
  const db = requireDb();
  const { domains } = await import("../db/schema");
  const [row] = await db.select().from(domains).where(eq(domains.domain, domain));
  if (!row || row.status !== "live") return null;
  const [page] = await db.select().from(pages).where(eq(pages.id, row.pageId));
  if (!page?.handle) return null;
  return getPublishedByHandle(page.handle);
}
