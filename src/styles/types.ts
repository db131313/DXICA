export type StyleMap = Record<string, string | number | boolean>;

export type SlotStyles = {
  base?: StyleMap;
  hover?: StyleMap;
  focus?: StyleMap;
  pressed?: StyleMap;
  mobile?: StyleMap;
};

export type DesignDoc = {
  themeId: string;
  layout: string;
  page: Record<string, SlotStyles>;
  types: Record<string, Record<string, SlotStyles>>;
  blocks: Record<string, Record<string, SlotStyles>>;
  locks?: string[];
};

export type ResolvedItem = {
  id: string;
  title: string;
  text: string;
  url: string;
  image?: string;
  kind: string;
  sourceType: string;
  hidden: boolean;
  pinned: boolean;
  order?: number;
};

export const LAYOUTS = [
  "grid",
  "masonry",
  "bento",
  "coverflow",
  "list",
  "timeline",
  "magazine",
  "marquee",
  "canvas",
] as const;
