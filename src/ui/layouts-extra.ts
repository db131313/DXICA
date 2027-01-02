import type { LayoutId } from "@/styles/registry";
import type { LayoutResult, Place, TileInput } from "./layouts";

/** Twelve more layouts: three that scroll with the page and nine 3D ones. Like the others, each is a pure function of its input. */
export type ExtraOpts = { W: number; H: number; size: number; gap: number; top: number; t: number; pos: number; yaw: number; pitch: number };

export const EXTRA_FLAT = ["magazine", "scatter", "hive"] as const;
export const EXTRA_3D = ["drift", "gallery", "arc", "stack", "saturn", "heart", "fountain", "domino", "burst"] as const;
type ExtraId = (typeof EXTRA_FLAT)[number] | (typeof EXTRA_3D)[number];
export const EXTRA_NAMES: Record<ExtraId, string> = {
  magazine: "Magazine", scatter: "Scatter", hive: "Hive",
  drift: "Drift", gallery: "Gallery", arc: "Arc", stack: "Stack", saturn: "Saturn", heart: "Heart", fountain: "Fountain", domino: "Domino", burst: "Burst",
};
/** Dragging spins these. The others move along instead. */
export const EXTRA_SPIN: LayoutId[] = ["saturn", "heart", "fountain", "domino", "burst"];
/** One card is always the front one, so these come to rest on a card. */
export const SNAP = new Set<LayoutId>(["deck", "arc", "stack"]);

const TAU = Math.PI * 2;
const DEG = 180 / Math.PI;
const GOLDEN = 2.39996;
const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const mod = (a: number, n: number) => ((a % n) + n) % n;
const ease = (v: number) => v * v * (3 - 2 * v);
/** The same "random" number for the same card, every frame. */
const dice = (i: number, salt: number) => mod(Math.sin(i * 127.1 + salt * 311.7) * 43758.5453, 1);
const put = (x: number, y: number, z: number, w: number, h: number, e: Partial<Place> = {}): Place => ({ x, y, z, w, h, rx: 0, ry: 0, rz: 0, o: 1, ...e });
const box = (ar: number, area: number, lo = 0.7, hi = 1.5) => {
  const a = cl(ar, lo, hi);
  const h = Math.sqrt(area / a);
  return [h * a, h] as const;
};
/** Rests on a card, glides to the next one, rests again. */
const steps = (q: number) => Math.floor(q) + ease(cl((mod(q, 1) - 0.55) / 0.45, 0, 1));

/** Slots on a 6 wide, 2 high spread: x, y, width, height. The first is the lead picture. */
type Slot = [number, number, number, number];
const SPREADS: Slot[][] = [
  [[0, 0, 4, 2], [4, 0, 2, 1], [4, 1, 2, 1]],
  [[0, 0, 2, 1], [2, 0, 2, 1], [4, 0, 2, 1]],
  [[2, 0, 4, 2], [0, 0, 2, 1], [0, 1, 2, 1]],
  [[0, 0, 3, 2], [3, 0, 3, 1], [3, 1, 1.5, 1], [4.5, 1, 1.5, 1]],
  [[0, 0, 6, 2]],
];
const SMALL_SPREADS: Slot[][] = [[[0, 0, 6, 2]], [[0, 0, 3, 1], [3, 0, 3, 1]], [[0, 0, 3, 2], [3, 0, 3, 1], [3, 1, 3, 1]]];
const ENDS: Slot[][] = [[], [[0, 0, 6, 2]], [[0, 0, 3, 1.5], [3, 0, 3, 1.5]]];

export function layoutExtra(layout: LayoutId, tiles: TileInput[], { W, H, size, gap, top, t, pos, yaw, pitch }: ExtraOpts): LayoutResult | null {
  const n = Math.max(tiles.length, 1);
  const small = W < 700;
  const M = Math.min(W, H * 1.25);
  const inner = Math.min(W - (small ? 16 : 48), 2000);

  if (layout === "magazine") {
    // Spreads that change shape down the page, with one lead picture in most of them.
    const out: LayoutResult = [];
    const unit = inner / 6;
    const row = (small ? inner * 0.5 : inner / 4.6) * (size / 240);
    const book = small ? SMALL_SPREADS : SPREADS;
    let y = top;
    let turn = 0;
    while (out.length < tiles.length) {
      const left = tiles.length - out.length;
      let spread = ENDS[left] ?? ENDS[0]!;
      for (let k = 0; !spread.length; k++) {
        const next = book[(turn + k) % book.length]!;
        // A small picture never leads a spread, because it would have to be enlarged.
        if (next.length > left || (tiles[out.length]?.tiny && next[0]![2] > 3 && k < book.length)) continue;
        spread = next;
        turn += k + 1;
      }
      for (const [sx, sy, sw, sh] of spread) out.push(put(-inner / 2 + (sx + sw / 2) * unit, y + (sy + sh / 2) * row, 0, sw * unit - gap, sh * row - gap));
      y += Math.max(...spread.map((slot) => slot[1] + slot[3])) * row;
    }
    out.height = y;
    return out;
  }
  if (layout === "scatter") {
    // Prints dropped on a table.
    const cols = Math.max(2, Math.round(inner / (size * (small ? 0.72 : 1.05) + gap)));
    const s = inner / cols;
    const rowH = s * 0.94;
    const out: LayoutResult = tiles.map((tile, i) => {
      const [w, h] = box(tile.ar, (s * (0.92 + 0.22 * dice(i, 1)) - gap) ** 2, 0.7, 1.45);
      const room = Math.max(0, inner / 2 - w / 2 - 10);
      const x = -inner / 2 + (i % cols) * s + s / 2 + (dice(i, 2) - 0.5) * s * 0.3;
      return put(cl(x, -room, room), top + s * 0.62 + Math.floor(i / cols) * rowH + (dice(i, 3) - 0.5) * s * 0.26, 0, w, h, { rz: (dice(i, 4) - 0.5) * 19 });
    });
    const lift = top + 6 - Math.min(...out.map((place) => place.y - place.h / 2));
    for (const place of out) place.y += lift;
    out.height = Math.max(top, ...out.map((place) => place.y + place.h / 2 + s * 0.1));
    return out;
  }
  if (layout === "hive") {
    // A honeycomb. CSS cuts each card into a hexagon.
    const cols = Math.max(2, Math.round(inner / (size * (small ? 0.62 : 0.9))));
    const s = inner / (cols + 0.5);
    const high = s * 1.1547;
    const out: LayoutResult = [];
    for (let row = 0; out.length < tiles.length; row++)
      for (let k = 0; k < cols && out.length < tiles.length; k++) out.push(put(-inner / 2 + (k + 0.5 + (row % 2) / 2) * s, top + high / 2 + row * high * 0.75, 0, s - gap, (s - gap) * 1.1547));
    out.height = top + (Math.ceil(tiles.length / cols) - 1) * high * 0.75 + high;
    return out;
  }
  if (layout === "drift") {
    // A tilted wall. Columns slide past each other in opposite directions.
    const across = Math.max(W * 1.25, H * 1.5);
    const down = Math.max(H * 2, W * 1.15);
    const s = cl(Math.sqrt((across * down) / n), M * 0.2, M * 0.46);
    const cols = Math.max(3, Math.round(across / s));
    return tiles.map((_, i) => {
      const col = i % cols;
      const inCol = Math.ceil((n - col) / cols);
      const step = s * 0.78;
      const L = Math.max(inCol, 3) * step;
      const way = col % 2 ? -1 : 1;
      const y = mod(Math.floor(i / cols) * step + way * (t * 34 + pos * 90), L) - L / 2;
      const o = cl((L / 2 - Math.abs(y)) / (step * 0.5), 0, 1);
      return put((col - (cols - 1) / 2) * s, y, 0, s - gap - 6, step - gap - 6, { o, jump: 1 });
    });
  }
  if (layout === "gallery") {
    // A long hall with pictures on both walls. You walk down it.
    const wall = Math.min(W * 0.46, 620);
    const h = Math.min(H * 0.56, 470);
    const step = h * 1.5;
    const D = Math.max(Math.ceil(n / 2), 3) * step;
    return tiles.map((tile, i) => {
      const side = i % 2 ? 1 : -1;
      const z = mod(Math.floor(i / 2) * step + (i % 2) * step * 0.5 + t * 95 + pos * 160, D) - D + 760;
      const w = h * cl(tile.ar, 0.75, 1.3);
      return put(side * wall, 0, z, w, h, { ry: -side * 74, o: cl((z + Math.min(D - 760, 5200)) / 900, 0, 1) * cl((800 - z) / 260, 0, 1), jump: 1 });
    });
  }
  if (layout === "arc") {
    // The top of a giant wheel. One picture stands in the middle and the rest roll over the edge.
    const h = Math.min(H * 0.5, W * 0.62, 460);
    const R = Math.max(W * 0.95, h * 2.6);
    const step = (h * 1.02 + gap) / R;
    const now = pos + steps(t * 0.32);
    return tiles.map((tile, i) => {
      const d = mod(i - now + n / 2, n) - n / 2;
      const a = d * step;
      const near = Math.max(0, 1 - Math.abs(d));
      const w = h * cl(tile.ar, 0.7, 1);
      return put(Math.sin(a) * R, (1 - Math.cos(a)) * R - h * 0.1, near * 130 - Math.min(Math.abs(d), 4) * 30, w, h, { rz: a * DEG, o: cl(n / 2 - Math.abs(d), 0, 1) * cl((1.25 - Math.abs(a)) * 4, 0, 1), jump: 1 });
    });
  }
  if (layout === "stack") {
    // Pictures queue up behind each other. The front one flies past you and the next takes its place.
    const h = Math.min(H * 0.52, W * 0.7, 500);
    const now = pos + steps(t * 0.38);
    return tiles.map((tile, i) => {
      let d = mod(i - now, n);
      if (d > n - 1) d -= n;
      const w = h * cl(tile.ar, 0.75, 1.5);
      if (d < 0) return put(0, h * 0.14 - d * h * 0.75, -d * 420, w, h, { rx: d * 24, o: cl(1 + d * 1.25, 0, 1), jump: 1 });
      return put(0, h * 0.14 - d * h * 0.15, -d * 135, w, h, { o: cl((8.5 - d) / 2, 0, 1) * cl(n - 1 - d + 0.01, 0, 1), jump: 1 });
    });
  }
  if (layout === "saturn") {
    // A planet of pictures with a ring round it, or two when there are enough.
    const R = Math.min(W * (small ? 0.62 : 0.52), H * 0.78, 640);
    const globe = Math.max(1, Math.round(n * 0.5));
    const inside = n > 64 ? Math.ceil((n - globe) * 0.42) : 0; // One full ring looks better than two thin ones.
    const r0 = R * 0.43;
    return tiles.map((tile, i) => {
      if (i < globe) {
        const lat = Math.asin(1 - (2 * (i + 0.5)) / globe);
        const th = i * GOLDEN + t * 0.1;
        const [w, h] = box(tile.ar, ((12.57 * r0 * r0) / globe) * 1.05, 0.85, 1.2);
        return put(r0 * Math.cos(lat) * Math.sin(th), -r0 * Math.sin(lat), r0 * Math.cos(lat) * Math.cos(th), w, h, { ry: th * DEG, rx: lat * DEG });
      }
      const k = i - globe;
      const outer = k >= inside;
      const m = outer ? n - globe - inside : inside;
      const r = R * (outer ? 1 : 0.76);
      const th = ((outer ? k - inside : k) / m) * TAU - t * (outer ? 0.16 : 0.26);
      const s = Math.min(((TAU * r) / m) * 0.9, R * 0.2);
      return put(Math.sin(th) * r, 0, Math.cos(th) * r, s, s * 0.66, { ry: th * DEG, rx: 20, two: 1, jump: 1 });
    });
  }
  if (layout === "heart") {
    // A beating heart. It sways instead of turning right round, so it always reads as a heart.
    const beat = 1 + 0.045 * Math.exp(-mod(t * 1.1, 1) * 5) + 0.03 * Math.exp(-mod(t * 1.1 - 0.22, 1) * 5);
    const S = (Math.min(W * 0.44, H * 0.45, 490) / 16) * beat;
    // Rings from the outline inwards, with cards shared out by length so that none of them crowd.
    const rings = Math.max(1, Math.round(Math.sqrt(n / 10)));
    const weight = Array.from({ length: rings }, (_, k) => 1 - (k / rings) * 0.95);
    const all = weight.reduce((a, b) => a + b, 0);
    let ring = 0;
    let seat = 0;
    let used = 0;
    let seats = Math.max(1, Math.round((n * weight[0]!) / all));
    return tiles.map((tile) => {
      if (seat >= seats && ring < rings - 1) {
        used += seats;
        ring++;
        seat = 0;
        seats = ring === rings - 1 ? Math.max(1, n - used) : Math.max(1, Math.round((n * weight[ring]!) / all));
      }
      const f = weight[ring]!;
      const u = ((seat++ + (ring % 2) / 2) / seats) * TAU + t * 0.05 * (ring % 2 ? -1 : 1);
      const x = 16 * Math.sin(u) ** 3 * f * S;
      const notch = Math.cos(u) > 0 ? 5 * Math.exp(-((16 * Math.sin(u) ** 3) ** 2) / 20) : 0; // Deeper than the plain curve, so cards do not fill it in.
      const y = (notch - (13 * Math.cos(u) - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u))) * f * S;
      const [w, h] = box(tile.ar, (S * cl(29 / Math.sqrt(n), 2.9, 8)) ** 2, 0.8, 1.25);
      return put(x, y - S * 2.6, (1 - f) * S * 9 + 10, w, h, { ry: (x / (16 * S)) * 26, rx: (-y / (16 * S)) * 16, two: 1 });
    });
  }
  if (layout === "fountain") {
    // Pictures shoot up from the middle, open out and fall.
    const out = Math.min(W * 0.46, 620);
    return tiles.map((tile, i) => {
      const f = mod(i / n + t * 0.045, 1);
      const a = i * GOLDEN;
      const r = out * (0.06 + 0.94 * f) * (0.72 + 0.28 * dice(i, 1));
      const [w, h] = box(tile.ar, (M * 0.19 * (0.5 + 0.7 * ease(Math.min(1, f * 1.6)))) ** 2);
      const up = 4 * f * (1 - f) * H * (0.78 + 0.16 * dice(i, 2));
      return put(Math.sin(a) * r, H * 0.44 - up, Math.cos(a) * r, w, h, { ry: -yaw, rx: -pitch, rz: (f - 0.35) * 46 * (Math.sin(a) > 0 ? 1 : -1), o: cl(f * 9, 0, 1) * cl((1 - f) * 7, 0, 1), jump: 1 });
    });
  }
  if (layout === "domino") {
    // Dominoes on a ring. The fall runs round and round, and each one stands up again behind it.
    const R = Math.min(W * 0.4, H * 0.62, 520);
    const step = TAU / n;
    const h = cl(R * step * 2.6, R * 0.34, R * 0.72);
    return tiles.map((tile, i) => {
      const th = i * step;
      const behind = mod(t * 0.55 - th, TAU) / TAU;
      const fall = behind < 0.06 ? ease(behind / 0.06) : behind < 0.55 ? 1 : ease(cl(1 - (behind - 0.55) / 0.2, 0, 1));
      const lean = fall * 74;
      const w = h * cl(tile.ar, 0.7, 0.95);
      // It turns about its foot, so the middle of the card moves forward and down.
      const ahead = Math.sin(lean / DEG) * (h / 2);
      const x = Math.sin(th) * R + Math.cos(th) * ahead;
      const z = Math.cos(th) * R - Math.sin(th) * ahead;
      return put(x, -R * 0.02 - Math.cos(lean / DEG) * (h / 2), z, w, h, { ry: th * DEG - 90, rx: lean, two: 1 });
    });
  }
  if (layout === "burst") {
    // A wall of pictures flies apart, hangs in the air and comes back together.
    const cols = Math.max(1, Math.ceil(Math.sqrt((n * W) / H)));
    const s = Math.min((W * 0.86) / cols, (H * 0.84) / Math.ceil(n / cols));
    const open = ease(cl(0.5 - 0.95 * Math.cos(t * 0.45), 0, 1));
    return tiles.map((_, i) => {
      const rows = Math.ceil(n / cols);
      const row = Math.floor(i / cols);
      const inRow = row === rows - 1 ? n - row * cols : cols;
      const x = ((i % cols) - (inRow - 1) / 2) * s;
      const y = (row - (rows - 1) / 2) * s;
      const q = open * (0.75 + 0.25 * dice(i, 1));
      const spin = (salt: number) => (dice(i, salt) - 0.5) * 84 * open;
      return put(x * (1 + q * 0.75), y * (1 + q * 0.6), (dice(i, 5) * 1.25 - 0.75) * 620 * q, s - gap, s - gap, { rx: spin(2), ry: spin(3), rz: spin(4) * 0.5, two: 1 });
    });
  }
  return null;
}

/** Where the camera sits for these layouts. `push` is how far the scene is moved back. */
export const EXTRA_DEPTH: Partial<Record<LayoutId, number>> = { drift: -260, gallery: 0, arc: 0, stack: 0, saturn: -240, heart: -40, fountain: -200, domino: -280, burst: -60 };

export function extraStage(layout: LayoutId, { yaw, pitch, t }: { yaw: number; pitch: number; t: number }): string | null {
  const z = EXTRA_DEPTH[layout];
  if (z === undefined) return null;
  const back = z ? `translateZ(${z}px) ` : "";
  switch (layout) {
    case "drift": return `${back}rotateX(46deg) rotateZ(-30deg)`;
    case "gallery": return `rotateY(${Math.sin(t * 0.22) * 7}deg)`;
    case "arc": case "stack": return "";
    case "saturn": return `${back}rotateZ(-14deg) rotateX(${pitch - 12}deg) rotateY(${yaw * 0.6}deg)`;
    case "heart": case "burst": return `${back}rotateX(${pitch * 0.6 + 4}deg) rotateY(${Math.sin(yaw / DEG) * (layout === "heart" ? 34 : 24)}deg)`;
    case "domino": return `${back}rotateX(${pitch - 24}deg) rotateY(${yaw * 0.5}deg)`;
    default: return `${back}rotateX(${pitch}deg) rotateY(${yaw}deg)`;
  }
}

export const EXTRA_ICONS: Record<ExtraId, string> = {
  magazine: "M2 3h13v11H2zM16 3h6v5h-6zM16 9h6v5h-6zM2 15h6v6H2zM9 15h6v6H9zM16 15h6v6h-6z",
  scatter: "M3 4l8-2 2 8-8 2zM14 5l7 2-2 7-7-2zM2 15l7-2 2 7-7 2zM13 15l8-1 1 7-8 1z",
  hive: "M8 1l4 2.3v4.6L8 10.2 4 7.9V3.3zM17 1l4 2.3v4.6l-4 2.3-4-2.3V3.3zM12.5 8.8l4 2.3v4.6l-4 2.3-4-2.3v-4.6zM3.5 10.5l4 2.3v2.4l-4 2.3-2.5-1.4v-4.2zM21.5 10.5l1.5.9v5.2l-1.5.9-4-2.3v-2.4zM8 18.2l4 2.3V23H4v-2.5zM17 18.2l4 2.3V23h-8v-2.5z",
  drift: "M1 10l6-4 4 3-6 4zM8 5l6-4 4 3-6 4zM6 14l6-4 4 3-6 4zM13 9l6-4 4 3-6 4zM11 18l6-4 4 3-6 4z",
  gallery: "M1 1l6 5v12l-6 5zM23 1l-6 5v12l6 5zM8 7l2 2v6l-2 2zM16 7l-2 2v6l2 2zM11 10h2v4h-2z",
  arc: "M8 3h8v12H8zM1 9l5-3 3 11-5 3zM23 9l-5-3-3 11 5 3zM9 17h6v2H9z",
  stack: "M3 11h18v11H3zM5 7h14v3H5zM7 4h10v2H7zM9 1.5h6V3H9z",
  saturn: "M12 5a7 7 0 0 1 6.9 6L5.2 13.8A7 7 0 0 1 12 5zM18.6 14A7 7 0 0 1 6 15.8zM1 15l3-2 1 2-2 1.5 1 1 16-6-.5-1.5 3-.5v3L4 20z",
  heart: "M12 21L3 12.5A5.6 5.6 0 0 1 12 6a5.6 5.6 0 0 1 9 6.5z",
  fountain: "M10 13h4v9h-4zM10 7h4v4h-4zM5 4h4v4H5zM15 4h4v4h-4zM1 9h4v4H1zM19 9h4v4h-4zM1 16h3v4H1zM20 16h3v4h-3z",
  domino: "M2 4h4v16H2zM8 4.5l4 .5-2 15-4-.5zM14 7l3.6 1.7L11.3 21l-3.3-1zM20 12l2.3 3.2L12.5 21.5l.5-3.5z",
  burst: "M9 9h6v6H9zM11 1h3v5h-3zM10 18h3v5h-3zM1 10h5v3H1zM18 11h5v3h-5zM3 3l4 2-2 3-3-3zM21 3l-2 5-3-2zM3 21l2-5 3 3zM21 20l-5-1 2-3z",
};

type Look = { gap: number; r: number; tone: "None" | "Mono" | "Warm" | "Vivid"; shadow: number; bg: number; bw: number; size: number; fx: string; hue: number };
export const EXTRA_LOOKS: [LayoutId, Look][] = [
  ["magazine", { gap: 10, r: 2, tone: "None", shadow: 0, bg: 2, bw: 0, size: 240, fx: "", hue: 265 }],
  ["scatter", { gap: 10, r: 2, tone: "None", shadow: 26, bg: 2, bw: 9, size: 260, fx: "", hue: 265 }],
  ["hive", { gap: 8, r: 0, tone: "Vivid", shadow: 0, bg: 0, bw: 0, size: 230, fx: "aurora", hue: 70 }],
  ["drift", { gap: 8, r: 14, tone: "None", shadow: 0, bg: 0, bw: 0, size: 220, fx: "", hue: 265 }],
  ["gallery", { gap: 8, r: 0, tone: "None", shadow: 0, bg: 6, bw: 0, size: 220, fx: "beam", hue: 250 }],
  ["arc", { gap: 26, r: 22, tone: "None", shadow: 30, bg: 7, bw: 0, size: 220, fx: "", hue: 265 }],
  ["stack", { gap: 8, r: 16, tone: "None", shadow: 50, bg: 0, bw: 0, size: 220, fx: "silk", hue: 265 }],
  ["saturn", { gap: 6, r: 4, tone: "None", shadow: 0, bg: 0, bw: 0, size: 220, fx: "stars", hue: 290 }],
  ["heart", { gap: 6, r: 12, tone: "None", shadow: 0, bg: 0, bw: 0, size: 220, fx: "lava", hue: 10 }],
  ["fountain", { gap: 6, r: 8, tone: "Vivid", shadow: 0, bg: 0, bw: 0, size: 220, fx: "aurora", hue: 220 }],
  ["domino", { gap: 6, r: 6, tone: "None", shadow: 0, bg: 0, bw: 0, size: 220, fx: "horizon", hue: 190 }],
  ["burst", { gap: 4, r: 0, tone: "None", shadow: 0, bg: 6, bw: 0, size: 220, fx: "", hue: 265 }],
];
