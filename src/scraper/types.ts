export const SOURCE_TYPES = [
  "keyword",
  "website",
  "rss",
  "substack",
  "medium",
  "podcast",
  "youtube",
  "bluesky",
  "mastodon",
  "github",
  "instagram",
  "tiktok",
  "x",
  "link",
  "oembed",
] as const;

export type SourceType = (typeof SOURCE_TYPES)[number];

export type Source = {
  id: string;
  sourceType: SourceType;
  input: string;
  handle: string;
  url: string;
  lastExternalId?: string | null;
};

export type Media = {
  type: "image" | "video";
  url: string;
  width?: number;
  height?: number;
  alt?: string;
};

export type NormalizedItem = {
  externalId: string;
  sourceType: SourceType;
  kind: "post" | "video" | "article" | "image" | "audio" | "repo" | "mention" | "link";
  url: string;
  canonicalUrl: string;
  title?: string;
  text?: string;
  author?: string;
  publishedAt?: string;
  media: Media[];
  metrics?: { likes?: number; comments?: number; views?: number };
  raw: unknown;
};

export type FetchResult = {
  profile?: { name?: string; bio?: string; avatarUrl?: string; links?: string[] };
  items: NormalizedItem[];
  cursor?: string;
};

export type Connector = {
  id: SourceType;
  match(input: string): { handle: string; url: string } | null;
  fetch(
    source: Source,
    ctx: { cursor?: string; limit: number; signal: AbortSignal; sinceId?: string | null },
  ): Promise<FetchResult>;
  estimateCost(limit: number): number;
};

export type FetchKeys = {
  firecrawl?: string;
  youtube?: string;
  apify?: string;
  x?: string;
  github?: string;
  allowFixtures: boolean;
};
