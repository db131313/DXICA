import type { FoundCard } from "./types";

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "of",
  "and",
  "or",
  "to",
  "in",
  "on",
  "for",
  "with",
  "at",
  "by",
  "from",
  "as",
  "is",
  "it",
]);

export function meaningfulWords(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && !STOP_WORDS.has(word));
}

export function cardText(card: FoundCard): string {
  return `${card.title} ${card.by} ${card.text ?? ""} ${card.url}`.toLowerCase();
}

function identityText(card: FoundCard): string {
  return `${card.title} ${card.by} ${card.url}`.toLowerCase();
}

export function cardMatchesQuery(card: FoundCard, query: string): boolean {
  const words = meaningfulWords(query);
  if (!words.length) return true;
  const hay = cardText(card);
  if (!words.every((word) => hay.includes(word))) return false;
  const identity = identityText(card);
  return words.some((word) => identity.includes(word));
}

export function keepRelevantCards(cards: FoundCard[], query: string): FoundCard[] {
  return cards.filter((card) => cardMatchesQuery(card, query));
}
