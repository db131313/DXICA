export type CardKind = "image" | "news" | "video" | "post" | "article" | "repo" | "link";

export type ImageVariant = {
  url: string;
  width: number;
  height: number;
};

export type FoundCard = {
  sourceType: string;
  externalId: string;
  kind: CardKind;
  url: string;
  title: string;
  by: string;
  img: string;
  thumb: string;
  width?: number;
  height?: number;
  ar: number;
  text?: string;
  srcset?: string;
  placeholder?: string;
  variants?: ImageVariant[];
  /** ISO date of the post, when the source says. */
  publishedAt?: string;
  /** The page's account (`sources.id`) this card belongs to. */
  sourceId?: string;
};

export type SourceReport = {
  name: string;
  ok: boolean;
  count: number;
  missingKey?: string;
  error?: string;
};

export type SearchKeys = {
  serper?: string;
  github?: string;
  youtube?: string;
};
