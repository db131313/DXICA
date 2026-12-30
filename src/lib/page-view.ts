import type { DesignDoc, ResolvedItem } from "@/styles/types";
import { themeById } from "@/styles/themes";
import { safeHref, safeImageSrc } from "@/lib/safe-url";

export type ItemRow = {
  id: string;
  title: string | null;
  text: string | null;
  url: string;
  media: unknown;
  kind: string;
  sourceType: string;
  placement: string;
  pendingApproval: boolean;
  overrides: unknown;
};

export function resolveItem(row: ItemRow): ResolvedItem {
  const overrides = (row.overrides ?? {}) as { title?: string; text?: string; image?: string; hidden?: boolean; pinned?: boolean; order?: number };
  const media = Array.isArray(row.media) ? (row.media as { type?: string; url?: string }[]) : [];
  const image = overrides.image ?? media.find((entry) => entry.type === "image")?.url;
  return {
    id: row.id,
    title: overrides.title ?? row.title ?? "",
    text: overrides.text ?? row.text ?? "",
    url: safeHref(row.url),
    image: safeImageSrc(image),
    kind: row.kind,
    sourceType: row.sourceType,
    hidden: Boolean(overrides.hidden),
    pinned: Boolean(overrides.pinned),
    order: typeof overrides.order === "number" ? overrides.order : undefined,
  };
}

export function visibleItems(rows: ItemRow[], live: boolean): ResolvedItem[] {
  return rows
    .map(resolveItem)
    .filter((item) => !item.hidden)
    .filter((item) => {
      const row = rows.find((entry) => entry.id === item.id);
      if (!row) return false;
      if (row.placement === "discard") return false;
      if (live && row.pendingApproval) return false;
      if (row.placement === "review") return false;
      return true;
    })
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (a.order ?? 999) - (b.order ?? 999));
}

export function designOf(page: { design: unknown; themeId: string; layout: string }): DesignDoc {
  const design = (page.design ?? {}) as Partial<DesignDoc>;
  return {
    themeId: design.themeId ?? page.themeId,
    layout: design.layout ?? page.layout,
    page: design.page ?? {},
    types: design.types ?? {},
    blocks: design.blocks ?? {},
    locks: design.locks ?? [],
  };
}

export function themeSlots(themeId: string) {
  return themeById(themeId).slots;
}
