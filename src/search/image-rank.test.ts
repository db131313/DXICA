import { describe, expect, it } from "vitest";
import { dedupeLargest, isJunkImage, largeFilterLooksReal, rankImageCards, splitSoftPreviews } from "./image-rank";
import type { FoundCard } from "./types";

function card( partial: Partial<FoundCard> & { title: string }): FoundCard {
  return {
    sourceType: "serper-images",
    externalId: partial.title,
    kind: "image",
    url: partial.url ?? `https://example.com/${partial.title}`,
    by: "",
    img: partial.img ?? `https://cdn.example/${partial.title}.jpg`,
    thumb: "",
    ar: 1.4,
    ...partial,
  };
}

describe("image ranking", () => {
  it("keeps Google order ahead of a larger unrelated picture", () => {
    const ranked = rankImageCards([
      card({ title: "CJ Hendry drawing", width: 1300, height: 900 }),
      card({ title: "CJ Hendry studio", width: 900, height: 900 }),
      card({ title: "Random canyon", width: 4000, height: 3000 }),
    ]);
    expect(ranked[0]?.title).toBe("CJ Hendry drawing");
    expect(ranked.map((item) => item.title)).toContain("CJ Hendry studio");
  });

  it("drops images under 800px when enough sharper cards remain", () => {
    const cards = Array.from({ length: 22 }, (_, i) => card({ title: `Sharp ${i}`, width: 1400, height: 1000 }));
    cards.push(card({ title: "Tiny", width: 400, height: 300 }));
    expect(rankImageCards(cards).some((item) => item.title === "Tiny")).toBe(false);
  });

  it("keeps smaller images when fewer than 20 cards would remain", () => {
    const ranked = rankImageCards([
      card({ title: "One", width: 500, height: 400 }),
      card({ title: "Two", width: 1600, height: 1200 }),
    ]);
    expect(ranked).toHaveLength(2);
  });

  it("keeps the largest near-duplicate and drops logos", () => {
    expect(isJunkImage(card({ title: "Studio logo icon", width: 1200, height: 1200 }))).toBe(true);
    const kept = dedupeLargest([
      card({ title: "Same work", img: "https://cdn.example/a.jpg", width: 800, height: 600 }),
      card({ title: "Same work", img: "https://cdn.example/b.jpg", width: 1800, height: 1200 }),
    ]);
    expect(kept).toHaveLength(1);
    expect(kept[0]?.width).toBe(1800);
  });

  it("treats a large-image filter as real only when most sizes are large", () => {
    const large = Array.from({ length: 10 }, (_, i) => card({ title: `L${i}`, width: 1600, height: 1200 }));
    const small = Array.from({ length: 10 }, (_, i) => card({ title: `S${i}`, width: 400, height: 300 }));
    expect(largeFilterLooksReal(large)).toBe(true);
    expect(largeFilterLooksReal(small)).toBe(false);
  });

  it("moves soft news previews after sharp cards", () => {
    const ordered = splitSoftPreviews([
      card({ title: "Soft news", sourceType: "serper-news", kind: "news", width: 320, height: 180 }),
      card({ title: "Sharp image", width: 1600, height: 1000 }),
    ]);
    expect(ordered.map((item) => item.title)).toEqual(["Sharp image", "Soft news"]);
  });
});
