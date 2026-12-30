import type { PageDesign } from "@/styles/registry";

export type EditorCard = {
  id: string;
  title: string;
  by: string;
  url: string;
  img: string;
  ar: number;
  hidden: boolean;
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
    aspect: number;
    hidden: boolean;
    sortOrder: number;
    overrides: Record<string, unknown>;
    styleOverrides: Record<string, unknown>;
  }[];
};

export function cardsFromBundle(bundle: Bundle): EditorCard[] {
  return bundle.items.map((item) => ({
    id: item.id,
    title: item.title ?? "",
    by: item.author ?? "",
    url: item.url,
    img: item.imageUrl || item.thumbUrl,
    ar: item.aspect || 1,
    hidden: item.hidden,
    over: item.styleOverrides ?? {},
    edit: item.overrides ?? {},
  }));
}

export function designFromBundle(bundle: Bundle, fallback: PageDesign): PageDesign {
  return { ...fallback, ...(bundle.page.design as Partial<PageDesign>), layout: (bundle.page.layout as PageDesign["layout"]) || fallback.layout };
}
