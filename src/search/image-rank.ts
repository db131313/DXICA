import type { FoundCard } from "./types";

export const PREFER_LONG = 1200;
export const MIN_IMAGE_LONG = 800;
export const MIN_KEEP_CARDS = 20;
export const GOOD_IMAGE_TARGET = 30;
export const SOFT_PREVIEW_LONG = 600;

const JUNK = /\b(logo|icon|sprite|favicon|watermark|placeholder|stock[- ]?preview|gettyimages|shutterstock|istockphoto|alamy|dreamstime|123rf|depositphotos)\b/i;

export function reportedLong(card: { width?: number; height?: number }): number {
  if (!card.width || !card.height) return 0;
  return Math.max(card.width, card.height);
}

export function isJunkImage(card: FoundCard): boolean {
  const hay = `${card.title} ${card.by} ${card.url} ${card.img} ${card.thumb}`;
  if (JUNK.test(hay)) return true;
  const long = reportedLong(card);
  const short = card.width && card.height ? Math.min(card.width, card.height) : 0;
  if (long > 0 && long <= 128) return true;
  if (short > 0 && long / short >= 4 && long < 400) return true;
  return false;
}

function imageKey(card: FoundCard): string {
  try {
    const url = new URL(card.img || card.thumb || card.url);
    url.hash = "";
    url.search = "";
    return url.toString().replace(/\/$/, "").toLowerCase();
  } catch {
    return (card.img || card.thumb || card.url).toLowerCase();
  }
}

function nearKey(card: FoundCard): string {
  return `${card.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 48)}:${Math.round((card.ar || 1) * 10)}`;
}

/** Keep the largest copy when the same picture appears more than once. */
export function dedupeLargest(cards: FoundCard[]): FoundCard[] {
  const byImage = new Map<string, FoundCard>();
  const byNear = new Map<string, FoundCard>();
  const order: FoundCard[] = [];
  for (const card of cards) {
    const key = imageKey(card);
    const near = card.kind === "image" ? nearKey(card) : "";
    const previous = byImage.get(key) ?? (near ? byNear.get(near) : undefined);
    if (previous) {
      if (reportedLong(card) > reportedLong(previous)) {
        const index = order.indexOf(previous);
        if (index >= 0) order[index] = card;
        byImage.set(key, card);
        if (near) byNear.set(near, card);
      }
      continue;
    }
    byImage.set(key, card);
    if (near) byNear.set(near, card);
    order.push(card);
  }
  return order;
}

function qualityScore(card: FoundCard, googleIndex: number): number {
  const long = reportedLong(card);
  const relevance = Math.max(0, 1000 - googleIndex);
  const size = long >= PREFER_LONG ? 80 : long >= MIN_IMAGE_LONG ? 30 : long > 0 ? -40 : 0;
  const junk = isJunkImage(card) ? -200 : 0;
  return relevance + size + junk;
}

/**
 * Keep Google's order as the main signal, then prefer sharper pictures.
 * Drop images under 800px unless fewer than 20 cards would remain.
 * Never promote an unrelated image just because it is large: relevance stays first.
 */
export function rankImageCards(cards: FoundCard[]): FoundCard[] {
  const cleaned = dedupeLargest(cards.filter((card) => !isJunkImage(card) || cards.length < MIN_KEEP_CARDS));
  const ranked = cleaned
    .map((card, index) => ({ card, index, score: qualityScore(card, index) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((row) => row.card);
  const sharp = ranked.filter((card) => {
    const long = reportedLong(card);
    return !long || long >= MIN_IMAGE_LONG;
  });
  if (sharp.length >= MIN_KEEP_CARDS) return sharp;
  const rest = ranked.filter((card) => !sharp.includes(card));
  return [...sharp, ...rest].slice(0, Math.max(MIN_KEEP_CARDS, sharp.length));
}

export function largeFilterLooksReal(cards: FoundCard[]): boolean {
  const sized = cards.filter((card) => reportedLong(card) > 0);
  if (sized.length < 8) return false;
  const large = sized.filter((card) => reportedLong(card) >= 1024).length;
  return large / sized.length >= 0.6;
}

export function splitSoftPreviews(cards: FoundCard[]): FoundCard[] {
  const sharp: FoundCard[] = [];
  const soft: FoundCard[] = [];
  for (const card of cards) {
    const preview = card.kind === "news" || card.kind === "video" || card.kind === "article" || card.sourceType.startsWith("serper-");
    const long = reportedLong(card);
    if (preview && card.sourceType !== "serper-images" && long > 0 && long < SOFT_PREVIEW_LONG) soft.push(card);
    else sharp.push(card);
  }
  return [...sharp, ...soft];
}
