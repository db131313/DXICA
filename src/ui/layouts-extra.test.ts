import { describe, expect, it } from "vitest";
import { LAYOUTS, type LayoutId } from "@/styles/registry";
import { stageDepth } from "./draw-scale";
import { ICONS, NAMES, layoutCards } from "./layouts";
import { EXTRA_3D, EXTRA_FLAT } from "./layouts-extra";
import { stageTransform } from "./layouts-more";

const cards = (n: number) => Array.from({ length: n }, (_, i) => ({ ar: [0.6, 1, 1.5, 2.2][i % 4]!, img: "a.jpg", tiny: i % 11 === 5 }));
const at = (layout: LayoutId, n: number, t = 0, W = 1440, H = 900, top?: number) => layoutCards(layout, cards(n), { W, H, size: 240, gap: 8, t, pos: t / 3, yaw: 20, pitch: -8, top });

describe("every layout", () => {
  it("has a name and an icon", () => {
    for (const layout of LAYOUTS) expect([layout, Boolean(NAMES[layout]), /^[\dMmLlHhVvAaZz .-]+$/.test(ICONS[layout])]).toEqual([layout, true, true]);
  });
  it("places every card, whatever the number of cards, screen or moment", () => {
    for (const layout of LAYOUTS)
      for (const n of [1, 2, 3, 7, 40, 200])
        for (const [W, H] of [[1440, 900], [390, 380]] as const)
          for (const t of [0, 3.7, 500]) {
            const places = at(layout, n, t, W, H);
            expect(places.length, layout).toBe(n);
            for (const p of places) {
              const bad = Object.entries(p).find(([, value]) => !Number.isFinite(value));
              if (bad || p.w <= 0 || p.h <= 0 || p.o < 0 || p.o > 1) throw new Error(`${layout} with ${n} cards at ${t}: ${JSON.stringify(p)}`);
            }
          }
  });
  it("moves the scene back exactly as far as picture sharpness expects", () => {
    for (const layout of EXTRA_3D) {
      const z = /translateZ\((-?\d+)px\)/.exec(stageTransform(layout, { yaw: 0, pitch: 0, t: 0, lift: 0 }, 900, 0))?.[1] ?? "0";
      expect(stageDepth(layout, 0), layout).toBe(Number(z));
    }
  });
});

describe("new flat layouts", () => {
  it("stay inside the page and start where they are told to", () => {
    for (const layout of EXTRA_FLAT)
      for (const W of [1440, 390]) {
        const places = at(layout, 23, 0, W, 900, 30);
        for (const p of places) {
          expect(Math.abs(p.x) + p.w / 2, layout).toBeLessThanOrEqual(W / 2);
          expect(p.y + p.h / 2, layout).toBeLessThanOrEqual(places.height!);
        }
        expect(Math.min(...places.map((p) => p.y - p.h / 2)), layout).toBeGreaterThan(0);
      }
  });
  it("fit Magazine cards together without overlaps", () => {
    const places = layoutCards("magazine", Array.from({ length: 29 }, () => ({ ar: 1, img: "a.jpg" })), { W: 1440, H: 900, size: 240, gap: 10, t: 0, pos: 0 });
    places.forEach((a, i) => places.slice(i + 1).forEach((b) => expect(Math.abs(a.x - b.x) + 0.01 >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) + 0.01 >= (a.h + b.h) / 2).toBe(true)));
  });
});
