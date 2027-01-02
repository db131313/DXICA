import type { LayoutId } from "@/styles/registry";
import { EXTRA_DEPTH } from "./layouts-extra";

/** Matches `perspective` on #view. */
export const PERSPECTIVE = 1100;

const STEPS = [1, 1.35, 1.8, 2.4, 3.2];
/** Longest side a card is ever drawn at, in real pixels. The largest stored copy is 2048. */
const MAX_SIDE = 2400;

/** How far each stage is pushed back (or, for the dome, pulled forward) by stageTransform. */
export function stageDepth(layout: LayoutId, push: number): number {
  const extra = EXTRA_DEPTH[layout];
  if (extra !== undefined) return extra;
  switch (layout) {
    case "vortex": return -120;
    case "galaxy": case "bloom": return layout === "galaxy" ? -180 : -200;
    case "ribbon": case "gyro": return -160;
    case "knot": return -220;
    case "cube": return -240;
    case "dome": return 760;
    case "swell": case "tunnel": case "deck": case "magnet": case "cascade": return 0;
    default: return -push;
  }
}

/**
 * How much larger than its layout size a card is drawn, so that perspective never has to enlarge a small bitmap.
 * The browser already multiplies by the screen's pixel density, so density must not be counted here.
 * It moves in steps, and only shrinks when the card is far below its step, because every change redraws the card.
 */
export function drawScale(current: number, depth: number, w: number, h: number, dpr: number, cap = 3.2): number {
  const seen = depth > PERSPECTIVE - 60 ? 1 : PERSPECTIVE / (PERSPECTIVE - depth); // Past the camera: not visible.
  const most = Math.min(cap, Math.max(1, MAX_SIDE / (Math.max(w, h, 1) * dpr)));
  const want = Math.min(most, STEPS.find((step) => step >= seen * 0.98) ?? STEPS.at(-1)!);
  if (want > current) return want;
  if (current > most) return want;
  return want < current * 0.6 ? want : current;
}
