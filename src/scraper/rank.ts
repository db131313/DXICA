import type { NormalizedItem } from "./types";

export function rankKeywordItems(items: NormalizedItem[], keywords: string, limit: number): NormalizedItem[] {
  const terms = keywords
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((part) => part.length > 1);
  const seenHosts = new Set<string>();
  const scored = items.map((item) => {
    const hay = `${item.title ?? ""} ${item.text ?? ""}`.toLowerCase();
    const relevance = terms.reduce((sum, term) => sum + (hay.includes(term) ? 1 : 0), 0) / Math.max(terms.length, 1);
    const ageHours = item.publishedAt ? (Date.now() - Date.parse(item.publishedAt)) / 36e5 : 240;
    const freshness = Math.max(0, 1 - ageHours / (24 * 30));
    const image = item.media.find((media) => media.type === "image");
    const imageQuality = image ? Math.min(1, ((image.width ?? 600) * (image.height ?? 400)) / (1200 * 800)) : 0.1;
    let host = "";
    try {
      host = new URL(item.url).hostname;
    } catch {
      host = item.sourceType;
    }
    const variety = seenHosts.has(host) ? 0 : 0.2;
    seenHosts.add(host);
    return { item, score: relevance * 0.45 + freshness * 0.2 + imageQuality * 0.2 + variety };
  });
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.item);
}
