import { and, eq } from "drizzle-orm";
import { requireDb } from "./db/holder";
import { items, pages } from "./db/schema";
import { newId } from "./ids";
import type { FoundCard } from "@/search/types";

export async function saveFoundCards(pageId: string, cards: FoundCard[], mode: "replace" | "refresh") {
  const db = requireDb();
  const existing = await db.select().from(items).where(eq(items.pageId, pageId));
  const byKey = new Map(existing.map((row) => [`${row.sourceType}:${row.externalId}`, row]));
  const now = new Date();
  let order = existing.reduce((max, row) => Math.max(max, row.sortOrder), -1) + 1;
  const seen = new Set<string>();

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
          updatedAt: now,
        })
        .where(eq(items.id, current.id));
      continue;
    }
    const externalId = card.externalId || newId("ext");
    const id = newId("item");
    await db.insert(items).values({
      id,
      pageId,
      sourceType: card.sourceType,
      externalId,
      kind: card.kind,
      url: card.url,
      canonicalUrl: card.url,
      title: card.title,
      text: card.text,
      author: card.by,
      media: card.img ? [{ type: "image", url: card.img, srcset: card.srcset, placeholder: card.placeholder, variants: card.variants }] : [],
      imageUrl: card.img,
      thumbUrl: card.thumb,
      imageWidth: card.width,
      imageHeight: card.height,
      aspect: card.ar || 1,
      hidden: false,
      sortOrder: order++,
      createdAt: now,
      updatedAt: now,
    });
    // The same source can return one page twice in a single batch. Remember the insert so the next copy updates it.
    const [inserted] = await db.select().from(items).where(eq(items.id, id));
    if (inserted) byKey.set(key, inserted);
  }

  if (mode === "replace") {
    for (const row of existing) {
      const key = `${row.sourceType}:${row.externalId}`;
      if (!seen.has(key) && !row.hidden) {
        await db.delete(items).where(and(eq(items.id, row.id), eq(items.pageId, pageId)));
      }
    }
  }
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
