import { describe, expect, it } from "vitest";
import type { EditorCard } from "./cards";
import { keepLocal } from "./cards";
import { neededLong } from "./CardImage";
import { PERSPECTIVE, drawScale } from "./draw-scale";

describe("drawing size of a card", () => {
  it("draws a flat card at its own size, whatever the screen density", () => {
    expect(drawScale(1, 0, 240, 240, 1)).toBe(1);
    expect(drawScale(1, 0, 240, 240, 2)).toBe(1);
  });

  it("covers the enlargement that perspective adds", () => {
    for (const depth of [100, 300, 480]) {
      expect(drawScale(1, depth, 200, 200, 2)).toBeGreaterThanOrEqual((PERSPECTIVE / (PERSPECTIVE - depth)) * 0.97);
    }
  });

  it("does not redraw for small movements", () => {
    const near = drawScale(1, 400, 200, 200, 2);
    expect(drawScale(near, 330, 200, 200, 2)).toBe(near);
  });

  it("never draws a card past the largest useful size", () => {
    expect(1100 * drawScale(1, 700, 1100, 700, 2) * 2).toBeLessThanOrEqual(2400);
  });
});

describe("file size a card needs", () => {
  it("counts the part of a tall picture that a square card crops away", () => {
    expect(neededLong(300, 300, 0.75)).toBe(400);
    expect(neededLong(300, 300, 1.5)).toBe(450);
    expect(neededLong(300, 200, 1.5)).toBe(300);
  });
});

describe("a picture that would not load", () => {
  const base: EditorCard = { id: "1", title: "", by: "", url: "", img: "https://a.example/1.jpg", ar: 1, hidden: false, over: {}, edit: {} };
  it("brings its card back when our own copy arrives", () => {
    const failed = { ...base, hidden: true, failed: base.img };
    expect(keepLocal(base, failed).hidden).toBe(true);
    expect(keepLocal({ ...base, img: "/api/uploads/x.webp" }, failed).hidden).toBe(false);
  });
  it("keeps a card hidden when the user hid it", () => {
    expect(keepLocal({ ...base, img: "/api/uploads/x.webp" }, { ...base, hidden: true }).hidden).toBe(true);
  });
});
