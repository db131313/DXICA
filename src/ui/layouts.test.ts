import { describe, expect, it } from "vitest";
import { layoutCards } from "./layouts";

const opts = { W: 1440, H: 900, size: 240, gap: 0, t: 0, pos: 0 };

describe("tiny images", () => {
  it("shows tiny cards smaller in the grid", () => {
    const places = layoutCards("grid", [{ ar: 1 }, { ar: 1, tiny: true }], opts);
    expect(places[1]!.w).toBeLessThan(places[0]!.w);
    expect(places[1]!.h).toBeLessThan(places[0]!.h);
  });

  it("does not give a tiny image a large bento slot", () => {
    const places = layoutCards("bento", [{ ar: 1, img: "a.jpg", tiny: true }, { ar: 1, img: "b.jpg" }], { ...opts, gap: 12 });
    expect(places[0]!.w).toBeLessThan(places[1]!.w * 1.2);
  });

  it("shows tiny cards smaller in orbit", () => {
    const places = layoutCards("orbit", [{ ar: 1 }, { ar: 1, tiny: true }], opts);
    expect(places[1]!.w).toBeLessThan(places[0]!.w);
    expect(places[1]!.h).toBeLessThan(places[0]!.h);
  });

  it("does not put a tiny image in the front deck slot", () => {
    const places = layoutCards("deck", [{ ar: 1, tiny: true }, { ar: 1 }, { ar: 1 }], { ...opts, size: 220, gap: 8 });
    expect(places[0]!.z).toBeLessThan(places[1]!.z);
  });
});
