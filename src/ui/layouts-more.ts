import type { LayoutId } from "@/styles/registry";
import type { Place, TileInput } from "./layouts";
import { EXTRA_SPIN, extraStage } from "./layouts-extra";

/** Ten more 3D layouts. Every one is a pure function of the cards, the screen and the camera. */
export type MoreOpts = { W: number; H: number; gap: number; t: number; pos: number; yaw: number; pitch: number; mx: number; my: number };
type V = [number, number, number];

export const MORE_IDS = ["galaxy", "vortex", "ribbon", "knot", "cube", "gyro", "bloom", "dome", "cascade", "magnet"] as const;
export const MORE_NAMES: Record<(typeof MORE_IDS)[number], string> = {
  galaxy: "Galaxy", vortex: "Vortex", ribbon: "Ribbon", knot: "Knot", cube: "Cube", gyro: "Gyro", bloom: "Bloom", dome: "Dome", cascade: "Cascade", magnet: "Magnet",
};
/** Dragging spins these. Cascade scrolls instead, and Magnet pans. */
export const SPIN = new Set<LayoutId>(["orbit", "drum", "helix", "swell", "galaxy", "vortex", "ribbon", "knot", "cube", "gyro", "bloom", "dome", ...EXTRA_SPIN]);

const TAU = Math.PI * 2;
const DEG = 180 / Math.PI;
const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const mod = (a: number, n: number) => ((a % n) + n) % n;
const ease = (v: number) => v * v * (3 - 2 * v);
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const box = (ar: number, area: number, lo = 0.7, hi = 1.5) => {
  const a = cl(ar, lo, hi);
  const h = Math.sqrt(area / a);
  return [h * a, h] as const;
};
const put = (x: number, y: number, z: number, w: number, h: number, e: Partial<Place> = {}): Place => ({ x, y, z, w, h, rx: 0, ry: 0, rz: 0, o: 1, ...e });

/** Turns a card so its right edge follows `right` and its face looks along `normal`. Matches rotateY, rotateX, rotateZ. */
function facing(right: V, normal: V) {
  const n = unit(normal);
  const d = dot(right, n);
  const x = unit([right[0] - n[0] * d, right[1] - n[1] * d, right[2] - n[2] * d]);
  const y = cross(n, x);
  return { ry: Math.atan2(n[0], n[2]) * DEG, rx: Math.asin(cl(-n[1], -1, 1)) * DEG, rz: Math.atan2(x[1], y[1]) * DEG };
}

export function layoutMore(layout: LayoutId, tiles: TileInput[], { W, H, gap, t, pos, yaw, pitch, mx, my }: MoreOpts): Place[] | null {
  const n = Math.max(tiles.length, 1);
  const small = W < 700;
  const M = Math.min(W, H * 1.25);

  if (layout === "galaxy") {
    // Three spiral arms. The centre turns faster than the edge, and every card keeps facing you.
    const R = Math.min(W * 0.62, H * 0.85, 760);
    return tiles.map((tile, i) => {
      const f = Math.sqrt((i + 1.2) / (n + 1));
      const r = R * (0.16 + 0.84 * f);
      const a = (i % 3) * (TAU / 3) + f * 4.4 + (t * 0.3) / (0.35 + f);
      const [w, h] = box(tile.ar, (R * (0.13 + 0.11 * f)) ** 2);
      return put(Math.cos(a) * r, Math.sin(i * 7.3) * R * 0.07 * (1.3 - f), Math.sin(a) * r, w, h, { ry: -yaw, rx: 34 - pitch });
    });
  }
  if (layout === "vortex") {
    // A funnel. Cards rise as they whirl, and fade at both ends so the loop has no seam.
    const span = H * 1.25;
    const top = Math.min(W * 0.5, 560);
    return tiles.map((tile, i) => {
      const f = mod(i / n + t * 0.018, 1);
      const r = 46 + (top - 46) * f ** 1.5;
      const a = i * 2.39996 + t * (0.9 - 0.55 * f);
      const [w, h] = box(tile.ar, (Math.min(M * 0.2, 170) * (0.42 + 0.75 * f)) ** 2);
      return put(Math.sin(a) * r, span * (0.5 - f), Math.cos(a) * r, w, h, { ry: a * DEG, rx: 16, rz: -7, o: cl(f * 9, 0, 1) * cl((1 - f) * 9, 0, 1), jump: 1 });
    });
  }
  if (layout === "ribbon") {
    // A Mobius strip: one side, one edge. Cards flow round it and come back flipped.
    const R = Math.min(W * 0.4, H * 0.52, 470);
    const rows = small ? 2 : 3;
    const cols = Math.ceil(n / rows);
    const s = Math.min((TAU * R) / cols - gap * 0.5, R * 0.42);
    return tiles.map((_, i) => {
      const u = (Math.floor(i / rows) / cols) * TAU + t * 0.12;
      const v = ((i % rows) - (rows - 1) / 2) * (s + gap * 0.5);
      const at = (p: number, q: number): V => {
        const k = R + q * Math.cos(p / 2);
        return [k * Math.cos(p), q * Math.sin(p / 2), k * Math.sin(p)];
      };
      const p = at(u, v);
      const a = at(u + 0.01, v);
      const b = at(u, v + 1);
      const along: V = [a[0] - p[0], a[1] - p[1], a[2] - p[2]];
      const across: V = [b[0] - p[0], b[1] - p[1], b[2] - p[2]];
      return put(p[0], p[1], p[2], s, s, { ...facing(along, cross(along, across)), two: 1, jump: 1 });
    });
  }
  if (layout === "knot") {
    // A trefoil knot. Cards ride along it like a train that never arrives.
    const S = Math.min(W * 0.17, H * 0.2, 175);
    const at = (p: number): V => [S * (Math.sin(p) + 2 * Math.sin(2 * p)), S * (Math.cos(p) - 2 * Math.cos(2 * p)), -S * 1.5 * Math.sin(3 * p)];
    const s = Math.min((S * 28) / n, S * 0.95);
    return tiles.map((tile, i) => {
      const u = (i / n) * TAU + t * 0.07;
      const p = at(u);
      const q = at(u + 0.01);
      const along: V = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      const w = s * cl(tile.ar, 0.8, 1.25);
      return put(p[0], p[1], p[2], w, s * 1.15, { ...facing(along, [p[0] * 0.5, p[1] * 0.5, p[2] + S * 1.2]), two: 1, jump: 1 });
    });
  }
  if (layout === "cube") {
    // Six walls of cards that breathe apart and close again.
    const per = Math.ceil(n / 6);
    const c = Math.max(1, Math.ceil(Math.sqrt(per)));
    const S = Math.min(W * 0.62, H * 0.6, 580);
    const s = S / c;
    const open = S / 2 + 10 + S * 0.16 * (0.5 - 0.5 * Math.cos(t * 0.7));
    return tiles.map((_, i) => {
      const face = i % 6;
      const k = Math.floor(i / 6);
      const inRow = Math.min(c, Math.ceil((n - face) / 6) - Math.floor(k / c) * c);
      const w = S / Math.max(1, inRow);
      const a = -S / 2 + (k % c) * w + w / 2;
      const rows = Math.max(1, Math.ceil(Math.ceil((n - face) / 6) / c));
      const h = S / rows;
      const b = -S / 2 + Math.floor(k / c) * h + h / 2;
      const g = Math.min(gap, s * 0.3);
      if (face < 4) {
        const th = (face * Math.PI) / 2;
        return put(Math.sin(th) * open + Math.cos(th) * a, b, Math.cos(th) * open - Math.sin(th) * a, w - g, h - g, { ry: th * DEG });
      }
      const up = face === 4 ? -1 : 1;
      return put(a, up * open, -up * b, w - g, h - g, { rx: -up * 90 });
    });
  }
  if (layout === "gyro") {
    // Three rings, one inside the other, each turning on its own axis.
    const R = Math.min(W * 0.5, H * 0.52, 540);
    const share = [0.46, 0.32, 0.22];
    const count = [Math.ceil(n * share[0]!), Math.ceil(n * share[1]!)];
    return tiles.map((tile, i) => {
      const ring = i < count[0]! ? 0 : i < count[0]! + count[1]! ? 1 : 2;
      const first = ring === 0 ? 0 : ring === 1 ? count[0]! : count[0]! + count[1]!;
      const m = ring === 2 ? Math.max(1, n - first) : count[ring]!;
      const r = R * [1, 0.68, 0.38][ring]!;
      const a = ((i - first) / m) * TAU + t * [0.22, -0.34, 0.5][ring]!;
      const lean = [0.3, 1.2, 0.7][ring]! + t * [0.05, 0.09, -0.13][ring]!;
      const turn = (v: V): V => {
        const y = v[1] * Math.cos(lean) - v[2] * Math.sin(lean);
        const z = v[1] * Math.sin(lean) + v[2] * Math.cos(lean);
        const tw = [-0.4, 0.75, 2.3][ring]!;
        return [v[0] * Math.cos(tw) - y * Math.sin(tw), v[0] * Math.sin(tw) + y * Math.cos(tw), z];
      };
      const out = turn([Math.sin(a), 0, Math.cos(a)]);
      const along = turn([Math.cos(a), 0, -Math.sin(a)]);
      const h = Math.min(((TAU * r) / m) * 0.96, R * 0.36);
      return put(out[0] * r, out[1] * r, out[2] * r, h * cl(tile.ar, 0.8, 1), h * 1.2, { ...facing(along, out), two: 1, jump: 1 });
    });
  }
  if (layout === "bloom") {
    // A flower. Rings of petals open and close, the outer ones last.
    const R = Math.min(W * 0.54, H * 0.58, 580);
    const rings: number[] = [];
    for (let left = n, k = 5; left > 0; k += 5) {
      rings.push(Math.min(k, left));
      left -= k;
    }
    let ring = 0;
    let seat = 0;
    return tiles.map((tile) => {
      const m = rings[ring]!;
      const f = (ring + 0.7) / rings.length;
      const open = 0.3 + 0.7 * ease(0.5 - 0.5 * Math.cos(t * 0.5 - f * 1.3));
      const a = (seat / m) * TAU + ring * 0.62 + t * 0.05;
      const tilt = (1 - open) * 1.15 + 0.12;
      const r = R * f * (0.4 + 0.6 * open);
      const radial: V = [Math.cos(a), Math.sin(a), 0];
      const along: V = [-Math.sin(a), Math.cos(a), 0];
      const normal: V = [-radial[0] * Math.sin(tilt), -radial[1] * Math.sin(tilt), Math.cos(tilt)];
      const h = R * (0.2 + 0.22 * f);
      const place = put(radial[0] * r, radial[1] * r, R * 0.75 * f * (1 - open) - ring * 14 + 90, h * cl(tile.ar, 0.7, 1.1), h, { ...facing(along, normal), two: 1 });
      if (++seat >= m) {
        ring++;
        seat = 0;
      }
      return place;
    });
  }
  if (layout === "dome") {
    // You stand in the middle and the pictures surround you.
    const R = small ? 620 : 900;
    const rows = small ? 5 : 4;
    const cols = Math.ceil(n / rows);
    const step = TAU / Math.max(cols, small ? 9 : 13);
    const loops = Math.max(1, Math.round(TAU / (step * cols)));
    return tiles.map((tile, i) => {
      const r = Math.floor(i / cols);
      const lat = ((r - (rows - 1) / 2) * 0.36);
      const a = ((i % cols) + (r % 2) / 2) * (TAU / cols / loops) * loops;
      const w = ((TAU * R * Math.cos(lat)) / cols) * 0.94 - gap;
      const h = R * 0.345 - gap;
      return put(Math.sin(a) * Math.cos(lat) * R, Math.sin(lat) * R, -Math.cos(a) * Math.cos(lat) * R, Math.min(w, h * 1.7), h, { ry: -a * DEG, rx: lat * DEG });
    });
  }
  if (layout === "cascade") {
    // A waterfall. Cards slide in from the horizon, tip over the edge and pour past you.
    const cols = small ? 3 : W < 1200 ? 5 : 7;
    const s = Math.min((W * 1.15) / cols, 250);
    const rows = Math.max(Math.ceil(n / cols), 7);
    const L = rows * s;
    const bend = s * 1.5;
    const flat = L * 0.5;
    const lip = -H * 0.22;
    return tiles.map((_, i) => {
      const col = i % cols;
      const d = mod(Math.floor(i / cols) * s + (col % 2) * s * 0.5 + t * 52 + pos * 90, L);
      const x = (col - (cols - 1) / 2) * s;
      const o = cl(d / (s * 1.6), 0, 1) * cl((L - d) / s, 0, 1);
      const arc = (bend * Math.PI) / 2;
      let y = lip;
      let z = d - flat;
      let a = 0;
      if (d > flat + arc) {
        y = lip + bend + (d - flat - arc);
        z = bend;
        a = 1;
      } else if (d > flat) {
        a = (d - flat) / arc;
        y = lip + bend * (1 - Math.cos((a * Math.PI) / 2));
        z = bend * Math.sin((a * Math.PI) / 2);
      }
      return put(x, y, z - bend * 0.6, s - gap - 2, s - gap - 2, { rx: 90 * (1 - a), o, jump: 1 });
    });
  }
  if (layout === "magnet") {
    // A wall that leans toward your pointer. With no pointer, the pull wanders by itself.
    const cols = Math.max(3, Math.round(Math.sqrt((n * W) / H)));
    const s = Math.max((W * 1.02) / cols, small ? 112 : 130);
    const rows = Math.ceil(n / cols);
    const reach = Math.max(M * 0.36, 210);
    const panX = pos * 60;
    const wide = cols * s;
    return tiles.map((_, i) => {
      const x = mod((i % cols) * s + s / 2 - panX, wide) - wide / 2;
      const inLast = Math.floor(i / cols) === rows - 1 ? ((cols - (n - (rows - 1) * cols)) * s) / 2 : 0;
      const y = (Math.floor(i / cols) - (rows - 1) / 2) * s;
      const px = x + inLast;
      const dx = px - mx;
      const dy = y - my;
      const pull = Math.exp(-(dx * dx + dy * dy) / (2 * reach * reach));
      return put(px + dx * pull * 0.28, y + dy * pull * 0.28, pull * 330 - 170, s - gap, s - gap, { ry: cl(dx / reach, -1.4, 1.4) * pull * 34, rx: -cl(dy / reach, -1.4, 1.4) * pull * 34 });
    });
  }
  return null;
}

/** Where the camera sits. One place for every 3D layout, old and new. */
export function stageTransform(layout: LayoutId, cam: { yaw: number; pitch: number; t: number; lift: number }, H: number, push: number): string {
  const { yaw, pitch, t, lift } = cam;
  const extra = extraStage(layout, cam);
  if (extra !== null) return extra;
  switch (layout) {
    case "swell": return `rotateX(${38 + pitch * 0.4}deg) rotateZ(${-14 + yaw * 0.25}deg)`;
    case "tunnel": return `rotateY(${Math.sin(t * 0.3) * 5}deg)`;
    case "deck": case "magnet": return "";
    case "helix": return `translateY(${Math.sin(t * 0.25) * H * 0.35 + lift}px) rotateX(${pitch}deg) rotateY(${yaw}deg)`;
    case "vortex": return `translateY(${lift}px) translateZ(-120px) rotateX(${pitch - 4}deg) rotateY(${yaw}deg)`;
    case "galaxy": return `translateZ(-180px) rotateX(${pitch - 34}deg) rotateY(${yaw}deg)`;
    case "ribbon": return `translateZ(-160px) rotateX(${pitch - 16}deg) rotateY(${yaw}deg) rotateZ(12deg)`;
    case "knot": return `translateZ(-220px) rotateX(${pitch}deg) rotateY(${yaw}deg)`;
    case "cube": return `translateZ(-240px) rotateX(${pitch - 14}deg) rotateY(${yaw}deg)`;
    case "gyro": return `translateZ(-160px) rotateX(${pitch - 6}deg) rotateY(${yaw}deg)`;
    case "bloom": return `translateZ(-200px) rotateX(${pitch + 14}deg) rotateY(${Math.sin(yaw / DEG) * 38}deg)`;
    case "dome": return `translateZ(760px) rotateX(${pitch * 0.5}deg) rotateY(${-yaw * 0.6}deg)`;
    case "cascade": return `rotateX(${-6 + pitch * 0.2}deg)`;
    default: return `translateZ(${-push}px) rotateX(${pitch}deg) rotateY(${yaw}deg)`;
  }
}

export const MORE_ICONS: Record<(typeof MORE_IDS)[number], string> = {
  galaxy: "M10 10h4v4h-4zM15 7h4v3h-4zM19 11h3v3h-3zM16 16h3v3h-3zM10 18h4v3h-4zM5 14h4v3H5zM2 10h3v3H2zM5 5h3v3H5zM11 3h4v3h-4z",
  vortex: "M2 2h6v4H2zM9 2h6v4H9zM16 2h6v4h-6zM5 7h6v4H5zM13 7h6v4h-6zM8 12h4v4H8zM13 12h3v4h-3zM10 17h4v5h-4z",
  ribbon: "M1 8l5-3v6l-5 3zM7 5l5 3v6l-5-3zM13 9l5 3v6l-5-3zM19 12l4-3v6l-4 3zM1 16l5 2v3l-5-2zM19 3l4 2v3l-4-2z",
  knot: "M10 1h5v4h-5zM16 4h4v5h-4zM10 8h4v4h-4zM4 5h4v4H4zM2 11h4v5H2zM7 14h4v4H7zM14 14h4v4h-4zM18 11h4v5h-4zM9 20h6v3H9z",
  cube: "M12 1l9 4-9 4-9-4zM2 7l9 4v11l-9-4zM22 7l-9 4v11l9-4z",
  gyro: "M10 1h4v3h-4zM17 4h3v4h-3zM20 10h3v4h-3zM17 16h3v4h-3zM10 20h4v3h-4zM4 16h3v4H4zM1 10h3v4H1zM4 4h3v4H4zM9 9h6v6H9z",
  bloom: "M10 10h4v4h-4zM10 2h4v6h-4zM10 16h4v6h-4zM2 10h6v4H2zM16 10h6v4h-6zM5 4l3 3-2 2-3-3zM19 4l2 2-3 3-2-2zM5 20l-2-2 3-3 2 2zM19 20l-3-3 2-2 3 3z",
  dome: "M1 4l6 2v5l-6-1zM8 6h8v5H8zM17 6l6-2v6l-6 1zM1 13l6-1v5l-6 3zM8 12h8v5H8zM17 12l6 1v7l-6-3z",
  cascade: "M7 2h4v2H7zM13 2h4v2h-4zM5 5h6v3H5zM13 5h6v3h-6zM3 9h8v5H3zM13 9h8v5h-8zM3 15h8v7H3zM13 15h8v7h-8z",
  magnet: "M1 1h4v4H1zM19 1h4v4h-4zM1 19h4v4H1zM19 19h4v4h-4zM7 7h10v10H7zM9 1h6v4H9zM9 19h6v4H9zM1 9h4v6H1zM19 9h4v6h-4z",
};

export const MORE_LOOKS: [LayoutId, { gap: number; r: number; tone: "None" | "Mono" | "Vivid"; shadow: number; bg: number; bw: number; size: number; fx: string; hue: number }][] = [
  ["galaxy", { gap: 6, r: 6, tone: "None", shadow: 0, bg: 0, bw: 0, size: 220, fx: "stars", hue: 265 }],
  ["vortex", { gap: 6, r: 4, tone: "None", shadow: 0, bg: 0, bw: 0, size: 220, fx: "aurora", hue: 190 }],
  ["ribbon", { gap: 6, r: 0, tone: "Vivid", shadow: 0, bg: 0, bw: 0, size: 220, fx: "silk", hue: 330 }],
  ["knot", { gap: 4, r: 8, tone: "None", shadow: 0, bg: 0, bw: 0, size: 220, fx: "lava", hue: 20 }],
  ["cube", { gap: 6, r: 0, tone: "None", shadow: 0, bg: 0, bw: 0, size: 220, fx: "horizon", hue: 300 }],
  ["gyro", { gap: 6, r: 4, tone: "Mono", shadow: 0, bg: 0, bw: 0, size: 220, fx: "beam", hue: 60 }],
  ["bloom", { gap: 6, r: 28, tone: "Vivid", shadow: 0, bg: 0, bw: 0, size: 220, fx: "aurora", hue: 340 }],
  ["dome", { gap: 10, r: 4, tone: "None", shadow: 0, bg: 0, bw: 0, size: 220, fx: "stars", hue: 230 }],
  ["cascade", { gap: 8, r: 6, tone: "None", shadow: 0, bg: 0, bw: 0, size: 220, fx: "silk", hue: 215 }],
  ["magnet", { gap: 6, r: 2, tone: "None", shadow: 0, bg: 0, bw: 0, size: 220, fx: "dots", hue: 150 }],
];
