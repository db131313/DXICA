import { describe, expect, it } from "vitest";
import { defaultHero, inkOn, posterLines, safeLink } from "./hero";
import { sanitizeDesign } from "./registry";

describe("hero", () => {
  it("is off on pages saved before it existed", () => expect(sanitizeDesign({ layout: "grid" }).hero).toEqual(defaultHero()));
  it("keeps good values and replaces bad ones", () => {
    const { hero } = sanitizeDesign({ hero: { on: true, title: "Hello ", style: "poster", font: "Poster", ts: 9999, tc: "red", style2: 1, bg: "url(x)", photo: "javascript:alert(1)", bgImage: 'https://a.com/x.jpg") , url("y', buttons: [{ label: "Go", url: "a.com" }, null, 3, {}], links: ["a.com", 4] } });
    expect(hero).toMatchObject({ on: true, title: "Hello ", style: "poster", font: "Poster", ts: 260, tc: "#ffffff", bg: defaultHero().bg, photo: "", bgImage: "" });
    expect(hero.buttons).toEqual([{ label: "Go", url: "a.com" }, { label: "", url: "" }, { label: "", url: "" }]);
    expect(hero.links).toEqual(["a.com", ""]);
    expect(sanitizeDesign(sanitizeDesign({ hero })).hero).toEqual(hero);
  });
  it("only lets web, mail and phone links onto a page", () => {
    expect(safeLink("instagram.com/sea")).toBe("https://instagram.com/sea");
    expect(safeLink(" http://a.com ")).toBe("http://a.com/");
    expect(safeLink("me@sea.com")).toBe("mailto:me@sea.com");
    expect(safeLink("tel:+1 555 0100")).toBe("tel:+1 555 0100");
    for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\nscript:alert(1)", "data:text/html,x", "file:///etc/passwd", "hello", "mailto:", "tel:x", ""]) expect(safeLink(bad), bad).toBe("");
  });
  it("splits a long title into even poster lines", () => {
    expect(posterLines("Ocean")).toEqual(["Ocean"]);
    expect(posterLines("Life under the surface")).toEqual(["Life under", "the surface"]);
    expect(posterLines("").join("")).toBe("");
  });
  it("puts readable words on a button", () => {
    expect(inkOn("#ffffff")).toBe("#0c0c0d");
    expect(inkOn("#1d2bd8")).toBe("#ffffff");
  });
});
