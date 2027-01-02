import { sanitizeDesign, type PageDesign } from "@/styles/registry";
import type { ImageVariant } from "@/search/types";

export type EditorCard = {
  id: string;
  title: string;
  by: string;
  url: string;
  img: string;
  ar: number;
  width?: number;
  height?: number;
  srcset?: string;
  placeholder?: string;
  variants?: ImageVariant[];
  tiny?: boolean;
  hidden: boolean;
  /** Deleted. Kept in the trash so it can be restored, and so updates do not bring it back. */
  trashed?: boolean;
  /** Added by an update and not looked at yet. */
  fresh?: boolean;
  /** Waiting for the owner. Visitors do not see it. */
  pending?: boolean;
  text?: string;
  /** The picture address that would not load. Its card stays away only until a different picture arrives. */
  failed?: string;
  over: Record<string, unknown>;
  edit: Record<string, unknown>;
};

export type Bundle = {
  page: {
    id: string;
    query: string;
    keywords: string;
    pageTitle: string;
    design: unknown;
    layout: string;
    styleTouched: boolean;
    status: string;
    plan: string;
    handle: string | null;
    searchStatus: string;
    searchMessage: string;
    lastRefreshAt: string | null;
    hideBadge: boolean;
    refreshEvery: string;
    approveNewItems: boolean;
    nextRefreshAt: string | null;
    lastManualSearchAt: string | null;
    createdAt: string;
  };
  sources?: { id: string; input: string; sourceType: string; handle: string; lastError: string | null }[];
  items: {
    id: string;
    title: string | null;
    author: string | null;
    url: string;
    imageUrl: string;
    thumbUrl: string;
    imageWidth?: number | null;
    imageHeight?: number | null;
    aspect: number;
    hidden: boolean;
    sortOrder: number;
    text?: string | null;
    trashedAt?: string | null;
    arrivedAt?: string | null;
    pendingApproval?: boolean;
    overrides: Record<string, unknown>;
    styleOverrides: Record<string, unknown>;
    media?: unknown[];
  }[];
};

type StoredImage = {
  srcset?: string;
  placeholder?: string;
  variants?: ImageVariant[];
};

function storedImage(media: unknown[] | undefined): StoredImage {
  const first = media?.[0];
  if (!first || typeof first !== "object") return {};
  return first as StoredImage;
}

export function cardsFromBundle(bundle: Bundle): EditorCard[] {
  return bundle.items.map((item) => {
    const stored = storedImage(item.media);
    const width = item.imageWidth ?? undefined;
    const height = item.imageHeight ?? undefined;
    const long = width && height ? Math.max(width, height) : 0;
    return {
      id: item.id,
      title: item.title ?? "",
      by: item.author ?? "",
      url: item.url,
      img: item.imageUrl || item.thumbUrl,
      ar: item.aspect || 1,
      width,
      height,
      srcset: stored.srcset,
      placeholder: stored.placeholder,
      variants: stored.variants,
      tiny: long > 0 && long < 600,
      hidden: item.hidden,
      trashed: Boolean(item.trashedAt),
      fresh: Boolean(item.arrivedAt),
      pending: Boolean(item.pendingApproval),
      text: item.text ?? "",
      over: item.styleOverrides ?? {},
      edit: item.overrides ?? {},
    };
  });
}

/** Merges fresh results into a card without losing edits, or hiding it for a picture that has since been replaced. */
export function keepLocal(fresh: EditorCard, old: EditorCard): EditorCard {
  const stillFailed = Boolean(old.failed) && old.failed === fresh.img;
  return { ...fresh, over: old.over, edit: old.edit, trashed: old.trashed, fresh: old.fresh, pending: old.pending, failed: stillFailed ? old.failed : undefined, hidden: fresh.hidden || (old.hidden && (!old.failed || stillFailed)) };
}

export function designFromBundle(bundle: Bundle, fallback: PageDesign): PageDesign {
  return { ...fallback, ...(bundle.page.design as Partial<PageDesign>), layout: (bundle.page.layout as PageDesign["layout"]) || fallback.layout, hero: sanitizeDesign(bundle.page.design).hero };
}

/** On the page, as opposed to deleted, waiting for the owner, or without a working picture. */
export const isOn = (card: EditorCard) => !card.hidden && !card.trashed && !card.pending;

/** Puts one card where another one is. The cards between them close up. Cards that are off the page keep their place. */
export function moveTo(cards: EditorCard[], id: string, targetId: string): EditorCard[] {
  const on = cards.filter(isOn);
  const from = on.findIndex((card) => card.id === id);
  const to = on.findIndex((card) => card.id === targetId);
  if (from < 0 || to < 0 || from === to) return cards;
  on.splice(to, 0, ...on.splice(from, 1));
  let next = 0;
  return cards.map((card) => (isOn(card) ? on[next++]! : card));
}

/** Two cards change places and nothing else moves. */
export function swapCards(cards: EditorCard[], a: string, b: string): EditorCard[] {
  const one = cards.find((card) => card.id === a);
  const two = cards.find((card) => card.id === b);
  if (!one || !two) return cards;
  return cards.map((card) => (card.id === a ? two : card.id === b ? one : card));
}

/** Keeps the order someone dragged cards into while results still arrive. Unknown cards go after the one they followed. */
export function keepOrder(fresh: EditorCard[], prev: EditorCard[]): EditorCard[] {
  const byId = new Map(fresh.map((card) => [card.id, card]));
  const known = new Set(prev.map((card) => card.id));
  const out = prev.flatMap((card) => byId.get(card.id) ?? []);
  fresh.forEach((card, index) => {
    if (known.has(card.id)) return;
    const before = index ? out.findIndex((row) => row.id === fresh[index - 1]!.id) : -1;
    out.splice(before + 1, 0, card);
  });
  return out;
}
