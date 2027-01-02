import { and, eq, isNull } from "drizzle-orm";
import { LIMITS } from "@/config/limits";
import { requireDb } from "./db/holder";
import { items, pages } from "./db/schema";
import { newId } from "./ids";
import type { FoundCard } from "@/search/types";

/** A found card is known by its source and id. Everything except a picture is also known by its address, whichever source returns it. */
function addressOf(sourceType: string, kind: string, url: string): string {
  return kind === "image" || sourceType === "serper-images" ? "" : url.replace(/^https?:\/\/(www\.)?/i, "").replace(/[#?].*$/, "").replace(/\/$/, "").toLowerCase() + (url.match(/[?&](v|id|p)=[^&#]+/i)?.[0] ?? "");
}

/** Removes a page's cards before a new search. Deleted cards are remembered, unless the search is for something else. */
export async function clearCards(pageId: string, forgetDeleted: boolean) {
  await requireDb().delete(items).where(forgetDeleted ? eq(items.pageId, pageId) : and(eq(items.pageId, pageId), isNull(items.trashedAt)));
}

/** Saves search results and returns how many cards were added. A refresh adds only a few, in front, and marks them as new. */
export async function saveFoundCards(pageId: string, cards: FoundCard[], mode: "replace" | "refresh", options: { ask?: boolean; /** The owner just asked for these, so they are not "new" and there is no limit. */ asked?: boolean } = {}): Promise<number> {
  const db = requireDb();
  const existing = await db.select().from(items).where(eq(items.pageId, pageId));
  const byKey = new Map(existing.map((row) => [`${row.sourceType}:${row.externalId}`, row]));
  const now = new Date();
  let order = existing.reduce((max, row) => Math.max(max, row.sortOrder), -1) + 1;
  const seen = new Set<string>();
  const refresh = mode === "refresh";
  const addresses = new Set(existing.filter((row) => refresh || row.trashedAt).map((row) => addressOf(row.sourceType, row.kind, row.url)).filter(Boolean));
  const first = existing.reduce((min, row) => Math.min(min, row.sortOrder), 0);
  let added = 0;

  for (const card of cards) {
    if (!/^https?:\/\//.test(card.url) && !card.url.startsWith("/")) continue;
    const key = `${card.sourceType}:${card.externalId}`;
    seen.add(key);
    const current = byKey.get(key);
    if (current) {
      await db
        .update(items)
        .set({
          title: card.title,
          author: card.by,
          url: card.url,
          imageUrl: card.img || current.imageUrl,
          thumbUrl: card.thumb || current.thumbUrl,
          imageWidth: card.width ?? current.imageWidth,
          imageHeight: card.height ?? current.imageHeight,
          aspect: card.ar || current.aspect,
          text: card.text ?? current.text,
          media: card.img
            ? [{ type: "image", url: card.img, srcset: card.srcset, placeholder: card.placeholder, variants: card.variants }]
            : current.media,
          sourceId: card.sourceId ?? current.sourceId,
          ...(card.sourceType === "youtube" && card.kind === "video" ? { raw: { readAt: now.toISOString() } } : {}),
          updatedAt: now,
        })
        .where(eq(items.id, current.id));
      continue;
    }
    const address = addressOf(card.sourceType, card.kind, card.url);
    if (address && addresses.has(address)) continue;
    if (refresh && !options.asked && added >= LIMITS.newCardsPerUpdate) continue;
    if (refresh && address) addresses.add(address);
    const externalId = card.externalId || newId("ext");
    const id = newId("item");
    await db.insert(items).values({
      id,
      pageId,
      sourceId: card.sourceId,
      sourceType: card.sourceType,
      externalId,
      kind: card.kind,
      raw: card.sourceType === "youtube" && card.kind === "video" ? { readAt: now.toISOString() } : null,
      url: card.url,
      canonicalUrl: card.url,
      title: card.title,
      text: card.text,
      author: card.by,
      publishedAt: card.publishedAt ? new Date(card.publishedAt) : null,
      media: card.img ? [{ type: "image", url: card.img, srcset: card.srcset, placeholder: card.placeholder, variants: card.variants }] : [],
      imageUrl: card.img,
      thumbUrl: card.thumb,
      imageWidth: card.width,
      imageHeight: card.height,
      aspect: card.ar || 1,
      hidden: false,
      sortOrder: refresh ? first - Math.max(LIMITS.newCardsPerUpdate, cards.length) + added : order++,
      arrivedAt: refresh && !options.asked ? now : null,
      pendingApproval: refresh && !options.asked && Boolean(options.ask),
      createdAt: now,
      updatedAt: now,
    });
    added += 1;
    // The same source can return one page twice in a single batch. Remember the insert so the next copy updates it.
    const [inserted] = await db.select().from(items).where(eq(items.id, id));
    if (inserted) byKey.set(key, inserted);
  }

  if (mode === "replace") {
    for (const row of existing) {
      const key = `${row.sourceType}:${row.externalId}`;
      if (!seen.has(key) && !row.hidden && !row.trashedAt) {
        await db.delete(items).where(and(eq(items.id, row.id), eq(items.pageId, pageId)));
      }
    }
  }
  return added;
}

export async function applyMixedOrder(pageId: string, cards: FoundCard[]) {
  const db = requireDb();
  const existing = await db.select().from(items).where(eq(items.pageId, pageId));
  const byKey = new Map(existing.map((row) => [`${row.sourceType}:${row.externalId}`, row]));
  let order = 0;
  const ranked = new Set<string>();
  for (const card of cards) {
    const row = byKey.get(`${card.sourceType}:${card.externalId}`);
    if (!row || ranked.has(row.id)) continue;
    ranked.add(row.id);
    await db.update(items).set({ sortOrder: order++, updatedAt: new Date() }).where(eq(items.id, row.id));
  }
  for (const row of existing) {
    if (ranked.has(row.id)) continue;
    await db.update(items).set({ sortOrder: order++, updatedAt: new Date() }).where(eq(items.id, row.id));
  }
}

export async function addUserCard(pageId: string, input: { url: string; title: string; img: string; by: string }) {
  const db = requireDb();
  const existing = await db.select().from(items).where(eq(items.pageId, pageId));
  const now = new Date();
  const id = newId("item");
  await db.insert(items).values({
    id,
    pageId,
    sourceType: "user",
    externalId: id,
    kind: input.img ? "image" : "link",
    url: input.url,
    canonicalUrl: input.url,
    title: input.title,
    author: input.by,
    media: input.img ? [{ type: "image", url: input.img }] : [],
    imageUrl: input.img,
    thumbUrl: input.img,
    aspect: 1,
    hidden: false,
    sortOrder: existing.reduce((max, row) => Math.max(max, row.sortOrder), -1) + 1,
    createdAt: now,
    updatedAt: now,
  });
  const [row] = await db.select().from(items).where(eq(items.id, id));
  return row;
}

export async function setSearchState(pageId: string, status: string, message: string) {
  await requireDb().update(pages).set({ searchStatus: status, searchMessage: message, updatedAt: new Date() }).where(eq(pages.id, pageId));
}
