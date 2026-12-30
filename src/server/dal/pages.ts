import { and, desc, eq } from "drizzle-orm";
import { requireDb } from "../db/holder";
import { domains, items, pages, sources } from "../db/schema";
import { newId } from "../ids";
import { ownsPage, type Owner } from "../owner";
import { defaultDesign } from "@/styles/registry";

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
  const pageSources = await db.select().from(sources).where(eq(sources.pageId, pageId));
  return {
    page,
    items: pageItems.sort((a, b) => a.sortOrder - b.sortOrder),
    sources: pageSources,
  };
}

export async function createDraftPage(input: { query: string; owner: Owner }) {
  const db = requireDb();
  const now = new Date();
  const id = newId("page");
  await db.insert(pages).values({
    id,
    ownerUserId: input.owner.kind === "user" ? input.owner.userId : null,
    draftTokenHash: input.owner.kind === "draft" ? input.owner.tokenHash : null,
    keywords: input.query,
    query: input.query,
    pageTitle: input.query,
    kind: "search",
    status: "draft",
    layout: "rows",
    themeId: "dxica",
    design: defaultDesign() as unknown as Record<string, unknown>,
    searchStatus: "running",
    searchMessage: "Searching",
    createdAt: now,
    updatedAt: now,
  });
  const sourceId = newId("src");
  await db.insert(sources).values({
    id: sourceId,
    pageId: id,
    sourceType: "search",
    input: input.query,
    createdAt: now,
  });
  return { pageId: id, sourceId };
}

export async function updatePageDesign(pageId: string, owner: Owner, patch: Partial<typeof pages.$inferInsert>) {
  const page = await getOwnedPage(pageId, owner);
  if (!page) return null;
  await requireDb().update(pages).set({ ...patch, updatedAt: new Date() }).where(eq(pages.id, pageId));
  return getOwnedPage(pageId, owner);
}

export async function getOwnedSource(pageId: string, sourceId: string, owner: Owner) {
  if (!(await getOwnedPage(pageId, owner))) return null;
  const [row] = await requireDb().select().from(sources).where(and(eq(sources.id, sourceId), eq(sources.pageId, pageId)));
  return row ?? null;
}

export async function getOwnedItem(pageId: string, itemId: string, owner: Owner) {
  if (!(await getOwnedPage(pageId, owner))) return null;
  const [row] = await requireDb().select().from(items).where(and(eq(items.id, itemId), eq(items.pageId, pageId)));
  return row ?? null;
}

export async function getOwnedDomain(pageId: string, domainId: string, owner: Owner) {
  if (!(await getOwnedPage(pageId, owner))) return null;
  const [row] = await requireDb().select().from(domains).where(and(eq(domains.id, domainId), eq(domains.pageId, pageId)));
  return row ?? null;
}

export async function updateItemOverrides(pageId: string, itemId: string, owner: Owner, overrides: Record<string, unknown>) {
  const item = await getOwnedItem(pageId, itemId, owner);
  if (!item) return null;
  const next = { ...(item.overrides as Record<string, unknown>), ...overrides };
  await requireDb().update(items).set({ overrides: next, updatedAt: new Date() }).where(eq(items.id, itemId));
  return next;
}

export async function claimDraft(pageId: string, draftHash: string, userId: string) {
  const db = requireDb();
  const [page] = await db.select().from(pages).where(eq(pages.id, pageId));
  if (!page || page.draftTokenHash !== draftHash || page.ownerUserId) return null;
  await db.update(pages).set({ ownerUserId: userId, draftTokenHash: null, updatedAt: new Date() }).where(eq(pages.id, pageId));
  return pageId;
}

export async function latestDraftFor(owner: Owner) {
  const db = requireDb();
  const rows = await db.select().from(pages).orderBy(desc(pages.updatedAt));
  return rows.find((page) => ownsPage(page, owner) && page.status === "draft") ?? null;
}

export async function latestOwnedPage(owner: Owner) {
  const db = requireDb();
  const rows = await db.select().from(pages).orderBy(desc(pages.updatedAt));
  return rows.find((page) => ownsPage(page, owner)) ?? null;
}

export async function getPublishedByHandle(handle: string) {
  const db = requireDb();
  const [page] = await db.select().from(pages).where(eq(pages.handle, handle));
  if (!page || page.status !== "published") return null;
  const pageItems = await db.select().from(items).where(eq(items.pageId, page.id));
  return { page, items: pageItems.sort((a, b) => a.sortOrder - b.sortOrder) };
}

export async function getPublishedByDomain(domain: string) {
  const db = requireDb();
  const [row] = await db.select().from(domains).where(eq(domains.domain, domain));
  if (!row || row.status !== "live") return null;
  const [page] = await db.select().from(pages).where(eq(pages.id, row.pageId));
  if (!page?.handle || page.status !== "published") return null;
  return getPublishedByHandle(page.handle);
}

export async function liveDomainForPage(pageId: string) {
  const [row] = await requireDb().select().from(domains).where(eq(domains.pageId, pageId));
  return row?.status === "live" ? row.domain : null;
}
