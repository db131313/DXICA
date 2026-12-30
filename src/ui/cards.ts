import type { PageDesign } from "@/styles/registry";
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
  };
  sources?: { id: string; input: string; sourceType: string }[];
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
      over: item.styleOverrides ?? {},
      edit: item.overrides ?? {},
    };
  });
}

/** Merges fresh results into a card without losing edits, or hiding it for a picture that has since been replaced. */
export function keepLocal(fresh: EditorCard, old: EditorCard): EditorCard {
  const stillFailed = Boolean(old.failed) && old.failed === fresh.img;
  return { ...fresh, over: old.over, edit: old.edit, failed: stillFailed ? old.failed : undefined, hidden: fresh.hidden || (old.hidden && (!old.failed || stillFailed)) };
}

export function designFromBundle(bundle: Bundle, fallback: PageDesign): PageDesign {
  return { ...fallback, ...(bundle.page.design as Partial<PageDesign>), layout: (bundle.page.layout as PageDesign["layout"]) || fallback.layout };
}
