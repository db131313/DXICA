import type { FoundCard } from "./types";

function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return url;
  }
}

export function dedupeCards(cards: FoundCard[]): FoundCard[] {
  const seen = new Set<string>();
  const hashes = new Set<string>();
  const out: FoundCard[] = [];
  for (const card of cards) {
    const key = `${normalizeUrl(card.url)}|${normalizeUrl(card.img || card.thumb)}`;
    if (seen.has(key)) continue;
    const hash = card.img ? `${card.sourceType}:${card.title.toLowerCase().slice(0, 48)}:${Math.round(card.ar * 10)}` : "";
    if (hash && hashes.has(hash) && card.kind === "image") continue;
    seen.add(key);
    if (hash) hashes.add(hash);
    out.push(card);
  }
  return out;
}

function interleave(groups: FoundCard[][]): FoundCard[] {
  const queues = groups.map((group) => [...group]);
  const mixed: FoundCard[] = [];
  let added = true;
  while (added) {
    added = false;
    for (const queue of queues) {
      const next = queue.shift();
      if (next) {
        mixed.push(next);
        added = true;
      }
    }
  }
  return mixed;
}

export function mixCards(groups: FoundCard[][]): FoundCard[] {
  const imageKinds = new Set(["image"]);
  const images = groups.map((group) => group.filter((card) => imageKinds.has(card.kind) || card.sourceType === "wikimedia" || card.sourceType === "wikipedia" || card.sourceType === "openverse" || card.sourceType === "serper-images"));
  const rest = groups.map((group) => group.filter((card) => !images.some((imageGroup) => imageGroup.includes(card))));
  return dedupeCards([...interleave(images), ...interleave(rest)]);
}
