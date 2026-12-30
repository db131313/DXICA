import { describe, expect, it } from "vitest";
import { parseQuery } from "./query";
import { mixCards } from "./dedupe";
import { layoutCards } from "@/ui/layouts";

describe("query parsing", () => {
  it("reads keywords, handles, urls and commas", () => {
    expect(parseQuery("ocean").kind).toBe("keyword");
    expect(parseQuery("@natgeo").parts[0]).toMatchObject({ type: "handle", value: "natgeo" });
    expect(parseQuery("https://bsky.app/profile/bsky.app").kind).toBe("profile");
    expect(parseQuery("https://example.com/post").kind).toBe("url");
    expect(parseQuery("ocean, Lisbon food").kind).toBe("mixed");
  });
});

describe("layouts", () => {
  it("returns a place for every card", () => {
    const tiles = Array.from({ length: 12 }, (_, i) => ({ ar: 1 + (i % 3) * 0.2, img: "x" }));
    for (const layout of ["rows", "grid", "columns", "bento", "orbit", "drum", "helix", "swell", "tunnel", "deck"] as const) {
      const placed = layoutCards(layout, tiles, { W: 1440, H: 900, size: 220, gap: 6, t: 0, pos: 0 });
      expect(placed).toHaveLength(12);
    }
  });
});

describe("mix", () => {
  it("interleaves sources", () => {
    const mixed = mixCards([
      [{ sourceType: "a", externalId: "1", kind: "image", url: "https://a.example/1", title: "a", by: "", img: "https://img/a", thumb: "", ar: 1 }],
      [{ sourceType: "b", externalId: "2", kind: "image", url: "https://b.example/2", title: "b", by: "", img: "https://img/b", thumb: "", ar: 1 }],
    ]);
    expect(mixed.map((card) => card.sourceType)).toEqual(["a", "b"]);
  });
});
