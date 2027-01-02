import { describe, expect, it } from "vitest";
import { googleSince, nextUpdateAt } from "@/config/schedule";
import { sanitizeDesign } from "@/styles/registry";
import { keepOrder, moveTo, swapCards, type EditorCard } from "./cards";

const card = (id: string, set: Partial<EditorCard> = {}): EditorCard => ({ id, title: id, by: "", url: "", img: "", ar: 1, hidden: false, over: {}, edit: {}, ...set });
const ids = (cards: EditorCard[]) => cards.map((row) => row.id).join("");

describe("moving cards", () => {
  const cards = [card("a"), card("x", { trashed: true }), card("b"), card("c"), card("d")];
  it("puts a card where another one is and keeps deleted cards in place", () => {
    expect(ids(moveTo(cards, "a", "c"))).toBe("bxcad");
    expect(ids(moveTo(cards, "d", "a"))).toBe("dxabc");
    expect(moveTo(cards, "a", "x")).toBe(cards);
  });
  it("swaps two cards", () => expect(ids(swapCards(cards, "a", "d"))).toBe("dxbca"));
  it("keeps a dragged order while results arrive", () => {
    expect(ids(keepOrder([card("n"), card("a"), card("b"), card("m"), card("c")], [card("c"), card("b"), card("a")]))).toBe("ncbma");
  });
});

describe("update dates", () => {
  const at = (every: string, from: string) => nextUpdateAt({ refreshEvery: every, createdAt: from })?.toISOString().slice(0, 10);
  it("counts a month by the calendar", () => {
    expect(at("month", "2027-01-31T10:00:00Z")).toBe("2027-02-28");
    expect(at("month", "2027-03-15T10:00:00Z")).toBe("2027-04-15");
    expect(at("week", "2027-01-02T10:00:00Z")).toBe("2027-01-09");
    expect(at("off", "2027-01-02T10:00:00Z")).toBeUndefined();
  });
  it("asks Google for everything since the last look", () => {
    const now = Date.now();
    expect([7, 14, 31, 60, 400].map((days) => googleSince(new Date(now - days * 86400_000), now))).toEqual(["qdr:w", "qdr:w2", "qdr:m", "qdr:m2", "qdr:y"]);
  });
});

it("old pages get site icons and plain links", () => {
  expect(sanitizeDesign({ layout: "grid" })).toMatchObject({ icon: "on", open: "link" });
  expect(sanitizeDesign({ icon: "off", open: "preview" })).toMatchObject({ icon: "off", open: "preview" });
});
