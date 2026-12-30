import { describe, expect, it } from "vitest";
import { parseQuery } from "./query";
import { mixCards, rankGoogleCards } from "./dedupe";
import { layoutCards } from "@/ui/layouts";
import { keepRelevantCards } from "./relevance";
import type { FoundCard } from "./types";

function card(partial: Partial<FoundCard> & Pick<FoundCard, "sourceType" | "externalId" | "title" | "url">): FoundCard {
  return {
    kind: "image",
    by: "",
    img: "https://img.example/x",
    thumb: "",
    ar: 1,
    ...partial,
  };
}

describe("query parsing", () => {
  it("reads keywords, handles, urls and commas", () => {
    expect(parseQuery("ocean").kind).toBe("keyword");
    expect(parseQuery("@natgeo").parts[0]).toMatchObject({ type: "handle", value: "natgeo" });
    expect(parseQuery("https://bsky.app/profile/bsky.app").kind).toBe("profile");
    expect(parseQuery("https://example.com/post").kind).toBe("url");
  });

  it("treats commas between plain words as one search", () => {
    expect(parseQuery("hugh pool, excello")).toMatchObject({
      kind: "keyword",
      parts: [{ type: "keyword", value: "hugh pool excello" }],
    });
    expect(parseQuery("ocean, Lisbon food")).toMatchObject({
      kind: "keyword",
      parts: [{ type: "keyword", value: "ocean Lisbon food" }],
    });
  });

  it("splits on commas only when a part is a handle or a link", () => {
    expect(parseQuery("@natgeo, @nasa").kind).toBe("mixed");
    expect(parseQuery("@natgeo, @nasa").parts).toEqual([
      { type: "handle", value: "natgeo" },
      { type: "handle", value: "nasa" },
    ]);
    expect(parseQuery("https://example.com/a, https://example.com/b").parts.map((part) => part.type)).toEqual(["url", "url"]);
  });

  it("runs mixed words together and keeps each handle or link separate", () => {
    expect(parseQuery("hugh pool, excello, @studio")).toMatchObject({
      kind: "mixed",
      parts: [
        { type: "keyword", value: "hugh pool excello" },
        { type: "handle", value: "studio" },
      ],
    });
    expect(parseQuery("cj hendry, https://example.com/work")).toMatchObject({
      kind: "mixed",
      parts: [
        { type: "keyword", value: "cj hendry" },
        { type: "url", value: "https://example.com/work" },
      ],
    });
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
    expect(mixed.map((item) => item.sourceType)).toEqual(["a", "b"]);
  });

  it("keeps Google images first in Google order, then spreads news, videos and web", () => {
    const ranked = rankGoogleCards([
      card({ sourceType: "serper-news", externalId: "n1", title: "news 1", url: "https://news.example/1", kind: "news" }),
      card({ sourceType: "serper-images", externalId: "i2", title: "image 2", url: "https://img.example/2" }),
      card({ sourceType: "serper-videos", externalId: "v1", title: "video 1", url: "https://video.example/1", kind: "video" }),
      card({ sourceType: "serper-images", externalId: "i1", title: "image 1", url: "https://img.example/1" }),
      card({ sourceType: "serper-web", externalId: "w1", title: "web 1", url: "https://web.example/1", kind: "article" }),
    ]);
    expect(ranked.map((item) => item.externalId)).toEqual(["i2", "i1", "n1", "v1", "w1"]);
  });
});

describe("relevance filter", () => {
  it("keeps a result only when every meaningful word appears in title, author, description or link", () => {
    const kept = keepRelevantCards(
      [
        card({ sourceType: "wikipedia", externalId: "1", title: "CJ Hendry studio", url: "https://en.wikipedia.org/wiki/CJ_Hendry", by: "Wikipedia" }),
        card({ sourceType: "openverse", externalId: "2", title: "Ocean waves", url: "https://example.com/ocean", by: "Someone" }),
        card({ sourceType: "gdelt", externalId: "3", title: "Pool exhibition", url: "https://news.example/hugh-pool-excello", by: "Hugh Pool", text: "Excello records" }),
      ],
      "hugh pool, excello".replace(",", " "),
    );
    expect(kept.map((item) => item.externalId)).toEqual(["3"]);
  });

  it("drops a result that matches only the first word", () => {
    const kept = keepRelevantCards(
      [card({ sourceType: "mastodon", externalId: "cj-only", title: "cj skate clip", url: "https://mastodon.social/@x/1", by: "@x" })],
      "cj hendry",
    );
    expect(kept).toEqual([]);
  });

  it("drops a page that only mentions the search in a long description", () => {
    const kept = keepRelevantCards(
      [card({ sourceType: "wikipedia", externalId: "year", title: "2024 in art", url: "https://en.wikipedia.org/wiki/2024_in_art", by: "Wikipedia", text: "CJ Hendry showed Flower Market." })],
      "cj hendry",
    );
    expect(kept).toEqual([]);
  });
});
